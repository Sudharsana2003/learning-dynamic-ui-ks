/**
 * Token Debug Panel for React Native
 * 
 * A development tool to visualize token state and management
 * Only visible in development mode (__DEV__)
 * 
 * Features:
 * - Real-time token state monitoring (auto-updates every 60s)
 * - Manual refresh controls
 * - Token expiration countdown
 * - Visual status indicators
 * 
 * Note: Actual token refresh is handled automatically by AuthManager.
 *       This panel is only for visualization and manual testing.
 * 
 * Usage:
 *   import { TokenDebugPanel } from '@/components/TokenDebugPanel';
 *   <TokenDebugPanel />
 */
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { useTokenManager } from '@/hooks/useTokenManager';

export function TokenDebugPanel() {
  const [isExpanded, setIsExpanded] = React.useState(false);
  const { 
    tokenInfo, 
    isRefreshing, 
    forceRefresh,
  } = useTokenManager();

  // Only show in development
  if (!__DEV__) {
    return null;
  }

  if (!tokenInfo) {
    return null;
  }

  return (
    <View style={styles.container}>
      {/* Floating Button */}
      {!isExpanded && (
        <TouchableOpacity
          style={styles.floatingButton}
          onPress={() => setIsExpanded(true)}
        >
          <Text style={styles.floatingButtonText}>🔑</Text>
        </TouchableOpacity>
      )}

      {/* Debug Panel Modal */}
      <Modal
        visible={isExpanded}
        transparent
        animationType="slide"
        onRequestClose={() => setIsExpanded(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.panel}>
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.headerTitle}>🔑 Token Debug</Text>
              <TouchableOpacity onPress={() => setIsExpanded(false)}>
                <Text style={styles.closeButton}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Content */}
            <View style={styles.content}>
              {/* Status */}
              <View style={styles.row}>
                <Text style={styles.label}>Status:</Text>
                <View
                  style={[
                    styles.badge,
                    tokenInfo.hasAccessToken ? styles.badgeActive : styles.badgeInactive,
                  ]}
                >
                  <Text style={styles.badgeText}>
                    {tokenInfo.hasAccessToken ? 'Active' : 'Inactive'}
                  </Text>
                </View>
              </View>

              {/* Time Until Expiry */}
              <View style={styles.row}>
                <Text style={styles.label}>Expires In:</Text>
                <Text style={[
                  styles.value,
                  tokenInfo.isExpired && styles.valueExpired,
                  tokenInfo.needsRefresh && !tokenInfo.isExpired && styles.valueWarning,
                ]}>
                  {tokenInfo.timeUntilExpiry}
                </Text>
              </View>

              {/* Needs Refresh */}
              <View style={styles.row}>
                <Text style={styles.label}>Needs Refresh:</Text>
                <Text style={[
                  styles.value,
                  tokenInfo.needsRefresh && styles.valueWarning,
                ]}>
                  {tokenInfo.needsRefresh ? 'Yes' : 'No'}
                </Text>
              </View>

              {/* Is Expired */}
              <View style={styles.row}>
                <Text style={styles.label}>Is Expired:</Text>
                <Text style={[
                  styles.value,
                  tokenInfo.isExpired && styles.valueExpired,
                ]}>
                  {tokenInfo.isExpired ? 'Yes' : 'No'}
                </Text>
              </View>

              {/* Expires At */}
              {tokenInfo.expiresAt && (
                <View style={styles.row}>
                  <Text style={styles.label}>Expires At:</Text>
                  <Text style={styles.valueSmall}>
                    {new Date(tokenInfo.expiresAt).toLocaleString()}
                  </Text>
                </View>
              )}

              {/* Refresh Token Status */}
              <View style={styles.row}>
                <Text style={styles.label}>Has Refresh Token:</Text>
                <Text style={styles.value}>
                  {tokenInfo.hasRefreshToken ? 'Yes' : 'No'}
                </Text>
              </View>

              {/* Action Buttons */}
              <View style={styles.actions}>
                <TouchableOpacity
                  style={[
                    styles.button, 
                    styles.buttonPrimary, 
                    isRefreshing && styles.buttonDisabled
                  ]}
                  onPress={forceRefresh}
                  disabled={isRefreshing}
                >
                  <Text style={styles.buttonText}>
                    {isRefreshing ? '⏳ Refreshing...' : '🔄 Force Refresh'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Footer */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>
                Development Mode Only • Auto-updates every 60s
              </Text>
              <Text style={styles.footerTextSmall}>
                Note: Token refresh is handled automatically by AuthManager
              </Text>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    zIndex: 9999,
  },
  floatingButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#1f2937',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  floatingButtonText: {
    fontSize: 28,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  panel: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 40,
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827',
  },
  closeButton: {
    fontSize: 24,
    color: '#6b7280',
    paddingHorizontal: 10,
  },
  content: {
    padding: 20,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },
  value: {
    fontSize: 14,
    color: '#111827',
    fontWeight: '600',
  },
  valueSmall: {
    fontSize: 12,
    color: '#111827',
    fontWeight: '600',
  },
  valueWarning: {
    color: '#f59e0b',
  },
  valueExpired: {
    color: '#ef4444',
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeActive: {
    backgroundColor: '#d1fae5',
  },
  badgeInactive: {
    backgroundColor: '#fee2e2',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actions: {
    marginTop: 20,
    gap: 12,
  },
  button: {
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonPrimary: {
    backgroundColor: '#3b82f6',
  },
  buttonSuccess: {
    backgroundColor: '#10b981',
  },
  buttonDanger: {
    backgroundColor: '#ef4444',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  footer: {
    padding: 12,
    backgroundColor: '#f9fafb',
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
  },
  footerTextSmall: {
    fontSize: 10,
    color: '#9ca3af',
    fontStyle: 'italic',
  },
});
