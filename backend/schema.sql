-- Nodenote E2EE Sync Schema for InfinityFree MySQL / MariaDB
-- Import this file via phpMyAdmin in your InfinityFree control panel.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  enc_salt VARCHAR(64) NOT NULL,
  public_key_json TEXT NOT NULL,
  encrypted_private_key_json TEXT NOT NULL,
  created_at BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at BIGINT UNSIGNED NOT NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  INDEX idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vaults (
  user_id BIGINT UNSIGNED PRIMARY KEY,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  iv VARCHAR(32) NOT NULL,
  ciphertext MEDIUMTEXT NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  CONSTRAINT fk_vaults_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shared_notes (
  id VARCHAR(64) PRIMARY KEY,
  owner_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  iv VARCHAR(32) NOT NULL,
  ciphertext MEDIUMTEXT NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  updated_by VARCHAR(32) NOT NULL,
  INDEX idx_shared_owner (owner_id),
  CONSTRAINT fk_shared_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shared_note_members (
  shared_note_id VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  wrapped_key_json TEXT NOT NULL,
  added_at BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (shared_note_id, user_id),
  INDEX idx_member_user (user_id),
  CONSTRAINT fk_member_note FOREIGN KEY (shared_note_id) REFERENCES shared_notes(id) ON DELETE CASCADE,
  CONSTRAINT fk_member_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket VARCHAR(96) PRIMARY KEY,
  attempts INT UNSIGNED NOT NULL DEFAULT 1,
  window_start INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Attachments are opaque, independently authenticated chunks. Keys and MIME
-- types stay inside the clients. Reimporting this schema upgrades older sites.
CREATE TABLE IF NOT EXISTS vault_media (
  user_id BIGINT UNSIGNED NOT NULL,
  media_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  part_index SMALLINT UNSIGNED NOT NULL,
  part_count SMALLINT UNSIGNED NOT NULL,
  iv BINARY(12) NOT NULL,
  ciphertext MEDIUMBLOB NOT NULL,
  PRIMARY KEY (user_id, media_id, part_index),
  CONSTRAINT fk_media_vault FOREIGN KEY (user_id) REFERENCES vaults(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shared_media (
  shared_note_id VARCHAR(64) NOT NULL,
  media_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  part_index SMALLINT UNSIGNED NOT NULL,
  part_count SMALLINT UNSIGNED NOT NULL,
  iv BINARY(12) NOT NULL,
  ciphertext MEDIUMBLOB NOT NULL,
  PRIMARY KEY (shared_note_id, media_id, part_index),
  CONSTRAINT fk_media_note FOREIGN KEY (shared_note_id) REFERENCES shared_notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
