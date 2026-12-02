package cn.vie.vibe.gallery.application;

import cn.vie.vibe.gallery.domain.*;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * 公开访问门面，处理公开展示和密码解锁逻辑。
 */
public class PublicAccessFacade {
    private static final int MAX_PAGE_SIZE = 100;
    private static final Duration SHARE_LINK_TOUCH_INTERVAL = Duration.ofMinutes(5);
    private static final ObjectMapper CONFIG_MAPPER = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

    private final GalleryRepository galleryRepository;
    private final ShareLinkRepository shareLinkRepository;
    private final PhotoRepository photoRepository;
    private final StorageObjectRepository storageObjectRepository;
    private final ObjectStoragePort objectStoragePort;
    private final PasswordHasher passwordHasher;
    private final PhotoAssetVariantRepository assetVariants;
    private final TokenGenerator tokenGenerator;
    private final CreatorPreviewTokens previewTokens;
    private final ViewerConfigVersionRepository configVersions;

    public PublicAccessFacade(
            GalleryRepository galleryRepository,
            ShareLinkRepository shareLinkRepository,
            PhotoRepository photoRepository,
            StorageObjectRepository storageObjectRepository,
            ObjectStoragePort objectStoragePort,
            PasswordHasher passwordHasher,
            TokenGenerator tokenGenerator
    ) {
        this(galleryRepository, shareLinkRepository, photoRepository, storageObjectRepository,
                objectStoragePort, passwordHasher, tokenGenerator, null, null, null);
    }

    public PublicAccessFacade(
            GalleryRepository galleryRepository,
            ShareLinkRepository shareLinkRepository,
            PhotoRepository photoRepository,
            StorageObjectRepository storageObjectRepository,
            ObjectStoragePort objectStoragePort,
            PasswordHasher passwordHasher,
            TokenGenerator tokenGenerator,
            PhotoAssetVariantRepository assetVariants
    ) {
        this(galleryRepository, shareLinkRepository, photoRepository, storageObjectRepository,
                objectStoragePort, passwordHasher, tokenGenerator, assetVariants, null, null);
    }

    public PublicAccessFacade(
            GalleryRepository galleryRepository,
            ShareLinkRepository shareLinkRepository,
            PhotoRepository photoRepository,
            StorageObjectRepository storageObjectRepository,
            ObjectStoragePort objectStoragePort,
            PasswordHasher passwordHasher,
            TokenGenerator tokenGenerator,
            PhotoAssetVariantRepository assetVariants,
            CreatorPreviewTokens previewTokens
    ) {
        this(galleryRepository, shareLinkRepository, photoRepository, storageObjectRepository,
                objectStoragePort, passwordHasher, tokenGenerator, assetVariants, previewTokens, null);
    }

    public PublicAccessFacade(
            GalleryRepository galleryRepository,
            ShareLinkRepository shareLinkRepository,
            PhotoRepository photoRepository,
            StorageObjectRepository storageObjectRepository,
            ObjectStoragePort objectStoragePort,
            PasswordHasher passwordHasher,
            TokenGenerator tokenGenerator,
            PhotoAssetVariantRepository assetVariants,
            CreatorPreviewTokens previewTokens,
            ViewerConfigVersionRepository configVersions
    ) {
        this.galleryRepository = galleryRepository;
        this.shareLinkRepository = shareLinkRepository;
        this.photoRepository = photoRepository;
        this.storageObjectRepository = storageObjectRepository;
        this.objectStoragePort = objectStoragePort;
        this.passwordHasher = passwordHasher;
        this.tokenGenerator = tokenGenerator;
        this.assetVariants = assetVariants;
        this.previewTokens = previewTokens;
        this.configVersions = configVersions;
    }

    /**
     * 解析公开相册状态。
     */
    public PublicGalleryView resolvePublicGallery(String slug, String shareToken) {
        return resolvePublicGallery(slug, shareToken, null);
    }

