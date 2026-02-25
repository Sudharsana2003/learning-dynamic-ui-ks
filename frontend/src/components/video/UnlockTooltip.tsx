import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Animated, Pressable } from 'react-native';
import GlobalText from '../common/GlobalText';
import { useTranslation } from 'react-i18next';
import { typography } from 'theme/typography';
import InfoIcon from '@assets/videoPlayer/episodeDrawerIcons/InfoIcon';
import { useTheme } from '../../contexts/ThemeContext';

interface UnlockTooltipProps {
  visible: boolean;
  onClose?: () => void;
}

const UnlockTooltip: React.FC<UnlockTooltipProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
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
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={handleClose} />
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
            <GlobalText style={typography.bodyText}>
              {t('unlock_tooltip.title', 'Unlock previous episodes first')}
            </GlobalText>
            <GlobalText style={[typography.smallText, { marginTop: 4 }]}>
              {t(
                'unlock_tooltip.description',
                "The stories in between are also so interesting, Don't miss out!"
              )}
            </GlobalText>
          </View>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 150,
    elevation: 150,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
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
