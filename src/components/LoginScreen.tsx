"use client";

import { useEffect, useState } from "react";
import { isNativeApp, nativeAppleSignIn, nativeGoogleSignIn } from "@/lib/native-auth";

type AuthStatus = {
  google: {
    webReady: boolean;
    nativeReady: boolean;
    webClientId: string | null;
    missing: string[];
    nativeMissing: string[];
  };
  apple: {
    webReady: boolean;
    nativeReady: boolean;
    missing: string[];
    nativeMissing: string[];
  };
};

type Props = {
  error: string | null;
  onSignedIn: () => void;
};

export function LoginScreen({ error, onSignedIn }: Props) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  const [localError, setLocalError] = useState<string | null>(error);
  const native = isNativeApp();

  useEffect(() => {
    setLocalError(error);
  }, [error]);

  useEffect(() => {
    void fetch("/api/auth/status")
      .then(async (response) => {
        const json: unknown = await response.json().catch(() => null);
        if (json && typeof json === "object") setStatus(json as AuthStatus);
      })
      .catch(() => {
        setLocalError("Nie udało się sprawdzić konfiguracji logowania");
      });
  }, []);

  async function finishNative(path: string, body: Record<string, string>) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        json &&
        typeof json === "object" &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
          ? (json as { error: string }).error
          : "Logowanie nie powiodło się";
      throw new Error(message);
    }
    onSignedIn();
  }

  async function onGoogle() {
    setLocalError(null);
    if (!status) return;
    if (native) {
      if (!status.google.nativeReady || !status.google.webClientId) {
        setLocalError(
          `Brak konfiguracji logowania: ${status.google.nativeMissing.join(", ")}`,
        );
        return;
      }
      setBusy("google");
      try {
        const idToken = await nativeGoogleSignIn(status.google.webClientId);
        await finishNative("/api/auth/google/native", { idToken });
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Logowanie Google nie powiodło się");
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!status.google.webReady) {
      setLocalError(
        `Brak konfiguracji logowania: ${status.google.missing.join(", ")}`,
      );
      return;
    }
    window.location.href = "/api/auth/google/start";
  }

  async function onApple() {
    setLocalError(null);
    if (!status) return;
    if (native) {
      if (!status.apple.nativeReady) {
        setLocalError(
          `Brak konfiguracji logowania: ${status.apple.nativeMissing.join(", ")}`,
        );
        return;
      }
      setBusy("apple");
      try {
        const result = await nativeAppleSignIn();
        await finishNative("/api/auth/apple/native", {
          idToken: result.idToken,
          nonce: result.nonce,
          ...(result.name ? { name: result.name } : {}),
        });
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Logowanie Apple nie powiodło się");
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!status.apple.webReady) {
      setLocalError(
        `Brak konfiguracji logowania: ${status.apple.missing.join(", ")}`,
      );
      return;
    }
    window.location.href = "/api/auth/apple/start";
  }

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center safe-shell">
      <header className="animate-rise mb-10">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.28em] text-teal">
          Trening · postęp · ciężar
        </p>
        <h1 className="font-display text-[clamp(3rem,12vw,5.5rem)] leading-[0.9] tracking-tight text-ink">
          SIŁA
        </h1>
        <p className="mt-4 max-w-md text-base text-steel sm:text-lg">
          Zaloguj się kontem Google albo Apple ID, żeby korzystać ze wspólnej
          bazy treningów.
        </p>
      </header>

      <div className="animate-rise flex max-w-md flex-col gap-3" style={{ animationDelay: "80ms" }}>
        <button
          type="button"
          className="btn-primary w-full"
          disabled={busy !== null}
          onClick={() => void onGoogle()}
        >
          {busy === "google" ? "Logowanie…" : "Kontynuuj z Google"}
        </button>
        <button
          type="button"
          className="btn-ghost w-full py-3 text-base"
          disabled={busy !== null}
          onClick={() => void onApple()}
        >
          {busy === "apple" ? "Logowanie…" : "Kontynuuj z Apple"}
        </button>
        {localError ? (
          <p className="text-sm text-ember" role="alert">
            {localError}
          </p>
        ) : null}
        {!status ? (
          <p className="text-sm text-steel">Sprawdzanie konfiguracji…</p>
        ) : null}
      </div>
    </div>
  );
}
