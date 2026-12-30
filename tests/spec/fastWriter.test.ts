import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from '@rstest/core';
import { Stage, type TestResult } from 'allure-js-commons';
import { FastFileSystemWriter } from '../../src/fastWriter.js';
import AllureRstestReporter from '../../src/reporter.js';

let tempDir: string | undefined;

const result = (uuid: string): TestResult => ({
  uuid,
  statusDetails: {},
  stage: Stage.FINISHED,
  steps: [],
  attachments: [],
  parameters: [],
  labels: [],
  links: [],
});

afterEach(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

test('flush waits for every write even if an earlier rename fails', async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'ar-fast-'));
  const writer = new FastFileSystemWriter({ resultsDir: tempDir });
  mkdirSync(join(tempDir, 'blocked-result.json'));
  writer.writeResult(result('blocked'));
  for (let i = 0; i < 32; i++) writer.writeResult(result(String(i)));
  await expect(writer.flush()).rejects.toThrow();
  expect(readdirSync(tempDir)).toHaveLength(33);
  await writer.flush();
});

test('writes results atomically and creates the directory lazily', async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'ar-fast-'));
  const resultsDir = join(tempDir, 'results');
  const writer = new FastFileSystemWriter({ resultsDir });

  expect(existsSync(resultsDir)).toBe(false);
  writer.writeResult(result('one'));
  await writer.flush();

  expect(readFileSync(join(resultsDir, 'one-result.json'), 'utf8')).toContain('"uuid":"one"');
});

test('recreates the results directory when it is removed between writes', async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'ar-fast-'));
  const resultsDir = join(tempDir, 'results');
  const writer = new FastFileSystemWriter({ resultsDir });
  writer.writeResult(result('one'));
  await writer.flush();
  rmSync(resultsDir, { recursive: true });

  writer.writeResult(result('two'));
  await writer.flush();

  expect(existsSync(join(resultsDir, 'two-result.json'))).toBe(true);
});

test('removes the temporary file if the final rename fails', async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'ar-fast-'));
  const writer = new FastFileSystemWriter({ resultsDir: tempDir });
  mkdirSync(join(tempDir, 'blocked-result.json'));

  writer.writeResult(result('blocked'));
  await expect(writer.flush()).rejects.toThrow();
  expect(readdirSync(tempDir)).toEqual(['blocked-result.json']);
});

test('rejects an invalid writer mode', () => {
  expect(() => new AllureRstestReporter({ writerMode: 'quick' as never })).toThrow(/writerMode/);
});
