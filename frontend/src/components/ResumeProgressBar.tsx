/**
 * Resume Progress Bar Component
 * 
 * Visual progress indicator showing watch completion percentage.
 * Used in video player and episode cards for resume functionality.
 */

import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';

interface ResumeProgressBarProps {
  progress: number; // 0-100 percentage
  style?: ViewStyle;
  barColor?: string;
  backgroundColor?: string;
  height?: number;
  animated?: boolean;
}

export const ResumeProgressBar: React.FC<ResumeProgressBarProps> = ({
  progress,
  style,
  barColor = '#FF6B6B',
  backgroundColor = 'rgba(255,255,255,0.3)',
  height = 4,
  animated = true
}) => {
  const clampedProgress = Math.min(Math.max(progress, 0), 100);

  return (
    <View style={[styles.container, style]}>
      <View 
        style={[
          styles.progressBackground, 
          { 
            backgroundColor, 
            height 
          }
        ]}
      >
        <View 
          style={[
            styles.progressFill,
            {
              width: `${clampedProgress}%`,
              backgroundColor: barColor,
              height: '100%'
            },
            animated && styles.animated
          ]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  progressBackground: {
    width: '100%',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    borderRadius: 2,
  },
  animated: {
    // Note: For React Native, you'd use Animated.View
    // This is a placeholder for web compatibility
  },
});