import { expect, type TestContext } from '@rstest/core';
import type { RstestTestLike } from './utils.js';
import { readAllureMeta } from './meta.js';

type Flagged = { __flags?: Record<string, unknown> };

/**
 * Local replacement for chai.util.flag: in chai this is exactly access to obj.__flags.
 * rstest bundles chai internally and does not expose it, so we read the flags directly.
 */
export function flag(obj: unknown, key: string, ...rest: [unknown?]): unknown {
  const flags = ((obj as Flagged).__flags ??= {});

  if (rest.length) {
    flags[key] = rest[0];

    return undefined;
  }

  return flags[key];
}

export const getAssertionPrototype = (): Record<PropertyKey, unknown> =>
  Object.getPrototypeOf(expect(null)) as Record<PropertyKey, unknown>;

export const getExpectStatic = (): Record<PropertyKey, unknown> =>
  expect as unknown as Record<PropertyKey, unknown>;

export const getPlanEntry = ({ task, expect: localExpect }: TestContext): RstestTestLike => {
  // Rstest exposes the suite and project on the assertion's task, but omits them from ctx.task.
  const state = localExpect.getState();
  const calls = state.assertionCalls;
  try {
    const test = flag(localExpect(null), 'vitest-test') as RstestTestLike | undefined;
    return {
      name: task.name,
      parentNames: test?.parentNames,
      project: test?.project,
      testPath: task.filepath ?? '',
      allureId: readAllureMeta(task.meta)?.allureId,
    };
  } finally {
    state.assertionCalls = calls;
  }
};
