import { parentPort, workerData } from 'node:worker_threads';
import mysql from 'mysql2/promise';

const schema = [
`CREATE TABLE IF NOT EXISTS users (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, name VARCHAR(80) NOT NULL, email VARCHAR(120) NOT NULL UNIQUE, password_hash VARCHAR(160) NOT NULL, goal VARCHAR(80) NOT NULL DEFAULT 'Full Stack Developer', is_demo TINYINT NOT NULL DEFAULT 0, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS sessions (token CHAR(64) PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME NOT NULL, INDEX idx_sessions_user(user_id), CONSTRAINT fk_sessions_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS jobs (id INT PRIMARY KEY, title VARCHAR(180) NOT NULL, company VARCHAR(140) NOT NULL, loc VARCHAR(140) NOT NULL, type VARCHAR(80), level VARCHAR(80), salary VARCHAR(100), \`match\` INT DEFAULT 0, tags LONGTEXT NOT NULL, description TEXT, requirements LONGTEXT NOT NULL) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS saved_jobs (user_id BIGINT UNSIGNED NOT NULL, job_id INT NOT NULL, saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,job_id), CONSTRAINT fk_saved_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, CONSTRAINT fk_saved_job FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS applications (id VARCHAR(80) NOT NULL, user_id BIGINT UNSIGNED NOT NULL, company VARCHAR(140) NOT NULL, role VARCHAR(140) NOT NULL, loc VARCHAR(140) DEFAULT 'Remote', status ENUM('Applied','Interviewing','Offered','Rejected') NOT NULL DEFAULT 'Applied', applied_on VARCHAR(40), notes TEXT, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY(user_id,id), INDEX idx_apps_user(user_id,status), CONSTRAINT fk_apps_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS resume_analyses (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, file_name VARCHAR(200), resume_score INT, ats_score INT, skills_found INT DEFAULT 0, is_current TINYINT NOT NULL DEFAULT 1, data LONGTEXT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_resume_user(user_id,created_at), CONSTRAINT fk_resume_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS resume_builder (user_id BIGINT UNSIGNED PRIMARY KEY, data LONGTEXT NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT fk_builder_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS skill_attempts (id VARCHAR(80) NOT NULL, user_id BIGINT UNSIGNED NOT NULL, topic_id VARCHAR(80), topic_name VARCHAR(140) NOT NULL, score INT NOT NULL, total INT NOT NULL, percentage INT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,id), INDEX idx_skill_user(user_id,created_at), CONSTRAINT fk_skill_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS assessment_attempt_details (id CHAR(36) NOT NULL, user_id BIGINT UNSIGNED NOT NULL, topic_id VARCHAR(80) NOT NULL, topic_name VARCHAR(140) NOT NULL, question_snapshot LONGTEXT NOT NULL, submitted_answers LONGTEXT NULL, score INT NULL, total INT NOT NULL, percentage INT NULL, duration_seconds INT NULL, status ENUM('in_progress','submitted') NOT NULL DEFAULT 'in_progress', started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, submitted_at DATETIME NULL, PRIMARY KEY(id), INDEX idx_assessment_user(user_id,started_at), CONSTRAINT fk_assessment_detail_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS interview_sessions (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, mode VARCHAR(30) NOT NULL DEFAULT 'mcq', track VARCHAR(80) NOT NULL, score INT, total INT, percentage INT, grade VARCHAR(30), created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_interview_user(user_id,created_at), CONSTRAINT fk_interview_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS roadmap_progress (user_id BIGINT UNSIGNED PRIMARY KEY, stages LONGTEXT NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT fk_roadmap_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS user_settings (user_id BIGINT UNSIGNED PRIMARY KEY, data LONGTEXT NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT fk_settings_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS activity_log (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, type VARCHAR(50) NOT NULL, title VARCHAR(240) NOT NULL, detail TEXT, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_activity_user(user_id,created_at), CONSTRAINT fk_activity_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS trustscan_reports (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, input_type VARCHAR(30) NOT NULL, subject VARCHAR(240), risk_score INT NOT NULL, risk_level VARCHAR(30) NOT NULL, findings LONGTEXT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_trustscan_user(user_id,created_at), CONSTRAINT fk_trustscan_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS subscriptions (user_id BIGINT UNSIGNED PRIMARY KEY, plan_code VARCHAR(20) NOT NULL DEFAULT 'free', status VARCHAR(30) NOT NULL DEFAULT 'active', started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME NULL, provider_subscription_id VARCHAR(160) NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, CONSTRAINT fk_sub_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS usage_tracking (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, feature VARCHAR(40) NOT NULL, period_key CHAR(7) NOT NULL, used INT NOT NULL DEFAULT 0, UNIQUE KEY uq_usage(user_id,feature,period_key), CONSTRAINT fk_usage_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS ai_conversations (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, title VARCHAR(180) NOT NULL DEFAULT 'Career Copilot', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT fk_ai_conv_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS ai_messages (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, conversation_id BIGINT UNSIGNED NOT NULL, role VARCHAR(20) NOT NULL, content LONGTEXT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_ai_msg_conv(conversation_id,created_at), CONSTRAINT fk_ai_msg_conv FOREIGN KEY(conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE) ENGINE=InnoDB`
];

