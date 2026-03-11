import React, {
  useEffect,
  useRef,
  useCallback,
  useState,
  useImperativeHandle,
  forwardRef,
} from 'react';
import { View, StyleSheet, Pressable, ScrollView, Animated, LayoutChangeEvent } from 'react-native';
import GlobalText from '../common/GlobalText';
import * as Haptics from 'expo-haptics';
import { typography } from 'theme/typography';
import { scaleSize, getResponsiveSpacing } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

type TabLayout = { x: number; width: number };

type Props = {
  genres: string[];
  active: string;
  onChange: (genre: string) => void;
};

export type GenreTabsHandle = {
  /** Update underline position from pager scroll (call on every frame, no re-render) */
  updateScrollPosition: (position: number) => void;
};

const GenreTabs = forwardRef<GenreTabsHandle, Props>(({ genres, active, onChange }, ref) => {
  const { colors } = useTheme();
  const scrollViewRef = useRef<ScrollView>(null);
  const tabLayouts = useRef<TabLayout[]>([]);
  const [layoutsReady, setLayoutsReady] = useState(false);

  // Animated values for underline position and width
  const underlineX = useRef(new Animated.Value(0)).current;
  const underlineWidth = useRef(new Animated.Value(0)).current;

  // Track how many tab layouts have been measured
  const measuredCount = useRef(0);

  const handleTabLayout = useCallback(
    (index: number, event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      tabLayouts.current[index] = { x, width };
      measuredCount.current++;

      if (measuredCount.current >= genres.length && genres.length > 0) {
        setLayoutsReady(true);

        // Set initial position for the active tab
        const activeIndex = genres.indexOf(active);
        if (activeIndex >= 0 && tabLayouts.current[activeIndex]) {
          const layout = tabLayouts.current[activeIndex];
          underlineX.setValue(layout.x);
          underlineWidth.setValue(layout.width);
        }
      }
    },
    [genres, active, underlineX, underlineWidth]
  );

  // Expose imperative method to update underline from scroll position (no re-render)
  useImperativeHandle(
    ref,
    () => ({
      updateScrollPosition(pos: number) {
        if (!layoutsReady || genres.length === 0) return;

        const clampedPos = Math.max(0, Math.min(pos, genres.length - 1));
        const fromIndex = Math.floor(clampedPos);
        const toIndex = Math.min(fromIndex + 1, genres.length - 1);
        const fraction = clampedPos - fromIndex;

        const fromLayout = tabLayouts.current[fromIndex];
        const toLayout = tabLayouts.current[toIndex];
        if (!fromLayout || !toLayout) return;

        const x = fromLayout.x + (toLayout.x - fromLayout.x) * fraction;
        const width = fromLayout.width + (toLayout.width - fromLayout.width) * fraction;

        underlineX.setValue(x);
        underlineWidth.setValue(width);
      },
    }),
    [layoutsReady, genres.length, underlineX, underlineWidth]
  );

  // Animate to active tab on tap (spring animation)
  useEffect(() => {
    if (!layoutsReady) return;
    const activeIndex = genres.indexOf(active);
    if (activeIndex < 0 || !tabLayouts.current[activeIndex]) return;

    const layout = tabLayouts.current[activeIndex];
    Animated.parallel([
      Animated.spring(underlineX, {
        toValue: layout.x,
        friction: 20,
        tension: 170,
        useNativeDriver: false,
      }),
      Animated.spring(underlineWidth, {
        toValue: layout.width,
        friction: 20,
        tension: 170,
        useNativeDriver: false,
      }),
    ]).start();
  }, [active, layoutsReady, genres, underlineX, underlineWidth]);

  // Auto-scroll the tab bar to keep active tab visible
  useEffect(() => {
    const activeIndex = genres.indexOf(active);
    if (activeIndex !== -1 && scrollViewRef.current) {
      const tabWidth = 80;
      const screenWidth = 350;
      const scrollToX = Math.max(0, activeIndex * (tabWidth + 24) - screenWidth / 2 + tabWidth / 2);

      setTimeout(() => {
        scrollViewRef.current?.scrollTo({ x: scrollToX, animated: true });
      }, 100);
    }
  }, [active, genres]);

  return (
    <View style={styles.tabs}>
      <ScrollView
        ref={scrollViewRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsContent}
      >
        {genres.map((g, index) => {
          const isActive = g === active;
          return (
            <View key={g} onLayout={(e) => handleTabLayout(index, e)} style={styles.tabItem}>
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onChange(g);
                }}
                hitSlop={8}
              >
                <GlobalText
                  numberOfLines={1}
                  style={[
                    typography.bodyText,
                    styles.tabLabel,
                    { color: isActive ? colors.text.primary : colors.text.muted },
                  ]}
                >
                  {g}
                </GlobalText>
              </Pressable>
            </View>
          );
        })}

        {/* Animated underline that tracks scroll position */}
        {layoutsReady && (
          <Animated.View
            style={[
              styles.underline,
              {
                backgroundColor: colors.status.error,
                transform: [{ translateX: underlineX }],
                width: underlineWidth,
              },
            ]}
          />
        )}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  tabs: {
    paddingHorizontal: getResponsiveSpacing(12),
    paddingTop: scaleSize(6),
    paddingBottom: scaleSize(6),
  },
  tabsContent: {
    gap: getResponsiveSpacing(24),
    alignItems: 'flex-end',
    position: 'relative',
  },
  tabItem: {
    paddingVertical: scaleSize(6),
    alignItems: 'flex-start',
  },
  tabLabel: {},
  underline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: scaleSize(3),
    borderRadius: scaleSize(2),
  },
});

export default GenreTabs;
