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
  textStyle?: StyleProp<any>;
}

const StyledSolidButton: React.FC<StyledSolidButtonProps> = ({
  title,
  loading,
  disabled,
  style, // <-- grab style
  textStyle, // <-- grab textStyle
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
        <GlobalText style={[styles.buttonText, { color: colors.text.primary }, textStyle]}>
          {title}
        </GlobalText>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  disabledButton: {},
  buttonText: {
    fontSize: 15,
    fontWeight: '500',
  },
});

export default StyledSolidButton;
