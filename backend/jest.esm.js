// `sanitize-html` requires its HTML parser, which is published as ES modules only. Node loads that by itself, Jest does not:
// exactly these packages are compiled to CommonJS for the tests.
const ESM_PACKAGES = 'htmlparser2|domhandler|domelementtype|domutils|dom-serializer|entities';

module.exports = {
  transform: { [`/node_modules/(?:${ESM_PACKAGES})/.+\\.js$`]: ['ts-jest', { tsconfig: { allowJs: true, module: 'commonjs', target: 'ES2022', esModuleInterop: true }, diagnostics: false }] },
  transformIgnorePatterns: [`/node_modules/(?!(?:${ESM_PACKAGES})/)`],
};
