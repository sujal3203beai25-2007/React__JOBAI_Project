/**
 * JobAI API Server (Node HTTP + MySQL 8)
 * Run:  npm run server      (listens on http://localhost:3001)
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import {
  db, DB_NAME, transaction, hashPassword, verifyPassword, logActivity,
  ensureDemoUser, listTables
} from "./db.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const DIST = join(__dirname, "..", "dist");
const SESSION_DAYS = 14;
const MAX_BODY = 6 * 1024 * 1024;
const STATUSES = ["Applied", "Interviewing", "Offered", "Rejected"];

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const parseJSON = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, goal: u.goal, isDemo: !!u.is_demo, createdAt: u.created_at });

function createSession(userId) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString().slice(0, 19).replace("T", " ");
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, userId, expires);
  return token;
}

function authenticate(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Not authenticated.");
  const row = db.prepare(
    `SELECT u.* , s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`
  ).get(token);
  const expiresAt = row ? new Date(`${String(row.expires_at).replace(" ", "T")}Z`) : null;
  if (!row || !expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt < new Date()) throw new HttpError(401, "Session expired. Please log in again.");
  return { user: row, token };
}

// ---------------------------------------------------------------------------
// Mapping helpers (DB row -> API shape expected by the React app)
// ---------------------------------------------------------------------------
const jobOut = (r) => ({
  id: r.id, title: r.title, company: r.company, loc: r.loc, type: r.type, level: r.level,
  salary: r.salary, match: r.match, tags: parseJSON(r.tags, []), description: r.description,
  requirements: parseJSON(r.requirements, [])
});
const appOut = (r) => ({
  id: r.id, company: r.company, role: r.role, loc: r.loc, status: r.status,
  date: r.applied_on, notes: r.notes || "", updatedAt: r.updated_at
});
const attemptOut = (r) => ({
  id: r.id, topicId: r.topic_id, topicName: r.topic_name, score: r.score, total: r.total,
  percentage: r.percentage, date: new Date(r.created_at + "Z").toLocaleDateString(), createdAt: r.created_at
});

const requireString = (v, field, max = 300) => {
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, `${field} is required.`);
  if (v.length > max) throw new HttpError(400, `${field} is too long.`);
  return v.trim();
};

// ---------------------------------------------------------------------------
// Route table
// ---------------------------------------------------------------------------
const routes = [];
const route = (method, path, handler, { auth = true } = {}) => {
  const keys = [];
  const regex = new RegExp("^" + path.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
  routes.push({ method, regex, keys, handler, auth });
};

// ---- Health ---------------------------------------------------------------
route("GET", "/api/health", () => {
  const counts = {};
  for (const t of listTables()) counts[t] = db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n;
  return { status: "ok", engine: "MySQL 8 (mysql2)", database: DB_NAME, tables: counts, time: new Date().toISOString() };
}, { auth: false });

// ---- Auth -----------------------------------------------------------------
route("POST", "/api/auth/signup", ({ body }) => {
  const name = requireString(body.name, "Name", 80);
  const email = requireString(body.email, "Email", 120).toLowerCase();
  const password = String(body.password || "");
  const goal = (body.goal && String(body.goal).slice(0, 80)) || "Full Stack Developer";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Please enter a valid email address.");
  if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters.");
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    throw new HttpError(409, "An account with this email already exists. Please log in.");
  }
  const uid = transaction(() => {
    const res = db.prepare("INSERT INTO users (name, email, password_hash, goal) VALUES (?, ?, ?, ?)")
      .run(name, email, hashPassword(password), goal);
    const id = Number(res.lastInsertRowid);
    logActivity(id, "account", "Account created", `Welcome to JobAI, ${name}!`);
    return id;
  });
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
  return { status: 201, data: { token: createSession(uid), user: publicUser(user) } };
}, { auth: false });

route("POST", "/api/auth/login", ({ body }) => {
  const email = String(body.email || "").toLowerCase().trim();
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !verifyPassword(String(body.password || ""), user.password_hash)) {
    throw new HttpError(401, "Incorrect email or password.");
  }
  logActivity(user.id, "login", "Signed in");
  return { token: createSession(user.id), user: publicUser(user) };
}, { auth: false });

route("POST", "/api/auth/demo", () => {
  const user = ensureDemoUser();
  logActivity(user.id, "login", "Signed in via instant demo");
  return { token: createSession(user.id), user: publicUser(user) };
}, { auth: false });

route("GET", "/api/auth/me", ({ user }) => ({ user: publicUser(user) }));

route("POST", "/api/auth/logout", ({ token }) => {
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  return { ok: true };
});

// ---- Profile & settings ---------------------------------------------------
route("PATCH", "/api/profile", ({ user, body }) => {
  const name = body.name !== undefined ? requireString(body.name, "Name", 80) : user.name;
  const email = body.email !== undefined ? requireString(body.email, "Email", 120).toLowerCase() : user.email;
  const goal = body.goal !== undefined ? requireString(body.goal, "Career goal", 80) : user.goal;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Please enter a valid email address.");
  const clash = db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(email, user.id);
  if (clash) throw new HttpError(409, "That email is already used by another account.");
  db.prepare("UPDATE users SET name = ?, email = ?, goal = ? WHERE id = ?").run(name, email, goal, user.id);
  if (goal !== user.goal) logActivity(user.id, "goal", "Career goal updated", goal);
  return { user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(user.id)) };
});

route("GET", "/api/settings", ({ user }) => {
  const row = db.prepare("SELECT data FROM user_settings WHERE user_id = ?").get(user.id);
  return { settings: row ? parseJSON(row.data, {}) : {} };
});

route("PUT", "/api/settings", ({ user, body }) => {
  const settings = body.settings && typeof body.settings === "object" ? body.settings : {};
  db.prepare(
    `INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
  ).run(user.id, JSON.stringify(settings));
  return { settings };
});

// ---- Jobs -----------------------------------------------------------------
route("GET", "/api/jobs", ({ query }) => {
  const q = (query.get("query") || "").toLowerCase().trim();
  const loc = query.get("location");
  const page = Math.max(1, Number(query.get("page")) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(query.get("pageSize")) || 100));
  const where = [];
  const params = [];
  if (q) {
    where.push("(lower(title) LIKE ? OR lower(company) LIKE ? OR lower(tags) LIKE ?)");
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (loc && loc !== "All Locations") { where.push("loc = ?"); params.push(loc); }
  const clause = where.length ? "WHERE " + where.join(" AND ") : "";
  const total = db.prepare(`SELECT COUNT(*) AS n FROM jobs ${clause}`).get(...params).n;
  const rows = db.prepare(`SELECT * FROM jobs ${clause} ORDER BY id LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize);
  return {
    items: rows.map(jobOut),
    pagination: { currentPage: page, pageSize, totalItems: total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
  };
});

route("GET", "/api/jobs/:id", ({ params }) => {
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(Number(params.id));
  if (!row) throw new HttpError(404, `Job with ID ${params.id} was not found.`);
  return jobOut(row);
});

// ---- Saved jobs (many-to-many users <-> jobs) -----------------------------
route("GET", "/api/saved-jobs", ({ user }) => ({
  jobIds: db.prepare("SELECT job_id FROM saved_jobs WHERE user_id = ? ORDER BY saved_at").all(user.id).map((r) => r.job_id)
}));

route("PUT", "/api/saved-jobs/:jobId", ({ user, params }) => {
  const jobId = Number(params.jobId);
  const job = db.prepare("SELECT title, company FROM jobs WHERE id = ?").get(jobId);
  if (!job) throw new HttpError(404, "Job not found.");
  db.prepare("INSERT OR IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)").run(user.id, jobId);
  logActivity(user.id, "bookmark", `Bookmarked ${job.title}`, job.company);
  return { saved: true };
});

route("DELETE", "/api/saved-jobs/:jobId", ({ user, params }) => {
  db.prepare("DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?").run(user.id, Number(params.jobId));
  return { saved: false };
});

// ---- Applications (full CRUD) ---------------------------------------------
route("GET", "/api/applications", ({ user }) => ({
  items: db.prepare("SELECT * FROM applications WHERE user_id = ? ORDER BY created_at DESC, id DESC").all(user.id).map(appOut)
}));

route("POST", "/api/applications", ({ user, body }) => {
  const id = body.id ? requireString(String(body.id), "id", 60) : `app-${Date.now()}`;
  const status = STATUSES.includes(body.status) ? body.status : "Applied";
  db.prepare(
    `INSERT INTO applications (id, user_id, company, role, loc, status, applied_on, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, id) DO NOTHING`
  ).run(
    id, user.id, requireString(body.company, "Company", 120), requireString(body.role, "Role", 120),
    String(body.loc || "Remote").slice(0, 80), status, String(body.date || "").slice(0, 40), String(body.notes || "").slice(0, 2000)
  );
  logActivity(user.id, "application", `Applied for ${body.role} at ${body.company}`, status);
  return { status: 201, data: appOut(db.prepare("SELECT * FROM applications WHERE user_id = ? AND id = ?").get(user.id, id)) };
});

route("PATCH", "/api/applications/:id", ({ user, params, body }) => {
  const existing = db.prepare("SELECT * FROM applications WHERE user_id = ? AND id = ?").get(user.id, params.id);
  if (!existing) throw new HttpError(404, "Application not found.");
  const status = body.status !== undefined ? body.status : existing.status;
  if (!STATUSES.includes(status)) throw new HttpError(400, "Invalid status.");
  db.prepare(
    `UPDATE applications SET company=?, role=?, loc=?, status=?, applied_on=?, notes=?, updated_at=datetime('now')
     WHERE user_id=? AND id=?`
  ).run(
    body.company ?? existing.company, body.role ?? existing.role, body.loc ?? existing.loc, status,
    body.date ?? existing.applied_on, body.notes ?? existing.notes, user.id, params.id
  );
  if (status !== existing.status) {
    logActivity(user.id, "application", `${existing.role} at ${existing.company} moved to ${status}`, `Previously ${existing.status}`);
  }
  return appOut(db.prepare("SELECT * FROM applications WHERE user_id = ? AND id = ?").get(user.id, params.id));
});

route("DELETE", "/api/applications/:id", ({ user, params }) => {
  const row = db.prepare("SELECT company, role FROM applications WHERE user_id = ? AND id = ?").get(user.id, params.id);
  db.prepare("DELETE FROM applications WHERE user_id = ? AND id = ?").run(user.id, params.id);
  if (row) logActivity(user.id, "application", `Removed application for ${row.role}`, row.company);
  return { deleted: true };
});

// ---- Resume analyses (history) --------------------------------------------
route("GET", "/api/resume/analysis", ({ user }) => {
  const row = db.prepare("SELECT * FROM resume_analyses WHERE user_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1").get(user.id);
  return { analysis: row ? { ...parseJSON(row.data, {}), dbId: row.id } : null };
});

route("POST", "/api/resume/analysis", ({ user, body }) => {
  const a = body.analysis;
  if (!a || typeof a !== "object") throw new HttpError(400, "analysis is required.");
  const id = transaction(() => {
    db.prepare("UPDATE resume_analyses SET is_current = 0 WHERE user_id = ?").run(user.id);
    const res = db.prepare(
      `INSERT INTO resume_analyses (user_id, file_name, resume_score, ats_score, skills_found, is_current, data)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(user.id, String(a.fileName || "resume").slice(0, 200), Number(a.resumeScore) || 0, Number(a.ats) || 0,
      Array.isArray(a.detected) ? a.detected.length : 0, JSON.stringify(a));
    logActivity(user.id, "resume", `Resume analyzed: ${a.fileName || "resume"}`, `Score ${a.resumeScore}/100 • ATS ${a.ats}%`);
    return Number(res.lastInsertRowid);
  });
  return { status: 201, data: { dbId: id } };
});

route("DELETE", "/api/resume/analysis", ({ user }) => {
  db.prepare("UPDATE resume_analyses SET is_current = 0 WHERE user_id = ?").run(user.id);
  return { reset: true };
});

route("GET", "/api/resume/history", ({ user }) => ({
  items: db.prepare(
    `SELECT id, file_name, resume_score, ats_score, skills_found, is_current, created_at
     FROM resume_analyses WHERE user_id = ? ORDER BY id DESC LIMIT 50`
  ).all(user.id).map((r) => ({
    id: r.id, fileName: r.file_name, resumeScore: r.resume_score, ats: r.ats_score,
    skills: r.skills_found, isCurrent: !!r.is_current, createdAt: r.created_at
  }))
}));

route("POST", "/api/resume/history/:id/restore", ({ user, params }) => {
  const row = db.prepare("SELECT * FROM resume_analyses WHERE id = ? AND user_id = ?").get(Number(params.id), user.id);
  if (!row) throw new HttpError(404, "Analysis not found.");
  transaction(() => {
    db.prepare("UPDATE resume_analyses SET is_current = 0 WHERE user_id = ?").run(user.id);
    db.prepare("UPDATE resume_analyses SET is_current = 1 WHERE id = ?").run(row.id);
  });
  return { analysis: { ...parseJSON(row.data, {}), dbId: row.id } };
});

route("DELETE", "/api/resume/history/:id", ({ user, params }) => {
  db.prepare("DELETE FROM resume_analyses WHERE id = ? AND user_id = ?").run(Number(params.id), user.id);
  return { deleted: true };
});

// ---- Resume builder -------------------------------------------------------
route("GET", "/api/resume/builder", ({ user }) => {
  const row = db.prepare("SELECT data FROM resume_builder WHERE user_id = ?").get(user.id);
  return { builder: row ? parseJSON(row.data, null) : null };
});

route("PUT", "/api/resume/builder", ({ user, body }) => {
  if (!body.builder || typeof body.builder !== "object") throw new HttpError(400, "builder is required.");
  db.prepare(
    `INSERT INTO resume_builder (user_id, data, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
  ).run(user.id, JSON.stringify(body.builder));
  return { saved: true };
});

// ---- Skill assessment attempts --------------------------------------------
route("GET", "/api/skill-attempts", ({ user }) => ({
  items: db.prepare("SELECT * FROM skill_attempts WHERE user_id = ? ORDER BY created_at, id").all(user.id).map(attemptOut)
}));

route("POST", "/api/skill-attempts", ({ user, body }) => {
  const total = Number(body.total), score = Number(body.score);
  if (!total || score < 0 || score > total) throw new HttpError(400, "Invalid score.");
  const id = body.id ? String(body.id) : `attempt-${Date.now()}`;
  const pct = Math.round((score / total) * 100);
  db.prepare(
    `INSERT INTO skill_attempts (id, user_id, topic_id, topic_name, score, total, percentage)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO NOTHING`
  ).run(id, user.id, String(body.topicId || ""), requireString(body.topicName, "topicName", 100), score, total, pct);
  logActivity(user.id, "skill", `Completed ${body.topicName} assessment`, `${pct}% (${score}/${total})`);
  return { status: 201, data: { id, percentage: pct } };
});

// ---- Interview sessions ---------------------------------------------------
route("GET", "/api/interview-sessions", ({ user }) => ({
  items: db.prepare("SELECT * FROM interview_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 100").all(user.id).map((r) => ({
    id: r.id, mode: r.mode, track: r.track, score: r.score, total: r.total, percentage: r.percentage, grade: r.grade, createdAt: r.created_at
  }))
}));

route("POST", "/api/interview-sessions", ({ user, body }) => {
  const mode = body.mode === "open" ? "open" : "mcq";
  const track = requireString(body.track, "track", 100);
  const score = body.score != null ? Number(body.score) : null;
  const total = body.total != null ? Number(body.total) : null;
  const pct = total ? Math.round((score / total) * 100) : body.percentage != null ? Number(body.percentage) : null;
  const res = db.prepare(
    "INSERT INTO interview_sessions (user_id, mode, track, score, total, percentage, grade) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(user.id, mode, track, score, total, pct, body.grade ? String(body.grade).slice(0, 40) : null);
  logActivity(user.id, "interview", mode === "mcq" ? `${track} interview drill` : `Open-ended answer: ${track}`,
    mode === "mcq" ? `${pct}% (${score}/${total})` : String(body.grade || ""));
  return { status: 201, data: { id: Number(res.lastInsertRowid) } };
});

// ---- Roadmap --------------------------------------------------------------
route("GET", "/api/roadmap", ({ user }) => {
  const row = db.prepare("SELECT stages FROM roadmap_progress WHERE user_id = ?").get(user.id);
  return { stages: row ? parseJSON(row.stages, null) : null };
});

route("PUT", "/api/roadmap", ({ user, body }) => {
  if (!Array.isArray(body.stages)) throw new HttpError(400, "stages must be an array.");
  db.prepare(
    `INSERT INTO roadmap_progress (user_id, stages, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET stages = excluded.stages, updated_at = excluded.updated_at`
  ).run(user.id, JSON.stringify(body.stages));
  const done = body.stages.filter((s) => s.status === "done").length;
  if (body.logMessage) logActivity(user.id, "roadmap", String(body.logMessage).slice(0, 160), `${done}/${body.stages.length} milestones complete`);
  return { saved: true };
});

// ---- Activity feed & analytics -------------------------------------------
route("GET", "/api/activity", ({ user, query }) => {
  const limit = Math.min(100, Number(query.get("limit")) || 15);
  return {
    items: db.prepare("SELECT id, type, title, detail, created_at FROM activity_log WHERE user_id = ? ORDER BY id DESC LIMIT ?")
      .all(user.id, limit).map((r) => ({ id: r.id, type: r.type, title: r.title, detail: r.detail, createdAt: r.created_at }))
  };
});

route("GET", "/api/analytics", ({ user }) => {
  const uid = user.id;
  const funnel = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  db.prepare("SELECT status, COUNT(*) AS n FROM applications WHERE user_id = ? GROUP BY status").all(uid)
    .forEach((r) => { funnel[r.status] = r.n; });
  const totalApps = Object.values(funnel).reduce((a, b) => a + b, 0);

  const skillByTopic = db.prepare(
    `SELECT topic_name AS topic, COUNT(*) AS attempts, MAX(percentage) AS best, ROUND(AVG(percentage)) AS avg
     FROM skill_attempts WHERE user_id = ? GROUP BY topic_name ORDER BY best DESC`
  ).all(uid);
  const skillTrend = db.prepare(
    "SELECT percentage, topic_name AS topic, created_at FROM skill_attempts WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 12"
  ).all(uid).reverse();

  const resumeTrend = db.prepare(
    "SELECT resume_score AS score, ats_score AS ats, file_name AS fileName, created_at AS createdAt FROM resume_analyses WHERE user_id = ? ORDER BY id DESC LIMIT 8"
  ).all(uid).reverse();

  const interview = db.prepare(
    `SELECT COUNT(*) AS sessions, ROUND(AVG(percentage)) AS avg FROM interview_sessions WHERE user_id = ? AND mode = 'mcq'`
  ).get(uid);

  const roadmapRow = db.prepare("SELECT stages FROM roadmap_progress WHERE user_id = ?").get(uid);
  const stages = roadmapRow ? parseJSON(roadmapRow.stages, []) : [];
  const roadmap = { total: stages.length, done: stages.filter((s) => s.status === "done").length };

  const saved = db.prepare("SELECT COUNT(*) AS n FROM saved_jobs WHERE user_id = ?").get(uid).n;

  return {
    funnel, totalApps,
    responseRate: totalApps ? Math.round(((funnel.Interviewing + funnel.Offered) / totalApps) * 100) : 0,
    skillByTopic, skillTrend, resumeTrend,
    interview: { sessions: interview.sessions, avg: interview.avg ?? 0 },
    roadmap, savedJobs: saved
  };
});

// ---- Data export / reset / delete ----------------------------------------
function exportAll(uid) {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
  const rows = (sql) => db.prepare(sql).all(uid);
  return {
    exportedAt: new Date().toISOString(),
    user: publicUser(user),
    settings: parseJSON(db.prepare("SELECT data FROM user_settings WHERE user_id = ?").get(uid)?.data, {}),
    savedJobIds: rows("SELECT job_id FROM saved_jobs WHERE user_id = ?").map((r) => r.job_id),
    applications: rows("SELECT * FROM applications WHERE user_id = ?").map(appOut),
    resumeAnalyses: rows("SELECT * FROM resume_analyses WHERE user_id = ?").map((r) => ({ id: r.id, isCurrent: !!r.is_current, createdAt: r.created_at, ...parseJSON(r.data, {}) })),
    resumeBuilder: parseJSON(db.prepare("SELECT data FROM resume_builder WHERE user_id = ?").get(uid)?.data, null),
    skillAttempts: rows("SELECT * FROM skill_attempts WHERE user_id = ?").map(attemptOut),
    interviewSessions: rows("SELECT * FROM interview_sessions WHERE user_id = ?"),
    roadmap: parseJSON(db.prepare("SELECT stages FROM roadmap_progress WHERE user_id = ?").get(uid)?.stages, null),
    activity: rows("SELECT type, title, detail, created_at FROM activity_log WHERE user_id = ?")
  };
}

route("GET", "/api/export", ({ user }) => exportAll(user.id));

route("DELETE", "/api/account/data", ({ user }) => {
  transaction(() => {
    for (const t of ["saved_jobs", "applications", "resume_analyses", "resume_builder", "skill_attempts",
      "interview_sessions", "roadmap_progress", "user_settings", "activity_log"]) {
      db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(user.id);
    }
    logActivity(user.id, "account", "All personal data was reset");
  });
  return { reset: true };
});

route("DELETE", "/api/account", ({ user }) => {
  db.prepare("DELETE FROM users WHERE id = ?").run(user.id); // cascades to every child table
  return { deleted: true };
});

// ---- Database explorer (read-only, for demonstration / viva) -------------
const HIDDEN_COLUMNS = new Set(["password_hash", "token"]);
const USER_SCOPED = new Set(["saved_jobs", "applications", "resume_analyses", "resume_builder", "skill_attempts",
  "interview_sessions", "roadmap_progress", "user_settings", "activity_log"]);

route("GET", "/api/db/overview", ({ user }) => {
  const names = listTables().filter((name) => name !== "sessions");
  const tables = names.map((name) => {
    const columns = db.prepare(
      `SELECT column_name AS name, column_type AS type, column_key AS columnKey, is_nullable AS nullable
       FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ordinal_position`
    ).all(name).filter((c) => !HIDDEN_COLUMNS.has(c.name)).map((c) => ({
      name: c.name, type: c.type, pk: c.columnKey === "PRI", notNull: c.nullable === "NO"
    }));
    const foreignKeys = db.prepare(
      `SELECT k.column_name AS source_column, k.referenced_table_name AS referenced_table,
       k.referenced_column_name AS referenced_column, r.delete_rule AS onDelete
       FROM information_schema.key_column_usage AS k
       JOIN information_schema.referential_constraints AS r
         ON r.constraint_schema = k.constraint_schema
        AND r.constraint_name = k.constraint_name
        AND r.table_name = k.table_name
       WHERE k.table_schema = DATABASE() AND k.table_name = ?
         AND k.referenced_table_name IS NOT NULL`
    ).all(name).map((f) => ({ from: f.source_column, table: f.referenced_table, to: f.referenced_column, onDelete: f.onDelete }));
    const total = db.prepare(`SELECT COUNT(*) AS n FROM \`${name}\``).get().n;
    const mine = USER_SCOPED.has(name) ? db.prepare(`SELECT COUNT(*) AS n FROM \`${name}\` WHERE user_id = ?`).get(user.id).n : null;
    return { name, columns, foreignKeys, rows: Number(total), myRows: mine == null ? null : Number(mine), scoped: USER_SCOPED.has(name) };
  });
  const size = db.prepare(
    `SELECT COALESCE(SUM(data_length + index_length),0) AS bytes FROM information_schema.tables WHERE table_schema=DATABASE()`
  ).get().bytes;
  const version = db.prepare("SELECT VERSION() AS v").get().v;
  return { engine: "MySQL", version, sizeBytes: Number(size), tables };
});

route("GET", "/api/db/table/:name", ({ user, params, query }) => {
  const name = params.name;
  if (!listTables().includes(name) || name === "sessions") throw new HttpError(404, "Unknown table.");
  const limit = Math.min(100, Number(query.get("limit")) || 25);
  const cols = db.prepare(
    `SELECT column_name AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position`
  ).all(name).map((c) => c.name).filter((c) => !HIDDEN_COLUMNS.has(c));
  const select = cols.map((c) => `\`${c}\``).join(", ");
  let rows;
  if (USER_SCOPED.has(name)) rows = db.prepare(`SELECT ${select} FROM \`${name}\` WHERE user_id = ? LIMIT ?`).all(user.id, limit);
  else if (name === "users") rows = db.prepare(`SELECT ${select} FROM users WHERE id = ?`).all(user.id);
  else rows = db.prepare(`SELECT ${select} FROM \`${name}\` LIMIT ?`).all(limit);
  const clip = (v) => (typeof v === "string" && v.length > 140 ? v.slice(0, 140) + "…" : v);
  return { columns: cols, rows: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, clip(v)]))) };
});

/** MySQL SELECT-only playground. Temporary per-user tables shadow private tables
 * on this dedicated API connection so the query cannot read another account. */
