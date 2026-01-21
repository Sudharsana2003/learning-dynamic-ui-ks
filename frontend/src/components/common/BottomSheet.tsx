import React, { useRef, useEffect, ReactNode, useState } from 'react';
import {
  View,
  Animated,
  Modal,
  Pressable,
  PanResponder,
  StyleSheet,
  ViewStyle,
  Dimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../contexts/ThemeContext';

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  height?: number;
  heightPercentage?: number; // 0-100, overrides height prop if provided
  maxHeightPercentage?: number; // 0-100, uses content height up to this max (dynamic sizing)
  showDragHandle?: boolean;
  backgroundColor?: string;
  backdropColor?: string;
  containerStyle?: ViewStyle;
  enableHaptics?: boolean;
};

const DEFAULT_HEIGHT = 350;

/**
 * Reusable bottom sheet component with iOS-compatible tap-outside-to-close,
 * swipe-to-dismiss gestures, and smooth animations.
 *
 * Features:
 * - Tap outside to close (reliable on iOS)
 * - Swipe down to dismiss
 * - Bounce effect on swipe up (indicates top boundary)
 * - Smooth slide animations
 * - Optional haptic feedback
 * - Customizable height, colors, and styling
 */
const BottomSheet: React.FC<Props> = ({
  visible,
  onClose,
  children,
  height = DEFAULT_HEIGHT,
  heightPercentage,
  maxHeightPercentage,
  showDragHandle = true,
  backgroundColor,
  backdropColor,
  containerStyle,
  enableHaptics = true,
}) => {
  const { colors } = useTheme();
  const defaultBackgroundColor = backgroundColor || colors.background.primary;
  const defaultBackdropColor = backdropColor || 'rgba(0, 0, 0, 0.01)';
  // Calculate effective height - percentage takes precedence
  const screenHeight = Dimensions.get('window').height;
  const effectiveHeight = heightPercentage ? (heightPercentage / 100) * screenHeight : height;

  // Calculate max height for dynamic sizing
  const maxHeight = maxHeightPercentage ? (maxHeightPercentage / 100) * screenHeight : undefined;

  // Use dynamic sizing when maxHeightPercentage is provided
  const useDynamicHeight = !!maxHeightPercentage;
  const animationHeight = useDynamicHeight ? (maxHeight ?? effectiveHeight) : effectiveHeight;

  // Internal visibility state to allow close animation before unmounting
  const [internalVisible, setInternalVisible] = useState(visible);

  const slideAnim = useRef(new Animated.Value(animationHeight)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const bounceAnim = useRef(new Animated.Value(0)).current;
  const isClosing = useRef(false);

  // Store current values in refs for PanResponder callbacks
  const animationHeightRef = useRef(animationHeight);
  const onCloseRef = useRef(onClose);
  const enableHapticsRef = useRef(enableHaptics);

  useEffect(() => {
    animationHeightRef.current = animationHeight;
    onCloseRef.current = onClose;
    enableHapticsRef.current = enableHaptics;
  });

  const closeWithAnimation = () => {
    if (isClosing.current) return; // Prevent double close
    isClosing.current = true;

    if (enableHapticsRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: animationHeightRef.current,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setInternalVisible(false);
      onCloseRef.current();
    });
  };

  // Store closeWithAnimation in ref so useEffect can access latest version
  const closeWithAnimationRef = useRef(closeWithAnimation);
  closeWithAnimationRef.current = closeWithAnimation;

  // Handle visibility changes from parent
  useEffect(() => {
    if (visible) {
      // Opening: show modal immediately, then animate
      setInternalVisible(true);
      isClosing.current = false;

      // Animate open
      slideAnim.setValue(animationHeight);
      backdropAnim.setValue(0);

      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          tension: 80,
          friction: 12,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();

      if (enableHapticsRef.current) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } else if (internalVisible && !isClosing.current) {
      // Parent set visible to false - trigger close animation
      closeWithAnimationRef.current();
    }
  }, [visible]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderGrant: () => {
        if (enableHapticsRef.current) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          // Dragging down - follow finger
          slideAnim.setValue(gestureState.dy);
        } else if (gestureState.dy < -20) {
          // Swiping up - bounce effect to indicate boundary
          Animated.sequence([
            Animated.spring(bounceAnim, {
              toValue: -15,
              useNativeDriver: true,
              tension: 300,
              friction: 10,
            }),
            Animated.spring(bounceAnim, {
              toValue: 0,
              useNativeDriver: true,
              tension: 300,
              friction: 10,
            }),
          ]).start();
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 50 || gestureState.vy > 0.5) {
          // Close if dragged down enough or with sufficient velocity
          closeWithAnimation();
        } else {
          // Snap back to open position
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminationRequest: () => true,
    })
  ).current;

  // Separate pan responder for drag handle - always captures touch
  const handlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        if (enableHapticsRef.current) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        } else if (gestureState.dy < -20) {
          Animated.sequence([
            Animated.spring(bounceAnim, {
              toValue: -15,
              useNativeDriver: true,
              tension: 300,
              friction: 10,
            }),
            Animated.spring(bounceAnim, {
              toValue: 0,
              useNativeDriver: true,
              tension: 300,
              friction: 10,
            }),
          ]).start();
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 50 || gestureState.vy > 0.5) {
          closeWithAnimation();
        } else {
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  return (
    <Modal
      transparent
      visible={internalVisible}
      animationType="none"
      onRequestClose={closeWithAnimation}
      statusBarTranslucent
    >
      <View style={styles.modalContainer}>
        {/* Backdrop - tappable to close */}
        <Pressable onPress={closeWithAnimation} style={StyleSheet.absoluteFill}>
          <Animated.View
            style={[
              styles.backdrop,
              {
                backgroundColor: defaultBackdropColor,
                opacity: backdropAnim,
              },
            ]}
          />
        </Pressable>

        {/* Bottom sheet content */}
        <Animated.View
          style={[
            styles.container,
            {
              backgroundColor: defaultBackgroundColor,
              // Fixed height when heightPercentage is set
              // Dynamic height (content-based) when maxHeightPercentage is set
              height: heightPercentage ? effectiveHeight : undefined,
              maxHeight: useDynamicHeight
                ? maxHeight
                : heightPercentage
                  ? effectiveHeight
                  : undefined,
              transform: [{ translateY: slideAnim }, { translateY: bounceAnim }],
            },
            containerStyle,
          ]}
        >
          {/* Drag handle with dedicated pan responder for reliable swiping */}
          {showDragHandle && (
            <Animated.View {...handlePanResponder.panHandlers} style={styles.dragHandleArea}>
              <View style={[styles.dragHandle, { backgroundColor: colors.border.primary }]} />
            </Animated.View>
          )}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
  container: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 35,
    width: '100%',
  },
  dragHandleArea: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 8,
    marginBottom: 4,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
});

export default BottomSheet;
