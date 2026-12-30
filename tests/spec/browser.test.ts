import { expect, test } from '@rstest/core';
import { runRstestInlineTest } from '../harness.js';

const hasPlaywright = await import('playwright')
  .then(() => true)
  .catch(() => false);

test.skipIf(!hasPlaywright)(
  'reports browser element assertions and metadata',
  async () => {
    const { tests } = await runRstestInlineTest(
      {
        'spec/browser.test.ts': `
        import { test, expect } from "@rstest/core";
        import { page } from "@rstest/browser";
        import { attachment, feature, label, step } from "allure-rstest";

        test("element assertions", async () => {
          await feature("Checkout");
          await label("browser", "chromium");
          await step("prepare", async () => {
            await attachment("payload", "hello", "text/plain");
          });
          document.body.innerHTML = '<button data-testid="buy">Buy</button>';
          await expect.element(page.getByTestId("buy")).toBeVisible();
          await expect.element(page.getByTestId("buy")).not.toBeDisabled();
          await expect.element(page.getByTestId("buy")).toHaveText("Buy");
        });
      `,
      },
      { browser: true },
    );

    expect(tests).toHaveLength(1);
    expect(tests[0].status).toBe('passed');
    expect(tests[0].steps[0].steps[0].attachments[0].name).toBe('payload');
    expect(tests[0].labels).toEqual(
      expect.arrayContaining([{ name: 'feature', value: 'Checkout' }]),
    );
    expect(tests[0].steps.map((step) => step.name)).toEqual(
      expect.arrayContaining([
        'prepare',
        expect.stringContaining('toBeVisible'),
        expect.stringContaining('not.toBeDisabled'),
        expect.stringContaining('toHaveText'),
      ]),
    );
  },
);

test.skipIf(!hasPlaywright)(
  'captures a failed browser assertion screenshot',
  async () => {
    const { tests } = await runRstestInlineTest(
      {
        'spec/browser.test.ts': `
        import { test, expect } from "@rstest/core";
        import { page } from "@rstest/browser";

        test("failed element assertion", async () => {
          document.body.innerHTML = '<button data-testid="buy">Buy</button>';
          await expect.element(page.getByTestId("buy")).toHaveText("Checkout");
        });
      `,
      },
      { browser: true },
    );

    expect(tests).toHaveLength(1);
    expect(tests[0].attachments).toContainEqual(expect.objectContaining({ type: 'image/png' }));
    expect(tests[0].status).toBe('broken');
    expect(
      tests[0].steps.some(
        (step) => step.name.includes('toHaveText') && step.status === 'broken',
      ),
    ).toBe(true);
  },
);

test.skipIf(!hasPlaywright)('isolates browser messages across concurrent tasks', async () => {
  const { tests } = await runRstestInlineTest(
    {
      'spec/browser.test.ts': `
        import { test } from "@rstest/core";
        import { createRstestBrowserRuntime } from "${process.cwd()}/dist/browser/index.js";
        for (const name of ["first", "second"]) {
          test.concurrent(name, async ({ task }) => {
            const runtime = createRstestBrowserRuntime(task);
            await runtime.step(name, async () => {
              await new Promise(resolve => setTimeout(resolve, name === "first" ? 30 : 10));
              await runtime.label("owner", name);
            });
          });
        }
      `,
    },
    { browser: true },
  );

  expect(tests).toHaveLength(2);
  for (const result of tests) {
    expect(result.status).toBe('passed');
    expect(result.steps.map(step => step.name)).toEqual([result.name]);
    expect(result.labels.filter(label => label.name === 'owner')).toEqual([
      { name: 'owner', value: result.name },
    ]);
  }
});
