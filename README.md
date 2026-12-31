# allure-rstest

[Allure Report](https://allurereport.org/) integration for the [rstest](https://github.com/web-infra-dev/rstest) test runner.

Use Rstest with Allure Report or Allure TestOps. The reporter writes a result for each test,
including suite names, labels, steps, attachments and assertion failures.

## Get started

Use Node.js 20.19+ on the 20.x line or Node.js 22.12+.

```bash
npm install --save-dev @rstest/core@1.0.1 allure-rstest allure-js-commons
```

Add the integration to `rstest.config.ts`.

```ts
import { defineConfig } from '@rstest/core';
import AllureRstestReporter from 'allure-rstest/reporter';

export default defineConfig({
  setupFiles: ['allure-rstest/setup'],
  reporters: ['default', new AllureRstestReporter()],
});
```

Create `checkout.test.ts`.

```ts
import { expect, test } from '@rstest/core';
import { feature, step } from 'allure-rstest';

test('calculates the total', async () => {
  await feature('Checkout');
  await step('apply discount', () => {
    expect(100 - 10).toBe(90);
  });
});
```

Run `npx rstest run`. Open `allure-results` with Allure Report or upload the directory
to Allure TestOps. The result for `calculates the total` should contain the feature
`Checkout` and an assertion inside the `apply discount` step.

See the [demo](https://github.com/vara855/allure-rstest/tree/master/demo) for a project
that runs both Node.js and Chromium tests.

## Configure existing projects

Keep your existing `defineConfig`. Add one reporter at the root and a setup file in each
project. The setup captures events in the worker. The reporter writes the results on the host.

```ts
import { defineConfig } from '@rstest/core';
import {
  AllureRstestReporter,
  type AllureRstestReporterConfig,
  allureBrowserCommands,
  allureEnv,
} from 'allure-rstest/config';

const options = {
  resultsDir: './allure-results',
  writerMode: 'fast',
  reportMatchers: 'failed',
} satisfies AllureRstestReporterConfig;

export default defineConfig({
  reporters: ['default', new AllureRstestReporter(options)],
  projects: [
    {
      name: 'node',
      include: ['tests/unit/**/*.test.ts'],
      setupFiles: ['allure-rstest/setup'],
      env: allureEnv(options),
    },
    {
      name: 'browser',
      include: ['tests/browser/**/*.test.ts'],
      setupFiles: ['allure-rstest/browser/setup'],
      env: allureEnv(options),
      browser: {
        enabled: true,
        provider: 'playwright',
        headless: true,
        screenshotFailures: true,
        commands: allureBrowserCommands(),
      },
    },
  ],
});
```

Install the [browser dependencies](#browser-mode) for the second project. In an existing
project, append the setup path and reporter to your arrays. Merge maps with
`env: { ...myEnv, ...allureEnv(options) }` and
`commands: { ...myCommands, ...allureBrowserCommands() }`.

| Public entry point | Purpose |
|---|---|
| `allure-rstest/config` | Named reporter, configuration type, worker environment, browser commands and optional `withAllure` |
| `allure-rstest/reporter` | Default reporter export for existing configurations |
| `allure-rstest/setup` | Node.js setup file |
| `allure-rstest/browser/setup` | Browser setup file |
| `allure-rstest` | Metadata and asynchronous runtime API |
| `allure-rstest/sync` | Synchronous runtime API |
| `allure-rstest/browser` | Browser runtime bound to an explicit task |

### Optional shortcut

`withAllure` wires up the same components for a single configuration or inline projects.
Use it once instead of registering the reporter and setup files manually. Configure
projects referenced by file path in their own files.

```ts
import { withAllure } from 'allure-rstest/config';

export default withAllure({}, { writerMode: 'fast' });
```

## Metadata

Four channels work at the same time and are merged as described below.

### Declarative (recommended)

`rstest` inherits `meta` from `describe` down to nested tests, and child keys override
inherited ones — the runner does this for you. Use `allureMeta()` (instead of a raw object)
so the Allure keys are type-checked at compile time.

```ts
import { describe, test } from '@rstest/core';
import { allureMeta } from 'allure-rstest';

describe('Billing', { meta: allureMeta({ epic: 'Payments' }) }, () => {
  test('charges a card', {
    meta: allureMeta({
      feature: 'Checkout',
      severity: 'critical',
      owner: 'team-payments',
      tags: ['smoke'],
      labels: { component: 'billing-api' },
      links: { issue: 'AE-123' },
    }),
  }, async () => {
    // ...
  });
});
```

### Runtime API

```ts
import { Allure, attachment, component, feature, step } from 'allure-rstest';

test('charges a card', async () => {
  await feature('Checkout');
  await component('billing-api');
  await Allure.severity('critical');

  await step('create the order', async (ctx) => {
    await ctx.parameter('currency', 'EUR');
  });

  await attachment('payload', JSON.stringify(body), 'application/json');
});
```

A synchronous variant is available from `allure-rstest/sync`; the same names return `void`.

### In the test title

```ts
test('charges a card @allure.id:42 @allure.label.feature:Checkout', fn);
test('refunds @allure.link.issue:https://example.org/AE-123', fn);
```

### Application order

Title → declarative `meta` (suite, then test) → runtime API.

- Multiple-valued labels (`epic`, `feature`, `story`, `component`, `layer`, `tag`,
  arbitrary ones) accumulate across all channels.
- Single-valued labels (`severity`, `owner`, `lead`, `allureId`, `parentSuite`,
  `suite`, `subSuite`) — the last channel wins.
- Links and parameters accumulate.

Technical labels (`host`, `thread`, `package`, `framework`, `language`) are set by the
reporter and are not overridden by user channels.

## Arbitrary labels

`component` is not part of Allure's built-in label set and does not feed the Behaviors
tab — it is a plain label used for grouping and filtering.

```ts
import { component, customLabel } from 'allure-rstest';

const squad = customLabel('squad');

await component('billing-api');
await squad('alpha');
```

## Reporter configuration

| Field | Type | Purpose |
|---|---|---|
| `resultsDir` | `string` | Where to write results. Defaults to `./allure-results` |
| `links` | `LinkConfig` | URL templates per link type |
| `globalLabels` | `Label[] \| Record<string, string \| string[]>` | Labels added to every test |
| `categories` | `Category[]` | Defect category definitions |
| `environmentInfo` | `Record<string, string \| undefined>` | Environment information |
| `listeners` | `LifecycleListener[]` | Result lifecycle hooks |
| `reportMatchers` | `boolean \| 'failed'` | Record all assertions (`true`, default), only unsuccessful assertions (`'failed'`), or none (`false`). |
| `writerMode` | `"durable" \| "fast"` | Defaults to `"durable"`. See [Performance](#performance) for the trade-off. |
| `cleanResults` | `boolean` | Remove stale Allure artifacts from `resultsDir` at run start. Defaults to `true` |
| `enabled` | `boolean` | Run the integration as a no-op when `false`. Defaults to the `ALLURE_ENABLED` env var, or `true` |
| `maskSensitiveData` | `boolean` | Replace parameter values, matcher names and error details in Allure output. Defaults to `false` |
| `reportConsoleErrors` | `boolean` | Include intercepted stderr (including warnings) as global errors. Defaults to `false` |

Masking leaves test titles, explicit step names, labels, links, screenshots and attachment contents visible. It does not redact the terminal or other reporters. Review artifacts before sharing them.

## Performance

The default `durable` writer uses the Allure SDK. Set `writerMode: 'fast'` on the
reporter to write each test result to a temporary file and rename it into place without
a per-result `fsync`. Readers see complete JSON files. A power loss or OS crash can
lose recent results. Up to eight writes run concurrently. The reporter waits for
pending writes at the end of the run and surfaces the first write error. Wait for
the run to finish before collecting artifacts. Attachments and other files still
use the SDK writer.

Use `reportMatchers: 'failed'` to keep failed assertions, including soft failures,
without adding a step for every successful check. Workers format values only on
failure, so a matcher that mutates its input can show the value after the change.
Use `false` to skip matcher instrumentation entirely. Both modes keep manual steps,
attachments and test errors. Pass the same options to `allureEnv` and the reporter
or use `withAllure`. Setting the option on the reporter alone filters steps after
collection and misses the worker savings.

| Writer | Matcher steps | Node.js, 200 tests | Headless Chromium, 50 tests |
|---|---|---:|---:|
| Rstest alone | — | 349 ms | 912 ms |
| Durable | All | 2,129 ms | 1,628 ms |
| Durable | Off | 1,997 ms | 1,364 ms |
| Fast | All | 499 ms | 1,300 ms |
| Fast | Failed only | 432 ms | 1,246 ms |
| Fast | Off | 401 ms | 1,192 ms |

Each test runs 20 passing `expect(j).toBe(j)` checks in a single spec. Both writers
produced 865 kB of result JSON in Node.js and 223 kB in Chromium with all steps.
Both `'failed'` and `false` reduced this to 173 kB and 50 kB respectively on this
all-passing workload.

These are end-to-end medians from five fresh CLI processes per case after one warm-up,
with rotating run order, the default Rstest reporter and an empty output directory.
The measurements include startup, compilation and result writes. They exclude report
rendering and uploads. In durable mode the Allure SDK syncs each result file to disk, so storage speed
and test count matter. These short tests emphasize fixed costs. Measure your own suite
before estimating CI time.

Measured on an Apple M1 Pro running macOS arm64, Node.js 24.13.1 and Rstest 1.0.1.
To reproduce from a checkout, run `npm ci`, `npx playwright install chromium`,
`npm run build` and `node scripts/benchmark.mjs`. Optionally pass the path to an older
build's `dist` directory as the first argument to compare the disabled matcher path.

## Disabling

Use `withAllure(config, { enabled: false })` to leave the original configuration untouched.
For manual setups, pass the same `{ enabled: false }` options to `allureEnv` and the
reporter to disable both. Passing it to the reporter alone only disables output.

## Browser Mode

Install the browser provider and Chromium alongside Rstest.

```bash
npm install -D @rstest/browser@1.0.1 playwright
npx playwright install chromium
```

Use the browser project in [Configure existing projects](#configure-existing-projects).
For a browser-only run, place its setup, environment and browser settings at the root.

| Feature | Node.js | Chromium |
|---|---|---|
| Title labels and `allureMeta` | Yes | Yes |
| Steps, runtime labels, text and binary attachments | Yes | Yes |
| Local file paths | Yes | Unsupported |
| Assertion steps | `expect` | `expect` and `expect.element` |
| Test plan | Yes | Via `allureEnv` and `allureBrowserCommands` |

Rstest supplies screenshots for failed attempts when capture is enabled. The reporter
attaches them to the corresponding attempt. Earlier failures appear as steps such as
`Attempt 1`. The last attempt determines the test status.

### Concurrent browser tests

When tests overlap, the browser cannot reliably attribute global Allure calls or automatic
matcher steps. Bind a runtime to the test's own task for explicit steps, labels and attachments.

```ts
import { test } from '@rstest/core';
import { createRstestBrowserRuntime } from 'allure-rstest/browser';

test.concurrent('search', async ({ task }) => {
  const runtime = createRstestBrowserRuntime(task);
  await runtime.label('feature', 'Search');
  await runtime.step('load results', async () => {
    await runtime.attachment('query', 'coffee', { contentType: 'text/plain' });
  });
});
```

## Test plans

Set `ALLURE_TESTPLAN_PATH` before starting Rstest. Browser projects need both
`env: allureEnv(options)` and `browser.commands: allureBrowserCommands()` as shown
[above](#configure-existing-projects). Node.js reads the plan directly. Use an ID in the title
(`@allure.id:42`) or in `allureMeta({ allureId: '42' })`. For a selector, copy the
`fullName` from the result JSON, including the project and suite names.
Runtime labels are added after selection.

```json
{ "version": "1.0", "tests": [{ "id": 42 }, { "selector": "node:tests/demo.test.ts#Billing declarative meta" }] }
```

## Compatibility

Verified with Rstest 1.0.1. The Node.js wrapper relies on the internal Rstest API.
If setup diagnostics appear, check the installed version and the setup path for each project.

## Development

Run `npm ci` and `npx playwright install chromium`. After editing the package, run
`npm run build` before `npm test` because the integration tests load the built files.
Run `npx rstest run -c tests/rstest.worker.config.ts` for worker context tests.

## License

MIT

`allure-rstest` is not affiliated with Qameta Software or the Rstest team. It includes code
ported from [`allure-js`](https://github.com/allure-framework/allure-js), licensed under
Apache-2.0. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
