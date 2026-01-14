import React from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import GlobalText from '../common/GlobalText';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

interface Category {
  id: number;
  name: string;
}

interface CategoryTabsProps {
  categories: Category[];
  selectedCategoryId: number;
  onSelectCategory: (categoryId: number) => void;
}

const CategoryTabs: React.FC<CategoryTabsProps> = ({
  categories,
  selectedCategoryId,
  onSelectCategory,
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {categories.map((category) => {
          const isSelected = selectedCategoryId === category.id;
          return (
            <Pressable
              key={category.id}
              style={styles.tab}
              onPress={() => onSelectCategory(category.id)}
            >
              <GlobalText
                style={[
                  styles.tabText,
                  { color: colors.text.muted },
                  isSelected && { color: colors.text.primary },
                ]}
              >
                {category.name}
              </GlobalText>
              {isSelected && (
                <View style={[styles.underline, { backgroundColor: colors.text.primary }]} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: scaleSize(20),
  },
  scrollContent: {
    gap: scaleSize(24),
  },
  tab: {
    paddingBottom: scaleSize(12),
    position: 'relative',
  },
  tabText: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_500Medium',
  },
  underline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: scaleSize(2),
    borderRadius: scaleSize(1),
  },
});

export default CategoryTabs;