    public PublicGalleryView resolvePublicGallery(String slug, String shareToken, UUID publicSessionGalleryId) {
        return resolvePublicGallery(slug, shareToken, toUnlockSession(publicSessionGalleryId, null), null);
    }

    public PublicGalleryView resolvePublicGallery(
            String slug,
            String shareToken,
            PublicUnlockSession unlockSession,
            String previewToken
    ) {
        Gallery gallery = findGallery(slug, previewToken);
        Instant now = Instant.now();
        PublicAccessState accessState = determineAccessState(gallery, shareToken, unlockSession, previewToken, now);
        boolean canExposePhotos = accessState == PublicAccessState.READY;
        int photoCount = canExposePhotos
                ? photoRepository.countPublicReadyByGalleryId(gallery.tenantId(), gallery.id())
                : 0;

        return new PublicGalleryView(
                gallery.slug(),
                gallery.name(),
                gallery.visibility(),
                accessState,
                photoCount > 0 ? findCover(gallery) : null,
                photoCount
        );
    }

    /** Compatibility overload used by older call sites/tests. */
    public PublicGalleryView resolvePublicGallery(
            String slug,
            String shareToken,
            UUID publicSessionGalleryId,
            String previewToken
    ) {
        return resolvePublicGallery(slug, shareToken, toUnlockSession(publicSessionGalleryId, null), previewToken);
    }

    /**
     * 解锁密码相册，并返回带密码指纹的会话证明供 Controller 写入 Session。
     */
    public PublicUnlockSession unlockGallery(String slug, String shareToken, String password) {
        Gallery gallery = findGallery(slug, null);

        if (gallery.visibility() != GalleryVisibility.PASSWORD) {
            throw new DomainException("INVALID_OPERATION", "Gallery does not require password");
        }

        if (shareToken != null && !shareToken.isBlank()) {
            validateShareToken(shareToken, gallery.id(), Instant.now());
        }
        if (gallery.passwordHash() == null || !passwordHasher.matches(password, gallery.passwordHash())) {
            throw PublicAccessException.passwordInvalid();
        }

        return new PublicUnlockSession(gallery.id(), passwordFingerprint(gallery.passwordHash()));
    }

    /**
     * 验证公开 Viewer 配置的访问权限。
     */
    public void validateViewerConfigAccess(String slug, String shareToken, UUID publicSessionGalleryId) {
        validateViewerConfigAccess(slug, shareToken, toUnlockSession(publicSessionGalleryId, null), null);
    }

    public void validateViewerConfigAccess(
            String slug,
            String shareToken,
            PublicUnlockSession unlockSession,
            String previewToken
    ) {
        Gallery gallery = findGallery(slug, previewToken);
        validatePublicAccess(gallery, shareToken, unlockSession, previewToken, Instant.now());
    }

    public void validateViewerConfigAccess(
            String slug,
            String shareToken,
            UUID publicSessionGalleryId,
            String previewToken
    ) {
        validateViewerConfigAccess(slug, shareToken, toUnlockSession(publicSessionGalleryId, null), previewToken);
    }

    public boolean allowsCreatorPreview(String slug, String previewToken) {
        return galleryRepository.findBySlug(slug)
                .filter(g -> !g.deleted())
                .filter(g -> allowsPreview(g, previewToken))
                .isPresent();
    }

    /**
     * 列出公开照片。READY 过滤和 total 由 Repository/Facade 统一保证。
     */
    public PublicPhotoPage listPublicPhotos(
            String slug,
            String shareToken,
            UUID publicSessionGalleryId,
            int page,
            int pageSize
    ) {
        return listPublicPhotos(slug, shareToken, toUnlockSession(publicSessionGalleryId, null), null, page, pageSize);
    }

