import type { RuntimeMessage } from 'allure-js-commons/sdk';

export const ALLURE_RSTEST_MATCHER_MESSAGE_KEY = '__allureRstestMatcher';

export type AllureRstestMatcherRuntimeMessage = RuntimeMessage & {
  [ALLURE_RSTEST_MATCHER_MESSAGE_KEY]?: true;
  matcherStop?: Extract<RuntimeMessage, { type: 'step_stop' }>['data'];
};

export const expandMatchers = (messages: AllureRstestMatcherRuntimeMessage[]) => {
  const expanded: RuntimeMessage[] = [];
  for (const message of messages) {
    expanded.push(message);
    if (message.matcherStop && isMatcherMessage(message)) {
      expanded.push(markAsMatcherMessage({ type: 'step_stop', data: message.matcherStop }));
    }
  }
  return expanded;
};

export const markAsMatcherMessage = <T extends RuntimeMessage>(
  message: T,
): T & AllureRstestMatcherRuntimeMessage =>
  ({ ...message, [ALLURE_RSTEST_MATCHER_MESSAGE_KEY]: true }) as T &
    AllureRstestMatcherRuntimeMessage;

export const isMatcherMessage = (message: RuntimeMessage): boolean =>
  Boolean((message as AllureRstestMatcherRuntimeMessage)[ALLURE_RSTEST_MATCHER_MESSAGE_KEY]);
