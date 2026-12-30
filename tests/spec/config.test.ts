import { describe, expect, test } from '@rstest/core';

import { withAllure } from '../../src/config.js';

describe('withAllure', () => {
  test('adds defaults and the node setup', () => {
    const config = withAllure({});

    expect(config.setupFiles).toEqual(['allure-rstest/setup']);
    expect(config.reporters).toHaveLength(2);
  });

  test('leaves disabled configs untouched', () => {
    const config = { setupFiles: ['custom'] };
    expect(withAllure(config, { enabled: false })).toBe(config);
  });

  test('keeps the configured reporters and avoids duplicate setup entries', () => {
    const config = withAllure({ reporters: 'dot', setupFiles: 'allure-rstest/setup' });
    expect(config.setupFiles).toEqual(['allure-rstest/setup']);
    expect(config.reporters).toEqual(['dot', expect.anything()]);
  });

  test('adds the matching setup to inline projects', () => {
    const config = withAllure({
      projects: [
        'shared',
        { name: 'node', setupFiles: ['custom'] },
        { name: 'browser', browser: { provider: 'playwright', enabled: true } },
      ],
    });

    expect(config.projects).toEqual([
      'shared',
      { name: 'node', setupFiles: ['custom', 'allure-rstest/setup'] },
      expect.objectContaining({
        name: 'browser',
        setupFiles: ['allure-rstest/browser/setup'],
      }),
    ]);
  });
});
