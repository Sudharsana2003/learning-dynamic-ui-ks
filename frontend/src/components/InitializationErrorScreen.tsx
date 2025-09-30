import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { InitializationError, InitializationErrorType } from '../hooks/useAppInitialization';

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
        return 'Connection Issue';
      case InitializationErrorType.AUTH_ERROR:
        return 'Session Error';
      case InitializationErrorType.CACHE_ERROR:
        return 'Storage Error';
      case InitializationErrorType.FONT_ERROR:
        return 'Loading Error';
      case InitializationErrorType.SERVICE_ERROR:
        return 'Service Error';
      default:
        return 'Something Went Wrong';
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient
        colors={['#000000', '#1a0000', '#000000']}
        style={styles.gradient}
      >
        <View style={styles.content}>
          {/* Error Icon */}
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>{getErrorIcon()}</Text>
          </View>

          {/* Error Title */}
          <Text style={styles.title}>{getErrorTitle()}</Text>

          {/* Error Message */}
          <Text style={styles.message}>{error.userMessage}</Text>

          {/* Debug Info (Dev Mode Only) */}
          {__DEV__ && error.message && (
            <View style={styles.debugContainer}>
              <Text style={styles.debugLabel}>Debug Info:</Text>
              <Text style={styles.debugText}>{error.message}</Text>
              {error.error && (
                <Text style={styles.debugText}>
                  {JSON.stringify(error.error, null, 2)}
                </Text>
              )}
            </View>
          )}

          {/* Retry Button */}
          {error.retryable && (
            <TouchableOpacity
              style={[styles.retryButton, isRetrying && styles.retryButtonDisabled]}
              onPress={onRetry}
              disabled={isRetrying}
            >
              {isRetrying ? (
                <View style={styles.retryButtonContent}>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.retryButtonText}>Retrying...</Text>
                </View>
              ) : (
                <Text style={styles.retryButtonText}>Try Again</Text>
              )}
            </TouchableOpacity>
          )}

          {/* Help Text */}
          <View style={styles.helpContainer}>
            <Text style={styles.helpText}>
              {error.retryable
                ? 'Tap "Try Again" to retry the connection'
                : 'Please restart the app to continue'}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  gradient: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  iconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(229, 9, 20, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  icon: {
    fontSize: 60,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 16,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    color: '#ccc',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  debugContainer: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 24,
  },
  debugLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#E50914',
    marginBottom: 8,
  },
  debugText: {
    fontSize: 11,
    color: '#888',
    fontFamily: 'monospace',
    lineHeight: 16,
  },
  retryButton: {
    backgroundColor: '#E50914',
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 8,
    minWidth: 200,
    alignItems: 'center',
  },
  retryButtonDisabled: {
    backgroundColor: '#666',
  },
  retryButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  helpContainer: {
    marginTop: 24,
    paddingHorizontal: 16,
  },
  helpText: {
    fontSize: 13,
    color: '#888',
    textAlign: 'center',
    lineHeight: 20,
  },
});

export default InitializationErrorScreen;
