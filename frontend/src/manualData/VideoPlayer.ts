/**
 * Video Player Manual Data
 * 
 * Centralized data constants for video player components
 * including quality labels, language options, and playback speeds
 */

// Video Quality Display Labels
export const QUALITY_LABELS: { [key: string]: string } = {
  auto: "Auto",
  "1080p": "1080p HD",
  "720p": "720p HD", 
  "480p": "480p",
  "360p": "360p",
  "240p": "240p",
};

// Language Options - Use lowercase codes to match backend
export const LANGUAGES = [
  { code: "ta", native: "தமிழ்", english: "Tamil" },
  { code: "te", native: "తెలుగు", english: "Telugu" },
  { code: "ml", native: "മലയാളം", english: "Malayalam" },
  { code: "kn", native: "ಕನ್ನಡ", english: "Kannada" },
];

// Playback Speed Options
export const PLAYBACK_SPEEDS = [0.5, 1.0, 1.5, 2.0];

// Quality Keys Array (for API requests)
export const QUALITY_KEYS = Object.keys(QUALITY_LABELS);

// Default Values
export const DEFAULT_QUALITY = "auto";
export const DEFAULT_LANGUAGE = "ta"; // Lowercase to match backend
export const DEFAULT_PLAYBACK_SPEED = 1.0;

// ManualData Helper Functions
export const getQualityLabel = (quality: string): string => {
  return QUALITY_LABELS[quality] || quality;
};

export const getLanguageByCode = (code: string) => {
  return LANGUAGES.find(lang => lang.code === code);
};

export const isValidQuality = (quality: string): boolean => {
  return quality in QUALITY_LABELS;
};