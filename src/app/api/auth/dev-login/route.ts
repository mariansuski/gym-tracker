import { allowDevLogin } from "@/lib/ownership";
import { finishLogin } from "@/lib/auth-http";
import { jsonError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!allowDevLogin()) {
    return jsonError("Niedostępne", 404);
  }

  let body: { email?: string; name?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  const email = body.email?.trim().toLowerCase() ?? "";
  if (!email || !email.includes("@") || email.length > 120) {
    return jsonError("Podaj poprawny e-mail");
  }
  const name = body.name?.trim() || email;

  return finishLogin({
    request,
    provider: "dev",
    subject: email,
    email,
    emailVerified: true,
    name,
  });
}
