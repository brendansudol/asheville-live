"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { LockKeyhole } from "lucide-react";

// Only controls presentation. All access decisions are made by the server,
// which keeps the session cookie completely inaccessible to JavaScript.
export const PrivateWall = createContext(false);
const lockSignal = "avl.locked";

export function FamilySession({ children }: { children: ReactNode }) {
  const [protectedWall, setProtected] = useState(false);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ROAD_WALL !== "1") return;
    const controller = new AbortController();
    async function check() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/access", {
          method: "HEAD",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) location.reload();
        else if (response.status === 204) setProtected(true);
      } catch {
        // A network hiccup or offline browser doesn't mean the session ended.
      }
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void check();
    };
    const locked = (event: StorageEvent) => {
      if (event.key === lockSignal) location.reload();
    };
    void check();
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", locked);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 240000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("storage", locked);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  return <PrivateWall.Provider value={protectedWall}>{children}</PrivateWall.Provider>;
}

export function LockWall() {
  const enabled = useContext(PrivateWall);
  const [state, setState] = useState<"ready" | "locking" | "error">("ready");
  if (!enabled) return null;
  async function lock() {
    setState("locking");
    try {
      const result = await fetch("/lock", { method: "POST", redirect: "error" });
      if (result.status !== 204) throw new Error();
    } catch {
      setState("error");
      return;
    }
    try {
      // Other tabs should close their players too. No credentials go into storage.
      localStorage.setItem(lockSignal, String(Date.now()));
    } catch {
      /* A storage-restricted tab rechecks on focus. */
    }
    location.reload();
  }
  const label =
    state === "locking" ? "Locking…" : state === "error" ? "Couldn’t lock · Retry" : "Lock this browser";
  return (
    <button
      type="button"
      onClick={lock}
      className="switch-row"
      aria-label={label}
      aria-live="polite"
      disabled={state === "locking"}
    >
      {label}
      <LockKeyhole size={15} aria-hidden="true" />
    </button>
  );
}
