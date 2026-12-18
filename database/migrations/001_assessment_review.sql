-- Additive migration: secure, server-graded assessment attempts and review snapshots.
CREATE TABLE IF NOT EXISTS assessment_attempt_details (
  id CHAR(36) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  topic_id VARCHAR(80) NOT NULL,
  topic_name VARCHAR(140) NOT NULL,
  question_snapshot LONGTEXT NOT NULL,
  submitted_answers LONGTEXT NULL,
  score INT NULL,
  total INT NOT NULL,
  percentage INT NULL,
  duration_seconds INT NULL,
  status ENUM('in_progress','submitted') NOT NULL DEFAULT 'in_progress',
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at DATETIME NULL,
  PRIMARY KEY (id),
  INDEX idx_assessment_user (user_id, started_at),
  CONSTRAINT fk_assessment_detail_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
