import React, { useEffect, useState } from "react";
import { api } from "../services/api";
import { Database, TrendingUp, Target, History } from "lucide-react";

const FUNNEL_COLORS = {
  Applied: "var(--info)",
  Interviewing: "var(--warning)",
  Offered: "var(--success)",
  Rejected: "var(--danger)"
};

const ACTIVITY_ICONS = {
  application: "💼", resume: "📄", skill: "✅", interview: "🎧", bookmark: "🔖",
  roadmap: "🧭", goal: "🎯", login: "🔐", account: "👤"
};

const parseDbDate = (s) => new Date(String(s).replace(" ", "T") + (String(s).includes("Z") ? "" : "Z"));

function timeAgo(s) {
  const diff = Math.max(0, Date.now() - parseDbDate(s).getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

/** Small dependency-free SVG line chart (values 0-100). */
function Sparkline({ values, color = "var(--primary)", height = 70 }) {
  if (!values.length) return null;
  const w = 260;
  const pad = 8;
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? w / 2 : pad + (i * (w - pad * 2)) / (values.length - 1);
    const y = height - pad - (Math.max(0, Math.min(100, v)) / 100) * (height - pad * 2);
    return [x, y];
  });
  const line = pts.map((p) => p.join(",")).join(" ");
  const area = `${pad},${height - pad} ${line} ${pts[pts.length - 1][0]},${height - pad}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} role="img" aria-label="Trend chart">
      <polygon points={area} fill={color} opacity="0.12" />
      <polyline points={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.5" fill={color} />
      ))}
    </svg>
  );
}

/**
 * Insights Panel (Dashboard)
 * Syllabus Concept: useEffect + fetch, conditional rendering, array methods, inline SVG
 * All numbers are produced by SQL aggregate queries (GROUP BY / COUNT / AVG) on the server.
 */
export default function InsightsPanel({ refreshKey }) {
  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get("/analytics"), api.get("/activity?limit=8")])
      .then(([a, act]) => {
        if (cancelled) return;
        setStats(a);
        setActivity(act.items);
        setError("");
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [refreshKey]);

  if (error) {
    return (
      <div className="card" style={{ marginTop: "22px", color: "var(--text-muted)" }}>
        <b><Database size={14} /> Live insights unavailable</b>
        <p style={{ margin: "6px 0 0", fontSize: "13px" }}>{error}</p>
      </div>
    );
  }
  if (!stats) return null;

  const funnelMax = Math.max(1, ...Object.values(stats.funnel));
  const skillValues = stats.skillTrend.map((s) => s.percentage);
  const resumeValues = stats.resumeTrend.map((r) => r.score);

  return (
    <section style={{ marginTop: "26px" }} aria-label="Database-powered insights">
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
        <Database size={18} color="var(--primary)" />
        <h2 style={{ margin: 0, fontSize: "18px" }}>Live Insights</h2>
        <span className="chip" style={{ fontSize: "11px" }}>powered by SQL aggregates</span>
      </div>

      <div className="grid two" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px" }}>
        {/* Application funnel */}
        <div className="card">
          <h3 style={{ margin: "0 0 4px", fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}>
            <Target size={16} /> Application Funnel
          </h3>
          <p style={{ margin: "0 0 14px", fontSize: "12.5px", color: "var(--text-muted)" }}>
            {stats.totalApps === 0
              ? "No applications yet — apply to a job to see your funnel."
              : `${stats.responseRate}% of your applications reached interview or offer stage.`}
          </p>
          {Object.entries(stats.funnel).map(([status, count]) => (
            <div key={status} style={{ marginBottom: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px", fontWeight: 600, marginBottom: "4px" }}>
                <span>{status}</span>
                <span>{count}</span>
              </div>
              <div style={{ height: "8px", borderRadius: "99px", background: "var(--bg-chip)", overflow: "hidden" }}>
                <div style={{ width: `${(count / funnelMax) * 100}%`, height: "100%", background: FUNNEL_COLORS[status], transition: "width .5s ease" }} />
              </div>
            </div>
          ))}
        </div>

        {/* Skill progress */}
        <div className="card">
          <h3 style={{ margin: "0 0 4px", fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}>
            <TrendingUp size={16} /> Learning Progress
          </h3>
          {skillValues.length ? (
            <>
              <p style={{ margin: "0 0 6px", fontSize: "12.5px", color: "var(--text-muted)" }}>
                Last {skillValues.length} skill test scores
                {stats.interview.sessions > 0 && ` • ${stats.interview.sessions} interview drills (avg ${stats.interview.avg}%)`}
              </p>
              <Sparkline values={skillValues} color="var(--success)" />
              <div style={{ marginTop: "10px" }}>
                {stats.skillByTopic.slice(0, 4).map((t) => (
                  <div key={t.topic} style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px", padding: "3px 0" }}>
                    <span>{t.topic} <small style={{ color: "var(--text-muted)" }}>({t.attempts}×)</small></span>
                    <b>Best {t.best}%</b>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p style={{ margin: "6px 0 0", fontSize: "13px", color: "var(--text-muted)" }}>
              Take a Skill Assessment or an Interview drill — your scores are stored in the database and charted here.
            </p>
          )}
        </div>

        {/* Resume trend */}
        <div className="card">
          <h3 style={{ margin: "0 0 4px", fontSize: "15px" }}>📄 Resume Score Trend</h3>
          {resumeValues.length ? (
            <>
              <p style={{ margin: "0 0 6px", fontSize: "12.5px", color: "var(--text-muted)" }}>
                {resumeValues.length} analysis version{resumeValues.length > 1 ? "s" : ""} • latest {resumeValues[resumeValues.length - 1]}/100
                {resumeValues.length > 1 && (() => {
                  const delta = resumeValues[resumeValues.length - 1] - resumeValues[0];
                  return ` (${delta >= 0 ? "+" : ""}${delta} since first)`;
                })()}
              </p>
              <Sparkline values={resumeValues} />
            </>
          ) : (
            <p style={{ margin: "6px 0 0", fontSize: "13px", color: "var(--text-muted)" }}>
              Analyze your resume to start tracking improvements over time.
            </p>
          )}
          <p style={{ margin: "10px 0 0", fontSize: "12.5px", color: "var(--text-muted)" }}>
            Roadmap: <b>{stats.roadmap.done}/{stats.roadmap.total || 0}</b> milestones • Saved jobs: <b>{stats.savedJobs}</b>
          </p>
        </div>

        {/* Activity timeline */}
        <div className="card">
          <h3 style={{ margin: "0 0 12px", fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}>
            <History size={16} /> Activity Timeline
          </h3>
          {activity.length === 0 ? (
            <p style={{ margin: 0, fontSize: "13px", color: "var(--text-muted)" }}>Your actions will be logged here.</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
              {activity.map((a) => (
                <li key={a.id} style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <span aria-hidden="true" style={{ fontSize: "16px", lineHeight: "20px" }}>{ACTIVITY_ICONS[a.type] || "•"}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "13px", fontWeight: 600, overflowWrap: "anywhere" }}>{a.title}</div>
                    <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                      {a.detail ? `${a.detail} • ` : ""}{timeAgo(a.createdAt)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
