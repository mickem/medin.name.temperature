module.exports = {
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tests/tsconfig.json' }],
  },
  moduleNameMapper: {
    '^homey$': '<rootDir>/tests/mocks/homey.ts',
  },
  collectCoverageFrom: ['app.ts', 'api.ts', 'lib/**/*.ts', 'drivers/**/*.ts', 'settings/*.js'],
  coverageThreshold: {
    global: { branches: 100, functions: 100, lines: 100, statements: 100 },
  },
};