route("POST", "/api/db/query", ({ user, body }) => {
  const sql = String(body.sql || "").trim().replace(/;+\s*$/, "");
  if (!sql) throw new HttpError(400, "Write a SQL query first.");
  if (sql.includes(";")) throw new HttpError(400, "Only a single statement is allowed.");
  if (!/^(select|with)\b/i.test(sql)) throw new HttpError(400, "Only SELECT queries are allowed in the playground.");
  const privateTables = [...USER_SCOPED, "users"];
  const privateNames = privateTables.join("|");
  if (/\b(sessions|password_hash|information_schema|performance_schema|mysql|sys|outfile|dumpfile|load_file|sleep|benchmark)\b/i.test(sql)
      || /\b[a-z0-9_]+\.(?:users|saved_jobs|applications|resume_analyses|resume_builder|skill_attempts|interview_sessions|roadmap_progress|user_settings|activity_log)\b/i.test(sql)
      || /--|\/\*|\*\//.test(sql) || /\bFOR\s+UPDATE\b|\bLOCK\s+IN\s+SHARE\s+MODE\b/i.test(sql)) {
    throw new HttpError(400, "That table or keyword is not available in the playground.");
  }
  const started = performance.now();
  const scopedSQL = sql.replace(new RegExp('\\b(FROM|JOIN)\\s+`?(' + privateNames + ')`?\\b', 'gi'), (_, clause, table) => `${clause} \`jobai_scope_${table.toLowerCase()}\``);
  try {
    for (const table of privateTables) {
      const scopedName = `jobai_scope_${table}`;
      db.prepare(`DROP TEMPORARY TABLE IF EXISTS \`${scopedName}\``).run();
      if (table === "users") {
        db.prepare(`CREATE TEMPORARY TABLE \`${scopedName}\` AS SELECT id,name,email,goal,is_demo,created_at FROM users WHERE id=?`).run(user.id);
      } else {
        db.prepare(`CREATE TEMPORARY TABLE \`${scopedName}\` AS SELECT * FROM \`${table}\` WHERE user_id=?`).run(user.id);
      }
    }
    const rows = db.prepare(`SELECT * FROM (${scopedSQL}) AS student_query LIMIT 200`).all();
    const columns = rows[0] ? Object.keys(rows[0]) : [];
    return { columns, rows, rowCount: rows.length, ms: Math.round((performance.now() - started) * 100) / 100 };
  } catch (e) {
    throw new HttpError(400, `SQL error: ${e.message}`);
  } finally {
    for (const table of privateTables) { try { db.prepare(`DROP TEMPORARY TABLE IF EXISTS \`jobai_scope_${table}\``).run(); } catch {} }
  }
});

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };

