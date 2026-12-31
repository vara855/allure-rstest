# Contributing

Thanks for taking the time to contribute to `allure-rstest`.

## Setup

```sh
npm ci
npx playwright install chromium
```

Node 20.19+ or 22.12+ is required, same as for the package itself.

## Development

Run `npm run build` before `npm test`. The integration tests load the built files from `dist`, so a stale build can make a passing test look like a failing one.

| Command                                           | What it does                  |
| ------------------------------------------------- | ----------------------------- |
| `npm run build`                                   | Build the package             |
| `npm test`                                        | Run the tests                 |
| `npx rstest run -c tests/rstest.worker.config.ts` | Run the worker context tests  |
| `npm run typecheck`                               | Type-check the sources        |
| `npm run lint`                                    | Lint the sources              |
| `npm run format`                                  | Format the code with Prettier |

CI runs all of them on every push and pull request.

## Pull requests

- Keep the change focused. A bug fix and an unrelated refactor are better as two pull requests.
- Add a test for anything that changes behavior. Bug fixes should come with a test that failed before the fix.
- Update the README when you add or change a public option or API.
- Make sure `npm run lint`, `npm run typecheck`, `npm run build` and `npm test` pass locally.

## Commit messages

Follow the [Conventional Commits](https://www.conventionalcommits.org) format: `type(scope): message`, for example `fix(testplan): resolve nested selectors` or `docs: explain failed matcher steps`. The changelog is generated from these messages, so a clear subject line ends up in the release notes as is.

## Releasing

Releases are cut by the maintainers with `commit-and-tag-version`. Pushing a `v*` tag publishes the package to npm and creates a GitHub release.

## Reporting issues

Include the versions of `allure-rstest`, `@rstest/core` and Node, your Rstest config and a minimal reproduction. For wrong or missing report data, attach the generated `allure-results` files.
