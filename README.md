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
import { withAllure } from 'allure-rstest/config';

export default defineConfig(withAllure({}));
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

## Manual configuration

If you manage setup files and reporters separately, register both entries yourself.
Use either this configuration or `withAllure`.

```ts
// rstest.config.ts
import { defineConfig } from '@rstest/core';
import AllureRstestReporter from 'allure-rstest/reporter';

export default defineConfig({
  setupFiles: ['allure-rstest/setup'],
  reporters: [
    'default',
    new AllureRstestReporter({ resultsDir: './allure-results' }),
  ],
});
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
| `reportMatchers` | `boolean` | Turn `expect` calls into steps. Defaults to `true` |
| `cleanResults` | `boolean` | Remove stale Allure artifacts from `resultsDir` at run start. Defaults to `true` |
| `enabled` | `boolean` | Run the integration as a no-op when `false`. Defaults to the `ALLURE_ENABLED` env var, or `true` |
| `maskSensitiveData` | `boolean` | Replace parameter values, matcher names and error details in Allure output. Defaults to `false` |
| `reportConsoleErrors` | `boolean` | Include intercepted stderr (including warnings) as global errors. Defaults to `false` |

Masking leaves test titles, explicit step names, labels, links, screenshots and attachment contents visible. It does not redact the terminal or other reporters. Review artifacts before sharing them.

## Performance

For fast local runs, use `withAllure(config, { enabled: false })` or set
`ALLURE_ENABLED=false`. For CI reports that need manual steps and attachments,
`withAllure(config, { reportMatchers: false })` skips automatic assertion instrumentation
in the workers. With manual setup, the same reporter option filters steps after collection.

| Workload | Rstest alone | Default Allure | Allure without matcher steps |
|---|---:|---:|---:|
| Node.js, 200 tests | 340 ms | 2,070 ms (+1,730 ms) | 1,762 ms (+1,422 ms) |
| Headless Chromium, 50 tests | 945 ms | 1,741 ms (+797 ms) | 1,466 ms (+521 ms) |

Each test runs 20 passing `expect(j).toBe(j)` checks in a single spec. Default Allure
produced 865 kB of result JSON in Node.js and 223 kB in Chromium. Disabling matcher
steps reduced this to 173 kB and 50 kB. The same setting on commit `8e59e75`
took 1,851 ms and 1,613 ms respectively. The Node.js timing ranges overlap.

These are end-to-end medians from five fresh CLI processes per case after one warm-up,
with rotating run order, the default Rstest reporter and an empty output directory.
The measurements include startup, compilation and result writes. They exclude report
rendering and uploads. The Allure SDK syncs each result file to disk, so storage speed
and test count matter. These short tests emphasize fixed costs. Measure your own suite
before estimating CI time.

Measured on an Apple M1 Pro running macOS arm64, Node.js 24.13.1 and Rstest 1.0.1.
To reproduce from a checkout, run `npm ci`, `npx playwright install chromium`,
`npm run build` and `node scripts/benchmark.mjs`. Optionally pass the path to an older
build's `dist` directory as the first argument to compare the disabled matcher path.

## Disabling

Use `withAllure(config, { enabled: false })` to leave the original configuration untouched.
For manual setups, set `ALLURE_ENABLED=false` before running Rstest to disable both the setup
and reporter. Passing `enabled: false` to the reporter alone only disables its output.

## Browser Mode

Install the browser provider and Chromium alongside Rstest.

```bash
npm install -D @rstest/browser@1.0.1 playwright
npx playwright install chromium
```

```ts
import { withAllure } from 'allure-rstest/config';

export default withAllure({
  browser: { enabled: true, provider: 'playwright', headless: true, screenshotFailures: true },
});
```

`withAllure` preserves existing reporters and adds setup files to inline projects.
Configure projects referenced by file path in their own files. For manual browser setup,
use `allure-rstest/browser/setup` alongside the reporter.

| Feature | Node.js | Chromium |
|---|---|---|
| Title labels and `allureMeta` | Yes | Yes |
| Steps, runtime labels, text and binary attachments | Yes | Yes |
| Local file paths | Yes | Unsupported |
| Assertion steps | `expect` | `expect` and `expect.element` |
| Test plan | Yes | Via `withAllure` |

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

Set `ALLURE_TESTPLAN_PATH` before starting Rstest. Use an ID in the title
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
