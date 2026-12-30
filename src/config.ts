import type { BrowserCommandContext, RstestConfig } from '@rstest/core';
import { parseTestPlan } from 'allure-js-commons/sdk/reporter';

import { existsInTestPlan, type RstestTestLike } from './utils.js';
import { isAllureDisabled } from './env.js';
import AllureRstestReporter, {
  type AllureRstestReporterConfig,
} from './reporter.js';

export { default as AllureRstestReporter } from './reporter.js';
export type { AllureRstestReporterConfig } from './reporter.js';

export const allureEnv = (
  options: AllureRstestReporterConfig = {},
): Record<string, string> => ({
  ALLURE_RSTEST_REPORT_MATCHERS:
    options.reportMatchers === 'failed'
      ? 'failed'
      : options.reportMatchers === false
        ? '0'
        : '1',
  ...(options.enabled === undefined
    ? {}
    : { ALLURE_ENABLED: options.enabled ? '1' : '0' }),
  ...(process.env.ALLURE_TESTPLAN_PATH ? { ALLURE_RSTEST_TESTPLAN: '1' } : {}),
});

export const allureBrowserCommands = (): NonNullable<
  NonNullable<RstestConfig['browser']>['commands']
> => {
  if (!process.env.ALLURE_TESTPLAN_PATH) return {};
  const plan = parseTestPlan();
  return {
    allureRstestReadTestPlan: (
      ctx: BrowserCommandContext,
      test: RstestTestLike,
    ) =>
      existsInTestPlan(
        { ...test, project: ctx.projectName, testPath: ctx.testPath },
        plan,
      ),
  };
};

const addSetup = <
  T extends Pick<RstestConfig, 'setupFiles' | 'browser' | 'env'>,
>(
  config: T,
  reportMatchers: boolean | 'failed',
): T => {
  const browser = config.browser;
  const setup = browser?.enabled
    ? 'allure-rstest/browser/setup'
    : 'allure-rstest/setup';
  const files = config.setupFiles ?? [];
  const entries = Array.isArray(files) ? files : [files];
  const setupFiles = entries.includes(setup) ? entries : [...entries, setup];
  const env = allureEnv({ reportMatchers });
  if (!browser?.enabled) delete env.ALLURE_RSTEST_TESTPLAN;
  const result = {
    ...config,
    setupFiles,
    env: { ...config.env, ...env },
  };
  if (!browser?.enabled || !process.env.ALLURE_TESTPLAN_PATH) return result;

  const commands = allureBrowserCommands();
  return {
    ...result,
    browser: {
      ...browser,
      commands: { ...browser.commands, ...commands },
    },
  };
};

export const withAllure = (
  config: RstestConfig,
  options: AllureRstestReporterConfig = {},
): RstestConfig => {
  if (options.enabled === false || isAllureDisabled()) return config;

  const reporters = config.reporters ?? ['default'];
  const reportMatchers = options.reportMatchers ?? true;
  const result = {
    ...config,
    reporters: [
      ...(Array.isArray(reporters) ? reporters : [reporters]),
      new AllureRstestReporter(options),
    ],
  };
  if (!config.projects?.length) return addSetup(result, reportMatchers);
  return {
    ...result,
    projects: config.projects.map((project) =>
      typeof project === 'string' ? project : addSetup(project, reportMatchers),
    ),
  };
};
