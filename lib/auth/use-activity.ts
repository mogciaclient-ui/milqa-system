"use client";
import { useEffect } from "react";

// Observes the server's absolute expiry. Checking never renews the session.
export function useMilqaActivity() {
  useEffect(() => {
    let stopped = false;
    let pending = false;
    let development = false;
    let expiresAt: number | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const expired = () => {
      if (!stopped && !development) window.location.replace('/?login=expired');
    };
    const check = async () => {
      if (stopped || pending || development) return;
      if (expiresAt !== undefined && Date.now() >= expiresAt) { expired(); return; }
      pending = true;
      try {
        const response = await fetch('/api/auth/session', {cache:'no-store', signal:AbortSignal.timeout(15000)});
        if (stopped) return;
        if (response.status === 401) { expired(); return; }
        if (!response.ok) return;
        const session = await response.json();
        if (stopped) return;
        development = session.development === true;
        if (development) return;
        if (session.authenticated !== true) { expired(); return; }
        if (typeof session.expiresAt === 'number' && Number.isFinite(session.expiresAt)) {
          // The deadline can only get earlier, never slide forward on activity.
          expiresAt = Math.min(expiresAt ?? session.expiresAt, session.expiresAt);
          clearTimeout(expiryTimer);
          expiryTimer = setTimeout(expired, Math.max(0, expiresAt! - Date.now()));
        }
      } catch { /* A temporary network failure does not renew or cancel the deadline. */ }
      finally {pending = false;}
    };
    const visible = () => { if (document.visibilityState === 'visible') void check(); };
    void check();
    const timer = setInterval(visible, 60000);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(expiryTimer);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
}
