import React from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import GlobalText from './GlobalText';
import { typography } from '../../theme/typography';
import CelebrationIcon from '../../assets/profilePage/Celebration.svg';
import { useTheme } from '../../contexts/ThemeContext';

interface StyledPurchaseSuccessfulToastProps {
  opacity: Animated.Value;
  message: string;
  subMessage: string;
}

const StyledPurchaseSuccessfulToast: React.FC<StyledPurchaseSuccessfulToastProps> = ({
  opacity,
  message,
  subMessage,
}) => {
  const { colors } = useTheme();

  return (
    <Animated.View
      style={[
        styles.successToast,
        { backgroundColor: colors.background.input },
        {
          opacity: opacity,
          transform: [
            {
              translateY: opacity.interpolate({
                inputRange: [0, 1],
                outputRange: [-50, 0],
              }),
            },
          ],
        },
      ]}
    >
      <GlobalText style={[typography.smallText, styles.successToastText]}>
        {message} <CelebrationIcon />
      </GlobalText>
      <GlobalText
        style={[typography.smallText, styles.successToastSubtext, { color: colors.text.primary }]}
      >
        {subMessage}
      </GlobalText>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  successToast: {
    position: 'absolute',
    bottom: 10,
    left: 20,
    right: 20,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    zIndex: 9999,
  },
  successToastText: {
    fontSize: 16,
    marginBottom: 4,
    color: '#0D8C3E',
  },
  successToastSubtext: {
    fontSize: 14,
    opacity: 0.9,
  },
});

export default StyledPurchaseSuccessfulToast;