const config = {
  host: workerData.host || '127.0.0.1', port: Number(workerData.port || 3306),
  user: workerData.user || 'root', password: workerData.password || '',
  database: workerData.database || 'jobai_db', charset: 'utf8mb4',
  timezone: 'Z', dateStrings: true, decimalNumbers: true, multipleStatements: false
};
let connection;
function respond(sab, value, error = false) {
  const bytes = new TextEncoder().encode(JSON.stringify({ value, error }));
  const buffer = new Uint8Array(sab, 8);
  if (bytes.length > buffer.length) {
    const fallback = new TextEncoder().encode(JSON.stringify({ error: true, value: 'Database response exceeded the configured buffer.' }));
    buffer.set(fallback); Atomics.store(new Int32Array(sab), 1, fallback.length);
  } else { buffer.set(bytes); Atomics.store(new Int32Array(sab), 1, bytes.length); }
  Atomics.store(new Int32Array(sab), 0, 1); Atomics.notify(new Int32Array(sab), 0);
}

try {
  const bootstrap = await mysql.createConnection({ host: config.host, port: config.port, user: config.user, password: config.password, charset: config.charset });
  await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${config.database.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await bootstrap.end();
  connection = await mysql.createConnection(config);
  await connection.query("SET time_zone = '+00:00'");
  for (const statement of schema) await connection.query(statement);
  const readyView = new Int32Array(workerData.readySab); Atomics.store(readyView, 0, 1); Atomics.notify(readyView, 0);
} catch (error) {
  const readyView = new Int32Array(workerData.readySab); const msg = new TextEncoder().encode(error.message); new Uint8Array(workerData.readySab, 4).set(msg.slice(0, 4000)); Atomics.store(readyView, 0, -1); Atomics.notify(readyView, 0);
}

parentPort.on('message', async ({ sql, params, sab, control }) => {
  try {
    if (!connection) throw new Error('MySQL connection is not available. Check MYSQL_* settings and start MySQL.');
    if (control === 'begin') { await connection.beginTransaction(); respond(sab, { ok: true }); return; }
    if (control === 'commit') { await connection.commit(); respond(sab, { ok: true }); return; }
    if (control === 'rollback') { await connection.rollback(); respond(sab, { ok: true }); return; }
    const useQuery = /^\s*(CREATE|DROP)\s+TEMPORARY\b/i.test(sql);
    const [result] = useQuery ? await connection.query(sql, params || []) : await connection.execute(sql, params || []);
    respond(sab, Array.isArray(result) ? result : { lastInsertRowid: Number(result.insertId || 0), changes: result.affectedRows || 0 });
  } catch (error) { respond(sab, error.message, true); }
});
