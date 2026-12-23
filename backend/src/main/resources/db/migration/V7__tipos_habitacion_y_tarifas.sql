-- =============================================================
-- V7: Normalización 3FN de tipos de habitación y tarifas base.
--     - Crea catálogo extensible `tipos_habitacion` (tarifa base + capacidad).
--     - Enlaza `habitaciones.tipo_habitacion_id` (FK ON DELETE RESTRICT).
--     - Permite `precio_personalizado` opcional por habitación (override);
--       si es NULL, hereda automáticamente `tipos_habitacion.precio_base`.
-- =============================================================

-- 1. Catálogo de tipos de habitación
CREATE TABLE tipos_habitacion (
    id          INT            AUTO_INCREMENT PRIMARY KEY,
    nombre      VARCHAR(50)    NOT NULL,
    capacidad   INT            NOT NULL,
    precio_base DECIMAL(10, 2) NOT NULL,
    descripcion VARCHAR(255)   NULL,
    created_at  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_tipos_habitacion_nombre (nombre),
    CONSTRAINT chk_tipo_hab_capacidad CHECK (capacidad BETWEEN 1 AND 10),
    CONSTRAINT chk_tipo_hab_precio    CHECK (precio_base > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Poblar catálogo desde las habitaciones existentes (conservando tarifas base reales)
INSERT INTO tipos_habitacion (nombre, capacidad, precio_base, descripcion)
SELECT
    CASE UPPER(tipo)
        WHEN 'SIMPLE'   THEN 'Simple'
        WHEN 'DOBLE'    THEN 'Doble'
        WHEN 'FAMILIAR' THEN 'Familiar'
        WHEN 'SUITE'    THEN 'Suite'
        ELSE tipo
    END,
    MAX(capacidad),
    MIN(precio_noche),
    CASE UPPER(tipo)
        WHEN 'SIMPLE'   THEN 'Habitación estándar individual o pareja'
        WHEN 'DOBLE'    THEN 'Habitación amplia con dos camas'
        WHEN 'FAMILIAR' THEN 'Habitación espaciosa para grupos o familias'
        WHEN 'SUITE'    THEN 'Habitación superior con mayor confort'
        ELSE NULL
    END
FROM habitaciones
GROUP BY UPPER(tipo);

-- Garantizar los 4 tipos base si la base de datos estaba vacía
INSERT IGNORE INTO tipos_habitacion (nombre, capacidad, precio_base, descripcion) VALUES
    ('Simple',   2,  80.00, 'Habitación estándar individual o pareja'),
    ('Doble',    4, 120.00, 'Habitación amplia con dos camas'),
    ('Familiar', 6, 180.00, 'Habitación espaciosa para grupos o familias'),
    ('Suite',    2, 250.00, 'Habitación superior con mayor confort');

-- 3. Añadir FK `tipo_habitacion_id` y `precio_personalizado` en habitaciones
ALTER TABLE habitaciones
    ADD COLUMN tipo_habitacion_id   INT            NULL AFTER piso,
    ADD COLUMN precio_personalizado DECIMAL(10, 2) NULL AFTER precio_noche;

-- 4. Backfill de FK y detección automática de tarifas personalizadas (ej. piso 5)
UPDATE habitaciones h
JOIN tipos_habitacion t ON UPPER(h.tipo) = UPPER(t.nombre)
SET h.tipo_habitacion_id   = t.id,
    h.precio_personalizado = CASE
        WHEN h.precio_noche <> t.precio_base THEN h.precio_noche
        ELSE NULL
    END;

-- 5. Eliminar columnas redundantes (3FN), endurecer FK e índices por piso/tipo
ALTER TABLE habitaciones
    DROP CONSTRAINT chk_hab_tipo,
    DROP CONSTRAINT chk_hab_capacidad,
    DROP CONSTRAINT chk_hab_precio,
    DROP COLUMN tipo,
    DROP COLUMN capacidad,
    DROP COLUMN precio_noche,
    MODIFY COLUMN tipo_habitacion_id INT NOT NULL,
    ADD CONSTRAINT fk_habitaciones_tipo
        FOREIGN KEY (tipo_habitacion_id) REFERENCES tipos_habitacion (id) ON DELETE RESTRICT,
    ADD CONSTRAINT chk_hab_precio_personalizado
        CHECK (precio_personalizado IS NULL OR precio_personalizado > 0),
    ADD INDEX idx_habitaciones_piso_numero (piso, numero),
    ADD INDEX idx_habitaciones_tipo_id (tipo_habitacion_id);
