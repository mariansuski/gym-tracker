const RELOAD_KEY = "sila:auth-reload-at";
const RELOAD_COOLDOWN_MS = 30_000;

/**
 * A 401 means the Cursor sign-in session lapsed (common when the home-screen
 * app resumes after hours in the background). Reloading the page sends the
 * navigation through the gate, which redirects to sign-in. The cooldown stops
 * a reload loop if the 401 has another cause.
 */
export function reloadIfSignedOut(response: Response): boolean {
  if (response.status !== 401 || typeof window === "undefined") return false;
  const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
  if (Date.now() - last < RELOAD_COOLDOWN_MS) return false;
  window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}
