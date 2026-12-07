/**
 * JobAI Database Layer (SQLite)
 * -----------------------------------------------------------------------------
 * Uses Node's built-in `node:sqlite` module (Node 22.13+), so NO extra npm
 * package or native compilation is needed. All data lives in ONE file:
 *   server/data/jobai.db
 *
 * Concepts demonstrated (great for DBMS viva):
 *  - Normalised relational schema with PRIMARY / FOREIGN keys, UNIQUE, CHECK
 *  - ON DELETE CASCADE, indexes, transactions, prepared statements
 *  - One-to-many (users -> applications) and many-to-many (users <-> jobs)
 *  - Aggregate queries (GROUP BY / COUNT / AVG) used for analytics
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { initialJobs } from "../src/data/jobsData.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.JOBAI_DATA_DIR || join(__dirname, "data");
mkdirSync(DATA_DIR, { recursive: true });
export const DB_PATH = process.env.JOBAI_DB_FILE || join(DATA_DIR, "jobai.db");

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

// ---------------------------------------------------------------------------
// SCHEMA
// ---------------------------------------------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  goal          TEXT    NOT NULL DEFAULT 'Full Stack Developer',
  is_demo       INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id           INTEGER PRIMARY KEY,
  title        TEXT NOT NULL,
  company      TEXT NOT NULL,
  loc          TEXT NOT NULL,
  type         TEXT,
  level        TEXT,
  salary       TEXT,
  match        INTEGER DEFAULT 0 CHECK (match BETWEEN 0 AND 100),
  tags         TEXT NOT NULL DEFAULT '[]',
  description  TEXT,
  requirements TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id   INTEGER NOT NULL REFERENCES jobs(id)  ON DELETE CASCADE,
  saved_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, job_id)
);

CREATE TABLE IF NOT EXISTS applications (
  id         TEXT NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company    TEXT NOT NULL,
  role       TEXT NOT NULL,
  loc        TEXT DEFAULT 'Remote',
  status     TEXT NOT NULL DEFAULT 'Applied'
             CHECK (status IN ('Applied','Interviewing','Offered','Rejected')),
  applied_on TEXT,
  notes      TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS resume_analyses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_name    TEXT,
  resume_score INTEGER,
  ats_score    INTEGER,
  skills_found INTEGER DEFAULT 0,
  is_current   INTEGER NOT NULL DEFAULT 1,
  data         TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS resume_builder (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS skill_attempts (
  id         TEXT NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id   TEXT,
  topic_name TEXT NOT NULL,
  score      INTEGER NOT NULL,
  total      INTEGER NOT NULL,
  percentage INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS interview_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode       TEXT NOT NULL DEFAULT 'mcq',
  track      TEXT NOT NULL,
  score      INTEGER,
  total      INTEGER,
  percentage INTEGER,
  grade      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS roadmap_progress (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stages     TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activity_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  detail     TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_apps_user     ON applications(user_id, status);
CREATE INDEX IF NOT EXISTS idx_resume_user   ON resume_analyses(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_skill_user    ON skill_attempts(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_interview_usr ON interview_sessions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_log(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`);

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------
/** Run several statements atomically (ROLLBACK on any error). */
export function transaction(fn) {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export function logActivity(userId, type, title, detail = "") {
  db.prepare("INSERT INTO activity_log (user_id, type, title, detail) VALUES (?, ?, ?, ?)")
    .run(userId, type, title, detail);
}

const dateLabel = (daysAgo) =>
  new Date(Date.now() - daysAgo * 86400000).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric"
  });

// ---------------------------------------------------------------------------
// SEED DATA
// ---------------------------------------------------------------------------
function seedJobs() {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM jobs").get();
  if (n > 0) return;
  const ins = db.prepare(
    `INSERT INTO jobs (id, title, company, loc, type, level, salary, match, tags, description, requirements)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  transaction(() => {
    for (const j of initialJobs) {
      ins.run(
        j.id, j.title, j.company, j.loc, j.type ?? null, j.level ?? null, j.salary ?? null,
        j.match ?? 0, JSON.stringify(j.tags || []), j.description ?? "",
        JSON.stringify(j.requirements || [])
      );
    }
  });
}

/** Demo account used by the one-click "Demo Login" (keeps evaluator flow intact). */
export const DEMO_EMAIL = "sujal@example.com";

export function ensureDemoUser() {
  let user = db.prepare("SELECT * FROM users WHERE email = ?").get(DEMO_EMAIL);
  if (user) return user;

  transaction(() => {
    const res = db.prepare(
      "INSERT INTO users (name, email, password_hash, goal, is_demo) VALUES (?, ?, ?, ?, 1)"
    ).run("Sujal Gupta", DEMO_EMAIL, hashPassword("password123"), "Full Stack Developer");
    const uid = Number(res.lastInsertRowid);

    const insApp = db.prepare(
      `INSERT INTO applications (id, user_id, company, role, loc, status, applied_on, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insApp.run("app-1", uid, "Tech Mahindra", "Software Developer", "Chandigarh", "Interviewing",
      dateLabel(3), "First technical round cleared on Core Java.");
    insApp.run("app-2", uid, "Cognizant", "Java Developer", "Pune", "Applied",
      dateLabel(6), "Application submitted through JobAI match.");

    const insSaved = db.prepare("INSERT INTO saved_jobs (user_id, job_id) VALUES (?, ?)");
    [1, 2, 7].forEach((id) => insSaved.run(uid, id));

    logActivity(uid, "account", "Demo account created", "Seeded with sample applications and bookmarks");
  });
  return db.prepare("SELECT * FROM users WHERE email = ?").get(DEMO_EMAIL);
}

seedJobs();
ensureDemoUser();

export function listTables() {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);
}
