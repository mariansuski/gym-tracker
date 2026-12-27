"use client";

import { useCallback, useEffect, useState } from "react";
import { onSignedOut } from "@/lib/session";
import { AppShell } from "./AppShell";
import { LoginScreen } from "./LoginScreen";

type Viewer = {
  id: number;
  email: string;
  name: string;
  provider: string;
  isAdmin: boolean;
};

export function AuthGate() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Viewer | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", { credentials: "include" });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || type.includes("text/html")) {
        setUser(null);
        return;
      }
      const json: unknown = await response.json().catch(() => null);
      if (
        json &&
        typeof json === "object" &&
        "user" in json &&
        (json as { user: Viewer }).user
      ) {
        setUser((json as { user: Viewer }).user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("login_error");
    if (error) {
      setLoginError(error);
      params.delete("login_error");
      const next = params.toString();
      window.history.replaceState({}, "", next ? `/?${next}` : "/");
    }
    void refresh();
    return onSignedOut(() => {
      setUser(null);
    });
  }, [refresh]);

  if (!ready) {
    return (
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center safe-shell">
        <p className="animate-pulse-soft text-sm text-steel">Ładowanie…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        error={loginError}
        onSignedIn={() => {
          setLoginError(null);
          void refresh();
        }}
      />
    );
  }

  return <AppShell user={user} onSignedOut={() => setUser(null)} />;
}
