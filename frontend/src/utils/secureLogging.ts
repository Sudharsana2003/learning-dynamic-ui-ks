/**
 * Secure Logging Utilities
 * 
 * Provides safe logging functions that automatically redact sensitive information
 * like JWT tokens, stream URLs, authorization headers, and other sensitive data.
 */

/**
 * Redacts sensitive data from objects before logging
 */
export const sanitizeForLogging = (obj: any, maxDepth = 3, currentDepth = 0): any => {
  if (currentDepth >= maxDepth || obj === null || obj === undefined) {
    return obj;
  }

  if (typeof obj === 'string') {
    // Redact JWT tokens (anything that looks like JWT format)
    if (obj.match(/^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/)) {
      return '[JWT_TOKEN_REDACTED]';
    }
    
    // Redact Cloudflare video URLs with tokens
    if (obj.includes('videodelivery.net') && obj.includes('eyJ')) {
      const urlParts = obj.split('/');
      const baseUrl = urlParts.slice(0, 3).join('/'); // https://videodelivery.net
      return `${baseUrl}/[JWT_TOKEN_REDACTED]/manifest/video.m3u8`;
    }
    
    // Redact other sensitive patterns
    if (obj.includes('Bearer ') || obj.includes('authorization')) {
      return '[AUTH_TOKEN_REDACTED]';
    }
    
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeForLogging(item, maxDepth, currentDepth + 1));
  }

  if (typeof obj === 'object') {
    const sanitized: any = {};
    
    for (const [key, value] of Object.entries(obj)) {
      const lowerKey = key.toLowerCase();
      
      // Redact sensitive keys
      if (lowerKey.includes('token') || 
          lowerKey.includes('authorization') || 
          lowerKey.includes('auth') ||
          lowerKey.includes('password') ||
          lowerKey.includes('secret') ||
          lowerKey.includes('key') ||
          lowerKey === 'stream_url' ||
          lowerKey === 'streamurl') {
        sanitized[key] = '[SENSITIVE_DATA_REDACTED]';
      } else {
        sanitized[key] = sanitizeForLogging(value, maxDepth, currentDepth + 1);
      }
    }
    
    return sanitized;
  }

  return obj;
};

/**
 * Safe console.log that automatically redacts sensitive data
 */
export const secureLog = (message: string, data?: any) => {
  if (__DEV__) {
    if (data !== undefined) {
      console.log(message, sanitizeForLogging(data));
    } else {
      console.log(message);
    }
  }
};

/**
 * Safe console.error that automatically redacts sensitive data
 */
export const secureError = (message: string, data?: any) => {
  if (data !== undefined) {
    console.error(message, sanitizeForLogging(data));
  } else {
    console.error(message);
  }
};

/**
 * Safe console.warn that automatically redacts sensitive data
 */
export const secureWarn = (message: string, data?: any) => {
  if (__DEV__) {
    if (data !== undefined) {
      console.warn(message, sanitizeForLogging(data));
    } else {
      console.warn(message);
    }
  }
};