/**
 * Authentication with App Integrity Helpers
 *
 * Provides utility functions for preparing authentication requests
 * with optional app integrity verification tokens.
 */

import { getAuthIntegrityToken, appIntegrityService } from '@/services/appIntegrity';

export interface AuthWithIntegrityParams {
  otp_code: string;
  verificationId: string;
  phoneNumber: string;
  device_id?: string;
}

export interface AuthWithIntegrityResult extends AuthWithIntegrityParams {
  integrity_token?: string;
  integrity_platform?: 'ios' | 'android' | 'unsupported';
  integrity_supported?: boolean;
}

/**
 * Enhanced authentication with App Integrity verification
 * Prepares authentication data with optional integrity token
 */
export async function prepareAuthWithIntegrity(
  params: AuthWithIntegrityParams,
  userId?: string
): Promise<AuthWithIntegrityResult> {
  console.log('🔐 [AuthIntegrity] Preparing authentication with integrity');
  console.log('🔐 [AuthIntegrity] Phone:', params.phoneNumber);
  console.log('🔐 [AuthIntegrity] User ID:', userId || 'not provided');

  const startTime = Date.now();

  try {
    // Check if App Integrity is supported on this device
    const isSupported = appIntegrityService.isSupported();
    console.log('🔐 [AuthIntegrity] Platform support:', isSupported);

    if (!isSupported) {
      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('auth_integrity_skipped', {
          platform: 'unsupported',
          context: 'authentication',
        });
      } catch (e) {
        console.log('[AuthIntegrity] PostHog tracking unavailable');
      }

      return {
        ...params,
        integrity_supported: false,
        integrity_platform: 'unsupported' as const,
      };
    }

    // Initialize App Integrity service if not already done
    const initSuccess = await appIntegrityService.initialize();

    if (!initSuccess) {
      console.warn(
        '[AuthIntegrity] Initialization failed, proceeding without integrity verification'
      );

      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('auth_integrity_init_failed', {
          context: 'authentication',
          duration_ms: Date.now() - startTime,
        });
      } catch (e) {
        console.log('[AuthIntegrity] PostHog tracking unavailable');
      }

      return {
        ...params,
        integrity_supported: false,
      };
    }

    // Generate integrity token for authentication
    const integrityResult = await getAuthIntegrityToken(userId || params.phoneNumber);

    if (integrityResult.error) {
      try {
        const { trackSecurityEvent } = await import('@/services/posthog');
        await trackSecurityEvent('integrity_check_failed', {
          severity: 'medium',
          details: integrityResult.error,
          resource: 'authentication',
        });
      } catch (e) {
        console.log('[AuthIntegrity] PostHog tracking unavailable');
      }

      // Continue without integrity token - don't block authentication
      return {
        ...params,
        integrity_supported: true,
        integrity_platform: integrityResult.platform,
      };
    }

    const duration = Date.now() - startTime;

    console.log('✅ [AuthIntegrity] Integrity token obtained successfully');
    console.log('🔐 [AuthIntegrity] Platform:', integrityResult.platform);
    console.log('🔐 [AuthIntegrity] Token length:', integrityResult.token?.length || 0, 'bytes');
    console.log('🔐 [AuthIntegrity] Duration:', duration, 'ms');

    try {
      const { trackAppIntegrityEvent } = await import('@/services/posthog');
      await trackAppIntegrityEvent('auth_integrity_success', {
        platform: integrityResult.platform,
        context: 'authentication',
        duration_ms: duration,
      });
    } catch (e) {
      console.log('[AuthIntegrity] PostHog tracking unavailable');
    }

    const result = {
      ...params,
      integrity_token: integrityResult.token,
      integrity_platform: integrityResult.platform,
      integrity_supported: true,
    };

    console.log('🔐 [AuthIntegrity] Final auth data prepared:', {
      hasToken: !!result.integrity_token,
      platform: result.integrity_platform,
      supported: result.integrity_supported,
    });

    return result;
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error('[AuthIntegrity] Preparation failed:', error);

    try {
      const { trackSecurityEvent } = await import('@/services/posthog');
      await trackSecurityEvent('integrity_check_failed', {
        severity: 'low',
        details: String(error),
        resource: 'authentication',
      });
    } catch (e) {
      console.log('[AuthIntegrity] PostHog tracking unavailable');
    }

    // Always allow authentication to proceed even if integrity check fails
    return {
      ...params,
      integrity_supported: false,
    };
  }
}

/**
 * Validates whether an authentication request should be allowed based on integrity
 * This is a client-side check - the server will do the real verification
 */
export function validateAuthIntegrity(authData: AuthWithIntegrityResult): {
  shouldProceed: boolean;
  reason?: string;
  riskLevel: 'low' | 'medium' | 'high';
} {
  // If integrity is not supported, that's okay
  if (!authData.integrity_supported) {
    return {
      shouldProceed: true,
      reason: 'Device does not support app integrity verification',
      riskLevel: 'low',
    };
  }

  // If we have an integrity token, that's ideal
  if (authData.integrity_token) {
    return {
      shouldProceed: true,
      riskLevel: 'low',
    };
  }

  // If integrity is supported but we don't have a token, that's suspicious
  (async () => {
    try {
      const { trackSecurityEvent } = await import('@/services/posthog');
      await trackSecurityEvent('suspicious_behavior', {
        severity: 'medium',
        details: 'App integrity supported but no token generated',
        resource: 'authentication',
      });
    } catch (e) {
      console.log('[AuthIntegrity] PostHog tracking unavailable');
    }
  })().catch(console.error);

  return {
    shouldProceed: true, // Still allow login but flag as medium risk
    reason: 'App integrity verification incomplete',
    riskLevel: 'medium',
  };
}

export default {
  prepareAuthWithIntegrity,
  validateAuthIntegrity,
};
