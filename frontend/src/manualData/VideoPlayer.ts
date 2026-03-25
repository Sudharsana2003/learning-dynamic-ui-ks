/**
 * Video Player Manual Data
 *
 * Centralized data constants for video player components
 * including quality labels, language options, and playback speeds
 */

// Playback Speed Options
export const PLAYBACK_SPEEDS = [0.5, 1.0, 1.5, 2.0];

// Default Values
export const DEFAULT_QUALITY = 'auto';
export const DEFAULT_LANGUAGE = 'ta'; // Lowercase to match backend
export const DEFAULT_PLAYBACK_SPEED = 1.0;

// Static language mapping for immediate display before API fetch
export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  ml: 'Malayalam',
  mr: 'Marathi',
  bn: 'Bengali',
  gu: 'Gujarati',
  pa: 'Punjabi',
};

// Caption/subtitle language options per audio language
// Each audio language offers: English, regional language, and transliteration (e.g. Tanglish)
export const CAPTION_LANGUAGES: Record<string, { code: string; name: string }[]> = {
  ta: [
    { code: 'en', name: 'English' },
    { code: 'ta', name: 'Tamil' },
    { code: 'tae', name: 'Tanglish' },
  ],
  hi: [
    { code: 'en', name: 'English' },
    { code: 'hi', name: 'Hindi' },
    { code: 'hie', name: 'Hinglish' },
  ],
  te: [
    { code: 'en', name: 'English' },
    { code: 'te', name: 'Telugu' },
    { code: 'tee', name: 'Tenglish' },
  ],
  kn: [
    { code: 'en', name: 'English' },
    { code: 'kn', name: 'Kannada' },
    { code: 'kne', name: 'Kanglish' },
  ],
  ml: [
    { code: 'en', name: 'English' },
    { code: 'ml', name: 'Malayalam' },
    { code: 'mle', name: 'Manglish' },
  ],
  bn: [
    { code: 'en', name: 'English' },
    { code: 'bn', name: 'Bengali' },
    { code: 'bne', name: 'Banglish' },
  ],
  en: [{ code: 'en', name: 'English' }],
};
