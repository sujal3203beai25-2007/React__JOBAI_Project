import "dotenv/config";
/** MySQL database adapter. Synchronous facade keeps the existing REST route
 * handlers compact; all actual MySQL I/O is isolated in a worker thread. */
import { Worker } from 'node:worker_threads';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { initialJobs } from '../src/data/jobsData.js';

export const DB_NAME = process.env.MYSQL_DATABASE || 'jobai_db';
const readySab = new SharedArrayBuffer(4096);
const worker = new Worker(new URL('./mysql-worker.js', import.meta.url), { workerData: { readySab,
  host: process.env.MYSQL_HOST, port: process.env.MYSQL_PORT, user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD, database: DB_NAME
}});
worker.on('error', (e) => { console.error('[JobAI MySQL worker]', e.message); });

function waitForReady() {
  const state = new Int32Array(readySab);
  if (Atomics.load(state, 0) === 0) Atomics.wait(state, 0, 0, 20000);
  if (Atomics.load(state, 0) !== 1) { const message = new TextDecoder().decode(new Uint8Array(readySab, 4)).replace(/\0.*$/s, ''); throw new Error(`Unable to connect to MySQL: ${message || 'connection timed out'}. Check MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD and MYSQL_DATABASE.`); }
}
function call(sql, params = [], control = null) {
  waitForReady();
  const sab = new SharedArrayBuffer(8 + 4 * 1024 * 1024);
  worker.postMessage({ sql, params, sab, control });
  const state = new Int32Array(sab);
  const result = Atomics.wait(state, 0, 0, 20000);
  if (result === 'timed-out') throw new Error('MySQL query timed out after 20 seconds.');
  const length = Atomics.load(state, 1);
  const payload = JSON.parse(new TextDecoder().decode(new Uint8Array(sab, 8, length)));
  if (payload.error) throw new Error(payload.value);
  return payload.value;
}

function mysqlSQL(sql) {
  return sql.replace(/"([a-zA-Z_][a-zA-Z0-9_]*)"/g, '`$1`')
    .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/\browid\b/gi, 'id')
    .replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, 'INSERT IGNORE INTO')
    .replace(/ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+NOTHING/gi, 'ON DUPLICATE KEY UPDATE id=id')
    .replace(/ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+UPDATE\s+SET/gi, 'ON DUPLICATE KEY UPDATE')
    .replace(/excluded\.([a-zA-Z_][a-zA-Z0-9_]*)/gi, 'VALUES($1)');
}
export const db = {
  prepare(sql) {
    const statement = mysqlSQL(sql);
    return {
      get(...params) { return call(statement, params)[0]; },
      all(...params) { return call(statement, params); },
      run(...params) { return call(statement, params); }
    };
  },
  exec(sql) { return call(mysqlSQL(sql)); }
};
export function transaction(fn) {
  call('', [], 'begin');
  try { const result = fn(); call('', [], 'commit'); return result; }
  catch (error) { try { call('', [], 'rollback'); } catch {} throw error; }
}
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64), expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
export function logActivity(userId, type, title, detail = '') {
  db.prepare('INSERT INTO activity_log (user_id,type,title,detail) VALUES (?,?,?,?)').run(userId,type,title,detail);
}
const dateLabel = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });
export const DEMO_EMAIL = 'sujal@example.com';
export function ensureDemoUser() {
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(DEMO_EMAIL);
  if (user) return user;
  transaction(() => {
    const res = db.prepare('INSERT INTO users (name,email,password_hash,goal,is_demo) VALUES (?,?,?,?,1)').run('Sujal Gupta', DEMO_EMAIL, hashPassword('password123'), 'Full Stack Developer');
    const uid = Number(res.lastInsertRowid);
    const app = db.prepare('INSERT INTO applications (id,user_id,company,role,loc,status,applied_on,notes) VALUES (?,?,?,?,?,?,?,?)');
    app.run('app-1',uid,'Tech Mahindra','Software Developer','Chandigarh','Interviewing',dateLabel(3),'First technical round cleared on Core Java.');
    app.run('app-2',uid,'Cognizant','Java Developer','Pune','Applied',dateLabel(6),'Application submitted through JobAI match.');
    const saved = db.prepare('INSERT IGNORE INTO saved_jobs (user_id,job_id) VALUES (?,?)');
    [1,2,7].forEach((id) => saved.run(uid,id));
    logActivity(uid,'account','Demo account created','Seeded with sample applications and bookmarks');
  });
  return db.prepare('SELECT * FROM users WHERE email = ?').get(DEMO_EMAIL);
}
export function listTables() {
  return db.prepare("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name").all().map((r) => r.name);
}
function seedJobs() {
  if (db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n > 0) return;
  const ins = db.prepare('INSERT INTO jobs (id,title,company,loc,type,level,salary,`match`,tags,description,requirements) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  transaction(() => initialJobs.forEach((j) => ins.run(j.id,j.title,j.company,j.loc,j.type ?? null,j.level ?? null,j.salary ?? null,j.match ?? 0,JSON.stringify(j.tags || []),j.description ?? '',JSON.stringify(j.requirements || []))));
}
seedJobs();
ensureDemoUser();
