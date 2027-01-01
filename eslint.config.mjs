import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      // Рабочие копии других чатов: у каждой своя проверка.
      '.claude/**',
      'dist/**',
      'dist-test/**',
      'release/**',
      'docs/**',
      'src/renderer/kit/**',
      'test-results/**',
      'scripts/**',
      'site/**',
      'dist-site/**',
      '*.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { project: ['./tsconfig.json'], tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-unnecessary-condition': 'off', 'no-control-regex': 'off' },
  },
);
