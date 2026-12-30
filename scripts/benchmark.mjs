import { createRequire } from 'node:module';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const rstest = join(dirname(require.resolve('@rstest/core/package.json')), 'bin/rstest.js');
const currentDist = resolve(root, 'dist');
const oldDist = process.argv[2] ? resolve(process.argv[2]) : undefined;

const cases = ['node', 'browser'].flatMap((mode) => {
  const count = mode === 'node' ? 200 : 50;
  return [
    { name: mode + ' plain', mode, count },
    { name: mode + ' default', mode, count, dist: currentDist, matchers: true },
    { name: mode + ' off', mode, count, dist: currentDist },
    { name: mode + ' fast', mode, count, dist: currentDist, matchers: true, writerMode: 'fast' },
    { name: mode + ' fast failed', mode, count, dist: currentDist, matchers: 'failed', writerMode: 'fast' },
    { name: mode + ' fast off', mode, count, dist: currentDist, writerMode: 'fast' },
    ...(oldDist ? [{ name: mode + ' old off', mode, count, dist: oldDist }] : []),
  ];
});

const testSource = (count) => `import { expect, test } from "@rstest/core";
for (let i = 0; i < ${count}; i++) {
  test("benchmark " + i, () => {
    for (let j = 0; j < 20; j++) expect(j).toBe(j);
  });
}
`;

const configSource = ({ mode, dist, matchers = false, writerMode }) => {
  const base = { include: ['spec/**/*.test.ts'], reporters: ['default'] };
  if (mode === 'browser')
    base.browser = { enabled: true, provider: 'playwright', headless: true, port: 0 };
  if (!dist) return `export default ${JSON.stringify(base)};`;
  const path = dist.replaceAll('\\', '/');
  const options = { reportMatchers: matchers, ...(writerMode ? { writerMode } : {}) };
  return `import { withAllure } from ${JSON.stringify(path + '/config.js')};
const config = withAllure(${JSON.stringify(base)}, ${JSON.stringify(options)});
config.setupFiles = config.setupFiles.map(file => file.replace("allure-rstest", ${JSON.stringify(path)}) + ".js");
export default config;`;
};

const run = (testDir, testCase) => {
  writeFileSync(join(testDir, 'rstest.config.ts'), configSource(testCase));
  writeFileSync(join(testDir, 'spec', 'benchmark.test.ts'), testSource(testCase.count));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('ALLURE_')),
  );
  const resultsDir = join(testDir, 'allure-results');
  rmSync(resultsDir, { recursive: true, force: true });
  const expectedFiles = testCase.dist ? testCase.count : 0;
  const expectedSteps = testCase.matchers === true ? expectedFiles * 20 : 0;
  const started = performance.now();
  const result = spawnSync(
    process.execPath,
    [rstest, 'run', '--config', join(testDir, 'rstest.config.ts'), '--root', testDir],
    {
      cwd: testDir,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const wallMs = performance.now() - started;
  if (result.status !== 0)
    throw new Error(`${testCase.name} exited ${result.status}\n${result.stdout}\n${result.stderr}`);
  const files = existsSync(resultsDir)
    ? readdirSync(resultsDir, { withFileTypes: true }).filter(
        (entry) => entry.isFile() && entry.name.endsWith('-result.json'),
      )
    : [];
  if (files.length !== expectedFiles)
    throw new Error(`${testCase.name}: expected ${expectedFiles} result files, got ${files.length}`);
  let steps = 0;
  let bytes = 0;
  for (const file of files) {
    const data = readFileSync(join(resultsDir, file.name));
    bytes += data.byteLength;
    const result = JSON.parse(data);
    if (result.status !== 'passed')
      throw new Error(`${testCase.name}: expected passed status, got ${result.status}`);
    steps += result.steps?.length ?? 0;
  }
  if (steps !== expectedSteps)
    throw new Error(`${testCase.name}: expected ${expectedSteps} steps, got ${steps}`);
  return { wallMs, bytes };
};

mkdirSync(join(root, 'tests/fixtures'), { recursive: true });
const testDir = mkdtempSync(join(root, 'tests/fixtures/benchmark-'));
try {
  writeFileSync(
    join(testDir, 'package.json'),
    JSON.stringify({ name: 'allure-rstest-benchmark', type: 'module' }),
  );
  mkdirSync(join(testDir, 'spec'));
  for (const testCase of cases) run(testDir, testCase);
  const samples = new Map(cases.map((testCase) => [testCase.name, []]));
  for (let round = 0; round < 5; round += 1) {
    const rotated = cases.map((_, index) => cases[(index + round) % cases.length]);
    for (const testCase of rotated) samples.get(testCase.name).push(run(testDir, testCase));
  }
  for (const testCase of cases) {
    const values = samples.get(testCase.name);
    const sorted = values.map(({ wallMs }) => wallMs).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    console.log(
      `${testCase.name}: samples=${sorted.map((value) => value.toFixed(1)).join(',')} ms median=${median.toFixed(1)} ms bytes=${values.map(({ bytes }) => bytes).join(',')}`,
    );
  }
} finally {
  rmSync(testDir, { recursive: true, force: true });
}
