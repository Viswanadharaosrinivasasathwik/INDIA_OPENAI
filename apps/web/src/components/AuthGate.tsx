"use client";

import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { PublicUser } from "@/lib/types";
import { AuthModal } from "./AuthModal";

const TOKEN_KEY = "krikbuzz_auth_token";

export interface AuthGateProps {
  children: (auth: {
    token: string;
    user: PublicUser;
    onLogout: () => void;
  }) => ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const [authState, setAuthState] = useState<
    | { status: "checking" }
    | { status: "unauthenticated" }
    | { status: "authenticated"; token: string; user: PublicUser }
  >({ status: "checking" });

  useEffect(() => {
    let active = true;
    try {
      const saved = window.localStorage.getItem(TOKEN_KEY);
      if (!saved) {
        setAuthState({ status: "unauthenticated" });
        return;
      }
      void api
        .me(saved)
        .then((res) => {
          if (active) {
            setAuthState({ status: "authenticated", token: saved, user: res.user });
          }
        })
        .catch(() => {
          if (!active) return;
          window.localStorage.removeItem(TOKEN_KEY);
          setAuthState({ status: "unauthenticated" });
        });
    } catch {
      setAuthState({ status: "unauthenticated" });
    }
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (token: string, user: PublicUser) => {
    try {
      window.localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // The authenticated session remains active for this page load.
    }
    setAuthState({ status: "authenticated", token, user });
  };

  const handleLogout = () => {
    try {
      window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      // The in-memory session is still cleared below.
    }
    setAuthState({ status: "unauthenticated" });
  };

  if (authState.status === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-pitch-950 text-sm font-semibold text-emerald-100">
        Checking your session...
      </div>
    );
  }

  if (authState.status === "unauthenticated") {
    return (
      <AuthModal
        open
        standalone
        onClose={() => undefined}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return children({
    token: authState.token,
    user: authState.user,
    onLogout: handleLogout,
  });
}
