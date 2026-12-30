import { commands } from '@rstest/browser';

import type { RstestTestLike } from '../utils.js';

export const ALLURE_TEST_PLAN_COMMAND = 'allureRstestReadTestPlan';

export const isBrowserTestInPlan = async (test: RstestTestLike): Promise<boolean> =>
  Boolean(
    await (commands as Record<string, (test: RstestTestLike) => Promise<unknown>>)[
      ALLURE_TEST_PLAN_COMMAND
    ](test),
  );
