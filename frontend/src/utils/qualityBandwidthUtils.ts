/**
 * Video Quality and Bandwidth Utilities
 * 
 * Provides static quality-to-bandwidth mappings for video player.
 * Quality selection is handled entirely in frontend; backend receives analytics only.
 * Cloudflare Stream handles adaptive bitrate streaming based on client hints.
 */

// Quality levels with bandwidth hints for frontend-managed adaptive streaming
export const QUALITY_BANDWIDTH_MAP: { [key: string]: number | null } = {
  "auto": null,     // Automatic quality selection
  "1080p": 3.0,     // 3.0 Mbps for 1080p HD
  "720p": 1.8,      // 1.8 Mbps for 720p HD  
  "480p": 1.0,      // 1.0 Mbps for 480p SD
  "360p": 0.6,      // 0.6 Mbps for 360p low
  "240p": 0.3,      // 0.3 Mbps for 240p very low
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
  return quality in QUALITY_BANDWIDTH_MAP ? quality : "auto";
};

/**
 * Returns all available quality options with metadata.
 * @returns Array of quality objects with key and bandwidth
 */
export const getAvailableQualities = () => {
  return Object.keys(QUALITY_BANDWIDTH_MAP).map(key => ({
    key,
    bandwidth: QUALITY_BANDWIDTH_MAP[key],
    isAuto: key === "auto"
  }));
};

/**
 * Checks if quality requires bandwidth hint.
 * @param quality - Quality level to check
 * @returns True if quality needs bandwidth parameter
 */
export const requiresBandwidthHint = (quality: string): boolean => {
  return quality !== "auto" && quality in QUALITY_BANDWIDTH_MAP;
};

/**
 * Returns display label for quality with bandwidth information.
 * @param quality - Quality level
 * @returns Human-readable label (e.g., "720p (1.8 Mbps)")
 */
export const getQualityDisplayLabel = (quality: string): string => {
  const bandwidth = getBandwidthHint(quality);
  if (quality === "auto") return "Auto";
  if (bandwidth) return `${quality} (${bandwidth} Mbps)`;
  return quality;
};