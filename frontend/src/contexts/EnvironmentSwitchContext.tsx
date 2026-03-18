import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApiBaseUrlForEnv } from '../config/apiConfig';
import { updateApiClientBaseUrl } from '../api/apiClient';

export type SwitchableEnvironment = 'local' | 'staging' | 'production';

interface EnvironmentSwitchContextType {
  environment: SwitchableEnvironment;
  setEnvironment: (env: SwitchableEnvironment) => Promise<void>;
  isLoading: boolean;
}

const ENV_STORAGE_KEY = __DEV__ ? 'KS_BACKEND_ENVIRONMENT_DEV' : 'KS_BACKEND_ENVIRONMENT';
const DEFAULT_ENV: SwitchableEnvironment = __DEV__ ? 'local' : 'production';
const EnvironmentSwitchContext = createContext<EnvironmentSwitchContextType | undefined>(undefined);

export const EnvironmentSwitchProvider = ({ children }: { children: ReactNode }) => {
  const [environment, setEnvironmentState] = useState<SwitchableEnvironment>(DEFAULT_ENV);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(ENV_STORAGE_KEY);
        if (saved === 'local' || saved === 'staging' || saved === 'production') {
          setEnvironmentState(saved);
          updateApiClientBaseUrl(getApiBaseUrlForEnv(saved));
        } else {
          await AsyncStorage.setItem(ENV_STORAGE_KEY, DEFAULT_ENV);
          if (DEFAULT_ENV !== 'local') {
            updateApiClientBaseUrl(getApiBaseUrlForEnv(DEFAULT_ENV));
          }
        }
      } catch (e) {
        console.error('[EnvSwitch] Failed to load environment', e);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const setEnvironment = async (env: SwitchableEnvironment) => {
    try {
      await AsyncStorage.setItem(ENV_STORAGE_KEY, env);
      setEnvironmentState(env);
      updateApiClientBaseUrl(getApiBaseUrlForEnv(env));
    } catch (e) {
      console.error('[EnvSwitch] Failed to save environment', e);
    }
  };

  return (
    <EnvironmentSwitchContext.Provider value={{ environment, setEnvironment, isLoading }}>
      {children}
    </EnvironmentSwitchContext.Provider>
  );
};

export function useEnvironmentSwitch(): EnvironmentSwitchContextType {
  const context = useContext(EnvironmentSwitchContext);
  if (!context)
    throw new Error('useEnvironmentSwitch must be used within EnvironmentSwitchProvider');
  return context;
}
