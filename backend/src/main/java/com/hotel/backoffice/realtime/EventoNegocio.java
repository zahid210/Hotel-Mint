package com.hotel.backoffice.realtime;

import java.util.Set;

/**
 * Evento interno ligero publicado al confirmar una transacción de negocio.
 * Solo transporta los nombres de temas afectados (sin PII ni datos sensibles).
 */
public record EventoNegocio(Set<String> temas) {}
