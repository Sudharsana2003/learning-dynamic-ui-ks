// src/manualData/language.ts
export type LanguageCode = 'ta' | 'te' | 'kn' | 'ml';

export const LANGUAGES = [
  {
    id: 'ta',
    title: 'Tamil',
    subtitle: 'தமிழ்',
    image: require('../assets/audioSelection/tamil.png'), // Use real .png images
  },
  {
    id: 'te',
    title: 'Telugu',
    subtitle: 'తెలుగు',
    image: require('../assets/audioSelection/telugu.png'),
  },
  {
    id: 'kn',
    title: 'Kannada',
    subtitle: 'ಕನ್ನಡ',
    image: require('../assets/audioSelection/kannada.png'),
  },
  {
    id: 'ml',
    title: 'Malayalam',
    subtitle: 'മലയാളം',
    image: require('../assets/audioSelection/malayalam.png'),
  },
];
