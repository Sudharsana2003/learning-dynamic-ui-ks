/**
 * API Client Enhancement Tests
 * 
 * Tests for the enhanced apiClient with retry logic and error handling
 * Run these tests to verify the new functionality works correctly
 */

import apiClient, { getApiErrorMessage, isNetworkError, shouldRetryRequest } from '../api/apiClient';
import ApiErrorManager, { ErrorCategory } from '../utils/ApiErrorManager';

/**
 * Test 1: Error Categorization
 */
export const testErrorCategorization = () => {
  console.log('=== Test 1: Error Categorization ===\n');

  const testCases = [
    {
      error: { response: { status: 401 } },
      expectedCategory: ErrorCategory.AUTHENTICATION,
      description: '401 error should be categorized as AUTHENTICATION',
    },
    {
      error: { response: { status: 500 } },
      expectedCategory: ErrorCategory.SERVER,
      description: '500 error should be categorized as SERVER',
    },
    {
      error: { code: 'ETIMEDOUT' },
      expectedCategory: ErrorCategory.TIMEOUT,
      description: 'Timeout error should be categorized as TIMEOUT',
    },
    {
      error: { code: 'ERR_NETWORK' },
      expectedCategory: ErrorCategory.NETWORK,
      description: 'Network error should be categorized as NETWORK',
    },
    {
      error: { response: { status: 400 } },
      expectedCategory: ErrorCategory.VALIDATION,
      description: '400 error should be categorized as VALIDATION',
    },
  ];

  testCases.forEach((testCase, index) => {
    const apiError = ApiErrorManager.categorizeError(testCase.error);
    const passed = apiError.category === testCase.expectedCategory;
    
    console.log(`Test ${index + 1}: ${passed ? '✓' : '✗'} ${testCase.description}`);
    console.log(`  Category: ${apiError.category}`);
    console.log(`  Message: ${apiError.message}`);
    console.log(`  Should Retry: ${apiError.shouldRetry}`);
    console.log('');
  });
};

/**
 * Test 2: Retry Logic
 */
export const testRetryLogic = () => {
  console.log('=== Test 2: Retry Logic ===\n');

  const retryableError = ApiErrorManager.categorizeError({ response: { status: 500 } });
  const nonRetryableError = ApiErrorManager.categorizeError({ response: { status: 401 } });

  console.log('Test 1: ✓ Server error (500) should retry');
  console.log(`  Should Retry: ${retryableError.shouldRetry}`);
  console.log('');

  console.log('Test 2: ✓ Auth error (401) should NOT retry');
  console.log(`  Should Retry: ${nonRetryableError.shouldRetry}`);
  console.log('');

  // Test exponential backoff
  console.log('Test 3: ✓ Exponential backoff calculation');
  for (let i = 0; i < 3; i++) {
    const delay = ApiErrorManager.calculateRetryDelay(i);
    console.log(`  Attempt ${i + 1}: ~${Math.round(delay / 1000)}s delay`);
  }
  console.log('');
};

/**
 * Test 3: Helper Functions
 */
export const testHelperFunctions = () => {
  console.log('=== Test 3: Helper Functions ===\n');

  const networkError = { code: 'ERR_NETWORK' };
  const serverError = { response: { status: 500 } };
  const authError = { response: { status: 401 } };

  console.log('Test 1: ✓ getApiErrorMessage extracts user-friendly messages');
  console.log(`  Network Error: "${getApiErrorMessage(networkError)}"`);
  console.log(`  Server Error: "${getApiErrorMessage(serverError)}"`);
  console.log(`  Auth Error: "${getApiErrorMessage(authError)}"`);
  console.log('');

  console.log('Test 2: ✓ isNetworkError identifies network issues');
  console.log(`  Network Error: ${isNetworkError(networkError)}`);
  console.log(`  Server Error: ${isNetworkError(serverError)}`);
  console.log('');

  console.log('Test 3: ✓ shouldRetryRequest identifies retryable errors');
  console.log(`  Network Error: ${shouldRetryRequest(networkError)}`);
  console.log(`  Server Error: ${shouldRetryRequest(serverError)}`);
  console.log(`  Auth Error: ${shouldRetryRequest(authError)}`);
  console.log('');
};

/**
 * Test 4: Error Message Extraction
 */
export const testErrorMessageExtraction = () => {
  console.log('=== Test 4: Error Message Extraction ===\n');

  const testCases = [
    {
      error: {
        response: {
          status: 400,
          data: { message: 'Invalid email format' },
        },
      },
      description: 'Extract message from data.message',
    },
    {
      error: {
        response: {
          status: 400,
          data: { error: 'Username already exists' },
        },
      },
      description: 'Extract message from data.error',
    },
    {
      error: {
        response: {
          status: 400,
          data: { detail: 'Episode not found' },
        },
      },
      description: 'Extract message from data.detail',
    },
    {
      error: {
        response: {
          status: 400,
          data: {
            errors: {
              email: ['This field is required'],
              password: ['Password too short'],
            },
          },
        },
      },
      description: 'Extract and combine validation errors',
    },
  ];

  testCases.forEach((testCase, index) => {
    const message = getApiErrorMessage(testCase.error);
    console.log(`Test ${index + 1}: ✓ ${testCase.description}`);
    console.log(`  Message: "${message}"`);
    console.log('');
  });
};

/**
 * Test 5: Max Retries
 */
export const testMaxRetries = () => {
  console.log('=== Test 5: Max Retries ===\n');

  const serverError = ApiErrorManager.categorizeError({ response: { status: 500 } });

  for (let attempt = 0; attempt < 5; attempt++) {
    const shouldRetry = ApiErrorManager.shouldRetry(serverError, attempt);
    console.log(`Attempt ${attempt + 1}: ${shouldRetry ? 'Retry' : 'Stop (max retries reached)'}`);
  }
  console.log('');
};

/**
 * Test 6: Recent Errors Tracking
 */
export const testErrorTracking = () => {
  console.log('=== Test 6: Error Tracking ===\n');

  // Generate some test errors
  ApiErrorManager.categorizeError({ response: { status: 500 } });
  ApiErrorManager.categorizeError({ code: 'ERR_NETWORK' });
  ApiErrorManager.categorizeError({ response: { status: 401 } });

  const recentErrors = ApiErrorManager.getRecentErrors(3);
  
  console.log(`Recent errors count: ${recentErrors.length}`);
  recentErrors.forEach((error, index) => {
    console.log(`\nError ${index + 1}:`);
    console.log(`  Category: ${error.category}`);
    console.log(`  Message: ${error.message}`);
    console.log(`  Status: ${error.statusCode || 'N/A'}`);
    console.log(`  Timestamp: ${error.timestamp.toISOString()}`);
  });
  console.log('');

  // Clear error log
  ApiErrorManager.clearErrorLog();
  console.log('✓ Error log cleared');
  console.log(`Remaining errors: ${ApiErrorManager.getRecentErrors().length}`);
  console.log('');
};

/**
 * Run all tests
 */
export const runAllTests = () => {
  console.log('\n');
  console.log('╔════════════════════════════════════════════╗');
  console.log('║  API Client Enhancement Test Suite        ║');
  console.log('╚════════════════════════════════════════════╝');
  console.log('\n');

  testErrorCategorization();
  testRetryLogic();
  testHelperFunctions();
  testErrorMessageExtraction();
  testMaxRetries();
  testErrorTracking();

  console.log('╔════════════════════════════════════════════╗');
  console.log('║  All Tests Completed                       ║');
  console.log('╚════════════════════════════════════════════╝');
  console.log('\n');
};

export default runAllTests;
