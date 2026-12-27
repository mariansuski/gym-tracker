import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
} from "jose";

const load = (path) => import(new URL(`../src/${path}.ts`, import.meta.url).href);
const db = await load("lib/db");
const sessions = await load("lib/session-store");
const catalog = await load("lib/catalog");
const devLogin = await load("app/api/auth/dev-login/route");
const status = await load("app/api/auth/status/route");
const me = await load("app/api/auth/me/route");
const googleStart = await load("app/api/auth/google/start/route");
const googleCallback = await load("app/api/auth/google/callback/route");
const googleNative = await load("app/api/auth/google/native/route");
const appleStart = await load("app/api/auth/apple/start/route");
const appleCallback = await load("app/api/auth/apple/callback/route");
const appleNonce = await load("app/api/auth/apple/native/nonce/route");
const appleNative = await load("app/api/auth/apple/native/route");
const people = await load("app/api/people/route");
const workouts = await load("app/api/workouts/route");
const workout = await load("app/api/workouts/[id]/route");
const exercises = await load("app/api/exercises/route");
const exercise = await load("app/api/exercises/[id]/route");

const origin = "http://127.0.0.1:3000";
let privateKey;
let applePrivatePem;
let exchangedToken;
const originalFetch = globalThis.fetch;

const hash = (value) => createHash("sha256").update(value).digest("hex");

before(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  const jwk = await exportJWK(pair.publicKey);
  globalThis.__testJwks = createLocalJWKSet({
    keys: [{ ...jwk, kid: "test", alg: "RS256", use: "sig" }],
  });
  const apple = await generateKeyPair("ES256", { extractable: true });
  const { exportPKCS8 } = await import("jose");
  applePrivatePem = await exportPKCS8(apple.privateKey);
  globalThis.fetch = async (url) => {
    if (
      String(url) === "https://oauth2.googleapis.com/token" ||
      String(url) === "https://appleid.apple.com/auth/token"
    ) {
      return Response.json({ id_token: exchangedToken });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
});

beforeEach(async () => {
  process.env.NODE_ENV = "test";
  delete process.env.CURSOR_APP_ID;
  delete process.env.ADMIN_EMAIL;
  delete process.env.AUTH_PUBLIC_ORIGIN;
  process.env.ALLOW_DEV_LOGIN = "1";
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "google-web",
    GOOGLE_CLIENT_SECRET: "test-google-secret",
    GOOGLE_IOS_CLIENT_ID: "google-ios",
    APPLE_SERVICES_ID: "apple-web",
    APPLE_BUNDLE_ID: "apple-ios",
    APPLE_TEAM_ID: "team",
    APPLE_KEY_ID: "key",
    APPLE_PRIVATE_KEY: applePrivatePem,
  });
  await db.sql(
    "truncate app_legacy_claims, app_sessions, app_oauth_states, exercise_sets, exercises, workouts, people, exercise_catalog, exercise_categories, app_users restart identity cascade",
  );
});

after(async () => {
  globalThis.fetch = originalFetch;
  if (globalThis.__gymTrackerPglite) {
    await (await globalThis.__gymTrackerPglite).close();
  }
});

function request(path, { method = "GET", body, cookie, token, form } = {}) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (token) headers.set("authorization", `Bearer ${token}`);
  let payload;
  if (body !== undefined) {
    headers.set("content-type", "application/json");
    payload = JSON.stringify(body);
  }
  if (form) payload = new URLSearchParams(form);
  return new Request(`${origin}${path}`, { method, headers, body: payload });
}

function cookies(response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
}

