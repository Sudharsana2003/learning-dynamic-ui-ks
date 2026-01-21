module.exports = {
  root: true,
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
    'prettier',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaFeatures: {
      jsx: true,
    },
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint', 'react', 'react-hooks'],
  settings: {
    react: {
      version: 'detect',
    },
  },
  env: {
    browser: true,
    es2021: true,
    node: true,
  },
  rules: {
    // React
    'react/react-in-jsx-scope': 'off', // Not needed in React 17+
    'react/prop-types': 'off', // Using TypeScript
    'react/display-name': 'off',
    'react/no-unescaped-entities': 'warn', // Allow gradual fixing

    // TypeScript
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/no-require-imports': 'off',
    '@typescript-eslint/no-var-requires': 'warn', // Allow require() for gradual migration
    '@typescript-eslint/no-namespace': 'warn', // Allow namespaces for gradual migration

    // React Hooks
    'react-hooks/rules-of-hooks': 'warn', // Downgrade to warn for existing code
    'react-hooks/exhaustive-deps': 'warn',

    // General
    'no-console': 'off', // Allow console for now - too many in codebase
    'no-empty': 'warn', // Allow empty blocks for gradual fixing
    'prefer-const': 'warn',
  },
  ignorePatterns: [
    'node_modules/',
    '.expo/',
    'ios/',
    'android/',
    '*.config.js',
    'metro.config.js',
    'babel.config.js',
  ],
};
