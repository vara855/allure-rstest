import { AsyncLocalStorage } from 'node:async_hooks';
import { setCurrentTaskGetter, type RstestTask } from './taskContext.js';

export type { RstestTask } from './taskContext.js';

type Holder = { __allureRstestTaskStorage?: AsyncLocalStorage<RstestTask> };

const getStorage = (): AsyncLocalStorage<RstestTask> => {
  const holder = globalThis as unknown as Holder;

  return (holder.__allureRstestTaskStorage ??= new AsyncLocalStorage<RstestTask>());
};

export const runWithTask = <T>(task: RstestTask, body: () => T): T => getStorage().run(task, body);

export const getCurrentTask = (): RstestTask | undefined => getStorage().getStore();

setCurrentTaskGetter(getCurrentTask);
