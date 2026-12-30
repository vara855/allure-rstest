import { defineConfig, defineInlineProject } from '@rstest/core';
import { withAllure } from 'allure-rstest/config';

export default withAllure(
  defineConfig({
    projects: [
      defineInlineProject({
        name: 'node',
        include: ['tests/demo.test.ts'],
      }),
      defineInlineProject({
        name: 'browser',
        include: ['tests/browser/**/*.test.ts'],
        browser: {
          provider: 'playwright',
          enabled: true,
          headless: true,
        },
      }),
    ],
  }),
  { resultsDir: './allure-results' },
);