    public PublicPhotoPage listPublicPhotos(
            String slug,
            String shareToken,
            PublicUnlockSession unlockSession,
            String previewToken,
            int page,
            int pageSize
    ) {
        validatePage(page, pageSize);
        Gallery gallery = findGallery(slug, previewToken);
        validatePublicAccess(gallery, shareToken, unlockSession, previewToken, Instant.now());

        long offsetLong = (long) page * pageSize;
        if (offsetLong > Integer.MAX_VALUE) {
            throw new DomainException("INVALID_PAGE", "Page is out of range");
        }

        int total = photoRepository.countPublicReadyByGalleryId(gallery.tenantId(), gallery.id());
        List<Photo> photos = photoRepository.findPublicReadyByGalleryId(
                gallery.tenantId(),
                gallery.id(),
                (int) offsetLong,
                pageSize
        );

        if (photos.isEmpty()) return new PublicPhotoPage(List.of(), page, pageSize, total);

        Map<UUID, StorageObject> objects = storageObjectRepository.findByIds(gallery.tenantId(),
                        photos.stream().map(Photo::storageObjectId).distinct().toList()).stream()
                .collect(Collectors.toMap(StorageObject::id, object -> object));
        List<UUID> readyPhotoIds = photos.stream()
                .filter(photo -> objects.containsKey(photo.storageObjectId())
                        && objects.get(photo.storageObjectId()).status() == StorageObjectStatus.READY)
                .map(Photo::id).toList();
        Map<UUID, List<PhotoAssetVariant>> variants = assetVariants == null || readyPhotoIds.isEmpty()
                ? Map.of()
                : assetVariants.findByPhotos(gallery.tenantId(), readyPhotoIds).stream()
                        .collect(Collectors.groupingBy(PhotoAssetVariant::photoId));
        boolean allowDownload = allowVisitorDownload(gallery);
        List<PublicPhotoView> items = photos.stream()
                .map(photo -> toPublicPhoto(photo, objects.get(photo.storageObjectId()),
                        variants.getOrDefault(photo.id(), List.of()), allowDownload))
                .flatMap(Optional::stream)
                .toList();

        return new PublicPhotoPage(items, page, pageSize, total);
    }

    public PublicPhotoPage listPublicPhotos(
            String slug,
            String shareToken,
            UUID publicSessionGalleryId,
            String previewToken,
            int page,
            int pageSize
    ) {
        return listPublicPhotos(slug, shareToken, toUnlockSession(publicSessionGalleryId, null), previewToken, page, pageSize);
    }

    private boolean allowVisitorDownload(Gallery gallery) {
        if (configVersions == null) return false;
        return configVersions.findPublishedByGallery(gallery.tenantId(), gallery.id())
                .map(version -> parseVisitorAllowDownload(version.configJson()))
                .orElse(false);
    }

    static boolean parseVisitorAllowDownload(String configJson) {
        if (configJson == null || configJson.isBlank()) return false;
        try {
            JsonNode root = CONFIG_MAPPER.readTree(configJson);
            return root != null && root.isObject() && root.path("visitorAllowDownload").isBoolean()
                    && root.path("visitorAllowDownload").booleanValue();
        } catch (JsonProcessingException exception) {
            return false;
        }
    }

    private Gallery findGallery(String slug, String previewToken) {
        return galleryRepository.findBySlug(slug)
                .filter(g -> !g.deleted())
                .filter(g -> g.status() == GalleryStatus.PUBLISHED || allowsPreview(g, previewToken))
                .orElseThrow(PublicAccessException::galleryNotFound);
    }

    private boolean allowsPreview(Gallery gallery, String previewToken) {
        if (previewTokens == null || gallery.status() == GalleryStatus.ARCHIVED) return false;
        return previewTokens.resolve(previewToken)
                .filter(galleryId -> galleryId.equals(gallery.id()))
                .isPresent();
    }

