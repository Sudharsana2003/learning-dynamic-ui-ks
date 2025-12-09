import React, { useRef, useEffect, ReactNode } from "react";
import {
  View,
  Animated,
  Modal,
  Pressable,
  PanResponder,
  StyleSheet,
  ViewStyle,
} from "react-native";
import * as Haptics from "expo-haptics";

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  height?: number;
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
  showDragHandle = true,
  backgroundColor = "#0F0F0F",
  backdropColor = "rgba(0, 0, 0, 0.01)",
  containerStyle,
  enableHaptics = true,
}) => {
  const slideAnim = useRef(new Animated.Value(height)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const bounceAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
      if (enableHaptics) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } else {
      slideAnim.setValue(height);
      backdropAnim.setValue(0);
    }
  }, [visible, height]);

  const closeWithAnimation = () => {
    if (enableHaptics) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: height,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderGrant: () => {
        if (enableHaptics) {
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
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 300,
            friction: 20,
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
        if (enableHaptics) {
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
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 300,
            friction: 20,
          }).start();
        }
      },
    })
  ).current;

  return (
    <Modal
      transparent
      visible={visible}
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
                backgroundColor: backdropColor,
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
              backgroundColor,
              transform: [
                { translateY: slideAnim },
                { translateY: bounceAnim },
              ],
            },
            containerStyle,
          ]}
        >
          {/* Drag handle with dedicated pan responder for reliable swiping */}
          {showDragHandle && (
            <Animated.View
              {...handlePanResponder.panHandlers}
              style={styles.dragHandleArea}
            >
              <View style={styles.dragHandle} />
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
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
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
    width: "100%",
  },
  dragHandleArea: {
    width: "100%",
    alignItems: "center",
    paddingVertical: 8,
    marginBottom: 4,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#666",
  },
});

export default BottomSheet;
