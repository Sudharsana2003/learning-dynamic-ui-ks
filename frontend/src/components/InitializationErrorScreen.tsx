import React from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { scaleSize } from "../utils/responsiveUtils";
import GlobalText from "./common/GlobalText";
import ErrorAntenna from "../assets/errors/errorAntenna.svg";
import RetryIcon from "../assets/errors/retry.svg";
import {
  InitializationError,
  InitializationErrorType,
} from "../hooks/useAppInitialization";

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
        return "📡";
      case InitializationErrorType.AUTH_ERROR:
        return "🔐";
      case InitializationErrorType.CACHE_ERROR:
        return "💾";
      case InitializationErrorType.FONT_ERROR:
        return "🔤";
      case InitializationErrorType.SERVICE_ERROR:
        return "⚙️";
      default:
        return "⚠️";
    }
  };

  const getErrorTitle = () => {
    switch (error.type) {
      case InitializationErrorType.NETWORK_ERROR:
        return "Connection Issue";
      case InitializationErrorType.AUTH_ERROR:
        return "Session Error";
      case InitializationErrorType.CACHE_ERROR:
        return "Storage Error";
      case InitializationErrorType.FONT_ERROR:
        return "Loading Error";
      case InitializationErrorType.SERVICE_ERROR:
        return "Service Error";
      default:
        return "Something Went Wrong";
    }
  };

  return (
    <View style={styles.container}>
      {/* Error Icon */}
      <View style={styles.iconContainer}>
        <ErrorAntenna width={scaleSize(126)} height={scaleSize(130)} />
      </View>

      <GlobalText style={styles.message}>{error.userMessage}</GlobalText>

      {/* Debug Info (Dev Mode Only) */}
      {__DEV__ && error.message && (
        <View style={styles.debugContainer}>
          <GlobalText style={styles.debugLabel}>Debug Info:</GlobalText>
          <GlobalText style={styles.debugText}>{error.message}</GlobalText>
          {error.error && (
            <GlobalText style={styles.debugText}>
              {JSON.stringify(error.error, null, 2)}
            </GlobalText>
          )}
        </View>
      )}

      {/* Retry Button or Help Text */}
      {error.retryable ? (
        <TouchableOpacity
          style={[styles.retryButton, isRetrying && styles.retryButtonDisabled]}
          onPress={onRetry}
          disabled={isRetrying}
        >
          {isRetrying ? (
            <View style={styles.retryButtonContent}>
              <ActivityIndicator color="#fff" size="small" />
              <GlobalText style={styles.retryButtonText}>
                Retrying...
              </GlobalText>
            </View>
          ) : (
            <View style={styles.retryButtonContent}>
              <RetryIcon width={scaleSize(16)} height={scaleSize(16)} />
              <GlobalText style={styles.retryButtonText}>Try Again</GlobalText>
            </View>
          )}
        </TouchableOpacity>
      ) : (
        <GlobalText style={styles.helpText}>
          Please restart the app to continue
        </GlobalText>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: scaleSize(32),
    backgroundColor: "#000",
    gap: scaleSize(30),
  },
  iconContainer: {
    justifyContent: "center",
    alignItems: "center",
  },
  icon: {
    fontSize: scaleSize(60),
  },
  title: {
    fontSize: scaleSize(28),
    fontWeight: "bold",
    color: "#fff",
    textAlign: "center",
  },
  message: {
    color: "#ccc",
    textAlign: "center",
    lineHeight: scaleSize(22),
    paddingHorizontal: scaleSize(16),
  },
  debugContainer: {
    width: "100%",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: scaleSize(8),
    padding: scaleSize(16),
  },
  debugLabel: {
    fontSize: scaleSize(12),
    fontWeight: "bold",
    color: "#E50914",
    marginBottom: scaleSize(8),
  },
  debugText: {
    fontSize: scaleSize(11),
    color: "#888",
    fontFamily: "monospace",
    lineHeight: scaleSize(16),
  },
  retryButton: {
    backgroundColor: "transparent",
    borderWidth: scaleSize(1),
    borderColor: "#FFFFFF",
    borderRadius: scaleSize(30),
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(8),
    width: scaleSize(320),
    height: scaleSize(44),
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  retryButtonDisabled: {
    backgroundColor: "transparent",
    borderColor: "#666",
  },
  retryButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(8),
  },
  retryButtonText: {
    color: "#fff",
    fontSize: scaleSize(16),
    fontWeight: "bold",
  },
  helpText: {
    fontSize: scaleSize(13),
    color: "#888",
    textAlign: "center",
    lineHeight: scaleSize(20),
  },
});

export default InitializationErrorScreen;
