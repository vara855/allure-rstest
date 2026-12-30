import type { BrowserCommandContext, RstestConfig } from '@rstest/core';
import { parseTestPlan } from 'allure-js-commons/sdk/reporter';

import { existsInTestPlan, type RstestTestLike } from './utils.js';
import { isAllureDisabled } from './env.js';
import AllureRstestReporter, { type AllureRstestReporterConfig } from './reporter.js';

const addSetup = <T extends Pick<RstestConfig, 'setupFiles' | 'browser' | 'env'>>(
  config: T,
  reportMatchers: boolean,
): T => {
  const browser = config.browser;
  const setup = browser?.enabled ? 'allure-rstest/browser/setup' : 'allure-rstest/setup';
  const files = config.setupFiles ?? [];
  const entries = Array.isArray(files) ? files : [files];
  const setupFiles = entries.includes(setup) ? entries : [...entries, setup];
  const result = {
    ...config,
    setupFiles,
    env: { ...config.env, ALLURE_RSTEST_REPORT_MATCHERS: reportMatchers ? '1' : '0' },
  } as T;
  if (!browser?.enabled || !process.env.ALLURE_TESTPLAN_PATH) return result;

  const plan = parseTestPlan();
  const matches = (ctx: BrowserCommandContext, test: RstestTestLike) =>
    existsInTestPlan({ ...test, project: ctx.projectName, testPath: ctx.testPath }, plan);

  return {
    ...result,
    env: { ...result.env, ALLURE_RSTEST_TESTPLAN: '1' },
    browser: {
      ...browser,
      commands: { ...browser.commands, allureRstestReadTestPlan: matches },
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
    reporters: [...(Array.isArray(reporters) ? reporters : [reporters]), new AllureRstestReporter(options)],
  };
  if (!config.projects?.length) return addSetup(result, reportMatchers);
  return {
    ...result,
    projects: config.projects.map((project) =>
      typeof project === 'string' ? project : addSetup(project, reportMatchers),
    ),
  };
};
