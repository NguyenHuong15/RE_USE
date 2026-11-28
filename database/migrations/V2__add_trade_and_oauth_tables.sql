-- Flyway V2: Bổ sung bảng giao dịch tích hợp và liên kết OAuth (Google / Facebook)

CREATE TABLE IF NOT EXISTS marketplace_trade_state (
  id INT PRIMARY KEY,
  snapshot LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO marketplace_trade_state (id, snapshot) VALUES (1, '{}');

CREATE TABLE IF NOT EXISTS user_oauth_accounts (
  provider VARCHAR(16) NOT NULL,
  provider_id VARBINARY(255) NOT NULL,
  user_id INT NOT NULL,
  PRIMARY KEY (provider, provider_id),
  UNIQUE KEY uq_oauth_user_provider (user_id, provider),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
