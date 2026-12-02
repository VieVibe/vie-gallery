package cn.vie.vibe.gallery.application;

import cn.vie.vibe.gallery.domain.StorageObject;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StorageObjectRepository {
    StorageObject save(StorageObject object);

    Optional<StorageObject> findById(UUID tenantId, UUID objectId);

    default List<StorageObject> findByIds(UUID tenantId, List<UUID> objectIds) {
        return objectIds.stream().distinct().map(id -> findById(tenantId, id))
                .flatMap(Optional::stream).toList();
    }

    int markReady(UUID tenantId, UUID objectId, String thumbnailKey, Integer width, Integer height);

    int markFailed(UUID tenantId, UUID objectId);

    int softDelete(UUID tenantId, UUID objectId);

    default List<StorageObject> findStaleUploading(Instant threshold, int limit) {
        return List.of();
    }

    default List<StorageObject> findOrphanObjects(Instant threshold, int limit) {
        return List.of();
    }
}
