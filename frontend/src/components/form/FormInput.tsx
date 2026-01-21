import React from 'react';
import { View, TextInput, StyleSheet, TextInputProps } from 'react-native';
import GlobalText from '../common/GlobalText';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

interface FormInputProps extends TextInputProps {
  label: string;
  multiline?: boolean;
  numberOfLines?: number;
}

const FormInput: React.FC<FormInputProps> = ({
  label,
  multiline = false,
  numberOfLines = 1,
  style,
  ...props
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <GlobalText style={[styles.label, { color: colors.text.primary }]}>{label}</GlobalText>
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: colors.background.input,
            borderColor: colors.border.primary,
            color: colors.text.primary,
          },
          multiline && styles.multilineInput,
          multiline && { height: scaleSize(numberOfLines * 24 + 24) },
          style,
        ]}
        placeholderTextColor={colors.text.disabled}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={multiline}
        numberOfLines={numberOfLines}
        textAlignVertical={multiline ? 'top' : 'center'}
        {...props}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: scaleSize(20),
  },
  label: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_500Medium',
    marginBottom: scaleSize(8),
  },
  input: {
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(12),
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
  },
  multilineInput: {
    paddingTop: scaleSize(12),
  },
});

export default FormInput;