async function token(provider, claims = {}) {
  return new SignJWT({
    email: "owner@example.com",
    email_verified: true,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setSubject(claims.sub ?? `${provider}-owner`)
    .setIssuer(provider === "google" ? "https://accounts.google.com" : "https://appleid.apple.com")
    .setAudience(provider === "google" ? "google-web" : "apple-ios")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

async function account(provider, subject, email, emailVerified = true) {
  const user = await sessions.upsertUser({
    provider,
    subject,
    email,
    emailVerified,
    name: subject,
  });
  const session = await sessions.createSession(user.id);
  return { ...user, token: session };
}

async function viewer(user) {
  const response = await me.GET(request("/api/auth/me", { token: user.token }));
  return response.status === 200 ? (await response.json()).user : null;
}

async function legacyPerson(name = "Legacy") {
  const [person] = await db.sql(
    "insert into people (name) values ($1) returning id",
    [name],
  );
  await db.sql(
    "insert into workouts (person_id, workout_date) values ($1, '2026-01-01')",
    [person.id],
  );
  return person.id;
}

test("production grants no admin and preserves legacy data without ADMIN_EMAIL", async () => {
  const id = await legacyPerson();
  process.env.NODE_ENV = "production";
  const first = await account("google", "first", "first@example.com");
  assert.equal(first.is_admin, false);

  process.env.NODE_ENV = "development";
  process.env.CURSOR_APP_ID = "published";
  const published = await account("google", "published", "published@example.com");
  assert.equal(published.is_admin, false);

  delete process.env.CURSOR_APP_ID;
  delete process.env.ALLOW_DEV_LOGIN;
  const unconfigured = await account("google", "other", "other@example.com");
  assert.equal(unconfigured.is_admin, false);

  const [person] = await db.sql("select owner_user_id from people where id = $1", [id]);
  assert.equal(person.owner_user_id, null);
});

test("concurrent local logins create one admin and claim legacy data once", async () => {
  const id = await legacyPerson();
  const users = await Promise.all([
    account("dev", "a", "a@example.com"),
    account("dev", "b", "b@example.com"),
    account("dev", "c", "c@example.com"),
  ]);
  const admins = await db.sql("select id from app_users where is_admin = true");
  assert.equal(admins.length, 1);
  const [person] = await db.sql("select owner_user_id from people where id = $1", [id]);
  assert.equal(person.owner_user_id, admins[0].id);

  const later = await legacyPerson("Later");
  for (const user of users) await viewer(user);
  const admin = users.find((user) => user.id === admins[0].id);
  await sessions.upsertUser({
    provider: admin.provider,
    subject: admin.provider_subject,
    email: admin.email,
    emailVerified: true,
    name: admin.name,
  });
  const [remaining] = await db.sql("select owner_user_id from people where id = $1", [later]);
  assert.equal(remaining.owner_user_id, null);
  assert.equal((await db.sql("select * from workouts")).length, 2);
});

test("failed legacy claim rolls back admin assignment", async () => {
  await legacyPerson();
  process.env.ADMIN_EMAIL = "owner@example.com";
  await db.sql(`
    create or replace function fail_test_claim() returns trigger language plpgsql as $$
    begin
      raise exception 'test claim failure';
    end;
    $$
  `);
  await db.sql(
    "create trigger fail_test_claim before update on people for each row execute procedure fail_test_claim()",
  );
  try {
    await assert.rejects(
      account("google", "owner", "owner@example.com"),
      /test claim failure/,
    );
    assert.equal(
      (await db.sql("select id from app_users where is_admin = true")).length,
      0,
    );
    assert.equal((await db.sql("select * from app_legacy_claims")).length, 0);
    assert.equal(
      (await db.sql("select owner_user_id from people"))[0].owner_user_id,
      null,
    );
  } finally {
    await db.sql("drop trigger fail_test_claim on people");
    await db.sql("drop function fail_test_claim()");
  }
  const owner = await account("google", "owner", "owner@example.com");
  assert.equal(owner.is_admin, true);
});

test("legacy claim preserves people when names conflict", async () => {
  process.env.NODE_ENV = "production";
  const legacy = await legacyPerson("Alex");
  const owner = await account("google", "owner", "owner@example.com");
  await db.sql("insert into people (name, owner_user_id) values ('Alex', $1)", [owner.id]);
  process.env.ADMIN_EMAIL = "owner@example.com";
  assert.equal((await viewer(owner)).isAdmin, true);
  const rows = await db.sql("select id, name, owner_user_id from people order by id");
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.owner_user_id === owner.id));
  assert.notEqual(rows.find((row) => row.id === legacy).name, "Alex");
});

test("changing or removing ADMIN_EMAIL revokes previous admin access", async () => {
  process.env.NODE_ENV = "production";
  process.env.ADMIN_EMAIL = "OWNER@example.com";
  const owner = await account("google", "owner", "owner@example.com");
  const second = await account("google", "second", "second@example.com");
  assert.equal((await viewer(owner)).isAdmin, true);
  assert.equal((await viewer(second)).isAdmin, false);

  process.env.ADMIN_EMAIL = "second@example.com";
  assert.equal((await viewer(owner)).isAdmin, false);
  assert.equal((await viewer(second)).isAdmin, true);

  delete process.env.ADMIN_EMAIL;
  assert.equal((await viewer(second)).isAdmin, false);
  assert.equal(
    (await db.sql("select id from app_users where is_admin = true")).length,
    0,
  );
});

test("development login requires explicit opt-in and is disabled when published", async () => {
  const login = () =>
    devLogin.POST(
      request("/api/auth/dev-login", {
        method: "POST",
        body: { email: "dev@example.com" },
      }),
    );

  delete process.env.ALLOW_DEV_LOGIN;
  assert.equal((await login()).status, 404);
  assert.equal(
    (await (await status.GET(request("/api/auth/status"))).json()).devLogin,
    false,
  );

  process.env.ALLOW_DEV_LOGIN = "true";
  assert.equal((await login()).status, 404);

  process.env.ALLOW_DEV_LOGIN = "1";
  const allowed = await login();
  assert.equal(allowed.status, 200);
  const cookie = cookies(allowed);
  assert.equal((await me.GET(request("/api/auth/me", { cookie }))).status, 200);

  process.env.NODE_ENV = "production";
  assert.equal((await login()).status, 404);
  assert.equal((await me.GET(request("/api/auth/me", { cookie }))).status, 401);

  process.env.NODE_ENV = "development";
  process.env.CURSOR_APP_ID = "published";
  assert.equal((await login()).status, 404);

  delete process.env.CURSOR_APP_ID;
  delete process.env.NODE_ENV;
  assert.equal((await login()).status, 404);
});

async function nativeApple(idTokenFactory) {
  const challenge = await appleNonce.POST(
    request("/api/auth/apple/native/nonce", { method: "POST" }),
  );
  assert.equal(challenge.status, 200);
  const { nonce } = await challenge.json();
  const cookie = cookies(challenge);
  const idToken = await idTokenFactory(nonce);
  return { nonce, cookie, idToken };
}

test("Google and Apple grant admin only for verified email addresses", async () => {
  process.env.ADMIN_EMAIL = "owner@example.com";

  for (const verified of [false, undefined, "false", 1]) {
    for (const provider of ["google", "apple"]) {
      const subject = `${provider}-${String(verified)}`;
      let response;
      if (provider === "google") {
        const idToken = await token("google", { sub: subject, email_verified: verified });
        response = await googleNative.POST(
          request("/api/auth/google/native", { method: "POST", body: { idToken } }),
        );
      } else {
        const flow = await nativeApple((nonce) =>
          token("apple", {
            sub: subject,
            email_verified: verified,
            nonce: hash(nonce),
          }),
        );
        response = await appleNative.POST(
          request("/api/auth/apple/native", {
            method: "POST",
            cookie: flow.cookie,
            body: { idToken: flow.idToken, nonce: flow.nonce },
          }),
        );
      }
      assert.equal(response.status, 200);
      assert.equal((await response.json()).user.isAdmin, false);
    }
  }

  const google = await googleNative.POST(
    request("/api/auth/google/native", {
      method: "POST",
      body: { idToken: await token("google") },
    }),
  );
  assert.equal((await google.json()).user.isAdmin, true);

  const flow = await nativeApple((nonce) =>
    token("apple", { email_verified: "true", nonce: hash(nonce) }),
  );
  const apple = await appleNative.POST(
    request("/api/auth/apple/native", {
      method: "POST",
      cookie: flow.cookie,
      body: { idToken: flow.idToken, nonce: flow.nonce },
    }),
  );
  assert.equal((await apple.json()).user.isAdmin, true);

  const changed = await googleNative.POST(
    request("/api/auth/google/native", {
      method: "POST",
      body: { idToken: await token("google", { email_verified: false }) },
    }),
  );
  assert.equal((await changed.json()).user.isAdmin, false);
  assert.equal(
    (
      await (
        await me.GET(request("/api/auth/me", { cookie: cookies(google) }))
      ).json()
    ).user.isAdmin,
    false,
  );
});

test("web OAuth callbacks require the browser that started the login", async () => {
  process.env.ADMIN_EMAIL = "owner@example.com";

  const start = await googleStart.GET(request("/api/auth/google/start"));
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const googleCookie = cookies(start);
  assert.match(start.headers.get("set-cookie"), /HttpOnly/);
  assert.match(start.headers.get("set-cookie"), /SameSite=Lax/);
  exchangedToken = await token("google");
  const callback = `/api/auth/google/callback?code=test&state=${state}`;

  const foreign = await googleCallback.GET(request(callback));
  assert.match(foreign.headers.get("location"), /login_error=/);
  assert.equal((await db.sql("select * from app_sessions")).length, 0);

  const otherStart = await googleStart.GET(request("/api/auth/google/start"));
  const mismatched = await googleCallback.GET(
    request(callback, { cookie: cookies(otherStart) }),
  );
  assert.match(mismatched.headers.get("location"), /login_error=/);

  const success = await googleCallback.GET(request(callback, { cookie: googleCookie }));
  assert.equal(success.headers.get("location"), "/");
  assert.equal(success.headers.getSetCookie().length, 2);
  const replay = await googleCallback.GET(request(callback, { cookie: googleCookie }));
  assert.match(replay.headers.get("location"), /login_error=/);

  const apple = await appleStart.GET(request("/api/auth/apple/start"));
  const appleUrl = new URL(apple.headers.get("location"));
  const appleState = appleUrl.searchParams.get("state");
  assert.match(apple.headers.get("set-cookie"), /SameSite=None/);
  assert.match(apple.headers.get("set-cookie"), /Secure/);
  exchangedToken = await token("apple", {
    nonce: appleUrl.searchParams.get("nonce"),
  });
  // Web Apple tokens use the web audience.
  exchangedToken = await new SignJWT({
    email: "owner@example.com",
    email_verified: "true",
    nonce: appleUrl.searchParams.get("nonce"),
  })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setSubject("apple-web-owner")
    .setIssuer("https://appleid.apple.com")
    .setAudience("apple-web")
    .setExpirationTime("5m")
    .sign(privateKey);

  const form = { code: "test", state: appleState };
  const appleForeign = await appleCallback.POST(
    request("/api/auth/apple/callback", { method: "POST", form }),
  );
  assert.match(appleForeign.headers.get("location"), /login_error=/);
  const appleSuccess = await appleCallback.POST(
    request("/api/auth/apple/callback", {
      method: "POST",
      form,
      cookie: cookies(apple),
    }),
  );
  assert.equal(appleSuccess.headers.get("location"), "/");
  assert.equal((await db.sql("select * from app_sessions")).length, 2);
});

test("native Apple login requires a server nonce and rejects replay", async () => {
  const submit = (body, cookie) =>
    appleNative.POST(
      request("/api/auth/apple/native", { method: "POST", body, cookie }),
    );

  const flow = await nativeApple((nonce) => token("apple", { nonce: hash(nonce) }));
  assert.equal((await submit({ idToken: flow.idToken }, flow.cookie)).status, 401);
  assert.equal(
    (await submit({ idToken: flow.idToken, nonce: flow.nonce })).status,
    401,
  );

  const invented = "client-generated-nonce";
  const inventedToken = await token("apple", { nonce: hash(invented) });
  assert.equal(
    (await submit({ idToken: inventedToken, nonce: invented }, flow.cookie)).status,
    401,
  );
  assert.equal(
    (await submit({ idToken: inventedToken, nonce: flow.nonce }, flow.cookie)).status,
    401,
  );

  const results = await Promise.all([
    submit({ idToken: flow.idToken, nonce: flow.nonce }, flow.cookie),
    submit({ idToken: flow.idToken, nonce: flow.nonce }, flow.cookie),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 401]);
  assert.equal(
    (await submit({ idToken: flow.idToken, nonce: flow.nonce }, flow.cookie)).status,
    401,
  );

  const expired = await nativeApple((nonce) => token("apple", { nonce: hash(nonce) }));
  await db.sql("update app_oauth_states set expires_at = now() - interval '1 minute'");
  assert.equal(
    (
      await submit(
        { idToken: expired.idToken, nonce: expired.nonce },
        expired.cookie,
      )
    ).status,
    401,
  );
});

async function addExercise(user, name, shared = false, category = "Siła") {
  const response = await exercises.POST(
    request("/api/exercises", {
      method: "POST",
      token: user.token,
      body: { name, shared, category },
    }),
  );
  return response;
}

async function addWorkout(user, personName, exerciseName) {
  const response = await workouts.POST(
    request("/api/workouts", {
      method: "POST",
      token: user.token,
      body: {
        personName,
        workoutDate: "2026-01-02",
        exercises: [{ name: exerciseName, category: "Siła", sets: [{ reps: 8, weightKg: 20 }] }],
      },
    }),
  );
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()).id;
}

