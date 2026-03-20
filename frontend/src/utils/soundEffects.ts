/**
 * Sound Effects Utility
 *
 * Lightweight one-shot sound effects using expo-audio.
 * Preloads sounds at import time for instant playback.
 * Gracefully no-ops in Expo Go where ExpoAudio native module is unavailable.
 */
let createAudioPlayer: typeof import('expo-audio').createAudioPlayer | null = null;
type AudioPlayer = import('expo-audio').AudioPlayer;

try {
  createAudioPlayer = require('expo-audio').createAudioPlayer;
} catch {
  // expo-audio native module not available (Expo Go)
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const checkinRewardSource = require('@/assets/sounds/checkin_reward.mp3');

let checkinPlayer: AudioPlayer | null = null;

function getCheckinPlayer(): AudioPlayer | null {
  if (!createAudioPlayer) return null;
  if (!checkinPlayer) {
    checkinPlayer = createAudioPlayer(checkinRewardSource);
    checkinPlayer.volume = 1.0;
  }
  return checkinPlayer;
}

export async function playCheckinReward(): Promise<void> {
  try {
    const player = getCheckinPlayer();
    if (!player) return;
    player.seekTo(0);
    player.play();
  } catch (error) {
    console.log('Sound effect playback failed:', error);
  }
}
