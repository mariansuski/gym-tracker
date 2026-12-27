const SIGNED_OUT_EVENT = "sila:signed-out";

/**
 * The private Grok Build gate used to answer unsigned API calls with 401 JSON.
 * It now often answers GET /api/* with 200 text/html ("Open this app" stub).
 * App login answers 401 JSON. Treat both as signed-out.
 */
export function isSignedOutResponse(response: Response): boolean {
  if (response.status === 401) return true;
  const type = response.headers.get("content-type") ?? "";
  return type.includes("text/html");
}

export function notifySignedOut(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
}

export function onSignedOut(handler: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(SIGNED_OUT_EVENT, handler);
  return () => window.removeEventListener(SIGNED_OUT_EVENT, handler);
}

/**
 * Show the app login screen instead of reloading through the Grok Build gate.
 */
export function reloadIfSignedOut(response: Response): boolean {
  if (typeof window === "undefined" || !isSignedOutResponse(response)) {
    return false;
  }
  notifySignedOut();
  return true;
}
