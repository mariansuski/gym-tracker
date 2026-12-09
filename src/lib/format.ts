export function todayIso(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 10);
}

export function apiErrorMessage(
  data: { error?: unknown; reason?: unknown },
  fallback: string,
): string {
  if (typeof data.error === "string" && data.error.trim()) {
    if (data.error === "sign_in_required" || data.error === "unauthorized") {
      return "Sesja wygasła — odśwież stronę i zaloguj się ponownie";
    }
    if (data.error === "forbidden") {
      return "Brak dostępu";
    }
    return data.error;
  }
  if (typeof data.reason === "string" && data.reason.trim()) {
    return data.reason;
  }
  return fallback;
}
