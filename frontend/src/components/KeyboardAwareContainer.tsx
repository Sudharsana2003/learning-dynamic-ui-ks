import React, { ReactNode, useMemo, useState, useEffect, useRef } from 'react';
import {
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleProp,
  ViewStyle,
  ScrollViewProps,
  LayoutChangeEvent,
  Keyboard,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextInput, UIManager, findNodeHandle, Dimensions } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

type KeyboardAwareContainerProps = {
  // Main content that should scroll when space is tight
  children: ReactNode;

  // Footer is rendered as a sticky bottom bar (eg. submit button).
  // It will stay visible above the keyboard on small devices.
  // You can pass a ReactNode or a function that receives { keyboardShown }.
  footer?: ReactNode | ((state: { keyboardShown: boolean }) => ReactNode);

  // Container styles (outermost wrapper)
  style?: StyleProp<ViewStyle>;

  // Content styles (applied to the ScrollView contentContainerStyle)
  contentContainerStyle?: StyleProp<ViewStyle>;

  // If you have a stack header or any element above this container,
  // provide its height so we can offset correctly on iOS.
  keyboardVerticalOffset?: number;

  // Additional bottom padding for the ScrollView to make focusing fields feel nicer
  extraScrollHeight?: number;

  // Control ScrollView behavior
  scrollEnabled?: boolean;

  // Pass-through ScrollView props when needed
  scrollProps?: Omit<
    ScrollViewProps,
    'contentContainerStyle' | 'keyboardShouldPersistTaps' | 'keyboardDismissMode' | 'style'
  >;

  // Auto-scroll to bottom after mount/content load
  initialScrollToBottom?: boolean;

  // When keyboard is visible, keep content stuck to bottom
  stickToBottomOnKeyboard?: boolean;

  // Enable auto-scrolling focused input into view (avoids deprecated APIs by default)
  enableFocusScroll?: boolean;

  // While keyboard is visible, bounce back to bottom if user scrolls up
  lockToBottomOnKeyboard?: boolean;

  // Background color for the container
  backgroundColor?: string;
};

/**
 * KeyboardAwareContainer
 *
 * A reusable screen wrapper that:
 * - Provides a scrollable content area for forms.
 * - Renders a sticky footer (e.g., a submit button) that stays visible above the keyboard.
 * - Works gracefully on small devices and with safe-area insets.
 *
 * How it works:
 * - Uses KeyboardAvoidingView to resize/pad the screen when the keyboard is open.
 * - Footer is absolutely positioned and accounts for safe-area bottom.
 * - ScrollView gets bottom padding equal to footer height so content isn’t hidden behind it.
 *
 * Example usage:
 * <KeyboardAwareContainer
 *   footer={<StyledSolidButton title="Continue" onPress={handleContinue} />}
 * >
 *   ...your form fields...
 * </KeyboardAwareContainer>
 */
