-- Motivo operativo opcional cuando una habitación pasa a MANTENIMIENTO
ALTER TABLE habitaciones
    ADD COLUMN nota_mantenimiento VARCHAR(255) NULL AFTER descripcion;