test("users can access only their own workouts and private exercises", async () => {
  process.env.ADMIN_EMAIL = "a@example.com";
  await legacyPerson();
  const a = await account("google", "a", "a@example.com");
  const b = await account("google", "b", "b@example.com");

  assert.equal((await workouts.GET(request("/api/workouts"))).status, 401);
  const aWorkout = await addWorkout(a, "A person", "A private");
  const bWorkout = await addWorkout(b, "B person", "B private");

  const list = async (route, path, user) =>
    (await route.GET(request(path, { token: user.token }))).json();

  assert.deepEqual(
    (await list(people, "/api/people", a)).map((p) => p.name).sort(),
    ["A person", "Legacy"],
  );
  assert.deepEqual(
    (await list(people, "/api/people", b)).map((p) => p.name),
    ["B person"],
  );
  assert.deepEqual(
    (await list(workouts, "/api/workouts", b)).map((w) => w.id),
    [bWorkout],
  );

  const context = { params: Promise.resolve({ id: String(aWorkout) }) };
  for (const method of ["GET", "PUT", "DELETE"]) {
    const response = await workout[method](
      request(`/api/workouts/${aWorkout}`, {
        method,
        token: b.token,
        body:
          method === "PUT"
            ? {
                personName: "B person",
                workoutDate: "2026-01-02",
                exercises: [{ name: "B private", sets: [{ reps: 1 }] }],
              }
            : undefined,
      }),
      context,
    );
    assert.ok([400, 403, 404].includes(response.status), `${method}: ${response.status}`);
  }
  assert.equal(
    (await workout.GET(request(`/api/workouts/${aWorkout}`, { token: a.token }), context)).status,
    200,
  );

  assert.equal((await addExercise(b, "Forbidden", true)).status, 403);
  const sharedResponse = await addExercise(a, "Shared", true);
  assert.equal(sharedResponse.status, 201);
  const shared = await sharedResponse.json();
  const sharedId = (shared.exercise ?? shared).id;

  for (const user of [a, b]) {
    const names = (await list(exercises, "/api/exercises", user));
    const rows = Array.isArray(names) ? names : names.exercises;
    assert.deepEqual(
      rows.map((e) => e.name).sort(),
      [user === a ? "A private" : "B private", "Shared"].sort(),
    );
  }

  const [privateA] = await db.sql(
    "select id from exercise_catalog where name = 'A private'",
  );
  const edit = (user, id, name) =>
    exercise.PATCH(
      request(`/api/exercises/${id}`, {
        method: "PATCH",
        token: user.token,
        body: { name, category: "Siła" },
      }),
      { params: Promise.resolve({ id: String(id) }) },
    );
  assert.equal((await edit(b, privateA.id, "Changed")).status, 404);
  assert.equal((await edit(b, sharedId, "Changed")).status, 403);
});