    private PublicGalleryView.CoverView findCover(Gallery gallery) {
        if (gallery.coverPhotoId() != null) {
            Optional<PublicGalleryView.CoverView> explicit = photoRepository.findById(gallery.tenantId(), gallery.coverPhotoId())
                    .filter(photo -> photo.galleryId().equals(gallery.id()))
                    .filter(photo -> photo.status() == PhotoStatus.READY)
                    .flatMap(photo -> toCover(gallery, photo));
            if (explicit.isPresent()) return explicit.get();
        }

        return photoRepository.findPublicReadyMarkedCover(gallery.tenantId(), gallery.id())
                .flatMap(photo -> toCover(gallery, photo))
                .or(() -> photoRepository.findPublicReadyByGalleryId(gallery.tenantId(), gallery.id(), 0, 1).stream()
                        .findFirst().flatMap(photo -> toCover(gallery, photo)))
                .orElse(null);
    }

    private Optional<PublicGalleryView.CoverView> toCover(Gallery gallery, Photo photo) {
        return storageObjectRepository.findById(gallery.tenantId(), photo.storageObjectId())
                .filter(object -> object.status() == StorageObjectStatus.READY)
                .map(object -> {
                    String key = object.thumbnailKey() != null ? object.thumbnailKey() : object.objectKey();
                    List<PhotoAssetVariant> variants = readyVariants(photo);
                    PhotoAssetVariant preview = variantOfKind(variants, VariantKind.PREVIEW);
                    PhotoAssetVariant display = variantOfKind(variants, VariantKind.COVER);
                    return new PublicGalleryView.CoverView(
                            objectStoragePort.createReadUrl(key, ObjectStoragePort.DEFAULT_READ_URL_TTL).toString(),
                            object.width() == null ? 0 : object.width(),
                            object.height() == null ? 0 : object.height(),
                            variantUrl(preview), preview == null ? null : preview.width(),
                            variantUrl(display), display == null ? null : display.width()
                    );
                });
    }

    private Optional<PublicPhotoView> toPublicPhoto(Photo photo, StorageObject storageObject,
                                                    List<PhotoAssetVariant> photoVariants, boolean allowDownload) {
        return Optional.ofNullable(storageObject)
                .filter(object -> object.status() == StorageObjectStatus.READY)
                .map(object -> {
                    String key = object.thumbnailKey() != null ? object.thumbnailKey() : object.objectKey();
                    List<PhotoAssetVariant> variants = readyVariants(photo, photoVariants);
                    return new PublicPhotoView(
                            photo.title(),
                            objectStoragePort.createReadUrl(key, ObjectStoragePort.DEFAULT_READ_URL_TTL).toString(),
                            object.width() == null ? 0 : object.width(),
                            object.height() == null ? 0 : object.height(),
                            photo.sortOrder(),
                            allowDownload ? variantUrl(variantOfKind(variants, VariantKind.MEDIUM)) : null,
                            variantUrl(variantOfKind(variants, VariantKind.TEXTURE)),
                            variantUrl(variantOfKind(variants, VariantKind.PREVIEW))
                    );
                });
    }

    private List<PhotoAssetVariant> readyVariants(Photo photo) {
        if (assetVariants == null) return List.of();
        return readyVariants(photo, assetVariants.findByPhoto(photo.tenantId(), photo.id()));
    }

    private List<PhotoAssetVariant> readyVariants(Photo photo, List<PhotoAssetVariant> variants) {
        return variants.stream()
                .filter(variant -> variant.status() == VariantStatus.READY && variant.storageObjectId().equals(photo.storageObjectId()))
                .toList();
    }

    private PhotoAssetVariant variantOfKind(List<PhotoAssetVariant> variants, VariantKind kind) {
        return variants.stream().filter(variant -> variant.kind() == kind).findFirst().orElse(null);
    }

    private String variantUrl(PhotoAssetVariant variant) {
        return variant == null ? null : objectStoragePort.createReadUrl(
                variant.objectKey(), ObjectStoragePort.DEFAULT_READ_URL_TTL).toString();
    }

    private void validatePage(int page, int pageSize) {
        if (page < 0) {
            throw new DomainException("INVALID_PAGE", "Page must be greater than or equal to zero");
        }
        if (pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
            throw new DomainException("INVALID_PAGE_SIZE", "Page size must be between 1 and 100");
        }
    }

