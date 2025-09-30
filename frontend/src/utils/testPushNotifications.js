/**
 * Test file for dual push notification implementation
 * Run this to verify both FCM and Expo token registration works
 */

import { registerForPushNotificationsAsync } from '../utils/notificationUtils';
import { registerAllPushTokens } from '../services/notificationsAPI';

export const testPushNotificationSetup = async () => {
  console.log('🔔 Testing dual push notification setup...');
  
  try {
    // Test token generation
    const tokens = await registerForPushNotificationsAsync();
    console.log('✅ Token generation test:', {
      fcmToken: tokens.fcmToken ? '✓ Generated' : '✗ Failed',
      expoToken: tokens.expoToken ? '✓ Generated' : '✗ Failed'
    });
    
    // Test token validation
    if (tokens.expoToken) {
      const isValidFormat = tokens.expoToken.startsWith('ExponentPushToken[') && 
                           tokens.expoToken.endsWith(']');
      console.log('✅ Expo token format validation:', isValidFormat ? '✓ Valid' : '✗ Invalid');
    }
    
    // Note: Actual API registration requires authentication
    console.log('📝 Note: API registration requires user authentication');
    console.log('🎉 Push notification setup test completed!');
    
    return tokens;
  } catch (error) {
    console.error('❌ Push notification test failed:', error);
    return null;
  }
};

export default testPushNotificationSetup;