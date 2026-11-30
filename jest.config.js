module.exports = {
  preset: '@react-native/jest-preset',
  roots: ['<rootDir>/__tests__', '<rootDir>/src'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-screens|react-native-safe-area-context)/)',
  ],
};
