-- ============================================================
-- V2__sesiones_usuario.sql
-- Sesiones server-side para refresh tokens rotatorios y revocación.
-- ============================================================

CREATE TABLE IF NOT EXISTS sesiones_usuario (
    id UUID PRIMARY KEY,
    version BIGINT DEFAULT 0,
    usuario_id UUID NOT NULL,
    refresh_jti UUID NOT NULL,
    created_at DATETIME NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME,
    last_used_at DATETIME,
    ip VARCHAR(45),
    user_agent VARCHAR(255),
    CONSTRAINT fk_sesiones_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE UNIQUE INDEX uk_sesiones_refresh_jti ON sesiones_usuario (refresh_jti);
CREATE INDEX idx_sesiones_usuario ON sesiones_usuario (usuario_id);
CREATE INDEX idx_sesiones_expira ON sesiones_usuario (expires_at);
