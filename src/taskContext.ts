export type RstestTask = {
  id: string;
  name: string;
  filepath?: string;
  projectRoot?: string;
  retryCount: number;
  meta: Record<string, unknown>;
};

let currentTaskGetter: (() => RstestTask | undefined) | undefined;
const activeTasks = new Set<RstestTask>();

export const setCurrentTaskGetter = (getter: (() => RstestTask | undefined) | undefined): void => {
  currentTaskGetter = getter;
};

export const getCurrentTask = (): RstestTask | undefined => currentTaskGetter?.();

export const activateTask = (task: RstestTask): void => {
  activeTasks.add(task);
};

export const deactivateTask = (task: RstestTask): void => {
  activeTasks.delete(task);
};

export const getActiveTask = (): RstestTask | undefined =>
  activeTasks.size === 1 ? activeTasks.values().next().value : undefined;
