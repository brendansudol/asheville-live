import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const onFocusChange = (notify: () => void) => {
  document.addEventListener("visibilitychange", notify);
  return () => document.removeEventListener("visibilitychange", notify);
};
export function useVisible() {
  return useSyncExternalStore(
    onFocusChange,
    () => !document.hidden,
    () => false,
  );
}

export function useQuery(query: string) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const matcher = window.matchMedia(query);
      matcher.addEventListener("change", notify);
      return () => matcher.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function usePreference<T>(key: string, initial: T, validate: (v: unknown) => v is T) {
  const [value, set] = useState<T>(initial);
  useEffect(() => {
    const load = () => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(key) ?? "null");
        set(validate(parsed) ? parsed : initial);
      } catch {
        /* Storage may be disabled. Keep the in-memory setting. */
      }
    };
    load();
    const update = (e: StorageEvent) => {
      if (e.key === key || e.key === null) load();
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [key, validate, initial]);
  const save = useCallback(
    (next: T) => {
      set(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Private browsing. */
      }
    },
    [key],
  );
  return [value, save] as const;
}

export function useOnScreen<T extends Element>(margin = "0px") {
  const [node, setNode] = useState<T | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: margin,
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, margin]);
  return [setNode, visible] as const;
}

export function useFullScreen() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const update = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) setActive(false);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const toggle = useCallback(async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    if (active) {
      setActive(false);
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      setActive(true);
    }
  }, [active]);
  return { active, toggle };
}

const onNetworkChange = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};
// A connection change is a fresh opportunity to mount only visible players.
// The existing rolling start budget still applies after reconnection.
export function useOnline() {
  return useSyncExternalStore(
    onNetworkChange,
    () => navigator.onLine,
    () => true,
  );
}
