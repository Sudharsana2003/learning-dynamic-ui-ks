/**
 * Dev Config
 *
 * Centralized configuration for development tools and debug features.
 * Control which debug panels are enabled without modifying component code.
 *
 * Usage:
 * 1. Import this config in DevToolsMenu.tsx:
 *    import { devConfig } from '@/config/devConfig';
 *
 * 2. Check flags before rendering:
 *    if (!devConfig.enableDevTools) return null;
 *    if (devConfig.enableAnalyticsDebug) { ... }
 *
 * Quick disable all: Set DEV_TOOLS_ENABLED = false
 */

// Master switch - disable everything
export const DEV_TOOLS_ENABLED = __DEV__;

// Individual tool toggles
export const devConfig = {
  // Master switch
  enableDevTools: DEV_TOOLS_ENABLED,

  // Individual panels
  enableAnalyticsDebug: DEV_TOOLS_ENABLED && true,
  enableTokenDebug: DEV_TOOLS_ENABLED && true,
  enableCacheDebug: DEV_TOOLS_ENABLED && true,
  enableThemeDebug: DEV_TOOLS_ENABLED && true,

  // UI preferences
  autoHideDevButton: false, // Auto-collapse after inactivity
  autoHideDelayMs: 3000, // Collapse delay
  showOnlyOnShake: false, // Require shake gesture to show
  devButtonPosition: 'bottom-right', // 'bottom-right' | 'bottom-left' | 'top-right'

  // Performance
  enablePerformanceMonitor: DEV_TOOLS_ENABLED && false, // Separate FPS/memory overlay
  logAllApiCalls: false, // Console log every API call

  // Analytics
  verboseAnalytics: false, // Log every analytics event to console

  // Startup behavior
  startMinimized: true, // Start as small dot instead of full button
  rememberVisibilityState: true, // Save show/hide preference
};

/**
 * Quick Presets for Different Scenarios
 */

// Preset 1: Clean UI (minimal distraction)
export const PRESET_CLEAN_UI = {
  ...devConfig,
  enableDevTools: true,
  startMinimized: true,
  autoHideDevButton: true,
  autoHideDelayMs: 2000,
};

// Preset 2: Full Debug Mode
export const PRESET_FULL_DEBUG = {
  ...devConfig,
  enableDevTools: true,
  enableAnalyticsDebug: true,
  enableTokenDebug: true,
  enableCacheDebug: true,
  enablePerformanceMonitor: true,
  verboseAnalytics: true,
  logAllApiCalls: true,
  startMinimized: false,
};

// Preset 3: Production Testing (no debug UI)
export const PRESET_PROD_TEST = {
  ...devConfig,
  enableDevTools: false,
  enableAnalyticsDebug: false,
  enableTokenDebug: false,
  enableCacheDebug: false,
  enableThemeDebug: false,
};

// Active preset - change this to switch modes
export const activePreset = devConfig; // Change to PRESET_CLEAN_UI, etc.

/**
 * To use presets in DevToolsMenu.tsx:
 *
 * import { activePreset as devConfig } from '@/config/devConfig';
 *
 * if (!devConfig.enableDevTools) return null;
 */

module.exports = { devConfig, activePreset, PRESET_CLEAN_UI, PRESET_FULL_DEBUG, PRESET_PROD_TEST };
