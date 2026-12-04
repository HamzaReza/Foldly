/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/functions/',
    '<rootDir>/firebase/',
    '<rootDir>/android/',
    '<rootDir>/dist/',
  ],
  modulePathIgnorePatterns: ['<rootDir>/functions/', '<rootDir>/firebase/', '<rootDir>/dist/'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@shared/(.*)$': '<rootDir>/shared/$1',
  },
};
