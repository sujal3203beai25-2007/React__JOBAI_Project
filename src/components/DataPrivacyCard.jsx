import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Download, Trash2, ShieldAlert } from "lucide-react";

/**
 * Data & Privacy controls (Settings)
 * - Export: downloads everything stored about the user as a JSON file (GET /api/export)
 * - Reset: wipes personal data but keeps the account (DELETE /api/account/data)
 * - Delete: removes the account; ON DELETE CASCADE cleans every child table
 */
export default function DataPrivacyCard() {
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // "reset" | "delete" | null

  const handleExport = async () => {
    setBusy(true);
    try {
      const data = await api.get("/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jobai-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Your data was exported.", "success");
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmed = async () => {
    setBusy(true);
    try {
      if (confirm === "reset") {
        await api.del("/account/data");
        showToast("All your saved data was reset. Reloading…", "info");
        setTimeout(() => window.location.reload(), 900);
      } else {
        await api.del("/account");
        logout();
        showToast("Account deleted.", "info");
        navigate("/signup", { replace: true });
      }
    } catch (e) {
      showToast(e.message, "error");
      setBusy(false);
    }
    setConfirm(null);
  };

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 4px", display: "flex", alignItems: "center", gap: "8px" }}>
        <ShieldAlert size={18} /> Data & Privacy
      </h3>
      <p style={{ margin: "0 0 14px", fontSize: "12.5px", color: "var(--text-muted)" }}>
        Your data lives in the SQLite database on this machine. You stay in control of it.
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
        <button type="button" className="btn outline" disabled={busy} onClick={handleExport}>
          <Download size={14} /> Download my data (JSON)
        </button>
        <button type="button" className="btn outline" disabled={busy} onClick={() => setConfirm("reset")}>
          Reset my data
        </button>
        <button type="button" className="btn danger-outline" disabled={busy} onClick={() => setConfirm("delete")}>
          <Trash2 size={14} /> Delete account
        </button>
      </div>

      {confirm && (
        <div role="alertdialog" aria-live="assertive" style={{ marginTop: "14px", padding: "12px 14px", borderRadius: "10px", background: "var(--danger-bg)", border: "1px solid var(--danger-border)", color: "var(--danger)", fontSize: "13px" }}>
          <b>{confirm === "reset" ? "Erase all applications, resumes, scores and progress?" : "Permanently delete your account and everything in it?"}</b>
          <div style={{ marginTop: "10px", display: "flex", gap: "8px" }}>
            <button type="button" className="btn danger-outline" disabled={busy} onClick={handleConfirmed}>Yes, continue</button>
            <button type="button" className="btn outline" onClick={() => setConfirm(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
