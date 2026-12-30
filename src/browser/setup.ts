import { setGlobalTestRuntime } from 'allure-js-commons/sdk/runtime';
import { afterEach, beforeAll, beforeEach } from '@rstest/core';

import { RstestBrowserTestRuntime } from '../RstestBrowserTestRuntime.js';
import type { RstestTask } from '../currentTask.js';
import { activateTask, deactivateTask, getActiveTask, setCurrentTaskGetter } from '../taskContext.js';
import { allureRstestLegacyApi, allureRstestNoopLegacyApi } from '../legacy.js';
import { registerAllureRstestExpect } from '../matchers.js';
import {
  ALLURE_SETUP_FLAG_META_KEY,
  ALLURE_SKIP_META_KEY,
  ALLURE_THREAD_META_KEY,
  resetMessages,
} from '../runtime.js';
import { isAllureDisabled } from '../env.js';
import { getPlanEntry } from '../chai.js';
import { isBrowserTestInPlan } from './testPlan.js';

if (!isAllureDisabled()) {
  if (process.env.ALLURE_RSTEST_REPORT_MATCHERS !== '0') registerAllureRstestExpect();

  beforeAll(() => {
    setGlobalTestRuntime(new RstestBrowserTestRuntime());
    setCurrentTaskGetter(getActiveTask);
  });

  beforeEach(async (ctx) => {
    const task = ctx.task as RstestTask;
    resetMessages(task);
    task.meta[ALLURE_SETUP_FLAG_META_KEY] = true;
    task.meta[ALLURE_THREAD_META_KEY] = navigator.userAgent;
    if (
      process.env.ALLURE_RSTEST_TESTPLAN === '1' &&
      !(await isBrowserTestInPlan(getPlanEntry(ctx)))
    ) {
      task.meta[ALLURE_SKIP_META_KEY] = true;
      ctx.skip();
    }
    activateTask(task);
    (globalThis as Record<string, unknown>).allure = allureRstestLegacyApi;
  });

  afterEach((ctx) => {
    deactivateTask(ctx.task as RstestTask);
    (globalThis as Record<string, unknown>).allure = undefined;
  });
} else {
  (globalThis as Record<string, unknown>).allure = allureRstestNoopLegacyApi;
}
