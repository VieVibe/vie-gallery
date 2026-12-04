/** Only the configured OSS bucket is proxied; preserve the signed query verbatim. */
export function galleryMediaUrl(url: string): string {
  const prefix = 'https://vie-gallery.oss-cn-hangzhou.aliyuncs.com/'
  return url.startsWith(prefix) ? '/oss/' + url.slice(prefix.length) : url
}

/** Names retained only to validate image URLs in saved historical configurations. */
export const LEGACY_BACKGROUND_NAMES = ['minimal', 'forest-dream', 'starry-night', 'ocean-breeze', 'sunset-glow', 'romantic', 'winter-snow', 'film-gallery'] as const
