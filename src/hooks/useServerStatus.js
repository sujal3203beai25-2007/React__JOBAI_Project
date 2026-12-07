import { useState, useEffect } from "react";

/**
 * Custom Hook: useServerStatus
 * Syllabus Concept: Custom Hooks, useEffect cleanup, setInterval, fetch
 * Polls /api/health so the UI can show whether the SQLite-backed API is reachable.
 */
export function useServerStatus(intervalMs = 15000) {
  const [status, setStatus] = useState({ online: null, engine: "", tables: 0, rows: 0 });

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) throw new Error("bad status");
        const data = await res.json();
        if (cancelled) return;
        const counts = Object.values(data.tables || {});
        setStatus({
          online: true,
          engine: data.engine,
          tables: counts.length,
          rows: counts.reduce((a, b) => a + b, 0)
        });
      } catch {
        if (!cancelled) setStatus({ online: false, engine: "", tables: 0, rows: 0 });
      }
    };
    check();
    const id = setInterval(check, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [intervalMs]);

  return status;
}
