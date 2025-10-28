import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { View, StyleSheet, Pressable, ScrollView } from "react-native";
import GlobalText from '../common/GlobalText';
import * as Haptics from "expo-haptics";
import { typography } from "theme/typography";
import { scaleSize, getResponsiveSpacing } from "../../utils/responsiveUtils";

type Props = {
  genres: string[];
  active: string;
  onChange: (genre: string) => void;
};

const GenreTabs = React.memo(({ genres, active, onChange }: Props) => {
  const { t } = useTranslation();
  const scrollViewRef = useRef<ScrollView>(null);

  // Auto-scroll to active tab when it changes (e.g., from swipe)
  useEffect(() => {
    const activeIndex = genres.indexOf(active);
    if (activeIndex !== -1 && scrollViewRef.current) {
      // Calculate scroll position to center the active tab
      const tabWidth = 80; // Approximate tab width
      const screenWidth = 350; // Approximate screen width
      const scrollToX = Math.max(0, (activeIndex * (tabWidth + 24)) - screenWidth / 2 + tabWidth / 2);
      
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
        {genres.map((g) => {
          const isActive = g === active;
          return (
            <Pressable
              key={g}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onChange(g);
              }}
              hitSlop={8}
              style={styles.tabItem}
            >
              <GlobalText
                numberOfLines={1}
                style={[
                  typography.bodyText, 
                  styles.tabLabel,
                  isActive && styles.tabLabelActive
                ]}
              >
                {t(`genres.${g.toLowerCase()}`, { defaultValue: g })}
              </GlobalText>

              <View
                style={[
                  styles.tabUnderline,
                  isActive && styles.tabUnderlineActive,
                ]}
              />
            </Pressable>
          );
        })}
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
    alignItems: "flex-end",
  },
  tabItem: {
    paddingVertical: scaleSize(6),
    alignItems: "flex-start",
  },
  tabLabel: {
    color: "#929596",
  },
  tabLabelActive: {
    color: "#FFFFFF",
  },
  tabUnderline: {
    height: scaleSize(3),
    borderRadius: scaleSize(2),
    marginTop: scaleSize(6),
    width: "100%",
    backgroundColor: "transparent",
  },
  tabUnderlineActive: {
    backgroundColor: "#CF2E4E",
  },
});

export default GenreTabs;
