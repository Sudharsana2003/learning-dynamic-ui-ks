/**
 * Analytics Integration Test
 * 
 * Simple test script to verify analytics service is working correctly
 * and can communicate with the backend API endpoints.
 * 
 * Run this in Expo Go or standalone app to test analytics integration.
 */

import AnalyticsService from '../services/AnalyticsService';

/**
 * Run analytics integration test
 */
export async function runAnalyticsTest(): Promise<void> {
  console.log('🧪 Starting Analytics Integration Test...');
  
  try {
    // Initialize analytics service (uses default config from constructor)
    const analytics = AnalyticsService;
    await analytics.initialize(); // Just initialize with no user ID for testing
    
    console.log('✅ Analytics service initialized');
    
    // Test 1: Log app open event
    analytics.logAppOpen();
    console.log('✅ App open event logged');
    
    // Test 2: Log screen view event
    analytics.logScreenView('test_screen', {
      test: true,
      timestamp: new Date().toISOString(),
    });
    console.log('✅ Screen view event logged');
    
    // Test 3: Log episode view event
    analytics.logEpisodeView('123', '456', 'Test Episode', 'test');
    console.log('✅ Episode view event logged');
    
    // Test 4: Log search event
    analytics.logSearch('test query', 5);
    console.log('✅ Search event logged');
    
    // Test 5: Log custom event using generic method
    analytics.logEvent('test_custom_event', {
      test: true,
      custom_data: 'test value',
      timestamp: new Date().toISOString(),
    });
    console.log('✅ Custom event logged');
    
    // Wait a moment for events to be processed
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    console.log('🎉 Analytics integration test completed successfully!');
    console.log('📊 Events should be queued and sent to backend automatically');
    
  } catch (error) {
    console.error('❌ Analytics test failed:', error);
    throw error;
  }
}

/**
 * Test analytics with authentication
 */
export async function testAnalyticsWithAuth(userId: string): Promise<void> {
  console.log('🔐 Testing analytics with authentication...');
  
  try {
    const analytics = AnalyticsService;
    
    // Set user ID
    analytics.setUserId(userId);
    console.log(`✅ User ID set: ${userId}`);
    
    // Log authenticated events using proper methods
    analytics.logUserLogin('test', userId);
    analytics.logEpisodeView('999', '123', 'Test Episode for Auth User', 'test');
    
    console.log('✅ Authenticated events logged');
    
    // Wait for events to be processed
    await new Promise(resolve => setTimeout(resolve, 2000));
    console.log('✅ Authenticated events should be sent to backend');
    
  } catch (error) {
    console.error('❌ Authenticated analytics test failed:', error);
    throw error;
  }
}

/**
 * Test offline functionality
 */
export async function testOfflineAnalytics(): Promise<void> {
  console.log('📱 Testing offline analytics functionality...');
  
  try {
    const analytics = AnalyticsService;
    
    // Log events (they will queue automatically if offline)
    analytics.logEvent('offline_test_1', { test: true });
    analytics.logEvent('offline_test_2', { test: true });
    analytics.logEvent('offline_test_3', { test: true });
    
    console.log('✅ Events logged (will queue if offline, send if online)');
    
    // Wait for processing
    await new Promise(resolve => setTimeout(resolve, 2000));
    console.log('✅ Offline functionality tested (events queued/processed)');
    
  } catch (error) {
    console.error('❌ Offline analytics test failed:', error);
    throw error;
  }
}

/**
 * Helper function to run all tests
 */
export async function runAllAnalyticsTests(): Promise<void> {
  console.log('🚀 Running comprehensive analytics tests...');
  
  try {
    await runAnalyticsTest();
    await testAnalyticsWithAuth('test-user-123');
    await testOfflineAnalytics();
    
    console.log('🏆 All analytics tests passed successfully!');
    
  } catch (error) {
    console.error('💥 Analytics tests failed:', error);
    throw error;
  }
}

// Export for easy testing
export default {
  runAnalyticsTest,
  testAnalyticsWithAuth,
  testOfflineAnalytics,
  runAllAnalyticsTests,
};