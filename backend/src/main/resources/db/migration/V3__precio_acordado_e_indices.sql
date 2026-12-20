-- ============================================================
-- V3__precio_acordado_e_indices.sql
-- Congela la tarifa por noche al momento de la reserva y agrega
-- índices operativos para listados, reportes y auditoría.
-- ============================================================

ALTER TABLE reservas
    ADD COLUMN precio_noche_acordado DECIMAL(10, 2);

UPDATE reservas r
JOIN habitaciones h ON h.id = r.habitacion_id
SET r.precio_noche_acordado = h.precio_noche
WHERE r.precio_noche_acordado IS NULL;

CREATE INDEX idx_reservas_estado_fechas ON reservas (estado, fecha_entrada, fecha_salida);
CREATE INDEX idx_reservas_checkout_real ON reservas (checkout_real);
CREATE INDEX idx_pedidos_estado_created ON pedidos (estado, created_at);
CREATE INDEX idx_auditorias_created_at ON auditorias (created_at);
CREATE INDEX idx_idempotencia_created_at ON idempotencia_claves (created_at);
