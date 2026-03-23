/**
 * Video Quality and Bandwidth Utilities
 *
 * Provides static quality-to-bandwidth mappings for video player.
 * Quality selection is handled entirely in frontend; backend receives analytics only.
 * Cloudflare Stream handles adaptive bitrate streaming based on client hints.
 */

// Quality levels with bandwidth hints for frontend-managed adaptive streaming
export const QUALITY_BANDWIDTH_MAP: { [key: string]: number | null } = {
  auto: null, // Automatic quality selection
  '1080p': 3.0, // 3.0 Mbps for 1080p HD
  '720p': 1.8, // 1.8 Mbps for 720p HD
  '480p': 1.0, // 1.0 Mbps for 480p SD
  '360p': 0.6, // 0.6 Mbps for 360p low
  '240p': 0.3, // 0.3 Mbps for 240p very low
};

/**
 * Returns bandwidth hint for a quality level.
 * @param quality - Quality level (e.g., "720p", "auto")
 * @returns Bandwidth in Mbps, or null for automatic quality
 */
export const getBandwidthHint = (quality: string): number | null => {
  return QUALITY_BANDWIDTH_MAP[quality] ?? null;
};

/**
 * Validates quality parameter.
 * @param quality - Quality level to validate
 * @returns Valid quality or "auto" as fallback
 */
export const validateQuality = (quality: string): string => {
  return quality in QUALITY_BANDWIDTH_MAP ? quality : 'auto';
};

/**
 * Quality levels that require an active membership to select.
 * Normal users see these as locked in the quality picker.
 */
export const PREMIUM_QUALITY_LEVELS = new Set(['1080p', '720p']);

/**
 * Returns true if the quality level requires a membership.
 */
export const isPremiumQuality = (quality: string): boolean => {
  return PREMIUM_QUALITY_LEVELS.has(quality);
};

/**
 * Returns true if the user can access the given quality level.
 * Members unlock all premium qualities.
 * Free users with enable_hd_quality flag can access 720p only — 1080p still requires membership.
 */
export const isQualityAccessible = (
  quality: string,
  isMember: boolean,
  hdQualityEnabled: boolean
): boolean => {
  if (!isPremiumQuality(quality)) return true;
  if (isMember) return true;
  if (hdQualityEnabled && quality === '720p') return true;
  return false;
};

/**
 * Returns all available quality options with metadata.
 * @returns Array of quality objects with key and bandwidth
 */
export const getAvailableQualities = () => {
  return Object.keys(QUALITY_BANDWIDTH_MAP).map((key) => ({
    key,
    bandwidth: QUALITY_BANDWIDTH_MAP[key],
    isAuto: key === 'auto',
  }));
};

/**
 * Checks if quality requires bandwidth hint.
 * @param quality - Quality level to check
 * @returns True if quality needs bandwidth parameter
 */
export const requiresBandwidthHint = (quality: string): boolean => {
  return quality !== 'auto' && quality in QUALITY_BANDWIDTH_MAP;
};

/**
 * Returns display label for quality with bandwidth information.
 * @param quality - Quality level
 * @returns Human-readable label (e.g., "720p (1.8 Mbps)")
 */
export const getQualityDisplayLabel = (quality: string): string => {
  const bandwidth = getBandwidthHint(quality);
  if (quality === 'auto') return 'Auto';
  if (bandwidth) return `${quality} (${bandwidth} Mbps)`;
  return quality;
};

/**
 * Applies a quality selection to a Cloudflare Stream manifest URL by
 * adding or replacing the clientBandwidthHint query parameter. The
 * signed token path portion remains unchanged; only query params are
 * manipulated client-side, avoiding an extra backend round-trip.
 *
 * Rules:
 * - "auto" quality removes any existing clientBandwidthHint
 * - Non-auto adds clientBandwidthHint=<bandwidth Mbps>
 * - Preserves other existing query parameters
 * - Idempotent: multiple applications won't duplicate the hint
 *
 * @param baseUrl Existing manifest URL (e.g. https://videodelivery.net/<token>/manifest/video.m3u8?...)
 * @param quality Desired quality key
 * @returns Updated URL reflecting new quality preference
 */
