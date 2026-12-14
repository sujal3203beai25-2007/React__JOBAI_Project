import React, { useEffect, useState, useCallback } from "react";
import { api } from "../services/api";
import { useToast } from "../context/ToastContext";
import { Database, Table2, Play, Key, Link2, RefreshCw } from "lucide-react";

const EXAMPLE_QUERIES = [
  { label: "Applications by status", sql: "SELECT status, COUNT(*) AS total\nFROM applications\nGROUP BY status\nORDER BY total DESC" },
  { label: "My applications + job catalog (JOIN)", sql: "SELECT a.company, a.role, a.status, j.salary, j.`match`\nFROM applications a\nJOIN jobs j ON j.company = a.company\nORDER BY j.`match` DESC" },
  { label: "Bookmarked jobs (many-to-many)", sql: "SELECT j.title, j.company, j.loc, s.saved_at\nFROM saved_jobs s\nJOIN jobs j ON j.id = s.job_id\nORDER BY s.saved_at DESC" },
  { label: "Best score per skill test", sql: "SELECT topic_name, COUNT(*) AS attempts, MAX(percentage) AS best, ROUND(AVG(percentage), 1) AS average\nFROM skill_attempts\nGROUP BY topic_name" },
  { label: "Top-paying open roles", sql: "SELECT title, company, salary, `match`\nFROM jobs\nWHERE `match` >= 85\nORDER BY `match` DESC\nLIMIT 5" }
];

const fmtBytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1024).toFixed(0)} KB`);

function ResultTable({ columns, rows, empty = "No rows." }) {
  if (!rows.length) return <p style={{ color: "var(--text-muted)", fontSize: "13px", margin: "10px 0 0" }}>{empty}</p>;
  return (
    <div style={{ overflowX: "auto", maxHeight: "340px", overflowY: "auto" }}>
      <table className="dbx-table">
        <thead>
          <tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c}>{r[c] === null || r[c] === undefined ? <i style={{ opacity: 0.5 }}>NULL</i> : String(r[c])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Database Explorer
 * A live window into the MySQL database that powers JobAI: schema, relationships,
 * row browser and a safe read-only SQL playground (SELECT only, scoped to YOUR rows).
 * Excellent for demonstrating DBMS concepts during viva / presentation.
 */
export default function DatabaseExplorer() {
  const { showToast } = useToast();
  const [overview, setOverview] = useState(null);
  const [selected, setSelected] = useState("applications");
  const [tableData, setTableData] = useState(null);
  const [sql, setSql] = useState(EXAMPLE_QUERIES[0].sql);
  const [result, setResult] = useState(null);
  const [sqlError, setSqlError] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await api.get("/db/overview"));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  useEffect(() => {
    let cancelled = false;
    api.get(`/db/table/${selected}?limit=25`)
      .then((d) => !cancelled && setTableData(d))
      .catch((e) => !cancelled && setTableData({ columns: [], rows: [], error: e.message }));
    return () => { cancelled = true; };
  }, [selected]);

  const runQuery = async () => {
    setRunning(true);
    setSqlError("");
    try {
      setResult(await api.post("/db/query", { sql }));
    } catch (e) {
      setResult(null);
      setSqlError(e.message);
      if (e.network) showToast(e.message, "error");
    } finally {
      setRunning(false);
    }
  };

  if (error) {
    return (
      <div className="card">
        <h2><Database size={18} /> Database unavailable</h2>
        <p style={{ color: "var(--text-muted)" }}>{error}</p>
        <button type="button" className="btn primary" onClick={loadOverview}>Retry</button>
      </div>
    );
  }
  if (!overview) return <div className="card">Loading database information…</div>;

  const current = overview.tables.find((t) => t.name === selected);
  const totalRows = overview.tables.reduce((a, t) => a + t.rows, 0);

  return (
    <div className="database-page">
      <div className="page-head">
        <div>
          <h1>Database Explorer</h1>
          <p>Inspect the live MySQL database behind JobAI — schema, relationships, rows and a read-only SQL playground.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn outline" onClick={loadOverview}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      {/* Summary tiles */}
      <div className="grid four" style={{ marginBottom: "22px" }}>
        {[
          ["Engine", `MySQL ${overview.version}`],
          ["Database size", fmtBytes(overview.sizeBytes)],
          ["Tables", overview.tables.length],
          ["Total rows", totalRows]
        ].map(([label, value]) => (
          <div className="stat" key={label}>
            <small>{label}</small>
            <strong style={{ fontSize: "22px" }}>{value}</strong>
          </div>
        ))}
      </div>

      <div className="dbx-layout">
        {/* Table list */}
        <div className="card dbx-sidebar">
          <h3 style={{ margin: "0 0 10px", fontSize: "14px", display: "flex", gap: "6px", alignItems: "center" }}><Table2 size={15} /> Tables</h3>
          {overview.tables.map((t) => (
            <button
              key={t.name}
              type="button"
              className={`dbx-table-btn ${selected === t.name ? "active" : ""}`}
              onClick={() => setSelected(t.name)}
            >
              <span>{t.name}</span>
              <small>{t.scoped ? `${t.myRows} yours / ${t.rows}` : t.rows}</small>
            </button>
          ))}
        </div>

        {/* Schema + rows */}
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "18px" }}>
          {current && (
            <div className="card">
              <h3 style={{ margin: "0 0 4px" }}>{current.name}</h3>
              <p style={{ margin: "0 0 12px", fontSize: "12.5px", color: "var(--text-muted)" }}>
                {current.columns.length} columns • {current.rows} rows total
                {current.scoped && " • you can only see your own rows"}
              </p>
              <div className="chips" style={{ marginBottom: "10px" }}>
                {current.columns.map((c) => (
                  <span key={c.name} className="chip" style={{ fontFamily: "monospace", fontSize: "12px" }}>
                    {c.pk && <Key size={11} style={{ marginRight: 4, verticalAlign: "-1px" }} />}
                    {c.name} <span style={{ opacity: 0.6 }}>{c.type}{c.notNull ? " NOT NULL" : ""}</span>
                  </span>
                ))}
              </div>
              {current.foreignKeys.length > 0 && (
                <div style={{ fontSize: "12.5px", color: "var(--text-muted)", marginBottom: "10px" }}>
                  {current.foreignKeys.map((f, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <Link2 size={12} /> <code>{f.from}</code> → <code>{f.table}.{f.to}</code> <small>(ON DELETE {f.onDelete})</small>
                    </div>
                  ))}
                </div>
              )}
              {tableData?.error
                ? <p style={{ color: "var(--danger)" }}>{tableData.error}</p>
                : <ResultTable columns={tableData?.columns || []} rows={tableData?.rows || []} empty="This table has no rows for your account yet." />}
            </div>
          )}

          {/* SQL playground */}
          <div className="card">
            <h3 style={{ margin: "0 0 4px", display: "flex", gap: "6px", alignItems: "center" }}><Play size={15} /> SQL Playground</h3>
            <p style={{ margin: "0 0 10px", fontSize: "12.5px", color: "var(--text-muted)" }}>
              Practise <code>SELECT</code>, <code>JOIN</code>, <code>GROUP BY</code> on your own data. Read-only — nothing can be modified.
            </p>
            <div className="chips" style={{ marginBottom: "10px" }}>
              {EXAMPLE_QUERIES.map((q) => (
                <button key={q.label} type="button" className="chip" style={{ cursor: "pointer", border: "none" }} onClick={() => setSql(q.sql)}>
                  {q.label}
                </button>
              ))}
            </div>
            <textarea
              className="dbx-editor"
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") runQuery(); }}
              spellCheck={false}
              rows={6}
              aria-label="SQL query"
            />
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginTop: "10px" }}>
              <button type="button" className="btn primary" onClick={runQuery} disabled={running}>
                <Play size={14} /> {running ? "Running…" : "Run query"}
              </button>
              <small style={{ color: "var(--text-muted)" }}>Ctrl + Enter</small>
              {result && <small style={{ color: "var(--success)" }}>{result.rowCount} row(s) in {result.ms} ms</small>}
            </div>
            {sqlError && <p style={{ color: "var(--danger)", fontSize: "13px", margin: "10px 0 0" }}>{sqlError}</p>}
            {result && <ResultTable columns={result.columns} rows={result.rows} empty="Query ran successfully but returned no rows." />}
          </div>
        </div>
      </div>
    </div>
  );
}
