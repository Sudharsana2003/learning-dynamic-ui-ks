import React from "react";
import { useTranslation } from "react-i18next";
import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { typography } from "theme/typography";
import { scaleSize, getResponsiveSpacing } from "../../utils/responsiveUtils";

type Props = {
  genres: string[];
  active: string;
  onChange: (genre: string) => void;
};

const GenreTabs = React.memo(({ genres, active, onChange }: Props) => {
  const { t } = useTranslation();
  return (
    <View style={styles.tabs}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsContent}
      >
        {genres.map((g) => {
          const isActive = g === active;
          return (
            <Pressable
              key={g}
              onPress={() => onChange(g)}
              hitSlop={8}
              style={styles.tabItem}
            >
              <Text
                numberOfLines={1}
                style={[typography.bodyText, styles.tabLabel]}
              >
                {t(`genres.${g.toLowerCase()}`, { defaultValue: g })}
              </Text>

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
