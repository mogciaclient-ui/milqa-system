"use client";
import { useEffect } from "react";

// Only real foreground interaction keeps an otherwise valid session active.
// There is no timer that can keep a forgotten/background tab signed in.
export function useMilqaActivity() {
  useEffect(() => {
    let last = Date.now();
    let pending = false;
    const touch = (event: Event) => {
      if (!event.isTrusted || document.visibilityState !== "visible" || pending || Date.now() - last < 5 * 60_000) return;
      pending = true;
      last = Date.now();
      void fetch("/api/auth/session", { cache: "no-store" })
        .catch(() => {})
        .finally(() => { pending = false; });
    };
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("keydown", touch);
    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, []);
}
