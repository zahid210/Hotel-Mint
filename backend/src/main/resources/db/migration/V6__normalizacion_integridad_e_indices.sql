-- =============================================================
-- V6: Normalización 3FN, integridad relacional, inmutabilidad
--     de auditoría, constraints CHECK e índices compuestos.
-- =============================================================

-- 1. Eliminar dependencia transitiva pedidos.habitacion_id (3FN)
--    La habitación se resuelve siempre desde pedidos.reserva_id -> reservas.habitacion_id.
ALTER TABLE pedidos
    DROP FOREIGN KEY fk_pedidos_habitacion,
    DROP INDEX fk_pedidos_habitacion,
    DROP COLUMN habitacion_id;

-- 2. Congelar nombre del producto en pedido_items (snapshot histórico)
ALTER TABLE pedido_items
    ADD COLUMN nombre_item VARCHAR(100) NULL AFTER menu_item_id;

UPDATE pedido_items pi
JOIN menu_items m ON m.id = pi.menu_item_id
SET pi.nombre_item = m.nombre
WHERE pi.nombre_item IS NULL;

ALTER TABLE pedido_items
    MODIFY COLUMN nombre_item VARCHAR(100) NOT NULL;

-- 3. Clave natural compuesta en huespedes (tipo_documento, nro_documento) + updated_at
UPDATE huespedes SET created_at = NOW() WHERE created_at IS NULL;

ALTER TABLE huespedes
    DROP INDEX nro_documento,
    ADD UNIQUE KEY uk_huespedes_tipo_nro (tipo_documento, nro_documento),
    MODIFY COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER created_at,
    ADD INDEX idx_huespedes_apellido_nombre (apellido, nombre);

-- 4. Usuarios: renombrar índice legado `email` -> `uk_usuarios_username` + updated_at
UPDATE usuarios SET created_at = NOW() WHERE created_at IS NULL;

ALTER TABLE usuarios
    DROP INDEX email,
    ADD UNIQUE KEY uk_usuarios_username (username),
    MODIFY COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER created_at;

-- 5. Backfill y endurecimiento NOT NULL en tablas base y control de versiones
UPDATE habitaciones
SET version    = COALESCE(version, 0),
    created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW());

ALTER TABLE habitaciones
    MODIFY COLUMN version BIGINT NOT NULL DEFAULT 0,
    MODIFY COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE reservas r
JOIN habitaciones h ON h.id = r.habitacion_id
SET r.version               = COALESCE(r.version, 0),
    r.precio_noche_acordado = COALESCE(r.precio_noche_acordado, h.precio_noche),
    r.horas_extra           = COALESCE(r.horas_extra, 0),
    r.cargo_horas_extra     = COALESCE(r.cargo_horas_extra, 0.00),
    r.total_consumo         = COALESCE(r.total_consumo, 0.00),
    r.created_at            = COALESCE(r.created_at, NOW()),
    r.updated_at            = COALESCE(r.updated_at, NOW());

ALTER TABLE reservas
    MODIFY COLUMN version BIGINT NOT NULL DEFAULT 0,
    MODIFY COLUMN precio_noche_acordado DECIMAL(10, 2) NOT NULL,
    MODIFY COLUMN horas_extra INT NOT NULL DEFAULT 0,
    MODIFY COLUMN cargo_horas_extra DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    MODIFY COLUMN total_consumo DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    MODIFY COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE menu_items
SET created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW());

ALTER TABLE menu_items
    MODIFY COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD UNIQUE KEY uk_menu_items_nombre (nombre);

UPDATE pedidos
SET version    = COALESCE(version, 0),
    created_at = COALESCE(created_at, NOW()),
    updated_at = COALESCE(updated_at, NOW());

ALTER TABLE pedidos
    MODIFY COLUMN version BIGINT NOT NULL DEFAULT 0,
    MODIFY COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE pagos SET fecha_pago = NOW() WHERE fecha_pago IS NULL;

ALTER TABLE pagos
    ADD COLUMN version BIGINT NOT NULL DEFAULT 0 AFTER id,
    MODIFY COLUMN fecha_pago DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE sesiones_usuario SET version = 0 WHERE version IS NULL;

ALTER TABLE sesiones_usuario
    MODIFY COLUMN version BIGINT NOT NULL DEFAULT 0;

-- 6. Auditoría: FK opcional usuario_id + inmutabilidad a nivel de BD
ALTER TABLE auditorias
    ADD COLUMN usuario_id UUID NULL AFTER actor,
    ADD CONSTRAINT fk_auditorias_usuario
        FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL;

CREATE TRIGGER trg_auditorias_no_update
BEFORE UPDATE ON auditorias
FOR EACH ROW
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Los registros de auditoria son inmutables';

