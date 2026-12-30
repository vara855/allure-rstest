import { join } from 'node:path';
import { describe, expect, test } from '@rstest/core';

import { allureBrowserCommands, allureEnv, withAllure } from '../../src/config.js';
import { runRstestInlineTest } from '../harness.js';

describe('manual config helpers', () => {
  test('builds environment flags without mutating process env', () => {
    const previous = process.env.ALLURE_TESTPLAN_PATH;
    delete process.env.ALLURE_TESTPLAN_PATH;
    expect(allureEnv({ reportMatchers: false, enabled: false })).toEqual({
      ALLURE_RSTEST_REPORT_MATCHERS: '0',
      ALLURE_ENABLED: '0',
    });
    if (previous === undefined) delete process.env.ALLURE_TESTPLAN_PATH;
    else process.env.ALLURE_TESTPLAN_PATH = previous;
  });

  test('returns no browser commands when no test plan is configured', () => {
    const previous = process.env.ALLURE_TESTPLAN_PATH;
    delete process.env.ALLURE_TESTPLAN_PATH;
    expect(allureBrowserCommands()).toEqual({});
    if (previous === undefined) delete process.env.ALLURE_TESTPLAN_PATH;
    else process.env.ALLURE_TESTPLAN_PATH = previous;
  });
});

describe('withAllure', () => {
  test('adds defaults and the node setup', () => {
    const config = withAllure({});

    expect(config.setupFiles).toEqual(['allure-rstest/setup']);
    expect(config.reporters).toHaveLength(2);
    expect(config.env).toEqual({ ALLURE_RSTEST_REPORT_MATCHERS: '1' });
  });

  test('passes reportMatchers to workers and keeps existing env', () => {
    const config = withAllure({ env: { EXISTING: '1' } }, { reportMatchers: false });

    expect(config.env).toEqual({
      EXISTING: '1',
      ALLURE_RSTEST_REPORT_MATCHERS: '0',
    });
  });

  test('does not put matcher messages in task metadata when disabled', async () => {
    const distDir = join(process.cwd(), 'dist');
    const result = await runRstestInlineTest({
      'rstest.config.ts': `
        import { defineConfig } from "@rstest/core";
        import { withAllure } from "${distDir}/config.js";

        class MetaReporter {
          onTestCaseResult(result) {
            process.stdout.write("META:" + JSON.stringify(result.meta) + "\\n");
          }
        }

        const config = withAllure(defineConfig({
          reporters: [new MetaReporter()],
        }), { reportMatchers: false, resultsDir: "./allure-results" });
        export default {
          ...config,
          setupFiles: ["${distDir}/setup.js"],
        };
      `,
      'spec/meta.test.ts': `
        import { test, expect } from "@rstest/core";
        test("manual step", async () => {
          await allure.step("manual", () => {});
          expect(1).toBe(1);
        });
      `,
    });

    const metadata = JSON.parse(result.stdout.match(/META:(.*)/)?.[1] ?? '{}');
    expect(metadata.allureRuntimeMessages).toEqual([
      expect.objectContaining({
        type: 'step_start',
        data: expect.objectContaining({ name: 'manual' }),
      }),
      expect.objectContaining({ type: 'step_stop' }),
    ]);
    expect(result.exitCode).toBe(0);
  });

  test('leaves disabled configs untouched', () => {
    const config = { setupFiles: ['custom'] };
    expect(withAllure(config, { enabled: false })).toBe(config);
  });

  test('keeps the configured reporters and avoids duplicate setup entries', () => {
    const config = withAllure({
      reporters: 'dot',
      setupFiles: 'allure-rstest/setup',
    });
    expect(config.setupFiles).toEqual(['allure-rstest/setup']);
    expect(config.reporters).toEqual(['dot', expect.anything()]);
  });

  test('adds the matching setup to inline projects', () => {
    const config = withAllure(
      {
        projects: [
          'shared',
          { name: 'node', setupFiles: ['custom'] },
          {
            name: 'browser',
            browser: { provider: 'playwright', enabled: true },
          },
        ],
      },
      { reportMatchers: false },
    );

    expect(config.projects).toEqual([
      'shared',
      {
        name: 'node',
        setupFiles: ['custom', 'allure-rstest/setup'],
        env: { ALLURE_RSTEST_REPORT_MATCHERS: '0' },
      },
      expect.objectContaining({
        name: 'browser',
        setupFiles: ['allure-rstest/browser/setup'],
        env: { ALLURE_RSTEST_REPORT_MATCHERS: '0' },
      }),
    ]);
  });
});
