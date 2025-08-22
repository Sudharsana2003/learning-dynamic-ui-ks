import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
} from "react-native";
import { typography } from "theme/typography";

type Props = {
  genres: string[];
  active: string;
  onChange: (genre: string) => void;
}

const GenreTabs = React.memo(
  ({
    genres,
    active,
    onChange,
  }: Props) => {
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
                  style={[
                    typography.smallText,
                    styles.tabLabel
                  ]}
                >
                  {g}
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
  }
);

const styles = StyleSheet.create({
  tabs: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 6,
  },
  tabsContent: {
    gap: 24,
    alignItems: "flex-end",
  },
  tabItem: {
    paddingVertical: 6,
    alignItems: "flex-start",
  },
  tabLabel: {
    color: "#9AA0A6",
    fontSize: 16,
    fontWeight: "500",
  },
  tabUnderline: {
    height: 3,
    borderRadius: 2,
    marginTop: 6,
    width: "100%",
    backgroundColor: "transparent",
  },
  tabUnderlineActive: {
    backgroundColor: "#CF2E4E",
  },
});

export default GenreTabs;
