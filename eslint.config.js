import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['src/bot_tv/web/dist/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    files: ['eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['frontend/public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked, reactHooks.configs.flat.recommended],
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['frontend/vite.config.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['frontend/src/**/*.tsx'],
    ignores: ['frontend/src/components/ui/**'],
    extends: [reactRefresh.configs.vite],
  },
  {
    // Cada vista se usa solo por su index: así una puede cambiar por dentro sin romper a otra.
    files: ['frontend/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/features/*/*'], message: 'Importa la vista desde su index.' },
            { group: ['@/app/*'], message: 'Solo main.tsx y app/ usan app/.' },
          ],
        },
      ],
    },
  },
  {
    files: ['frontend/src/main.tsx', 'frontend/src/app/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // Las consultas viven en api/, con su validación y sus errores en un solo lugar.
    files: ['frontend/src/**/*.{ts,tsx}'],
    ignores: ['frontend/src/api/**'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: 'Usa una función de api/.' }],
    },
  }
);