test("renaming catalog exercises changes only history linked to that exercise", async () => {
  process.env.ADMIN_EMAIL = "a@example.com";
  const a = await account("google", "a", "a@example.com");
  const b = await account("google", "b", "b@example.com");

  const privateB = await catalog.ensureCatalogExercise(db.sql, b.id, "Press", "Private B");
  const bWorkout = await addWorkout(b, "B", "Press");

  const shared = await catalog.ensureCatalogExercise(db.sql, a.id, "Press", "Shared", true);
  const aWorkout = await addWorkout(a, "A", "Press");

  const renamed = await catalog.updateCatalogExercise(
    db.sql, a.id, true, shared.exercise.id, "Bench press", "Shared",
  );
  assert.equal(renamed.ok, true);

  const nameFor = async (id) =>
    (await db.sql("select name, catalog_id from exercises where workout_id = $1", [id]))[0];
  assert.deepEqual(await nameFor(aWorkout), {
    name: "Bench press",
    catalog_id: shared.exercise.id,
  });
  assert.deepEqual(await nameFor(bWorkout), {
    name: "Press",
    catalog_id: privateB.exercise.id,
  });

  const privateRename = await catalog.updateCatalogExercise(
    db.sql, b.id, false, privateB.exercise.id, "My press", "Private B",
  );
  assert.equal(privateRename.ok, true);
  assert.equal((await nameFor(bWorkout)).name, "My press");
  assert.equal((await nameFor(aWorkout)).name, "Bench press");
});

