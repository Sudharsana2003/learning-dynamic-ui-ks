import React from 'react';
import { View, TextInput, StyleSheet, Pressable } from 'react-native';
import { scaleSize } from '../../utils/responsiveUtils';
import { typography } from '../../theme/typography';
import SearchIcon from '../../assets/topBar/Search.svg';
import { useTheme } from '../../contexts/ThemeContext';

interface SearchInputProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
}

const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChangeText,
  placeholder = 'Search FAQs...',
  autoFocus = false,
  onSubmitEditing,
}) => {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background.secondary, borderColor: colors.border.secondary },
      ]}
    >
      <SearchIcon width={scaleSize(20)} height={scaleSize(20)} />
      <TextInput
        style={[typography.smallText, styles.input, { color: colors.text.primary }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.text.disabled}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={onSubmitEditing}
        selectionColor={colors.brand.primary}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(8),
    borderWidth: scaleSize(1),
    gap: scaleSize(8),
    marginBottom: scaleSize(20),
  },
  input: {
    flex: 1,
    paddingVertical: 0,
  },
});

export default SearchInput;
