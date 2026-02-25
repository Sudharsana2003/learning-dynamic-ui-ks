/**
 * Network Error Fallback Component
 *
 * Displays a user-friendly error message when network requests fail.
 * Provides retry functionality and offline mode indicators.
 */

import React from 'react';
import { View, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { scaleSize } from '../utils/responsiveUtils';
import GlobalText from './common/GlobalText';
import ErrorAntenna from '../assets/errors/errorAntenna.svg';
import RetryIcon from '../assets/errors/retry.svg';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

interface NetworkErrorFallbackProps {
  error?: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  showOfflineIndicator?: boolean;
}

export const NetworkErrorFallback: React.FC<NetworkErrorFallbackProps> = ({
  error = 'Unable to connect to the server',
  onRetry,
  isRetrying = false,
  showOfflineIndicator = false,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      {/* Illustration */}
      <View style={styles.iconContainer}>
        <ErrorAntenna width={scaleSize(180)} height={scaleSize(188)} />
      </View>

      <GlobalText style={[styles.message, { color: colors.text.muted }]}>
        {t(
          'network_error_fallback.message',
          'Network connection error. Please check your network settings and try again'
        )}
      </GlobalText>

      {/* Retry Button */}
      {onRetry && (
        <TouchableOpacity
          style={[
            styles.retryButton,
            { borderColor: colors.text.primary },
            isRetrying && { borderColor: colors.text.disabled },
          ]}
          onPress={onRetry}
          disabled={isRetrying}
        >
          {isRetrying ? (
            <View style={styles.retryButtonContent}>
              <ActivityIndicator color={colors.text.primary} size="small" />
              <GlobalText style={[styles.retryButtonText, { color: colors.text.primary }]}>
                {t('network_error_fallback.retrying', 'Retrying...')}
              </GlobalText>
            </View>
          ) : (
            <View style={styles.retryButtonContent}>
              <RetryIcon width={scaleSize(16)} height={scaleSize(16)} color={colors.text.primary} />
              <GlobalText style={[styles.retryButtonText, { color: colors.text.primary }]}>
                {t('network_error_fallback.try_again', 'Try Again')}
              </GlobalText>
            </View>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: scaleSize(32),
    gap: scaleSize(30),
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  icon: {
    fontSize: scaleSize(40),
  },
  title: {
    fontSize: scaleSize(22),
    fontWeight: 'bold',
    marginBottom: scaleSize(12),
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
    lineHeight: scaleSize(22),
  },
  retryButton: {
    backgroundColor: 'transparent',
    borderWidth: scaleSize(1),
    borderRadius: scaleSize(30),
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(8),
    width: scaleSize(320),
    height: scaleSize(44),
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(8),
  },
  retryButtonText: {
    fontSize: scaleSize(16),
    fontWeight: 'bold',
  },
});

export default NetworkErrorFallback;