const KeyboardAwareContainer: React.FC<KeyboardAwareContainerProps> = ({
  children,
  footer,
  style,
  contentContainerStyle,
  keyboardVerticalOffset = 0,
  extraScrollHeight = 16,
  scrollEnabled = true,
  scrollProps,
  backgroundColor,
  initialScrollToBottom = true,
  stickToBottomOnKeyboard = true,
  enableFocusScroll = false,
  lockToBottomOnKeyboard = true,
}) => {
  const { colors } = useTheme();
  const effectiveBackgroundColor = backgroundColor || colors.background.primary;
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  const scrollRef = useRef<any>(null);
  const [scrollY, setScrollY] = useState(0);

  // Track keyboard to lift footer above it explicitly
  const [contentHeight, setContentHeight] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);
  const isLockingRef = useRef(false);

  const [kbHeight, setKbHeight] = useState(0);
  const [kbVisible, setKbVisible] = useState(false);

  // On Android, use 'height' to resize the view; on iOS we handle offsets manually
  const behavior = Platform.OS === 'android' ? 'height' : undefined;

  // Platform-aware sticky/lock controls
  // On iOS: use auto-scroll behaviors; On Android: rely on KeyboardAvoidingView with manual scroll
  const effectiveStick = Platform.OS === 'ios' && stickToBottomOnKeyboard;
  const effectiveLock = Platform.OS === 'ios' && lockToBottomOnKeyboard;
  const effectiveInitial = Platform.OS === 'ios' && initialScrollToBottom;

  // Listen to keyboard show/hide to compute exact bottom offset on iOS and Android
  // Make the currently focused input visible above the keyboard and sticky footer
  const ensureFocusVisible = () => {
    try {
      const input: any = // RN >= 0.63
        (TextInput as any)?.State?.currentlyFocusedInput?.();

      const handle = input && typeof input !== 'number' ? findNodeHandle(input) : input;
      if (!handle) return;

      UIManager.measureInWindow(handle, (_x: number, y: number, _w: number, h: number) => {
        const windowH = Dimensions.get('window').height;
        const covered = (kbVisible ? kbHeight : 0) + footerHeight + insets.bottom + 12; // 12px comfort
        const visibleBottom = windowH - covered;
        const inputBottom = y + h;

        // On Android, add extra scroll to show content below the input
        const extraPadding = Platform.OS === 'android' ? 100 : 0;

        if (inputBottom + extraPadding > visibleBottom) {
          const delta = inputBottom + extraPadding - visibleBottom;
          scrollRef.current?.scrollTo({ y: scrollY + delta, animated: true });
        } else if (y < 12) {
          const delta = y - 12; // negative means scroll up
          const nextY = Math.max(0, scrollY + delta);
          scrollRef.current?.scrollTo({ y: nextY, animated: true });
        }
      });
    } catch {
      // noop
    }
  };

  const scrollToBottom = () => {
    try {
      if (scrollRef.current?.scrollToEnd) {
        scrollRef.current.scrollToEnd({ animated: true });
      } else if (contentHeight && containerHeight) {
        const y = Math.max(0, contentHeight - containerHeight);
        scrollRef.current?.scrollTo({ y, animated: true });
      }
    } catch {}
  };

  const lockToBottomIfNeeded = () => {
    if (!kbVisible || !lockToBottomOnKeyboard) return;
    const threshold = 8;
    const targetEnd = Math.max(0, contentHeight - containerHeight);
    if (targetEnd <= 0) return;
    if (scrollY < targetEnd - threshold) {
      if (isLockingRef.current) return;
      isLockingRef.current = true;
      requestAnimationFrame(() => {
        scrollToBottom();
        setTimeout(() => {
          isLockingRef.current = false;
        }, 150);
      });
    }
  };

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const changeEvt = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidChangeFrame';

    const showSub = Keyboard.addListener(showEvt, (e: any) => {
      setKbVisible(true);
      setKbHeight(e?.endCoordinates?.height ?? 0);
      if (effectiveStick) {
        setTimeout(scrollToBottom, 0);
      } else if (enableFocusScroll || Platform.OS === 'android') {
        setTimeout(ensureFocusVisible, Platform.OS === 'android' ? 120 : 50);
      }
    });
    const hideSub = Keyboard.addListener(hideEvt, () => {
      setKbVisible(false);
      setKbHeight(0);
    });
    const changeSub = Keyboard.addListener(changeEvt, (_e: any) => {
      if (kbVisible) {
        if (effectiveStick) setTimeout(scrollToBottom, 0);
        else if (enableFocusScroll || Platform.OS === 'android')
          setTimeout(ensureFocusVisible, Platform.OS === 'android' ? 120 : 0);
      }
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      changeSub.remove();
    };
  }, [kbVisible, kbHeight, footerHeight, scrollY]);

  // Reset keyboard state on app resume — OS may dismiss the keyboard while
  // backgrounded without firing keyboardDidHide/keyboardWillHide, leaving
  // kbVisible/kbHeight stale (ghost padding). Dismiss + re-focus fixes it.
  const kbVisibleRef = useRef(false);
  const appStateRef = useRef('active');
  useEffect(() => {
    kbVisibleRef.current = kbVisible;
  }, [kbVisible]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && appStateRef.current !== 'active') {
        const shouldRestore = kbVisibleRef.current;
        Keyboard.dismiss();
        setKbVisible(false);
        setKbHeight(0);
        if (shouldRestore) {
          // Re-focus the active input so keyboard reopens cleanly
          const input: any = (TextInput as any)?.State?.currentlyFocusedInput?.();
          if (input?.focus) {
            setTimeout(() => input.focus(), 100);
          }
        }
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, []);

  // Also re-check after layout/height updates
  useEffect(() => {
    if (kbVisible && Platform.OS === 'ios') {
      const id = setTimeout(() => {
        if (effectiveStick) scrollToBottom();
        else if (enableFocusScroll || Platform.OS === 'android') ensureFocusVisible();
      }, 50);
      return () => clearTimeout(id);
    }
  }, [
    kbVisible,
    kbHeight,
    footerHeight,
    contentHeight,
    containerHeight,
    effectiveStick,
    enableFocusScroll,
  ]);

  const footerElement =
    typeof footer === 'function' ? footer({ keyboardShown: kbVisible }) : footer;

  const onFooterLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    // Only update when needed to avoid re-renders
    if (h !== footerHeight) setFooterHeight(h);
  };

  // The bottom padding for content so it isn't hidden behind the sticky footer.
  // We include safe-area bottom and a small extra gap for a comfortable scroll.
  const contentBottomPadding =
    (footer ? footerHeight : 0) + (kbVisible ? kbHeight : insets.bottom) + extraScrollHeight;

  useEffect(() => {
    if (effectiveInitial && contentHeight > 0 && containerHeight > 0) {
      setTimeout(scrollToBottom, 0);
    }
  }, [effectiveInitial, contentHeight, containerHeight]);

  return (
    <KeyboardAvoidingView
      style={[{ flex: 1, backgroundColor: effectiveBackgroundColor }, style]}
      behavior={behavior}
      // On iOS, this ensures we account for any headers/navigation bars above.
      keyboardVerticalOffset={keyboardVerticalOffset}
      pointerEvents="box-none"
    >
      <View
        style={{ flex: 1 }}
        pointerEvents="box-none"
        onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          contentContainerStyle={[{ paddingBottom: contentBottomPadding }, contentContainerStyle]}
          ref={scrollRef}
          onScroll={(e: any) => {
            setScrollY(e?.nativeEvent?.contentOffset?.y ?? 0);
            if (kbVisible && effectiveLock) {
              lockToBottomIfNeeded();
            }
          }}
          scrollEventThrottle={16}
          onContentSizeChange={(_w, h) => {
            setContentHeight(h ?? 0);
            if (kbVisible) {
              if (effectiveStick) setTimeout(scrollToBottom, 0);
              else if (enableFocusScroll || Platform.OS === 'android')
                setTimeout(ensureFocusVisible, 0);
            }
          }}
          scrollEnabled={scrollEnabled}
          {...scrollProps}
        >
          {children}
        </ScrollView>

        {footerElement ? (
          <View
            onLayout={onFooterLayout}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              // On iOS: lift footer above keyboard; On Android: stay at bottom (KeyboardAvoidingView handles it)
              bottom: Platform.OS === 'ios' ? (kbVisible ? kbHeight : 0) : 0,
              paddingBottom: kbVisible ? 0 : insets.bottom,
              paddingHorizontal: 20,
              width: '100%',
              alignSelf: 'stretch',
              backgroundColor: 'transparent',
            }}
            pointerEvents="box-none"
          >
            <View
              style={{
                // A small top spacer so the footer isn't glued to the content
                marginTop: 8,
                width: '100%',
                alignSelf: 'stretch',
                // Optional shadow/elevation to float above content
                shadowColor: '#000',
                shadowOpacity: 0.15,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 4 },
                elevation: 2,
              }}
            >
              {footerElement}
            </View>
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
};

export default KeyboardAwareContainer;
