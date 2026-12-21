package com.hotel.backoffice.service;

import com.hotel.backoffice.entity.IdempotenciaClave;
import com.hotel.backoffice.repository.IdempotenciaClaveRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.util.Optional;
import java.util.function.Function;
import java.util.function.Supplier;

@Slf4j
@Service
@RequiredArgsConstructor
public class IdempotenciaService {

    public static final int MAX_KEY_LENGTH = 100;

    private final IdempotenciaClaveRepository repo;
    private final JsonMapper jsonMapper;

    @Transactional(readOnly = true)
    public Optional<IdempotenciaClave> buscar(String clave) {
        if (clave == null || clave.isBlank()) return Optional.empty();
        String normalizada = validarClave(clave);
        return repo.findById(normalizada);
    }

    @Transactional
    public void registrar(String clave, String entidad, String recursoId, int statusCode, Object respuesta) {
        if (clave == null || clave.isBlank()) return;
        String normalizada = validarClave(clave);
        String json = jsonMapper.writeValueAsString(respuesta);
        IdempotenciaClave registro = IdempotenciaClave.builder()
                .clave(normalizada)
                .entidad(entidad)
                .recursoId(recursoId)
                .statusCode(statusCode)
                .respuestaJson(json)
                .build();
        repo.saveAndFlush(registro);
    }

    /**
     * Ejecuta la operación y registra la clave de idempotencia en una única
     * transacción atómica, validando longitud y coincidencia de entidad.
     */
    @Transactional
    public <T> ResponseEntity<T> ejecutar(
            String idempotencyKey,
            String entidad,
            int statusCode,
            Class<T> targetClass,
            Function<T, String> idExtractor,
            Supplier<T> accion) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return ResponseEntity.status(statusCode).body(accion.get());
        }

        String normalizada = validarClave(idempotencyKey);
        Optional<IdempotenciaClave> existente = repo.findById(normalizada);
        if (existente.isPresent()) {
            IdempotenciaClave registro = existente.get();
            if (!entidad.equals(registro.getEntidad())) {
                throw new IllegalStateException(
                        "La clave de idempotencia ya fue utilizada para otra operación.");
            }
            T cached = deserializar(registro.getRespuestaJson(), targetClass);
            return ResponseEntity.status(registro.getStatusCode()).body(cached);
        }

        T resultado = accion.get();
        try {
            registrar(normalizada, entidad, idExtractor.apply(resultado), statusCode, resultado);
        } catch (DataIntegrityViolationException ex) {
            // Carrera concurrente con la misma clave: devolver la respuesta ya persistida
            Optional<IdempotenciaClave> yaGuardada = repo.findById(normalizada);
            if (yaGuardada.isPresent()) {
                IdempotenciaClave registro = yaGuardada.get();
                if (!entidad.equals(registro.getEntidad())) {
                    throw new IllegalStateException(
                            "La clave de idempotencia ya fue utilizada para otra operación.");
                }
                T cached = deserializar(registro.getRespuestaJson(), targetClass);
                return ResponseEntity.status(registro.getStatusCode()).body(cached);
            }
            throw ex;
        }
        return ResponseEntity.status(statusCode).body(resultado);
    }

    public <T> T deserializar(String json, Class<T> targetClass) {
        try {
            return jsonMapper.readValue(json, targetClass);
        } catch (Exception e) {
            throw new RuntimeException("Error al deserializar respuesta idempotente", e);
        }
    }

    private static String validarClave(String clave) {
        String trimmed = clave.trim();
        if (trimmed.length() > MAX_KEY_LENGTH) {
            throw new IllegalArgumentException(
                    "La cabecera Idempotency-Key no puede exceder " + MAX_KEY_LENGTH + " caracteres.");
        }
        return trimmed;
    }
}
