import { useCallback, useEffect, useRef } from 'react';
import AnalyticsService from '../services/AnalyticsService';

/**
 * Hook for tracking app performance metrics
 */
export const usePerformanceAnalytics = () => {
  const performanceTimers = useRef<Map<string, number>>(new Map());

  // Track app launch performance
  useEffect(() => {
    const appLaunchTime = Date.now();

    AnalyticsService.logEvent('app_launch_performance', {
      launch_timestamp: new Date().toISOString(),
      performance_now: performance.now(),
    });

    // Track when app becomes interactive
    const trackInteractive = () => {
      const interactiveTime = Date.now() - appLaunchTime;
      AnalyticsService.logEvent('app_interactive', {
        time_to_interactive: interactiveTime,
        timestamp: new Date().toISOString(),
      });
    };

    // Use requestAnimationFrame to ensure DOM is ready
    requestAnimationFrame(trackInteractive);
  }, []);

  const startTimer = useCallback((operationId: string) => {
    performanceTimers.current.set(operationId, performance.now());
    if (__DEV__) {
      console.log(`⏱️ Performance timer started: ${operationId}`);
    }
  }, []);

  const endTimer = useCallback(
    (
      operationId: string,
      operationType:
        | 'api_call'
        | 'screen_load'
        | 'component_render'
        | 'user_action'
        | 'data_processing',
      metadata?: Record<string, any>
    ) => {
      const startTime = performanceTimers.current.get(operationId);
      if (startTime) {
        const duration = performance.now() - startTime;
        performanceTimers.current.delete(operationId);

        // Log to console for debugging (development only)
        if (__DEV__) {
          console.log(
            `⏱️ Performance: ${operationId} took ${duration.toFixed(0)}ms (${operationType})`
          );
        }

        AnalyticsService.logEvent('performance_metric', {
          operation_id: operationId,
          operation_type: operationType,
          duration_ms: duration,
          timestamp: new Date().toISOString(),
          ...metadata,
        });

        return duration;
      }
      return null;
    },
    []
  );

  const trackScreenLoadTime = useCallback((screenName: string, startTime?: number) => {
    const loadTime = startTime ? performance.now() - startTime : performance.now();

    AnalyticsService.logEvent('screen_load_performance', {
      screen_name: screenName,
      load_time_ms: loadTime,
      timestamp: new Date().toISOString(),
    });

    return loadTime;
  }, []);

  const trackApiPerformance = useCallback(
    (
      endpoint: string,
      method: string,
      duration: number,
      statusCode: number,
      requestSize?: number,
      responseSize?: number
    ) => {
      AnalyticsService.logEvent('api_performance', {
        endpoint: endpoint,
        method: method,
        duration_ms: duration,
        status_code: statusCode,
        request_size_bytes: requestSize,
        response_size_bytes: responseSize,
        timestamp: new Date().toISOString(),
      });
    },
    []
  );

  const trackMemoryUsage = useCallback(() => {
    if ('memory' in performance) {
      const memory = (performance as any).memory;

      AnalyticsService.logEvent('memory_usage', {
        used_js_heap_size: memory.usedJSHeapSize,
        total_js_heap_size: memory.totalJSHeapSize,
        js_heap_size_limit: memory.jsHeapSizeLimit,
        timestamp: new Date().toISOString(),
      });

      return memory;
    }
    return null;
  }, []);

  const trackFPS = useCallback(() => {
    let frameCount = 0;
    let lastTime = performance.now();

    const measureFPS = () => {
      frameCount++;
      const currentTime = performance.now();

      if (currentTime - lastTime >= 1000) {
        // Every second
        const fps = Math.round((frameCount * 1000) / (currentTime - lastTime));

        AnalyticsService.logEvent('fps_measurement', {
          fps: fps,
          frame_count: frameCount,
          timestamp: new Date().toISOString(),
        });

        frameCount = 0;
        lastTime = currentTime;
      }

      requestAnimationFrame(measureFPS);
    };

    requestAnimationFrame(measureFPS);
  }, []);

  const trackNetworkPerformance = useCallback(() => {
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;

      AnalyticsService.logEvent('network_performance', {
        effective_type: connection.effectiveType,
        downlink: connection.downlink,
        rtt: connection.rtt,
        save_data: connection.saveData,
        timestamp: new Date().toISOString(),
      });

      return connection;
    }
    return null;
  }, []);

  return {
    startTimer,
    endTimer,
    trackScreenLoadTime,
    trackApiPerformance,
    trackMemoryUsage,
    trackFPS,
    trackNetworkPerformance,
  };
};

export default usePerformanceAnalytics;
