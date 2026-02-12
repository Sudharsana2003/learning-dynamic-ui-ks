/**
 * Minimizable Dev Tools Button
 *
 * Adds collapse/expand animation to the dev tools button
 * to make it less intrusive while still accessible.
 *
 * Features:
 * - Tap to expand → shows full button
 * - Tap again to collapse → shows tiny dot
 * - Auto-collapse after 3 seconds of inactivity
 * - Smooth animations
 *
 * Replace the floatingButton in DevToolsMenu.tsx with this:
 */

import React, { useState, useRef, useEffect } from 'react';
import { TouchableOpacity, Animated, StyleSheet, Text } from 'react-native';

interface MinimizableDevButtonProps {
  onPress: () => void;
  onLongPress: () => void;
}

export const MinimizableDevButton: React.FC<MinimizableDevButtonProps> = ({
  onPress,
  onLongPress,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const scaleAnim = useRef(new Animated.Value(0.3)).current; // Start small
  const autoCollapseTimer = useRef<NodeJS.Timeout | null>(null);

  // Auto-collapse after 3 seconds
  const scheduleCollapse = () => {
    if (autoCollapseTimer.current) {
      clearTimeout(autoCollapseTimer.current);
    }
    autoCollapseTimer.current = setTimeout(() => {
      setIsExpanded(false);
    }, 3000);
  };

  // Animate scale changes
  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: isExpanded ? 1 : 0.3,
      useNativeDriver: true,
      speed: 20,
      bounciness: 8,
    }).start();

    if (isExpanded) {
      scheduleCollapse();
    }
  }, [isExpanded]);

  const handlePress = () => {
    if (!isExpanded) {
      setIsExpanded(true);
      scheduleCollapse();
    } else {
      onPress();
    }
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      onLongPress={onLongPress}
      activeOpacity={0.8}
      style={styles.container}
    >
      <Animated.View
        style={[
          styles.button,
          {
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        {isExpanded && <Text style={styles.buttonText}>🛠️</Text>}
      </Animated.View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 200,
    right: 16,
    zIndex: 9999,
  },
  button: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#6366f1',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  buttonText: {
    fontSize: 24,
  },
});

/**
 * To use this in DevToolsMenu.tsx, replace the floatingButton TouchableOpacity with:
 *
 * <MinimizableDevButton
 *   onPress={() => setShowDrawer(true)}
 *   onLongPress={toggleVisibility}
 * />
 */
