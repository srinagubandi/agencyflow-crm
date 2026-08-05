"use client";
import { useState, useEffect, createContext, useContext } from "react";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  role: "ADMIN" | "SALES_REP" | "PARTNER";
}

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
}

export const AuthContext = createContext<AuthState>({ user: null, loading: true });

export function useAuth() {
  return useContext(AuthContext);
}

export function useAuthState(): AuthState {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });

  useEffect(() => {
    fetch("/api/auth/me")
      .then(r => r.json())
      .then(data => setState({ user: data, loading: false }))
      .catch(() => setState({ user: null, loading: false }));
  }, []);

  return state;
}
