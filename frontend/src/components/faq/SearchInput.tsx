import React from 'react';
import { View, TextInput, StyleSheet, Pressable } from 'react-native';
import { scaleSize } from '../../utils/responsiveUtils';
import { typography } from '../../theme/typography';
import SearchIcon from '../../assets/topBar/Search.svg';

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
  return (
    <View style={styles.container}>
      <SearchIcon width={scaleSize(20)} height={scaleSize(20)} />
      <TextInput
        style={[typography.smallText, styles.input]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#929596"
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={onSubmitEditing}
        selectionColor="#CF2E4E"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#212121',
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(8),
    borderWidth: scaleSize(1),
    borderColor: '#5C5C5C',
    gap: scaleSize(8),
    marginBottom: scaleSize(20),
  },
  input: {
    flex: 1,
    paddingVertical: 0,
    color: '#FFFFFF',
  },
});

export default SearchInput;