test("upgrade migration preserves existing data and links unambiguous history", async () => {
  const local = new PGlite();
  try {
    const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => f < "006")) {
      await local.exec(await readFile(`migrations/${file}`, "utf8"));
    }
    await local.exec(`
      insert into app_users (provider, provider_subject, email)
        values ('google', 'user', 'user@example.com');
      insert into people (name, owner_user_id) values ('Person', 1);
      insert into workouts (person_id, workout_date) values (1, '2026-01-01');
      insert into exercise_catalog (name, category_id, owner_user_id)
        values ('Unique', 1, null), ('Duplicate', 1, null), ('Duplicate', 1, 1);
      insert into exercises (workout_id, name)
        values (1, 'Unique'), (1, 'Duplicate');
    `);
    for (const file of files.filter((f) => f >= "006")) {
      await local.exec(await readFile(`migrations/${file}`, "utf8"));
    }
    const rows = (
      await local.query("select name, catalog_id from exercises order by id")
    ).rows;
    assert.deepEqual(rows, [
      { name: "Unique", catalog_id: 1 },
      { name: "Duplicate", catalog_id: null },
    ]);
    const users = (await local.query("select email_verified from app_users")).rows;
    assert.equal(users[0].email_verified, false);
  } finally {
    await local.close();
  }
});