function send(res, status, payload, extra = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "Request body too large.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new HttpError(400, "Invalid JSON body."); }
}

async function serveStatic(req, res, pathname) {
  try {
    const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    let file = join(DIST, safe);
    const info = await stat(file).catch(() => null);
    if (!info || info.isDirectory()) file = join(DIST, "index.html");
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Frontend build not found. Run `npm run build` first, or use `npm run dev`.");
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  if (!url.pathname.startsWith("/api/")) return serveStatic(req, res, url.pathname);

  try {
    const match = routes.find((r) => r.method === req.method && r.regex.test(url.pathname));
    if (!match) throw new HttpError(404, "Endpoint not found.");
    const params = {};
    const m = url.pathname.match(match.regex);
    match.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const ctx = { req, params, query: url.searchParams, body: ["GET", "DELETE"].includes(req.method) ? {} : await readBody(req) };
    if (match.auth) Object.assign(ctx, authenticate(req));
    const out = match.handler(ctx);
    if (out && out.status && out.data !== undefined) send(res, out.status, out.data);
    else send(res, 200, out);
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    console.error("[server error]", err);
    send(res, 500, { error: "Internal server error." });
  }
});

// Remove expired sessions on start and every hour
const purge = () => db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString().slice(0, 19).replace("T", " "));
purge();
setInterval(purge, 3600_000).unref();

server.listen(PORT, () => {
  console.log(`\n  JobAI API ready  →  http://localhost:${PORT}/api/health`);
  console.log(`  MySQL database  →  ${DB_NAME}\n`);
});
