/**
 * Video Loading Screen Component
 * 
 * A reusable loading indicator for video playback screens with:
 * - Animated spinner
 * - Loading message
 * - Optional episode information
 * - Smooth fade animations
 * 
 * @version 1.0.0
 * @created 2025-10-01
 */

import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from '../../theme/typography';

interface VideoLoadingScreenProps {
  /** Loading message to display */
  message?: string;
  /** Episode title (optional) */
  episodeTitle?: string;
  /** Show episode info */
  showEpisodeInfo?: boolean;
  /** Custom spinner color */
  spinnerColor?: string;
  /** Custom spinner size */
  spinnerSize?: 'small' | 'large';
}

const VideoLoadingScreen: React.FC<VideoLoadingScreenProps> = ({
  message = 'Loading video...',
  episodeTitle,
  showEpisodeInfo = false,
  spinnerColor = '#E50914', // Netflix-like red
  spinnerSize = 'large',
}) => {
  return (
    <View style={styles.container}>
      {/* Background Gradient */}
      <LinearGradient
        colors={['#000000', '#1a1a1a', '#000000']}
        style={StyleSheet.absoluteFill}
      />

      {/* Loading Content */}
      <View style={styles.content}>
        {/* Spinner */}
        <ActivityIndicator 
          size={spinnerSize} 
          color={spinnerColor}
          style={styles.spinner}
        />

        {/* Loading Message */}
        <Text style={styles.message}>{message}</Text>

        {/* Episode Info (Optional) */}
        {showEpisodeInfo && episodeTitle && (
          <View style={styles.episodeInfo}>
            <Text style={styles.episodeTitle} numberOfLines={2}>
              {episodeTitle}
            </Text>
          </View>
        )}

        {/* Loading Dots Animation */}
        <View style={styles.dotsContainer}>
          <View style={[styles.dot, styles.dot1]} />
          <View style={[styles.dot, styles.dot2]} />
          <View style={[styles.dot, styles.dot3]} />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  spinner: {
    marginBottom: 24,
  },
  message: {
    ...typography.bodyText,
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 8,
  },
  episodeInfo: {
    marginTop: 16,
    paddingHorizontal: 16,
    maxWidth: 300,
  },
  episodeTitle: {
    ...typography.smallText,
    color: '#999999',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  dotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E50914',
    marginHorizontal: 4,
  },
  dot1: {
    opacity: 0.4,
  },
  dot2: {
    opacity: 0.7,
  },
  dot3: {
    opacity: 1,
  },
});

export default VideoLoadingScreen;
