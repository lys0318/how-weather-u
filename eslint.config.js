// ESLint 9 flat config. 서식은 prettier가 따로 맡는다 (eslint-config-prettier로 겹치는 규칙만 끔).
const js = require('@eslint/js');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const react = require('eslint-plugin-react');
const reactHooks = require('eslint-plugin-react-hooks');
const prettier = require('eslint-config-prettier');

module.exports = [
  { ignores: ['android/**', 'node_modules/**', 'supabase/**', 'docs/**', 'dist/**', '.expo/**', '**/*.check.mjs'] },
  { files: ['**/*.{ts,tsx}'], ...js.configs.recommended },
  ...tsPlugin.configs['flat/recommended'].map((c) => ({ ...c, files: ['**/*.{ts,tsx}'] })),
  { files: ['**/*.{ts,tsx}'], ...react.configs.flat.recommended, settings: { react: { version: 'detect' } } },
  // React Compiler용 규칙(refs·purity 등)은 이 앱이 컴파일러를 안 써서 빼고, 기본 두 규칙만
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
  prettier,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off', // TypeScript가 대신 확인
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      // 이미지 require와, 없으면 건너뛰는 선택 모듈(광고·Sentry) require를 쓴다
      '@typescript-eslint/no-require-imports': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
