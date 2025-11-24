/**
 * Network Error Fallback Component
 *
 * Displays a user-friendly error message when network requests fail.
 * Provides retry functionality and offline mode indicators.
 */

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

interface NetworkErrorFallbackProps {
  error?: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  showOfflineIndicator?: boolean;
}

export const NetworkErrorFallback: React.FC<NetworkErrorFallbackProps> = ({
  error = "Unable to connect to the server",
  onRetry,
  isRetrying = false,
  showOfflineIndicator = false,
}) => {
  return (
    <View style={styles.container}>
      {/* Error Icon */}
      <View style={styles.iconContainer}>
        <ErrorAntenna width={scaleSize(126)} height={scaleSize(130)} />
      </View>

      <GlobalText style={styles.message}>
        Network connection error. Please check your network settings and try
        again
      </GlobalText>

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
    fontSize: scaleSize(40),
  },
  title: {
    fontSize: scaleSize(22),
    fontWeight: "bold",
    color: "#fff",
    marginBottom: scaleSize(12),
    textAlign: "center",
  },
  message: {
    color: "#ccc",
    textAlign: "center",
    lineHeight: scaleSize(22)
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
});

export default NetworkErrorFallback;
