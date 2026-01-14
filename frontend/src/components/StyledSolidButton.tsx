import GlobalText from './common/GlobalText';
import React from 'react';
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacityProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

interface StyledSolidButtonProps extends TouchableOpacityProps {
  title: string;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

const StyledSolidButton: React.FC<StyledSolidButtonProps> = ({
  title,
  loading,
  disabled,
  style, // <-- grab style
  ...props
}) => {
  const { colors } = useTheme();

  return (
    <TouchableOpacity
      style={[
        styles.button,
        { backgroundColor: colors.status.error },
        (disabled || loading) && [styles.disabledButton, { backgroundColor: colors.text.muted }],
        style, // <-- merge caller styles last
      ]}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={colors.text.primary} />
      ) : (
        <GlobalText style={[styles.buttonText, { color: colors.text.primary }]}>{title}</GlobalText>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    paddingVertical: 12,
    borderRadius: 6,
    alignItems: 'center',
  },
  disabledButton: {},
  buttonText: {
    fontSize: 15,
    fontWeight: '500',
  },
});

export default StyledSolidButton;
