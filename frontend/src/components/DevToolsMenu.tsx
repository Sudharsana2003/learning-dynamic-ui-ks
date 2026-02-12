import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  Text,
  Platform,
  Animated,
  PanResponder,
  Dimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../contexts/ThemeContext';
import GlobalText from './common/GlobalText';

const DEV_TOOLS_VISIBILITY_KEY = 'dev_tools_visible';
const DEV_TOOLS_POSITION_KEY = 'dev_tools_position';
const BUTTON_SIZE = 56;
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface DevToolsMenuProps {
  visible?: boolean;
  onOpenTool?: (toolName: 'analytics' | 'token' | 'cache') => void;
}

export const DevToolsMenu: React.FC<DevToolsMenuProps> = ({ visible = __DEV__, onOpenTool }) => {
  const { colors, isDark, setThemeMode } = useTheme();
  const [showDrawer, setShowDrawer] = useState(false);
  const [isToolsVisible, setIsToolsVisible] = useState(true);

  const lastPosition = useRef({ x: SCREEN_WIDTH - BUTTON_SIZE - 16, y: 60 });
  const pan = useRef(new Animated.ValueXY(lastPosition.current)).current;

  // Load visibility and position preferences
  useEffect(() => {
    const loadPreferences = async () => {
      try {
        const stored = await AsyncStorage.getItem(DEV_TOOLS_VISIBILITY_KEY);
        if (stored !== null) {
          setIsToolsVisible(stored === 'true');
        }

        const storedPosition = await AsyncStorage.getItem(DEV_TOOLS_POSITION_KEY);
        if (storedPosition !== null) {
          const pos = JSON.parse(storedPosition);
          lastPosition.current = pos;
          pan.setValue(pos);
        }
      } catch (error) {
        console.log('[DevTools] Failed to load preferences:', error);
      }
    };
    loadPreferences();
  }, []);

  // Save position preference
  const savePosition = async (newPosition: { x: number; y: number }) => {
    try {
      await AsyncStorage.setItem(DEV_TOOLS_POSITION_KEY, JSON.stringify(newPosition));
    } catch (error) {
      console.log('[DevTools] Failed to save position:', error);
    }
  };

  // Save visibility preference
  const toggleVisibility = async () => {
    const newValue = !isToolsVisible;
    setIsToolsVisible(newValue);
    setShowDrawer(false);
    try {
      await AsyncStorage.setItem(DEV_TOOLS_VISIBILITY_KEY, newValue.toString());
    } catch (error) {
      console.log('[DevTools] Failed to save visibility:', error);
    }
  };

  // PanResponder for dragging
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        // Extract current position from animated value
        pan.extractOffset();
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (_, gestureState) => {
        // Flatten offset to get final position
        pan.flattenOffset();

        // Determine if this was a drag or tap based on distance moved
        const distance = Math.sqrt(gestureState.dx ** 2 + gestureState.dy ** 2);
        const wasDrag = distance > 10;

        // Get current animated values
        const currentX = (pan.x as any)._value;
        const currentY = (pan.y as any)._value;

        // Calculate final position with boundaries
        const finalX = Math.max(0, Math.min(currentX, SCREEN_WIDTH - BUTTON_SIZE));
        const finalY = Math.max(0, Math.min(currentY, SCREEN_HEIGHT - BUTTON_SIZE));

        const newPosition = { x: finalX, y: finalY };
        lastPosition.current = newPosition;
        savePosition(newPosition);

        // If not dragging (just a tap), open drawer
        if (!wasDrag) {
          setShowDrawer(true);
        }

        // Animate to final bounded position if needed
        if (currentX !== finalX || currentY !== finalY) {
          Animated.spring(pan, {
            toValue: newPosition,
            useNativeDriver: false,
          }).start();
        }
      },
    })
  ).current;

  if (!visible || !isToolsVisible) {
    return null;
  }

  return (
    <>
      {/* Main Floating Button - Draggable */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.floatingButton,
          {
            transform: pan.getTranslateTransform(),
          },
        ]}
      >
        <TouchableOpacity
          style={styles.buttonInner}
          onLongPress={toggleVisibility}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>🛠️</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Drawer Modal */}
      <Modal
        visible={showDrawer}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDrawer(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.backdrop}
            activeOpacity={1}
            onPress={() => setShowDrawer(false)}
          />
          <View style={[styles.drawer, { backgroundColor: colors.background.secondary }]}>
            {/* Header */}
            <View style={[styles.header, { borderBottomColor: colors.ui.separator }]}>
              <GlobalText style={[styles.headerTitle, { color: colors.text.primary }]}>
                🛠️ Dev Tools
              </GlobalText>
              <TouchableOpacity onPress={() => setShowDrawer(false)}>
                <GlobalText style={[styles.closeButton, { color: colors.text.primary }]}>
                  ✕
                </GlobalText>
              </TouchableOpacity>
            </View>

            {/* Content */}
            <ScrollView style={styles.content}>
              <GlobalText style={[styles.hint, { color: colors.text.muted }]}>
                All development tools consolidated in one place. Tap any tool to open it.
              </GlobalText>

              {/* Tool Cards - clickable to close drawer */}
              <TouchableOpacity
                style={[styles.infoCard, { backgroundColor: colors.background.primary }]}
                onPress={() => {
                  setShowDrawer(false);
                  onOpenTool?.('analytics');
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.toolIcon}>📊</Text>
                <View style={styles.toolInfo}>
                  <GlobalText style={[styles.toolName, { color: colors.text.primary }]}>
                    Analytics Debug
                  </GlobalText>
                  <GlobalText style={[styles.toolDesc, { color: colors.text.muted }]}>
                    Test analytics events and integration
                  </GlobalText>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.infoCard, { backgroundColor: colors.background.primary }]}
                onPress={() => {
                  setShowDrawer(false);
                  onOpenTool?.('token');
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.toolIcon}>🔑</Text>
                <View style={styles.toolInfo}>
                  <GlobalText style={[styles.toolName, { color: colors.text.primary }]}>
                    Token Monitor
                  </GlobalText>
                  <GlobalText style={[styles.toolDesc, { color: colors.text.muted }]}>
                    View token state and expiration
                  </GlobalText>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.infoCard, { backgroundColor: colors.background.primary }]}
                onPress={() => {
                  setThemeMode(isDark ? 'light' : 'dark');
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.toolIcon}>{isDark ? '🌙' : '☀️'}</Text>
                <View style={styles.toolInfo}>
                  <GlobalText style={[styles.toolName, { color: colors.text.primary }]}>
                    Theme Toggle
                  </GlobalText>
                  <GlobalText style={[styles.toolDesc, { color: colors.text.muted }]}>
                    Current: {isDark ? 'Dark Mode' : 'Light Mode'}
                  </GlobalText>
                  <GlobalText style={[styles.toolDesc2, { color: colors.text.muted }]}>
                    Tap to switch between light and dark mode
                  </GlobalText>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.infoCard, { backgroundColor: colors.background.primary }]}
                onPress={() => {
                  setShowDrawer(false);
                  onOpenTool?.('cache');
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.toolIcon}>💾</Text>
                <View style={styles.toolInfo}>
                  <GlobalText style={[styles.toolName, { color: colors.text.primary }]}>
                    Cache Inspector
                  </GlobalText>
                  <GlobalText style={[styles.toolDesc, { color: colors.text.muted }]}>
                    Inspect cache entries and TTL
                  </GlobalText>
                </View>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  floatingButton: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    zIndex: 9999,
  },
  buttonInner: {
    width: '100%',
    height: '100%',
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: '#222344',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  drawer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  closeButton: {
    fontSize: 24,
    paddingHorizontal: 8,
  },
  content: {
    padding: 16,
  },
  hint: {
    fontSize: 12,
    marginBottom: 16,
    lineHeight: 18,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  toolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  toolButtonDisabled: {
    opacity: 0.5,
  },
  toolIcon: {
    fontSize: 32,
    marginRight: 16,
  },
  toolInfo: {
    flex: 1,
  },
  toolName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  toolDesc2: {
    fontSize: 12,
    lineHeight: 16,
    fontStyle: 'italic',
    fontWeight: '600',
    marginBottom: 4,
  },
  toolDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  divider: {
    height: 1,
    marginVertical: 16,
  },
  dangerButton: {
    backgroundColor: '#ef4444',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  dangerButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  dangerButtonHint: {
    color: '#fecaca',
    fontSize: 12,
    marginTop: 4,
  },
});

export default DevToolsMenu;
