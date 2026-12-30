import { expect, test } from '@rstest/core';
import { runRstestInlineTest } from '../harness.js';
import { allureEnv } from '../../src/config.js';

for (const mode of ['reporter', 'node', 'browser']) {
  test(`failed matchers keep only failures and preserve manual steps in ${mode}`, async () => {
    const options = { reportMatchers: 'failed' } as const;
    const { tests } = await runRstestInlineTest(
      {
        'spec/failed.test.ts': `
          import { test, expect } from "@rstest/core";
          import { step } from "allure-js-commons";
          test("mixed", async () => {
            await step("manual", async () => {
              expect(1).toBe(1);
              expect.soft(2).toBe(3);
              await expect(Promise.resolve(4)).resolves.toBe(5);
            });
          });
        `,
      },
      {
        reporterOptions: 'reportMatchers: "failed",',
        browser: mode === 'browser',
        env: () => (mode === 'reporter' ? {} : allureEnv(options)),
      },
    );
    expect(tests[0].steps.map((s) => s.name)).toEqual(['manual']);
    const steps = tests[0].steps[0].steps;
    expect(steps.map((s) => s.status)).toEqual(['failed', 'failed']);
    expect(steps[0].name).toBe('expect(2).toBe(3)');
    expect(steps[1].name).toContain('toBe(5)');
  });
}

test('failed mode skips formatting successful checks in the worker', async () => {
  const { tests } = await runRstestInlineTest(
    {
      'spec/lazy.test.ts': `
      import { test, expect } from "@rstest/core";
      test("lazy", () => {
        let calls = 0;
        expect({ toJSON() { calls++; } }).toBeDefined();
        expect(calls).toBe(0);
      });
    `,
    },
    { env: () => allureEnv({ reportMatchers: 'failed' }) },
  );
  expect(tests[0].status).toBe('passed');
  expect(tests[0].steps).toEqual([]);
});

test('stops reading large arrays and objects beyond the matcher preview', async () => {
  const { tests } = await runRstestInlineTest({
    'spec/preview.test.ts': `
      import { test, expect } from "@rstest/core";
      test("preview", () => {
        let reads = 0;
        const data = Array(1000).fill(1);
        Object.defineProperty(data, 999, { get() { reads++; return 2; } });
        expect(data).toBeDefined();
        expect(reads).toBe(0);
        const object = { ...Array(1000).fill(1) };
        Object.defineProperty(object, 'tail', { enumerable: true, get() { reads++; } });
        expect(object).toBeDefined();
        expect(reads).toBe(0);
      });
    `,
  });
  expect(tests[0].status).toBe('passed');
  expect(tests[0].steps[0].name).toContain('expect([1,1,1');
});

test('turns expect calls into steps', async () => {
  const { tests } = await runRstestInlineTest({
    'spec/matchers.test.ts': `
      import { test, expect } from "@rstest/core";

      test("asserts", () => {
        expect(1).toBe(1);
        expect("abc").toContain("b");
      });
    `,
  });

  const names = tests[0].steps.map((s) => s.name);

  expect(names).toEqual(['expect(1).toBe(1)', 'expect("abc").toContain("b")']);
  expect(tests[0].steps.every((s) => s.status === 'passed')).toBe(true);
});

test('marks a failing matcher step as failed', async () => {
  const { tests } = await runRstestInlineTest({
    'spec/failing.test.ts': `
      import { test, expect } from "@rstest/core";

      test("fails", () => { expect(1).toBe(2); });
    `,
  });

  expect(tests[0].steps).toHaveLength(1);
  expect(tests[0].steps[0].status).toBe('failed');
});

test('supports expect.extend', async () => {
  const { tests } = await runRstestInlineTest({
    'spec/extend.test.ts': `
      import { test, expect } from "@rstest/core";

      expect.extend({
        toBeAnswer(received) {
          return { pass: received === 42, message: () => "expected 42" };
        },
      });

      test("custom matcher", () => { expect(42).toBeAnswer(); });
    `,
  });

  expect(tests[0].steps.map((s) => s.name)).toEqual([
    'expect(42).toBeAnswer()',
  ]);
});

test('does not wrap expect.poll into a step', async () => {
  const { tests } = await runRstestInlineTest({
    'spec/poll.test.ts': `
      import { test, expect } from "@rstest/core";

      test("polls", async () => {
        let value = 0;
        setTimeout(() => { value = 1; }, 10);
        await expect.poll(() => value).toBe(1);
      });
    `,
  });

  expect(tests[0].status).toBe('passed');
  expect(tests[0].steps).toEqual([]);
});

test('reportMatchers: false suppresses matcher steps', async () => {
  const { tests } = await runRstestInlineTest(
    {
      'spec/off.test.ts': `
        import { test, expect } from "@rstest/core";

        test("asserts", () => { expect(1).toBe(1); });
      `,
    },
    { reporterOptions: 'reportMatchers: false,' },
  );

  expect(tests[0].steps).toEqual([]);
});
