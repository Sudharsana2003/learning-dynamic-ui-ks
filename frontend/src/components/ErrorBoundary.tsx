/**
 * Error Boundary Component
 *
 * React Error Boundary that catches JavaScript errors anywhere in the component tree,
 * logs them to analytics, and displays a fallback UI.
 *
 * Provides graceful degradation for unhandled errors with recovery options.
 */

import React, { Component, ReactNode } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AnalyticsService from '../services/AnalyticsService';
import i18n from '../i18n';

interface Props {
  children: ReactNode;
  fallback?: (error: Error, resetError: () => void) => ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  resetOnPropsChange?: any[];
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log error to analytics
    AnalyticsService.logEvent('component_error_boundary', {
      error_name: error.name,
      error_message: error.message,
      error_stack: error.stack,
      component_stack: errorInfo.componentStack,
      timestamp: new Date().toISOString(),
    });

    // Log to console in development
    if (__DEV__) {
      console.error('ErrorBoundary caught an error:', error, errorInfo);
    }

    // Store error info in state
    this.setState({ errorInfo });

    // Call custom error handler if provided
    this.props.onError?.(error, errorInfo);
  }

  componentDidUpdate(prevProps: Props) {
    // Reset error state when specific props change
    if (this.state.hasError && this.props.resetOnPropsChange) {
      const hasChanged = this.props.resetOnPropsChange.some(
        (prop, index) => prop !== prevProps.resetOnPropsChange?.[index]
      );
      if (hasChanged) {
        this.resetError();
      }
    }
  }

  resetError = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  render() {
    if (this.state.hasError && this.state.error) {
      // Use custom fallback if provided
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.resetError);
      }

      // Default fallback UI
      return (
        <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
          <LinearGradient colors={['#000000', '#1a0000', '#000000']} style={styles.gradient}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {/* Error Icon */}
              <View style={styles.iconContainer}>
                <Text style={styles.icon}>⚠️</Text>
              </View>

              {/* Error Title */}
              <Text style={styles.title}>
                {i18n.t('error_boundary.title', 'Something Went Wrong')}
              </Text>

              {/* Error Message */}
              <Text style={styles.message}>
                {i18n.t(
                  'error_boundary.message',
                  "We encountered an unexpected error. Don't worry, we've been notified and are working on it."
                )}
              </Text>

              {/* Debug Info (Dev Mode Only) */}
              {__DEV__ && (
                <View style={styles.debugContainer}>
                  <Text style={styles.debugLabel}>
                    {i18n.t('error_boundary.debug_info', 'Debug Info:')}
                  </Text>
                  <Text style={styles.debugText}>
                    {this.state.error.name}: {this.state.error.message}
                  </Text>
                  {this.state.error.stack && (
                    <Text style={styles.debugText}>{this.state.error.stack.substring(0, 500)}</Text>
                  )}
                  {this.state.errorInfo?.componentStack && (
                    <Text style={styles.debugText}>
                      {this.state.errorInfo.componentStack.substring(0, 300)}
                    </Text>
                  )}
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.buttonContainer}>
                <TouchableOpacity style={styles.primaryButton} onPress={this.resetError}>
                  <Text style={styles.primaryButtonText}>
                    {i18n.t('error_boundary.try_again', 'Try Again')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Help Text */}
              <Text style={styles.helpText}>
                {i18n.t(
                  'error_boundary.help_text',
                  'If the problem persists, please restart the app.'
                )}
              </Text>
            </ScrollView>
          </LinearGradient>
        </SafeAreaView>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  gradient: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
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
    marginBottom: 24,
  },
  debugContainer: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 24,
    maxHeight: 300,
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
    marginBottom: 8,
  },
  buttonContainer: {
    width: '100%',
    marginTop: 8,
  },
  primaryButton: {
    backgroundColor: '#E50914',
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  helpText: {
    fontSize: 13,
    color: '#888',
    textAlign: 'center',
    marginTop: 16,
    lineHeight: 20,
  },
});

export default ErrorBoundary;
