/**
 * JobAI API Server (Node HTTP + MySQL 8)
 * Run:  npm run server      (listens on http://localhost:3001)
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import {
  db, DB_NAME, transaction, hashPassword, verifyPassword, logActivity,
  ensureDemoUser, listTables
} from "./db.js";
import { skillAssessmentTopics } from "../src/data/skillAssessmentData.js";
import { createAssessmentSnapshot, publicAssessmentQuestions, gradeAssessment, makeAttemptId } from "./assessment.js";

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
  if(process.env.NODE_ENV === "production" || process.env.ALLOW_DEMO_LOGIN === "false") throw new HttpError(403,"Demo login is disabled.");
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

// ---- Secure skill assessments ---------------------------------------------
// Question keys remain server-side. The browser receives question text/options only.
route("GET", "/api/assessments/topics", () => ({
  topics: Object.values(skillAssessmentTopics).map((topic) => ({
    id: topic.id, name: topic.name, badge: topic.badge, color: topic.color,
    subtitle: topic.subtitle, questionCount: topic.questions.length, difficulty: topic.difficulty
  }))
}));

route("POST", "/api/assessments/start", ({ user, body }) => {
  const topicId = requireString(body.topicId, "topicId", 80);
  const topic = skillAssessmentTopics[topicId];
  if (!topic) throw new HttpError(404, "Assessment topic not found.");
  const id = makeAttemptId();
  const snapshot = createAssessmentSnapshot(topicId, topic, { questionIds: body.questionIds, shuffle: body.shuffle !== false });
  db.prepare(`INSERT INTO assessment_attempt_details (id,user_id,topic_id,topic_name,question_snapshot,total,status)
    VALUES (?,?,?,?,?,?,'in_progress')`).run(id, user.id, topic.id, topic.name, JSON.stringify(snapshot), snapshot.length);
  return { status: 201, data: {
    attemptId: id,
    topic: { id: topic.id, name: topic.name, color: topic.color, difficulty: topic.difficulty },
    questions: publicAssessmentQuestions(snapshot)
  }};
});

route("POST", "/api/assessments/:attemptId/submit", ({ user, params, body }) => {
  const attempt = db.prepare("SELECT * FROM assessment_attempt_details WHERE id=? AND user_id=?").get(params.attemptId, user.id);
  if (!attempt) throw new HttpError(404, "Assessment attempt not found.");
  if (attempt.status === "submitted") throw new HttpError(409, "This assessment has already been submitted.");
  const snapshot = parseJSON(attempt.question_snapshot, []);
  const answers = body.answers && typeof body.answers === "object" && !Array.isArray(body.answers) ? body.answers : {};
  const graded = gradeAssessment(snapshot, answers);
  const { questions: review, score, total, percentage } = graded;
  const elapsed = Math.max(0, Math.min(86400, Number(body.durationSeconds) || 0));
  transaction(() => {
    db.prepare(`UPDATE assessment_attempt_details SET submitted_answers=?,score=?,percentage=?,duration_seconds=?,status='submitted',submitted_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?`)
      .run(JSON.stringify(answers), score, percentage, elapsed, attempt.id, user.id);
    db.prepare(`INSERT INTO skill_attempts (id,user_id,topic_id,topic_name,score,total,percentage) VALUES (?,?,?,?,?,?,?)`)
      .run(attempt.id, user.id, attempt.topic_id, attempt.topic_name, score, total, percentage);
    logActivity(user.id, "skill", `Completed ${attempt.topic_name} assessment`, `${percentage}% (${score}/${total})`);
  });
  return { result: { attemptId: attempt.id, topicId: attempt.topic_id, topicName: attempt.topic_name,
    score, total, percentage, correct: score, incorrect: review.filter(q => q.status === "incorrect").length,
    unanswered: review.filter(q => q.status === "unanswered").length, durationSeconds: elapsed,
    passed: percentage >= 70, questions: review.map(({ correctIndex, ...q }) => ({ ...q, correctAnswer: q.options[q.correctIndex] }))
  }};
});

route("GET", "/api/assessments/:attemptId", ({ user, params }) => {
  const attempt = db.prepare("SELECT * FROM assessment_attempt_details WHERE id=? AND user_id=?").get(params.attemptId, user.id);
  if (!attempt) throw new HttpError(404, "Assessment attempt not found.");
  if (attempt.status !== "submitted") throw new HttpError(409, "This assessment has not been submitted yet.");
  const snapshot = parseJSON(attempt.question_snapshot, []);
  const answers = parseJSON(attempt.submitted_answers, {});
  const questions = snapshot.map((q) => {
    const raw = answers[q.id];
    const selectedIndex = Number.isInteger(raw) && raw >= 0 && raw < q.options.length ? raw : null;
    const { correctIndex, ...safe } = q;
    return { ...safe, selectedIndex, correct: selectedIndex === correctIndex,
      status: selectedIndex === null ? "unanswered" : selectedIndex === correctIndex ? "correct" : "incorrect",
      correctAnswer: q.options[correctIndex], correctIndex };
  });
  return { result: { attemptId: attempt.id, topicId: attempt.topic_id, topicName: attempt.topic_name,
    score: attempt.score, total: attempt.total, percentage: attempt.percentage,
    correct: questions.filter(q => q.status === "correct").length,
    incorrect: questions.filter(q => q.status === "incorrect").length,
    unanswered: questions.filter(q => q.status === "unanswered").length,
    durationSeconds: attempt.duration_seconds || 0, passed: Number(attempt.percentage) >= 70,
    createdAt: attempt.started_at, questions }
  };
});

route("GET", "/api/skill-attempts", ({ user }) => ({
  items: db.prepare("SELECT * FROM skill_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 100").all(user.id).map(attemptOut)
}));

// Legacy client-submitted scores are deliberately rejected; only server grading is trusted.
route("POST", "/api/skill-attempts", () => { throw new HttpError(410, "Client-submitted scores are disabled. Start and submit an assessment through /api/assessments."); });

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


// ---- JobAI 2.0: plans, usage entitlements, TrustScan and Career Copilot ----
const PLAN_CONFIG = {
  free: { name: "Free", price: 0, limits: { trustscan: 3, resume: 2, interview: 1, copilot: 10 } },
  pro: { name: "Pro", price: 199, limits: { trustscan: 20, resume: 20, interview: 10, copilot: 100 } },
  premium: { name: "Premium", price: 399, limits: { trustscan: 100, resume: 100, interview: 50, copilot: 500 } }
};
function currentPlan(userId) {
  let row = db.prepare("SELECT * FROM subscriptions WHERE user_id = ?").get(userId);
  if (!row) {
    db.prepare("INSERT IGNORE INTO subscriptions (user_id,plan_code,status) VALUES (?, 'free','active')").run(userId);
    row = db.prepare("SELECT * FROM subscriptions WHERE user_id = ?").get(userId);
  }
  if (row.expires_at && new Date(String(row.expires_at).replace(' ','T')+'Z') < new Date()) {
    db.prepare("UPDATE subscriptions SET plan_code='free',status='expired' WHERE user_id=?").run(userId);
    row.plan_code = 'free'; row.status = 'expired';
  }
  return row;
}
function monthKey() { return new Date().toISOString().slice(0,7); }
function usageFor(userId, feature) {
  const row = db.prepare("SELECT used FROM usage_tracking WHERE user_id=? AND feature=? AND period_key=?").get(userId,feature,monthKey());
  return Number(row?.used || 0);
}
function consumeUsage(userId, feature) {
  const plan = currentPlan(userId); const config = PLAN_CONFIG[plan.plan_code] || PLAN_CONFIG.free;
  const limit = config.limits[feature] ?? 0; const used = usageFor(userId,feature);
  if (used >= limit) throw new HttpError(429, `Monthly ${feature} limit reached (${limit}). Upgrade your plan to continue.`);
  db.prepare(`INSERT INTO usage_tracking (user_id,feature,period_key,used) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE used=used+1`).run(userId,feature,monthKey());
  return { used: used+1, limit, remaining: Math.max(0,limit-used-1) };
}
route("GET", "/api/plans", ({ user }) => {
  const sub = currentPlan(user.id);
  const plan = PLAN_CONFIG[sub.plan_code] || PLAN_CONFIG.free;
  const usage = Object.fromEntries(Object.keys(plan.limits).map((f) => [f,{used:usageFor(user.id,f),limit:plan.limits[f],remaining:Math.max(0,plan.limits[f]-usageFor(user.id,f))}]));
  return { plans: PLAN_CONFIG, current: { code:sub.plan_code,status:sub.status,startedAt:sub.started_at,expiresAt:sub.expires_at }, usage };
});
route("POST", "/api/plans/demo-upgrade", ({ user, body }) => {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_UPGRADE !== 'true') throw new HttpError(403,"Demo plan changes are disabled. Configure Razorpay checkout for paid upgrades.");
  const code = String(body.plan || ''); if (!['pro','premium'].includes(code)) throw new HttpError(400,"Choose Pro or Premium.");
  db.prepare("INSERT INTO subscriptions (user_id,plan_code,status,started_at,expires_at) VALUES (?,?, 'active',CURRENT_TIMESTAMP,DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 30 DAY)) ON DUPLICATE KEY UPDATE plan_code=VALUES(plan_code),status='active',started_at=CURRENT_TIMESTAMP,expires_at=DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 30 DAY)").run(user.id,code);
  logActivity(user.id,'billing',`Plan changed to ${code.toUpperCase()}`,'Development-only plan switch; no payment was collected.');
  return { plan:code, demo:true, message:'Development plan enabled; no payment was collected.' };
});
route("GET", "/api/trustscan", ({ user }) => ({ reports:db.prepare("SELECT id,input_type,subject,risk_score,risk_level,created_at FROM trustscan_reports WHERE user_id=? ORDER BY id DESC LIMIT 30").all(user.id) }));
route("POST", "/api/trustscan", ({ user, body }) => {
  const input = requireString(body.content || body.url || '', 'Job details', 12000);
  const inputType = ['url','offer','email','description'].includes(body.inputType) ? body.inputType : 'description';
  const subject = String(body.company || body.subject || input.slice(0,100)).slice(0,240);
  const findings = []; const add=(severity,title,evidence,advice)=>findings.push({severity,title,evidence,advice});
  const text = `${input} ${body.email||''} ${body.company||''}`.toLowerCase();
  if (/registration fee|processing fee|security deposit|training fee|pay\s*(₹|rs\.?|inr|\$)/i.test(text)) add('high','Payment requested from candidate','The supplied text mentions a fee, deposit or payment.','Do not pay to secure an interview or job; verify directly with the employer.');
  if (/whatsapp|telegram/i.test(text)) add('medium','Messaging-app-only contact','The supplied details mention WhatsApp or Telegram.','Independently confirm the recruiter using the company website or official careers page.');
  if (/urgent|immediately|within 24 hours|limited slots|act now/i.test(text)) add('medium','Pressure or urgency language','The posting uses urgency-oriented language.','Take time to verify the role and read the offer carefully.');
  if (/gmail\.com|yahoo\.com|outlook\.com|hotmail\.com/i.test(text) && /recruit|hr|career|job/i.test(text)) add('medium','Free email provider used for recruiting','A generic email provider appears in the supplied recruiting details.','Check whether the recruiter can be confirmed through the employer’s official domain.');
  if (/guaranteed job|100% placement|no interview/i.test(text)) add('high','Unrealistic employment guarantee','The content includes a guaranteed-job or no-interview promise.','Treat guarantees as a warning sign and verify the employer and process.');
  if (/\.xyz\b|\.top\b|\.click\b|bit\.ly|tinyurl/i.test(text)) add('medium','Link needs independent verification','A shortener or less-common domain pattern appears in the supplied text.','Do not enter credentials or personal documents until the destination is verified.');
  if (!body.company) add('low','Company identity not supplied','No company name was supplied for cross-checking.','Find the legal employer name and official careers page before proceeding.');
  if (!findings.length) add('info','No obvious rule-based red flags detected','The submitted text did not trigger the current heuristic rules.','This is not a legitimacy check. Verify the company, recruiter and vacancy independently.');
  const weights={high:28,medium:14,low:5,info:0}; const score=Math.min(100,findings.reduce((n,f)=>n+(weights[f.severity]||0),0));
  const level=score>=61?'High indicators':score>=31?'Moderate indicators':'Lower indicators';
  const usage=consumeUsage(user.id,'trustscan');
  const result={riskScore:score,riskLevel:level,findings,disclaimer:'Heuristic screening only. This score is not proof of fraud or legitimacy. No employer identity or URL reputation was independently verified.'};
  const saved=db.prepare("INSERT INTO trustscan_reports (user_id,input_type,subject,risk_score,risk_level,findings) VALUES (?,?,?,?,?,?)").run(user.id,inputType,subject,score,level,JSON.stringify(result));
  logActivity(user.id,'trustscan','TrustScan completed',`${level} • score ${score}/100`);
  return {id:saved.lastInsertRowid,...result,usage};
});
route("GET", "/api/copilot/conversations", ({ user, query }) => {
  const search = String(query.get("q") || "").trim().slice(0, 100);
  const conversations = search
    ? db.prepare(`SELECT c.id,c.title,c.created_at FROM ai_conversations c WHERE c.user_id=? AND
        (c.title LIKE ? OR EXISTS (SELECT 1 FROM ai_messages m WHERE m.conversation_id=c.id AND m.content LIKE ?))
        ORDER BY c.id DESC LIMIT 50`).all(user.id, `%${search}%`, `%${search}%`)
    : db.prepare("SELECT id,title,created_at FROM ai_conversations WHERE user_id=? ORDER BY id DESC LIMIT 50").all(user.id);
  return { conversations };
});
route("PATCH", "/api/copilot/conversations/:id", ({ user, params, body }) => {
  const id = Number(params.id);
  const owned = db.prepare("SELECT id FROM ai_conversations WHERE id=? AND user_id=?").get(id, user.id);
  if (!owned) throw new HttpError(404, "Conversation not found.");
  const title = requireString(body.title, "title", 180);
  db.prepare("UPDATE ai_conversations SET title=? WHERE id=? AND user_id=?").run(title, id, user.id);
  return { id, title, updated: true };
});
route("DELETE", "/api/copilot/conversations/:id", ({ user, params }) => {
  const id = Number(params.id);
  const owned = db.prepare("SELECT id FROM ai_conversations WHERE id=? AND user_id=?").get(id, user.id);
  if (!owned) throw new HttpError(404, "Conversation not found.");
  db.prepare("DELETE FROM ai_conversations WHERE id=? AND user_id=?").run(id, user.id);
  return { deleted: true };
});
route("GET", "/api/copilot/conversations/:id", ({ user, params }) => {
  const id = Number(params.id);
  const owned = db.prepare("SELECT id FROM ai_conversations WHERE id=? AND user_id=?").get(id,user.id);
  if (!owned) throw new HttpError(404,"Conversation not found.");
  return { messages: db.prepare("SELECT id,role,content,created_at FROM ai_messages WHERE conversation_id=? ORDER BY id").all(id) };
});
route("POST", "/api/copilot/stream", async ({ user, body, res }) => {
  const prompt=requireString(body.message,'Message',6000);
  if (!process.env.AI_API_KEY) throw new HttpError(503,'AI is not configured. Set AI_API_KEY in the backend .env file.');
  const plan=currentPlan(user.id); const limit=(PLAN_CONFIG[plan.plan_code]||PLAN_CONFIG.free).limits.copilot;
  if (usageFor(user.id,'copilot') >= limit) throw new HttpError(429,`Monthly copilot limit reached (${limit}).`);
  let conversationId=Number(body.conversationId)||0;
  if (conversationId) {
    if (!db.prepare("SELECT id FROM ai_conversations WHERE id=? AND user_id=?").get(conversationId,user.id)) throw new HttpError(404,'Conversation not found.');
  } else {
    const created=db.prepare("INSERT INTO ai_conversations (user_id,title) VALUES (?,?)").run(user.id,prompt.slice(0,90));
    conversationId=Number(created.lastInsertRowid);
  }
  const recent=db.prepare("SELECT role,content FROM ai_messages WHERE conversation_id=? ORDER BY id DESC LIMIT 12").all(conversationId).reverse();
  db.prepare("INSERT INTO ai_messages (conversation_id,role,content) VALUES (?,?,?)").run(conversationId,'user',prompt);
  const controller=new AbortController();
  const timeoutMs=Math.min(120000,Math.max(10000,Number(process.env.AI_TIMEOUT_MS)||45000));
  const timer=setTimeout(()=>controller.abort(new Error('AI provider timed out.')),timeoutMs);
  res.on('close',()=>{if(!res.writableEnded)controller.abort(new Error('Client cancelled generation.'));});
  const started=Date.now(); let firstTokenAt=null; let full='';
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
  res.write(`event: meta\ndata: ${JSON.stringify({conversationId,startedAt:started})}\n\n`);
  const sendEvent=(event,data)=>{if(!res.destroyed)res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)};
  try {
    const endpoint=process.env.AI_API_URL||'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
    const upstream=await fetch(endpoint,{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json','Authorization':`Bearer ${process.env.AI_API_KEY}`},body:JSON.stringify({model:process.env.AI_MODEL||'gemini-2.5-flash',stream:true,max_tokens:Math.min(3000,Math.max(128,Number(process.env.AI_MAX_TOKENS)||1200)),temperature:0.35,messages:[{role:'system',content:`You are JobAI Career Copilot. Give practical, accurate, concise career guidance. Never invent job openings, credentials, or user achievements. Use recent conversation context. The signed-in user's name is ${user.name}; their stated career goal is ${user.goal}. Tailor suggestions to this context without assuming unprovided skills or experience. If uncertain, say so.`},...recent,{role:'user',content:prompt}]})});
    if(!upstream.ok){const detail=await upstream.text();throw new Error(`AI provider ${upstream.status}: ${detail.slice(0,500)}`);}
    if(!upstream.body)throw new Error('AI provider did not return a streaming response.');
    const reader=upstream.body.getReader(); const decoder=new TextDecoder(); let buffer='';
    while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const frames=buffer.split(/\r?\n\r?\n/);buffer=frames.pop()||'';
      for(const frame of frames){for(const line of frame.split(/\r?\n/)){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(raw==='[DONE]')continue;let packet;try{packet=JSON.parse(raw)}catch{continue;}const delta=packet.choices?.[0]?.delta?.content;if(typeof delta==='string'&&delta){if(firstTokenAt===null)firstTokenAt=Date.now();full+=delta;sendEvent('token',{text:delta});}}}
    }
    if(!full.trim())throw new Error('AI provider returned an empty streamed response.');
    db.prepare("INSERT INTO ai_messages (conversation_id,role,content) VALUES (?,?,?)").run(conversationId,'assistant',full);
    const usage=consumeUsage(user.id,'copilot');
    sendEvent('done',{conversationId,usage,timeToFirstTokenMs:firstTokenAt===null?null:firstTokenAt-started,totalMs:Date.now()-started});
  } catch(error){
    const message=controller.signal.aborted?'AI provider timed out.':error.message||'AI provider request failed.';
    sendEvent('error',{message});
  } finally {clearTimeout(timer);if(!res.destroyed)res.end();}
  return null;
});

route("POST", "/api/copilot", async ({ user, body }) => {
  const prompt=requireString(body.message,'Message',6000);
  const endpoint=process.env.AI_API_URL || 'https://api.openai.com/v1/chat/completions';
  if (!process.env.AI_API_KEY) throw new HttpError(503,'AI is not configured yet. Add AI_API_KEY to the backend .env file to enable Career Copilot.');
  const plan=currentPlan(user.id); const copilotLimit=(PLAN_CONFIG[plan.plan_code]||PLAN_CONFIG.free).limits.copilot;
  if (usageFor(user.id,'copilot') >= copilotLimit) throw new HttpError(429, `Monthly copilot limit reached (${copilotLimit}). Upgrade your plan to continue.`);
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${process.env.AI_API_KEY}`},body:JSON.stringify({model:process.env.AI_MODEL||'gpt-4o-mini',messages:[{role:'system',content:'You are JobAI Career Copilot. Give practical, honest career guidance. Do not invent credentials, job openings, certifications, or user achievements. Ask clarifying questions when needed.'},{role:'user',content:prompt}],temperature:0.4})});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok) throw new HttpError(502,payload.error?.message||'AI provider request failed.');
  const answer=payload.choices?.[0]?.message?.content; if(!answer) throw new HttpError(502,'AI provider returned an empty response.');
  const usage=consumeUsage(user.id,'copilot');
  return {answer,usage};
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
  const allowedOrigins=(process.env.CORS_ORIGINS||"http://localhost:5173,http://127.0.0.1:5173").split(",").map(x=>x.trim());
  if(req.headers.origin && allowedOrigins.includes(req.headers.origin)) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
  res.setHeader("Vary","Origin");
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
    const ctx = { req, res, params, query: url.searchParams, body: ["GET", "DELETE"].includes(req.method) ? {} : await readBody(req) };
    if (match.auth) Object.assign(ctx, authenticate(req));
    const out = await match.handler(ctx);
    if (res.headersSent) return;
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
