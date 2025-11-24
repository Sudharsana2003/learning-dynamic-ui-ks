/**
 * Video Player Manual Data
 * 
 * Centralized data constants for video player components
 * including quality labels, language options, and playback speeds
 */

// Playback Speed Options
export const PLAYBACK_SPEEDS = [0.5, 1.0, 1.5, 2.0];

// Default Values
export const DEFAULT_QUALITY = "auto";
export const DEFAULT_LANGUAGE = "ta"; // Lowercase to match backend
export const DEFAULT_PLAYBACK_SPEED = 1.0;

// Static language mapping for immediate display before API fetch
export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  ml: "Malayalam",
  mr: "Marathi",
  bn: "Bengali",
  gu: "Gujarati",
  pa: "Punjabi",
};