CREATE TRIGGER trg_auditorias_no_delete
BEFORE DELETE ON auditorias
FOR EACH ROW
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Los registros de auditoria no pueden eliminarse';

-- 7. Constraints CHECK de dominio e invariantes financieras
ALTER TABLE habitaciones
    ADD CONSTRAINT chk_hab_piso      CHECK (piso >= 1),
    ADD CONSTRAINT chk_hab_capacidad CHECK (capacidad > 0),
    ADD CONSTRAINT chk_hab_precio    CHECK (precio_noche > 0),
    ADD CONSTRAINT chk_hab_tipo      CHECK (tipo IN ('SIMPLE', 'DOBLE', 'SUITE', 'FAMILIAR')),
    ADD CONSTRAINT chk_hab_estado    CHECK (estado IN ('LIBRE', 'OCUPADA', 'MANTENIMIENTO', 'LIMPIEZA'));

ALTER TABLE huespedes
    ADD CONSTRAINT chk_huesped_tipo_doc CHECK (tipo_documento IN ('DNI', 'PASAPORTE', 'CE'));

ALTER TABLE usuarios
    ADD CONSTRAINT chk_usuario_rol CHECK (rol IN ('ADMIN', 'RECEPCIONISTA', 'LIMPIEZA'));

ALTER TABLE reservas
    ADD CONSTRAINT chk_reserva_fechas          CHECK (fecha_salida > fecha_entrada),
    ADD CONSTRAINT chk_reserva_huespedes       CHECK (num_huespedes > 0),
    ADD CONSTRAINT chk_reserva_horas_extra     CHECK (horas_extra >= 0),
    ADD CONSTRAINT chk_reserva_cargo_extra     CHECK (cargo_horas_extra >= 0),
    ADD CONSTRAINT chk_reserva_precio_acordado CHECK (precio_noche_acordado >= 0),
    ADD CONSTRAINT chk_reserva_total_consumo   CHECK (total_consumo >= 0),
    ADD CONSTRAINT chk_reserva_estado          CHECK (estado IN ('PENDIENTE', 'CONFIRMADA', 'CHECKIN', 'CHECKOUT', 'CANCELADA'));

ALTER TABLE menu_items
    ADD CONSTRAINT chk_menu_precio CHECK (precio > 0);

ALTER TABLE pedidos
    ADD CONSTRAINT chk_pedido_total  CHECK (total >= 0),
    ADD CONSTRAINT chk_pedido_estado CHECK (estado IN ('PENDIENTE', 'ENTREGADO', 'CANCELADO'));

ALTER TABLE pedido_items
    ADD CONSTRAINT chk_pedido_item_cantidad CHECK (cantidad > 0),
    ADD CONSTRAINT chk_pedido_item_precio   CHECK (precio_unitario >= 0),
    ADD CONSTRAINT chk_pedido_item_subtotal CHECK (subtotal >= 0);

ALTER TABLE pagos
    ADD CONSTRAINT chk_pago_monto  CHECK (monto > 0),
    ADD CONSTRAINT chk_pago_metodo CHECK (metodo_pago IN ('EFECTIVO', 'TARJETA', 'TRANSFERENCIA')),
    ADD CONSTRAINT chk_pago_estado CHECK (estado_pago IN ('PENDIENTE', 'PAGADO'));

ALTER TABLE sesiones_usuario
    ADD CONSTRAINT chk_sesion_expira CHECK (expires_at > created_at);

-- 8. Índices compuestos alineados con las consultas más frecuentes
CREATE INDEX idx_reservas_hab_estado_fechas
    ON reservas (habitacion_id, estado, fecha_entrada, fecha_salida);

CREATE INDEX idx_reservas_estado_salida_entrada
    ON reservas (estado, fecha_salida, fecha_entrada);

CREATE INDEX idx_reservas_fechas_estado
    ON reservas (fecha_entrada, fecha_salida, estado);

CREATE INDEX idx_pagos_reserva_estado_monto
    ON pagos (reserva_id, estado_pago, monto);

CREATE INDEX idx_pagos_reserva_fecha
    ON pagos (reserva_id, fecha_pago);

CREATE INDEX idx_pagos_fecha_estado
    ON pagos (fecha_pago, estado_pago);

CREATE INDEX idx_pedidos_reserva_estado_created
    ON pedidos (reserva_id, estado, created_at, total);

CREATE INDEX idx_auditorias_entidad_accion_created
    ON auditorias (entidad, accion, created_at);

CREATE INDEX idx_auditorias_entidad_id
    ON auditorias (entidad, entidad_id);

CREATE INDEX idx_sesiones_revoked_at
    ON sesiones_usuario (revoked_at);

CREATE INDEX idx_sesiones_usuario_revoked
    ON sesiones_usuario (usuario_id, revoked_at);