    private PublicAccessState determineAccessState(
            Gallery gallery,
            String shareToken,
            PublicUnlockSession unlockSession,
            String previewToken,
            Instant now
    ) {
        if (allowsPreview(gallery, previewToken)) {
            return PublicAccessState.READY;
        }
        return switch (gallery.visibility()) {
            case PUBLIC -> PublicAccessState.READY;
            case PRIVATE -> {
                if (shareToken == null || shareToken.isBlank()) {
                    yield PublicAccessState.SHARE_LINK_REQUIRED;
                }
                try {
                    validateShareToken(shareToken, gallery.id(), now);
                    yield PublicAccessState.READY;
                } catch (PublicAccessException e) {
                    yield PublicAccessState.SHARE_LINK_REQUIRED;
                }
            }
            case PASSWORD -> {
                if (isUnlockSessionValid(gallery, unlockSession)) {
                    yield PublicAccessState.READY;
                }
                yield PublicAccessState.PASSWORD_REQUIRED;
            }
        };
    }

    private ShareLink validateShareToken(String shareToken, UUID galleryId, Instant now) {
        if (shareToken == null || shareToken.isBlank()) {
            throw PublicAccessException.shareLinkRequired();
        }

        // 尝试作为完整 token 查询
        String tokenHash = tokenGenerator.hashToken(shareToken);
        Optional<ShareLink> byToken = shareLinkRepository.findByTokenHash(tokenHash);
        
        // 如果 token 查询失败，尝试作为短码查询
        ShareLink shareLink = byToken.orElseGet(() -> 
            shareLinkRepository.findByShortCode(shareToken)
                .orElseThrow(PublicAccessException::shareLinkInvalid)
        );

        if (!shareLink.getGalleryId().equals(galleryId)) {
            throw PublicAccessException.shareLinkInvalid();
        }
        if (shareLink.isRevoked()) {
            throw PublicAccessException.shareLinkRevoked();
        }
        if (shareLink.isExpired(now)) {
            throw PublicAccessException.shareLinkExpired();
        }

        // 记录最近访问，只有上次访问早于节流阈值时才写库。
        shareLinkRepository.touchLastAccessed(shareLink.getId(), now, now.minus(SHARE_LINK_TOUCH_INTERVAL));
        return shareLink;
    }

    private void validatePublicAccess(
            Gallery gallery,
            String shareToken,
            PublicUnlockSession unlockSession,
            String previewToken,
            Instant now
    ) {
        if (allowsPreview(gallery, previewToken)) {
            return;
        }
        switch (gallery.visibility()) {
            case PUBLIC -> {
                // PUBLIC 相册无需验证。
            }
            case PRIVATE -> validateShareToken(shareToken, gallery.id(), now);
            case PASSWORD -> {
                if (!isUnlockSessionValid(gallery, unlockSession)) {
                    throw PublicAccessException.sessionExpired();
                }
            }
        }
    }

    private boolean isUnlockSessionValid(Gallery gallery, PublicUnlockSession unlockSession) {
        if (unlockSession == null || unlockSession.galleryId() == null) {
            return false;
        }
        if (!unlockSession.galleryId().equals(gallery.id())) {
            return false;
        }
        if (gallery.passwordHash() == null || gallery.passwordHash().isBlank()) {
            return false;
        }
        String expected = passwordFingerprint(gallery.passwordHash());
        return expected.equals(unlockSession.passwordFingerprint());
    }

    private String passwordFingerprint(String passwordHash) {
        return tokenGenerator.hashToken(passwordHash == null ? "" : passwordHash);
    }

    private static PublicUnlockSession toUnlockSession(UUID galleryId, String fingerprint) {
        if (galleryId == null) {
            return null;
        }
        return new PublicUnlockSession(galleryId, fingerprint);
    }
}
