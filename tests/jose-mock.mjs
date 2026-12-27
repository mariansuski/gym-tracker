export * from "jose";

// Keep real signature and claim verification, using locally generated test keys.
export function createRemoteJWKSet() {
  return (...args) => globalThis.__testJwks(...args);
}
