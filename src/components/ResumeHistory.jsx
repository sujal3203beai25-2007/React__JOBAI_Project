import React from "react";
import { useResume } from "../context/ResumeContext";
import { History, RotateCcw, Trash2 } from "lucide-react";

const parseDbDate = (s) => new Date(String(s).replace(" ", "T") + "Z");

/**
 * Resume Version History
 * Every analysis is a row in the `resume_analyses` table, so users can compare versions
 * and restore any earlier one.
 */
export default function ResumeHistory() {
  const { history, restoreAnalysis, deleteHistoryItem } = useResume();
  if (!history.length) return null;

  return (
    <div className="card" style={{ marginTop: "22px" }}>
      <h3 style={{ margin: "0 0 4px", display: "flex", alignItems: "center", gap: "8px" }}>
        <History size={17} /> Analysis History
      </h3>
      <p style={{ margin: "0 0 14px", fontSize: "13px", color: "var(--text-muted)" }}>
        Every resume you analyze is saved in the database. Restore an earlier version or delete it.
      </p>
      <div style={{ overflowX: "auto" }}>
        <table className="dbx-table">
          <thead>
            <tr>
              <th>File</th><th>Resume Score</th><th>ATS</th><th>Skills</th><th>Analyzed</th><th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>
                  {h.fileName} {h.isCurrent && <span className="chip" style={{ marginLeft: 6, background: "var(--success-bg)", color: "var(--success)", fontWeight: 700 }}>Current</span>}
                </td>
                <td><b>{h.resumeScore}</b>/100</td>
                <td>{h.ats}%</td>
                <td>{h.skills}</td>
                <td>{parseDbDate(h.createdAt).toLocaleString()}</td>
                <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                  {!h.isCurrent && (
                    <button type="button" className="btn outline" style={{ padding: "4px 10px", fontSize: "12px", marginRight: 6 }} onClick={() => restoreAnalysis(h.id)}>
                      <RotateCcw size={12} /> Restore
                    </button>
                  )}
                  <button type="button" className="btn danger-outline" style={{ padding: "4px 10px", fontSize: "12px" }} onClick={() => deleteHistoryItem(h.id)} aria-label={`Delete analysis of ${h.fileName}`}>
                    <Trash2 size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
