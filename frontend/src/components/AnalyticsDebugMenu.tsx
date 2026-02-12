/**
 * Analytics Debug Menu
 *
 * Development-only component to test analytics functionality
 * Shows a floating debug button when in development mode
 */

import React, { useState } from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Modal, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AnalyticsService from '../services/AnalyticsService';
import {
  runAnalyticsTest,
  testAnalyticsWithAuth,
  testOfflineAnalytics,
} from '../test/analyticsTest';

interface AnalyticsDebugMenuProps {
  visible?: boolean;
  forceOpen?: boolean;
  hideFloatingButton?: boolean;
}

export const AnalyticsDebugMenu: React.FC<AnalyticsDebugMenuProps> = ({
  visible = __DEV__, // Only show in development
  forceOpen = false,
  hideFloatingButton = false,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [testResults, setTestResults] = useState<string[]>([]);

  // Handle external open trigger
  React.useEffect(() => {
    if (forceOpen) {
      setShowModal(true);
    }
  }, [forceOpen]);

  if (!visible) return null;

  const addResult = (message: string) => {
    setTestResults((prev) => [...prev, `${new Date().toLocaleTimeString()}: ${message}`]);
  };

  const clearResults = () => {
    setTestResults([]);
  };

  const runTest = async (testName: string, testFunction: () => Promise<void>) => {
    try {
      addResult(`🚀 Starting ${testName}...`);
      await testFunction();
      addResult(`✅ ${testName} completed successfully`);
    } catch (error) {
      addResult(`❌ ${testName} failed: ${error}`);
      console.error(`${testName} error:`, error);
    }
  };

  const quickTests = [
    {
      name: 'Basic Analytics Test',
      action: () => runTest('Basic Analytics', runAnalyticsTest),
    },
    {
      name: 'Auth Analytics Test',
      action: () => runTest('Auth Analytics', () => testAnalyticsWithAuth('test-user-debug')),
    },
    {
      name: 'Offline Analytics Test',
      action: () => runTest('Offline Analytics', testOfflineAnalytics),
    },
    {
      name: 'Single Event Test',
      action: () => {
        AnalyticsService.logEvent('debug_test', {
          test: true,
          timestamp: new Date().toISOString(),
          debug: true,
        });
        addResult('✅ Single debug event logged');
      },
    },
    {
      name: 'Screen View Test',
      action: () => {
        AnalyticsService.logScreenView('debug_screen', { test: true });
        addResult('✅ Screen view event logged');
      },
    },
    {
      name: 'Episode View Test',
      action: () => {
        AnalyticsService.logEpisodeView('debug-episode', 'debug-show', 'Debug Episode', 'debug');
        addResult('✅ Episode view event logged');
      },
    },
  ];

  return (
    <>
      {/* Floating Debug Button */}
      {!hideFloatingButton && (
        <TouchableOpacity style={styles.debugButton} onPress={() => setShowModal(true)}>
          <Text style={styles.debugButtonText}>📊</Text>
        </TouchableOpacity>
      )}

      {/* Debug Modal */}
      <Modal visible={showModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.header}>
            <Text style={styles.title}>Analytics Debug Menu</Text>
            <TouchableOpacity style={styles.closeButton} onPress={() => setShowModal(false)}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            {/* Quick Tests */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Quick Tests</Text>
              {quickTests.map((test, index) => (
                <TouchableOpacity key={index} style={styles.testButton} onPress={test.action}>
                  <Text style={styles.testButtonText}>{test.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Test Results */}
            <View style={styles.section}>
              <View style={styles.resultsHeader}>
                <Text style={styles.sectionTitle}>Test Results</Text>
                <TouchableOpacity style={styles.clearButton} onPress={clearResults}>
                  <Text style={styles.clearText}>Clear</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.resultsContainer} nestedScrollEnabled>
                {testResults.length === 0 ? (
                  <Text style={styles.noResults}>No test results yet</Text>
                ) : (
                  testResults.map((result, index) => (
                    <Text key={index} style={styles.resultText}>
                      {result}
                    </Text>
                  ))
                )}
              </ScrollView>
            </View>

            {/* Analytics Info */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Analytics Info</Text>
              <Text style={styles.infoText}>
                • Service: {AnalyticsService ? 'Initialized' : 'Not initialized'}
              </Text>
              <Text style={styles.infoText}>
                • Environment: {__DEV__ ? 'Development' : 'Production'}
              </Text>
              <Text style={styles.infoText}>• Debug Mode: Enabled</Text>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  debugButton: {
    position: 'absolute',
    top: 100,
    right: 20,
    width: 50,
    height: 50,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  debugButtonText: {
    fontSize: 24,
    color: '#fff',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  closeButton: {
    padding: 10,
  },
  closeText: {
    fontSize: 18,
    color: '#fff',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    marginBottom: 30,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 15,
  },
  testButton: {
    backgroundColor: '#1e40af',
    padding: 15,
    borderRadius: 8,
    marginBottom: 10,
  },
  testButtonText: {
    color: '#fff',
    textAlign: 'center',
    fontWeight: '500',
  },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  clearButton: {
    backgroundColor: '#dc2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  clearText: {
    color: '#fff',
    fontSize: 12,
  },
  resultsContainer: {
    backgroundColor: '#111',
    borderRadius: 8,
    padding: 15,
    maxHeight: 200,
  },
  noResults: {
    color: '#666',
    fontStyle: 'italic',
    textAlign: 'center',
  },
  resultText: {
    color: '#fff',
    fontSize: 12,
    marginBottom: 5,
    fontFamily: 'monospace',
  },
  infoText: {
    color: '#ccc',
    marginBottom: 5,
  },
});

export default AnalyticsDebugMenu;
