import { join } from 'node:path';
import { expect, test } from '@rstest/core';
import { runRstestInlineTest } from '../harness.js';

const hasPlaywright = await import('playwright').then(() => true).catch(() => false);

const config = (resultsDir: string, distDir: string) => `
  import { defineConfig } from "@rstest/core";
  import { AllureRstestReporter, allureBrowserCommands, allureEnv } from "${distDir}/config.js";

  const options = { resultsDir: "${resultsDir}" };
  export default defineConfig({
    reporters: [new AllureRstestReporter(options)],
    projects: [
      {
        name: "node",
        include: ["spec/node.test.ts"],
        setupFiles: ["${distDir}/setup.js"],
        env: allureEnv(options),
      },
      {
        name: "chromium",
        include: ["spec/browser.test.ts"],
        setupFiles: ["${distDir}/browser/setup.js"],
        env: allureEnv(options),
        browser: {
          provider: "playwright",
          enabled: true,
          headless: true,
          port: 0,
          commands: allureBrowserCommands(),
        },
      },
    ],
  });
`;

test.skipIf(!hasPlaywright)('filters node and chromium tests from one test plan', async () => {
  const distDir = join(process.cwd(), 'dist');
  const result = await runRstestInlineTest(
    {
      'rstest.config.ts': config('./allure-results', distDir),
      'spec/node.test.ts': `
        import { describe, test } from "@rstest/core";
        import { allureMeta } from "${distDir}/index.js";
        test("title selected @allure.id:101", () => {});
        test("title excluded @allure.id:102", () => {});
        test("declarative selected", { meta: allureMeta({ allureId: "201" }) }, () => {});
        describe("nested", () => {
          test("selector selected", () => {});
          test("selector excluded", () => {});
        });
      `,
      'spec/browser.test.ts': `
        import { describe, test } from "@rstest/core";
        describe("shop", () => test("browser nested", ({ expect }) => {
          expect.assertions(1);
          expect(true).toBe(true);
        }));
        test("browser selected @allure.id:301", () => {});
        test("browser excluded @allure.id:302", () => {});
      `,
      'testplan.json': JSON.stringify({
        version: '1.0',
        tests: [
          { id: 101 },
          { id: 201 },
          { selector: 'node:spec/node.test.ts#nested selector selected' },
          { selector: 'chromium:spec/browser.test.ts#shop browser nested' },
          { id: 301 },
        ],
      }),
    },
    {
      env: (testDir) => ({
        ALLURE_TESTPLAN_PATH: join(testDir, 'testplan.json'),
      }),
    },
  );
  const { tests } = result;
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(tests.every(({ status }) => status === 'passed')).toBe(true);

  expect(tests.map(({ name }) => name).sort()).toEqual([
    'browser nested',
    'browser selected',
    'declarative selected',
    'selector selected',
    'title selected',
  ]);
});
