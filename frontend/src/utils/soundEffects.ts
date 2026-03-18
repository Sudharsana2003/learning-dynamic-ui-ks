/**
 * Sound Effects Utility
 *
 * Lightweight one-shot sound effects using expo-audio.
 * Preloads sounds at import time for instant playback.
 */
import { createAudioPlayer, AudioPlayer } from 'expo-audio';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const checkinRewardSource = require('@/assets/sounds/checkin_reward.mp3');

let checkinPlayer: AudioPlayer | null = null;

function getCheckinPlayer(): AudioPlayer {
  if (!checkinPlayer) {
    checkinPlayer = createAudioPlayer(checkinRewardSource);
    checkinPlayer.volume = 1.0;
  }
  return checkinPlayer;
}

export async function playCheckinReward(): Promise<void> {
  try {
    const player = getCheckinPlayer();
    player.seekTo(0);
    player.play();
  } catch (error) {
    console.log('Sound effect playback failed:', error);
  }
}