export const applyCloudflareQuality = (baseUrl: string, quality: string): string => {
  if (!baseUrl) return baseUrl;

  // Strip any existing clientBandwidthHint param
  const cleaned = baseUrl
    .replace(/([?&])clientBandwidthHint=\d+(\.\d+)?(&|$)/, (match, sep, _dec, tail) => {
      // If there was a trailing & and it's end, remove dangling separators
      if (tail === '&' || tail === '') {
        // Remove the matched segment entirely, but ensure we don't leave ?& or &&
        return sep === '?' ? '?' : ''; // We'll tidy redundant '?' later
      }
      return sep; // fallback
    })
    .replace(/\?&/, '?')
    .replace(/\?$/, '');

  const normalizedQuality = validateQuality(quality);
  const bandwidth = getBandwidthHint(normalizedQuality);

  // Auto quality -> return cleaned URL without hint
  if (normalizedQuality === 'auto' || bandwidth == null) {
    return cleaned;
  }

  const separator = cleaned.includes('?') ? '&' : '?';
  return `${cleaned}${separator}clientBandwidthHint=${bandwidth}`;
};

/**
 * Determines if a quality update should trigger backend refresh instead of
 * pure client-side URL mutation. If the token will expire soon (within the
 * provided buffer minutes) we prefer to fetch a fresh signed URL first.
 *
 * @param expiresAt ISO timestamp when current stream URL expires (optional)
 * @param bufferMinutes Minutes before expiry to treat as "expiring soon"
 */
export const shouldRefreshBeforeQualityChange = (
  expiresAt?: string,
  bufferMinutes: number = 5
): boolean => {
  if (!expiresAt) return false;
  const now = Date.now();
  const exp = new Date(expiresAt).getTime();
  return exp - now < bufferMinutes * 60 * 1000;
};

/**
 * Applies quality selection to a Bunny CDN video URL by replacing the
 * filename pattern (e.g., playlist.m3u8 -> play_720p.mp4) while preserving
 * the signed token parameters.
 *
 * Bunny URL pattern:
 * https://pull-zone.b-cdn.net/bcdn_token=...&expires=...&token_path=.../VIDEO_ID/playlist.m3u8
 *
 * Quality variants:
 * - "auto" or adaptive -> playlist.m3u8 (HLS adaptive)
 * - "1080p" -> play_1080p.mp4
 * - "720p" -> play_720p.mp4
 * - "480p" -> play_480p.mp4
 * - "360p" -> play_360p.mp4
 * - "240p" -> play_240p.mp4
 *
 * @param baseUrl Existing Bunny CDN URL with signed token
 * @param quality Desired quality level
 * @returns Updated URL with quality-specific filename
 */
export const applyQualityToBunnyUrl = (baseUrl: string, quality: string): string => {
  if (!baseUrl) return baseUrl;

  const normalizedQuality = validateQuality(quality);

  // For "auto", use adaptive HLS playlist
  if (normalizedQuality === 'auto') {
    return baseUrl
      .replace(/\/play_\d+p\.mp4$/, '/playlist.m3u8')
      .replace(/\/playlist\.m3u8$/, '/playlist.m3u8'); // idempotent
  }

  // For specific quality, use direct MP4 file
  const qualityFile = `play_${normalizedQuality}.mp4`;

  // Replace existing filename with quality-specific one
  // Handles both clean URLs and URLs with query parameters
  return baseUrl.replace(/\/(playlist\.m3u8|play_\d+p\.mp4)(\?.*)?$/, (match, filename, query) => {
    return `/${qualityFile}${query || ''}`;
  });
};

/**
 * Detects if a URL is from Bunny CDN.
 * @param url Stream URL to check
 * @returns True if URL is from Bunny CDN
 */
export const isBunnyUrl = (url: string): boolean => {
  return url.includes('.b-cdn.net') || url.includes('bcdn_token=');
};

/**
 * Returns the stream URL with the appropriate quality applied, respecting
 * membership caps. Free users are capped at 480p even in "auto" mode —
 * Cloudflare's uncapped ABR would otherwise pick 720p/1080p on fast networks.
 *
 * @param url Raw stream URL from backend
 * @param quality Current quality selection (e.g. "auto", "720p")
 * @param isMember Whether the user has an active membership
 * @param provider CDN provider ("cloudflare" | "bunny")
 * @returns URL with bandwidth hint or filename set for the effective quality
 */
export const getEffectiveStreamUrl = (
  url: string,
  quality: string,
  isMember: boolean,
  provider: string
): string => {
  if (!url) return url;

  // Free users on "auto" are capped at 480p so the CDN's ABR cannot exceed it
  const effectiveQuality = !isMember && quality === 'auto' ? '480p' : quality;

  if (provider === 'bunny') {
    return applyQualityToBunnyUrl(url, effectiveQuality);
  }
  return applyCloudflareQuality(url, effectiveQuality);
};
