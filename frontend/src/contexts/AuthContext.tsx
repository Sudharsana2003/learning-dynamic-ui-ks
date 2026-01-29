import { createContext } from 'react';

/**
 * Authentication Context Type
 * Provides authentication methods for signing in and out
 */
export type AuthContextType = {
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
};

/**
 * Authentication Context
 * Shared context for managing user authentication state across the app
 */
export const AuthContext = createContext<AuthContextType>({
  signIn: async () => {},
  signOut: async () => {},
});
