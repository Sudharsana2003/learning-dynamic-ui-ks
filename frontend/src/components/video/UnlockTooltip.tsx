import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import { typography } from 'theme/typography';
import InfoIcon from '@assets/videoPlayer/episodeDrawerIcons/InfoIcon';
import { useTheme } from '../../contexts/ThemeContext';

interface UnlockTooltipProps {
  visible: boolean;
  onClose?: () => void;
}

const UnlockTooltip: React.FC<UnlockTooltipProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-8)).current;
  const [mounted, setMounted] = useState(visible);

  const autoHideDuration = 3000; // Auto hide after 3 seconds
  useEffect(() => {
    let hideTimer: any;
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          friction: 6,
          useNativeDriver: true,
        }),
      ]).start();
      if (autoHideDuration > 0) {
        hideTimer = setTimeout(() => handleClose(), autoHideDuration);
      }
    } else if (mounted) {
      handleClose();
    }
    return () => hideTimer && clearTimeout(hideTimer);
  }, [visible]);

  const handleClose = () => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: -6,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setMounted(false);
      onClose?.();
    });
  };

  if (!mounted) return null;

  return (
    <Modal
      isVisible={visible}
      animationIn="fadeIn"
      animationOut="fadeOut"
      backdropOpacity={0.5}
      onBackdropPress={handleClose}
      onBackButtonPress={handleClose}
      style={styles.modal}
    >
      <View>
        <Animated.View
          style={[
            styles.container,
            {
              backgroundColor: colors.border.primary,
              opacity,
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={styles.contentRow}>
            <InfoIcon size={24} color={colors.text.primary} />
            <View style={{ marginLeft: 10 }}>
              <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                Unlock previous episodes first
              </GlobalText>
              <GlobalText
                style={[typography.smallText, { marginTop: 4, color: colors.text.secondary }]}
              >
                The stories in between are also so interesting, Don’t miss out!
              </GlobalText>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: { justifyContent: 'center', alignItems: 'center' },
  container: {
    borderRadius: 8,
    width: '100%',
    flexDirection: 'column',
    paddingHorizontal: 10,
    paddingVertical: 14,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
});

export default UnlockTooltip;
