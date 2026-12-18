const RELOAD_KEY = "sila:auth-reload-at";
const RELOAD_COOLDOWN_MS = 30_000;

/**
 * The private Grok Build gate used to answer unsigned API calls with 401 JSON.
 * It now often answers GET /api/* with 200 text/html ("Open this app" stub).
 * POSTs still return 401 {"error":"sign_in_required"}. Treat both as signed-out
 * so a home-screen / background resume reloads into sign-in instead of hanging
 * on empty data.
 */
export function isSignedOutResponse(response: Response): boolean {
  if (response.status === 401) return true;
  const type = response.headers.get("content-type") ?? "";
  return type.includes("text/html");
}

/**
 * Reloading the page sends the navigation through the gate, which redirects to
 * sign-in. The cooldown stops a reload loop if the response has another cause.
 */
export function reloadIfSignedOut(response: Response): boolean {
  if (typeof window === "undefined" || !isSignedOutResponse(response)) {
    return false;
  }
  const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
  if (Date.now() - last < RELOAD_COOLDOWN_MS) return false;
  window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}
