import pluginQuery from '@tanstack/eslint-plugin-query';
import { baseConfig } from './base.mjs';

/** @type {import('eslint').Linter.Config[]} */
export const reactConfig = [
  ...baseConfig,
  ...pluginQuery.configs['flat/recommended'],
];

export default reactConfig;
