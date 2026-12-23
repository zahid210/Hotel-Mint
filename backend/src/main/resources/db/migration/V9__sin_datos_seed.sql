-- Elimina los tipos de habitación base insertados por V7 únicamente si no tienen habitaciones asociadas,
-- garantizando que toda instalación nueva comience 100% limpia sin datos de prueba.
DELETE t FROM tipos_habitacion t
LEFT JOIN habitaciones h ON h.tipo_habitacion_id = t.id
WHERE h.id IS NULL
  AND t.nombre IN ('Simple', 'Doble', 'Familiar', 'Suite');
