/**
 * Network Error Fallback Component
 * 
 * Displays a user-friendly error message when network requests fail.
 * Provides retry functionality and offline mode indicators.
 */

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';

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
  return (
    <View style={styles.container}>
      {/* Error Icon */}
      <View style={styles.iconContainer}>
        <Text style={styles.icon}>
          {showOfflineIndicator ? '📡' : '⚠️'}
        </Text>
      </View>

      {/* Error Message */}
      <Text style={styles.title}>
        {showOfflineIndicator ? 'No Internet Connection' : 'Connection Error'}
      </Text>
      <Text style={styles.message}>{error}</Text>

      {/* Retry Button */}
      {onRetry && (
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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    backgroundColor: '#000',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(229, 9, 20, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  icon: {
    fontSize: 40,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 12,
    textAlign: 'center',
  },
  message: {
    fontSize: 15,
    color: '#ccc',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: '#E50914',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
    minWidth: 150,
    alignItems: 'center',
  },
  retryButtonDisabled: {
    backgroundColor: '#666',
  },
  retryButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default NetworkErrorFallback;
