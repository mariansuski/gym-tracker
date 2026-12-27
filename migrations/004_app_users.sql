-- Additive login tables. Workout, people, exercise, and category rows stay
-- shared and untouched: signed-in users still use the same gym database.

create table if not exists app_users (
  id serial primary key,
  provider text not null,
  provider_subject text not null,
  email text,
  name text,
  created_at timestamptz not null default now(),
  unique (provider, provider_subject)
);

create table if not exists app_sessions (
  id serial primary key,
  user_id integer not null references app_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists app_sessions_user_idx
  on app_sessions (user_id);

create index if not exists app_sessions_expires_idx
  on app_sessions (expires_at);

create table if not exists app_oauth_states (
  state text primary key,
  provider text not null,
  nonce text,
  expires_at timestamptz not null
);
