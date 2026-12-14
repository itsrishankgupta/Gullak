// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // apostrophes in <Text> are fine in react native
    rules: { 'react/no-unescaped-entities': 'off' },
  },
])
