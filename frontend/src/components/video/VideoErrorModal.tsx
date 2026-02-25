import React from 'react';
import { View, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from 'theme/typography';
import { scaleSize } from '@/utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

interface VideoErrorModalProps {
  visible: boolean;
  onRetry: () => void;
  retrying?: boolean;
  message?: string;
}

const VideoErrorModal: React.FC<VideoErrorModalProps> = ({
  visible,
  onRetry,
  retrying = false,
  message,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <View style={styles.backdrop} />
      <View style={[styles.card, { backgroundColor: colors.background.secondary }]}>
        {/* Title */}
        <GlobalText
          style={[typography.heading2, { textAlign: 'center', color: colors.text.primary }]}
        >
          {t('video_error_modal.title', 'Video Unavailable')}
        </GlobalText>

        {/* Message */}
        <GlobalText
          style={[
            typography.bodyText,
            { color: colors.text.secondary, textAlign: 'center', paddingVertical: scaleSize(8) },
          ]}
        >
          {message ||
            t(
              'video_error_modal.message',
              'This video could not be loaded. Please check your connection and try again.'
            )}
        </GlobalText>

        {/* Retry button */}
        <Pressable
          style={[styles.retryBtn, { backgroundColor: colors.status.error }]}
          onPress={onRetry}
          disabled={retrying}
        >
          {retrying ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
              {t('video_error_modal.retry', 'Retry')}
            </GlobalText>
          )}
        </Pressable>
      </View>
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
    zIndex: 200,
    elevation: 200,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  card: {
    borderRadius: 16,
    paddingTop: scaleSize(18),
    paddingHorizontal: scaleSize(18),
    paddingBottom: scaleSize(24),
    flexDirection: 'column',
    rowGap: scaleSize(14),
    width: '80%',
    maxWidth: scaleSize(340),
    alignItems: 'center',
  },
  retryBtn: {
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(14),
    borderRadius: 6,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default VideoErrorModal;
