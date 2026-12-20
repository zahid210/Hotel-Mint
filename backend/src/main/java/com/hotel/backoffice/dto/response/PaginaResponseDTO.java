package com.hotel.backoffice.dto.response;

import org.springframework.data.domain.Page;

import java.util.List;

/**
 * Representación JSON estable para respuestas paginadas, evitando la
 * serialización directa de PageImpl.
 */
public record PaginaResponseDTO<T>(
        List<T> content,
        long    totalElements,
        int     totalPages,
        int     number,
        int     size,
        boolean first,
        boolean last
) {
    public static <T> PaginaResponseDTO<T> from(Page<T> page) {
        return new PaginaResponseDTO<>(
                page.getContent(),
                page.getTotalElements(),
                page.getTotalPages(),
                page.getNumber(),
                page.getSize(),
                page.isFirst(),
                page.isLast()
        );
    }
}
