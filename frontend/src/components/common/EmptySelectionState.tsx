import React from 'react';
import { View, StyleSheet } from 'react-native';
import GlobalText from './GlobalText';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

type EmptySelectionStateProps = {
  message: string;
};

/**
 * Empty state component displayed when user enters selection mode
 * but there are no items available to select.
 */
const EmptySelectionState: React.FC<EmptySelectionStateProps> = ({ message }) => {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <GlobalText style={[styles.message, { color: colors.text.muted }]}>{message}</GlobalText>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: scaleSize(40),
  },
  message: {
    fontSize: scaleFontSize(16),
    textAlign: 'center',
  },
});

export default EmptySelectionState;
