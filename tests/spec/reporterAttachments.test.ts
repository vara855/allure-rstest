import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from '@rstest/core';
import AllureRstestReporter from '../../src/reporter.js';
import {
  ALLURE_GLOBAL_RUNTIME_MESSAGES_META_KEY,
  ALLURE_RUNTIME_MESSAGES_META_KEY,
} from '../../src/runtime.js';

let tempDir: string | undefined;

const resultsDir = () => (tempDir = mkdtempSync(join(tmpdir(), 'ar-attachments-')));

afterEach(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

const baseResult = (overrides: Record<string, unknown> = {}) => ({
  testId: 't1',
  name: 'a test',
  testPath: '/tmp/proj/tests/a.test.ts',
  project: 'demo',
  status: 'passed',
  duration: 10,
  meta: {},
  ...overrides,
});

const readResult = () => {
  const file = readdirSync(tempDir!).find((name) => name.endsWith('-result.json'))!;
  return JSON.parse(readFileSync(join(tempDir!, file), 'utf8')) as {
    attachments?: Array<{ name: string; type?: string; source: string }>;
    statusDetails?: { message?: string; trace?: string };
    steps: Array<{
      name: string;
      statusDetails?: { message?: string; trace?: string };
      parameters?: Array<{ name: string; value: string }>;
      attachments?: Array<{ source: string }>;
    }>;
    parameters: Array<{ name: string; value: string }>;
  };
};

test('reports prior retries as failed steps with their screenshots', () => {
  const dir = resultsDir();
  const firstScreenshot = join(dir, 'first.png');
  const finalScreenshot = join(dir, 'final.png');
  const firstLog = join(dir, 'first.log');
  writeFileSync(firstScreenshot, 'first');
  writeFileSync(firstLog, 'log');
  writeFileSync(finalScreenshot, 'final');

  const reporter = new AllureRstestReporter({ resultsDir: dir });
  reporter.onTestRunStart();
  reporter.onTestCaseResult(
    baseResult({
      status: 'passed',
      retryCount: 1,
      retryErrors: [{ message: 'first failure', retryCount: 0 }],
      errors: [],
      attachments: [
        {
          name: 'screenshot',
          path: firstScreenshot,
          contentType: 'image/png',
          retryCount: 0,
        },
        {
          name: 'log',
          path: firstLog,
          contentType: 'text/plain',
          retryCount: 0,
        },
        {
          name: 'screenshot',
          path: finalScreenshot,
          contentType: 'image/png',
          retryCount: 1,
        },
      ],
    }),
  );

  const result = readResult();
  expect(result.steps).toHaveLength(1);
  expect(result.steps[0].name).toBe('Attempt 1');
  expect(result.steps[0].statusDetails?.message).toBe('first failure');
  expect(result.steps[0].attachments).toHaveLength(2);
  expect(readFileSync(join(dir, result.steps[0].attachments![0].source), 'utf8')).toBe('first');
  expect(readFileSync(join(dir, result.attachments![0].source), 'utf8')).toBe('final');
});

test('groups retry errors and uses the final error for the test status', () => {
  const dir = resultsDir();
  const reporter = new AllureRstestReporter({ resultsDir: dir });
  reporter.onTestRunStart();
  reporter.onTestCaseResult(
    baseResult({
      status: 'failed',
      retryCount: 1,
      errors: [
        { message: 'first failure', retryCount: 0 },
        { message: 'duplicate first failure', retryCount: 0 },
        { message: 'final failure', retryCount: 1 },
      ],
      retryErrors: [
        { message: 'first failure', retryCount: 0 },
        { message: 'duplicate first failure', retryCount: 0 },
      ],
    }),
  );

  const result = readResult();
  expect(result.steps).toHaveLength(1);
  expect(result.statusDetails?.message).toBe('final failure');
});

test('copies only the final retry attachments into the Allure result', () => {
  const dir = resultsDir();
  const oldScreenshot = join(dir, 'old.png');
  const finalScreenshot = join(dir, 'final.png');
  writeFileSync(oldScreenshot, 'old');
  writeFileSync(finalScreenshot, 'final');

  const reporter = new AllureRstestReporter({ resultsDir: dir });
  reporter.onTestRunStart();
  reporter.onTestCaseResult(
    baseResult({
      retryCount: 1,
      attachments: [
        {
          name: 'screenshot',
          path: oldScreenshot,
          contentType: 'image/png',
          retryCount: 0,
        },
        {
          name: 'screenshot',
          path: finalScreenshot,
          contentType: 'image/png',
          retryCount: 1,
        },
      ],
    }),
  );

  const result = readResult();
  expect(result.attachments).toHaveLength(1);
  expect(result.attachments?.[0].type).toBe('image/png');
  expect(readFileSync(join(dir, result.attachments![0].source), 'utf8')).toBe('final');
});

test('masks metadata parameters and matcher step arguments when enabled', () => {
  const dir = resultsDir();
  const reporter = new AllureRstestReporter({
    resultsDir: dir,
    maskSensitiveData: true,
  });
  reporter.onTestRunStart();
  reporter.onTestCaseResult(
    baseResult({
      meta: {
        allure: { parameters: { token: 'secret' } },
        [ALLURE_RUNTIME_MESSAGES_META_KEY]: [
          {
            type: 'step_start',
            data: { name: 'expect("secret").toBe("secret")', start: 1 },
            __allureRstestMatcher: true,
          },
          {
            type: 'step_stop',
            data: { stop: 2, status: 'passed' },
            __allureRstestMatcher: true,
          },
          {
            type: 'step_start',
            data: { name: 'ordinary name', start: 2 },
          },
          {
            type: 'step_metadata',
            data: { parameters: [{ name: 'nested', value: 'secret' }] },
          },
          {
            type: 'step_stop',
            data: {
              stop: 3,
              status: 'failed',
              statusDetails: { message: 'secret', trace: 'secret' },
            },
          },
          {
            type: 'global_error',
            data: { message: 'secret', trace: 'secret' },
          },
        ],
        [ALLURE_GLOBAL_RUNTIME_MESSAGES_META_KEY]: [
          { type: 'global_error', data: { message: 'global secret' } },
        ],
      },
    }),
  );

  const result = readResult();
  expect(result.parameters).toEqual([
    { name: 'project', value: 'demo' },
    { name: 'token', value: '[masked]' },
  ]);
  expect(result.steps[0].name).toBe('[masked assertion]');
  expect(result.steps[1].name).toBe('ordinary name');
  expect(result.steps[1].parameters).toEqual([{ name: 'nested', value: '[masked]' }]);
  expect(result.steps[1].statusDetails).toEqual({
    message: '[masked]',
    trace: '[masked]',
  });
  const globals = readdirSync(dir)
    .filter((name) => name.endsWith('-globals.json'))
    .flatMap(
      (name) =>
        (JSON.parse(readFileSync(join(dir, name), 'utf8')) as { errors: Array<{ message?: string }> })
          .errors,
    );
  expect(globals).toEqual(expect.arrayContaining([expect.objectContaining({ message: '[masked]' })]));
});
