import React from 'react';
import { View, TextInput, StyleSheet, TextInputProps } from 'react-native';
import GlobalText from '../common/GlobalText';
import { scaleSize } from '../../utils/responsiveUtils';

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
  return (
    <View style={styles.container}>
      <GlobalText style={styles.label}>{label}</GlobalText>
      <TextInput
        style={[
          styles.input,
          multiline && styles.multilineInput,
          multiline && { height: scaleSize(numberOfLines * 24 + 24) },
          style,
        ]}
        placeholderTextColor="#999999"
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
    color: '#FFFFFF',
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_500Medium',
    marginBottom: scaleSize(8),
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(12),
    color: '#1A1A1A',
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
  },
  multilineInput: {
    paddingTop: scaleSize(12),
  },
});

export default FormInput;
