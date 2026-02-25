import React from 'react';
import { View, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { scaleSize } from '../utils/responsiveUtils';
import GlobalText from './common/GlobalText';
import ErrorAntenna from '../assets/errors/errorAntenna.svg';
import RetryIcon from '../assets/errors/retry.svg';
import { InitializationError, InitializationErrorType } from '../hooks/useAppInitialization';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

interface InitializationErrorScreenProps {
  error: InitializationError;
  onRetry: () => void;
  isRetrying?: boolean;
}

/**
 * Error screen displayed during app initialization failures.
 *
 * Provides user-friendly error messages with retry functionality
 * for recoverable errors.
 */
const InitializationErrorScreen: React.FC<InitializationErrorScreenProps> = ({
  error,
  onRetry,
  isRetrying = false,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const getErrorIcon = () => {
    switch (error.type) {
      case InitializationErrorType.NETWORK_ERROR:
        return '📡';
      case InitializationErrorType.AUTH_ERROR:
        return '🔐';
      case InitializationErrorType.CACHE_ERROR:
        return '💾';
      case InitializationErrorType.FONT_ERROR:
        return '🔤';
      case InitializationErrorType.SERVICE_ERROR:
        return '⚙️';
      default:
        return '⚠️';
    }
  };

  const getErrorTitle = () => {
    switch (error.type) {
      case InitializationErrorType.NETWORK_ERROR:
        return t('initialization_error.connection_issue', 'Connection Issue');
      case InitializationErrorType.AUTH_ERROR:
        return t('initialization_error.session_error', 'Session Error');
      case InitializationErrorType.CACHE_ERROR:
        return t('initialization_error.storage_error', 'Storage Error');
      case InitializationErrorType.FONT_ERROR:
        return t('initialization_error.loading_error', 'Loading Error');
      case InitializationErrorType.SERVICE_ERROR:
        return t('initialization_error.service_error', 'Service Error');
      default:
        return t('initialization_error.something_went_wrong', 'Something Went Wrong');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      {/* Error Icon */}
      <View style={styles.iconContainer}>
        <ErrorAntenna width={scaleSize(126)} height={scaleSize(130)} />
      </View>

      <GlobalText style={[styles.message, { color: colors.text.muted }]}>
        {error.userMessage}
      </GlobalText>

      {/* Debug Info (Dev Mode Only) */}
      {__DEV__ && error.message && (
        <View style={[styles.debugContainer, { backgroundColor: colors.background.tertiary }]}>
          <GlobalText style={[styles.debugLabel, { color: colors.status.error }]}>
            {t('initialization_error.debug_info', 'Debug Info:')}
          </GlobalText>
          <GlobalText style={[styles.debugText, { color: colors.text.disabled }]}>
            {error.message}
          </GlobalText>
          {error.error && (
            <GlobalText style={[styles.debugText, { color: colors.text.disabled }]}>
              {JSON.stringify(error.error, null, 2)}
            </GlobalText>
          )}
        </View>
      )}

      {/* Retry Button or Help Text */}
      {error.retryable ? (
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
                {t('initialization_error.retrying', 'Retrying...')}
              </GlobalText>
            </View>
          ) : (
            <View style={styles.retryButtonContent}>
              <RetryIcon width={scaleSize(16)} height={scaleSize(16)} />
              <GlobalText style={[styles.retryButtonText, { color: colors.text.primary }]}>
                {t('initialization_error.try_again', 'Try Again')}
              </GlobalText>
            </View>
          )}
        </TouchableOpacity>
      ) : (
        <GlobalText style={[styles.helpText, { color: colors.text.disabled }]}>
          {t('initialization_error.restart_app', 'Please restart the app to continue')}
        </GlobalText>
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
    fontSize: scaleSize(60),
  },
  title: {
    fontSize: scaleSize(28),
    fontWeight: 'bold',
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
    lineHeight: scaleSize(22),
    paddingHorizontal: scaleSize(16),
  },
  debugContainer: {
    width: '100%',
    borderRadius: scaleSize(8),
    padding: scaleSize(16),
  },
  debugLabel: {
    fontSize: scaleSize(12),
    fontWeight: 'bold',
    marginBottom: scaleSize(8),
  },
  debugText: {
    fontSize: scaleSize(11),
    fontFamily: 'monospace',
    lineHeight: scaleSize(16),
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
  helpText: {
    fontSize: scaleSize(13),
    textAlign: 'center',
    lineHeight: scaleSize(20),
  },
});

export default InitializationErrorScreen;
