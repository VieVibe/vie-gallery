package cn.vie.vibe.gallery.application;

import cn.vie.vibe.gallery.domain.PhotoAssetVariant;
import cn.vie.vibe.gallery.domain.VariantKind;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PhotoAssetVariantRepository {
    PhotoAssetVariant upsert(PhotoAssetVariant variant);
    List<PhotoAssetVariant> findByPhoto(UUID tenantId, UUID photoId);
    default List<PhotoAssetVariant> findByPhotos(UUID tenantId, List<UUID> photoIds) {
        return photoIds.stream().distinct().flatMap(id -> findByPhoto(tenantId, id).stream()).toList();
    }
    Optional<PhotoAssetVariant> findReadyByPhotoAndKind(UUID tenantId, UUID photoId, VariantKind kind);
    int markFailed(UUID tenantId, UUID photoId, VariantKind kind);
    int softDelete(UUID tenantId, UUID photoId, VariantKind kind);

    default List<PreviewCandidate> findMissingPreviews(UUID afterPhotoId, int limit) {
        return List.of();
    }

    record PreviewCandidate(UUID tenantId, UUID photoId, UUID storageObjectId, String sourceKey, String sourceType) {}
}
