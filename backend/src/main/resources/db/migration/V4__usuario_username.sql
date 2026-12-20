-- Renombra email a username en usuarios (autenticación por nombre de usuario)
ALTER TABLE usuarios CHANGE COLUMN email username VARCHAR(100) NOT NULL;
