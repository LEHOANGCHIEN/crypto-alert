// Unit tests: src (spec files) - no DB, no network
const esm = require('./jest.esm');

module.exports = {
  ...esm,
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: { ...esm.transform, '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json', diagnostics: true }] },
  testEnvironment: 'node',
};
