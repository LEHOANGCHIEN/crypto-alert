// Integration tests: test/integration - real Postgres test DB
const esm = require('./jest.esm');

module.exports = {
  ...esm,
  rootDir: '.',
  testRegex: 'test/integration/.*\\.int-spec\\.ts$',
  transform: { ...esm.transform, '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.check.json', diagnostics: true }] },
  setupFiles: ['<rootDir>/test/helpers/env.ts'],
  testEnvironment: 'node',
  testTimeout: 30000,
};
