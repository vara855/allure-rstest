import { defineConfig, defineInlineProject } from '@rstest/core';
import { AllureRstestReporter, allureBrowserCommands, allureEnv } from 'allure-rstest/config';

const options = { resultsDir: './allure-results', writerMode: 'fast' } as const;

export default defineConfig({
  reporters: ['default', new AllureRstestReporter(options)],
  projects: [
    defineInlineProject({
      name: 'node',
      include: ['tests/demo.test.ts'],
      setupFiles: ['allure-rstest/setup'],
      env: allureEnv(options),
    }),
    defineInlineProject({
      name: 'browser',
      include: ['tests/browser/**/*.test.ts'],
      setupFiles: ['allure-rstest/browser/setup'],
      env: allureEnv(options),
      browser: {
        provider: 'playwright',
        enabled: true,
        headless: true,
        commands: allureBrowserCommands(),
      },
    }),
  ],
});
