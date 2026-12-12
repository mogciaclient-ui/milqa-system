"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkspaceState, SectionName } from "../lib/preparation/workspace";
function stableJSON(value: unknown): string {
  return JSON.stringify(value, (_key, current) =>
    current && typeof current === "object" && !Array.isArray(current)
      ? Object.fromEntries(
          Object.entries(current).sort(([a], [b]) => a.localeCompare(b)),
        )
      : current,
  );
}
export function useWorkspaceSave(
  section: SectionName | null,
  payload: unknown,
  hydrate: (state: WorkspaceState) => void,
  onPending: (value: boolean) => void,
) {
  const [ready, setReady] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0),
    [state, setState] = useState<WorkspaceState>({});
  const latest = useRef({ section, payload });
  latest.current = { section, payload };
  const revisions = useRef<WorkspaceState>({}),
    baseline = useRef(""),
    inflight = useRef<Promise<boolean> | null>(null),
    active = useRef(true);
  const hydrateRef = useRef(hydrate);
  hydrateRef.current = hydrate;
  useEffect(() => {
    active.current = true;
    void fetch("/api/workspace", { cache: "no-store" })
      .then(async (r) => {
        const value = await r.json();
        if (!r.ok) throw Error(value.error);
        if (!active.current) return;
        revisions.current = value;
        setState(value);
        hydrateRef.current(value);
        const current = latest.current;
        baseline.current = stableJSON(
          current.section
            ? value[current.section]?.data || current.payload
            : current.payload,
        );
        setReady(true);
      })
      .catch((e) => {
        if (active.current)
          setError(e.message || "保存内容を読み込めませんでした。");
      });
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    const expiry = state.regulations?.expiresAt;
    if (section !== "regulations" || !expiry) return;
    const expire = () => {
      const next = { ...revisions.current };
      delete next.regulations;
      hydrateRef.current(next);
      setState(next);
      setReady(false);
      setError(
        "規程本文と照合結果の保存期限が切れました。再読込して新しい規程を入力してください。",
      );
      onPending(false);
    };
    const remaining = Date.parse(expiry) - Date.now();
    if (remaining <= 0) {
      expire();
      return;
    }
    const timer = setTimeout(expire, remaining);
    return () => clearTimeout(timer);
  }, [state.regulations?.expiresAt, section, onPending]);
  const signature = stableJSON(payload);
  const dirty = ready && !!section && signature !== baseline.current;
  const save = useCallback(async (): Promise<boolean> => {
    if (inflight.current) {
      await inflight.current;
      return save();
    }
    const { section, payload } = latest.current;
    if (!section || !active.current) return false;
    const sent = stableJSON(payload);
    if (sent === baseline.current) return true;
    setSaving(true);
    setError("");
    const request = (async () => {
      try {
        const r = await fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            section,
            data: payload,
            revision: revisions.current[section]?.revision || 0,
          }),
        });
        const value = await r.json();
        if (!r.ok) throw Error(value.error || "保存できませんでした。");
        revisions.current = value;
        baseline.current = sent;
        if (active.current) {
          setState(value);
          setVersion((v) => v + 1);
        }
        return true;
      } catch (e) {
        if (active.current)
          setError(e instanceof Error ? e.message : "保存できませんでした。");
        return false;
      } finally {
        inflight.current = null;
        if (active.current) setSaving(false);
      }
    })();
    inflight.current = request;
    return request;
  }, []);
  useEffect(() => {
    onPending(dirty || saving);
    return () => onPending(false);
  }, [dirty, saving, onPending]);
  useEffect(() => {
    if (!ready || !dirty || saving || error) return;
    const timer = setTimeout(() => void save(), 600);
    return () => clearTimeout(timer);
  }, [signature, ready, dirty, saving, error, version, save]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty || saving) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, saving]);
  async function apply(value: WorkspaceState) {
    revisions.current = value;
    setState(value);
    hydrateRef.current(value);
    const { section } = latest.current;
    if (section && value[section])
      baseline.current = stableJSON(value[section]!.data);
    setVersion((v) => v + 1);
  }
  async function commit(data: unknown) {
    if (!(await save())) return false;
    const section = latest.current.section;
    if (!section) return false;
    setSaving(true);
    setError("");
    try {
      const r = await fetch("/api/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section,
          data,
          revision: revisions.current[section]?.revision || 0,
        }),
      });
      const value = await r.json();
      if (!r.ok) throw Error(value.error || "保存できませんでした。");
      await apply(value);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存できませんでした。");
      return false;
    } finally {
      setSaving(false);
    }
  }
  async function clear() {
    if (!section || saving || !ready) return;
    setSaving(true);
    setError("");
    try {
      const r = await fetch("/api/workspace", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section,
          revision: revisions.current[section]?.revision || 0,
        }),
      });
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "削除できませんでした。");
    } finally {
      setSaving(false);
    }
  }
  return {
    ready,
    saving,
    error,
    dirty,
    state,
    save,
    apply,
    clear,
    commit,
    revision: () =>
      latest.current.section
        ? revisions.current[latest.current.section]?.revision || 0
        : 0,
  };
}
