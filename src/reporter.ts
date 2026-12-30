import {
  LabelName,
  Stage,
  Status,
  type Label,
  type StatusDetails,
} from 'allure-js-commons';
import type { RuntimeMessage } from 'allure-js-commons/sdk';
import {
  getMessageAndTraceFromError,
  getStatusFromError,
} from 'allure-js-commons/sdk';
import type { ReporterConfig } from 'allure-js-commons/sdk/reporter';
import {
  ReporterRuntime,
  createDefaultWriter,
  getEnvironmentLabels,
  getFallbackTestCaseIdLabel,
  getFrameworkLabel,
  getHostLabel,
  getLanguageLabel,
  getPackageLabel,
  getSuiteLabels,
  getThreadLabel,
  md5,
} from 'allure-js-commons/sdk/reporter';
import type {
  Reporter,
  TestCaseInfo,
  TestResult,
  UserConsoleLog,
} from '@rstest/core';

import {
  ALLURE_GLOBAL_RUNTIME_MESSAGES_META_KEY,
  ALLURE_RUNTIME_MESSAGES_META_KEY,
  ALLURE_SETUP_FLAG_META_KEY,
  ALLURE_SKIP_META_KEY,
  ALLURE_THREAD_META_KEY,
} from './runtime.js';
import { MISSING_SETUP_MESSAGE } from './diagnostics.js';
import { cleanResultsDir } from './clean.js';
import { readAllureMeta, toRuntimeMessages } from './meta.js';
import { expandMatchers, isMatcherMessage } from './matcherMessages.js';
import { getTestMetadata } from './utils.js';
import { isAllureDisabled } from './env.js';
import { FastFileSystemWriter } from './fastWriter.js';

export type AllureRstestReporterConfig = ReporterConfig & {
  reportMatchers?: boolean | 'failed';
  cleanResults?: boolean;
  enabled?: boolean;
  /** Redact parameter values and matcher step arguments before writing results. */
  maskSensitiveData?: boolean;
  /** Include Rstest console.error output as Allure global errors. */
  reportConsoleErrors?: boolean;
  writerMode?: 'fast' | 'durable';
};

const DEFAULT_RESULTS_DIR = './allure-results';

export default class AllureRstestReporter implements Reporter {
  readonly flushOutputStreams = false;
  #runtime: ReporterRuntime;
  #fastWriter?: FastFileSystemWriter;
  #startTimes = new Map<string, number>();
  #resultsDir: string;
  #reportMatchers: boolean | 'failed';
  #cleanResults: boolean;
  #enabled: boolean;
  #maskSensitiveData: boolean;
  #reportConsoleErrors: boolean;
  #sawSetupFlag = false;

  constructor(config: AllureRstestReporterConfig = {}) {
    const {
      listeners,
      resultsDir,
      reportMatchers,
      cleanResults,
      enabled,
      maskSensitiveData,
      reportConsoleErrors,
      writerMode,
      ...rest
    } = config;

    if (resultsDir !== undefined && typeof resultsDir !== 'string')
      throw new TypeError('allure-rstest: "resultsDir" must be a string.');
    if (
      reportMatchers !== undefined &&
      typeof reportMatchers !== 'boolean' &&
      reportMatchers !== 'failed'
    )
      throw new TypeError(
        'allure-rstest: "reportMatchers" must be a boolean or "failed".',
      );
    if (cleanResults !== undefined && typeof cleanResults !== 'boolean')
      throw new TypeError('allure-rstest: "cleanResults" must be a boolean.');
    if (enabled !== undefined && typeof enabled !== 'boolean')
      throw new TypeError('allure-rstest: "enabled" must be a boolean.');
    if (
      maskSensitiveData !== undefined &&
      typeof maskSensitiveData !== 'boolean'
    )
      throw new TypeError(
        'allure-rstest: "maskSensitiveData" must be a boolean.',
      );
    if (
      reportConsoleErrors !== undefined &&
      typeof reportConsoleErrors !== 'boolean'
    )
      throw new TypeError(
        'allure-rstest: "reportConsoleErrors" must be a boolean.',
      );
    if (
      writerMode !== undefined &&
      writerMode !== 'fast' &&
      writerMode !== 'durable'
    )
      throw new TypeError(
        'allure-rstest: "writerMode" must be "fast" or "durable".',
      );

    this.#resultsDir = resultsDir ?? DEFAULT_RESULTS_DIR;
    this.#reportMatchers = reportMatchers ?? true;
    this.#cleanResults = cleanResults ?? true;
    this.#enabled = enabled ?? !isAllureDisabled();
    this.#maskSensitiveData = maskSensitiveData ?? false;
    this.#reportConsoleErrors = reportConsoleErrors ?? false;
    if (writerMode === 'fast' && !process.env.ALLURE_TEST_MODE) {
      this.#fastWriter = new FastFileSystemWriter({ resultsDir: this.#resultsDir });
    }
    this.#runtime = new ReporterRuntime({
      ...rest,
      writer: this.#fastWriter ?? createDefaultWriter({ resultsDir: this.#resultsDir }),
      listeners,
    });
  }

  onTestRunStart(): void {
    if (!this.#enabled) return;
    if (this.#cleanResults) cleanResultsDir(this.#resultsDir);
    this.#runtime.writeCategoriesDefinitions();
    this.#runtime.writeEnvironmentInfo();
    this.#startTimes.clear();
    this.#sawSetupFlag = false;
  }

  onTestCaseStart(test: TestCaseInfo): void {
    if (!this.#enabled) return;
    if (test.startTime !== undefined)
      this.#startTimes.set(test.testId, test.startTime);
  }

  onTestCaseResult(result: TestResult): void {
    if (!this.#enabled) return;
    const meta = (result.meta ?? {}) as Record<string, unknown>;
    if (meta[ALLURE_SETUP_FLAG_META_KEY] === true) {
      this.#sawSetupFlag = true;
    }
    if (meta[ALLURE_SKIP_META_KEY] === true) return;

    const globalMessages = meta[ALLURE_GLOBAL_RUNTIME_MESSAGES_META_KEY];
    if (Array.isArray(globalMessages) && globalMessages.length)
      this.#runtime.applyGlobalRuntimeMessages(
        this.#maskSensitiveData
          ? maskSensitiveMessages(globalMessages as RuntimeMessage[])
          : (globalMessages as RuntimeMessage[]),
      );

    const {
      projectName,
      specPath,
      fullName,
      legacyFullName,
      name,
      suitePath,
      labels,
      links,
    } = getTestMetadata(result);
    const uuid = this.#runtime.startTest({
      name,
      start: this.#startTimes.get(result.testId),
    });

    const retryErrors = getRetryErrors(result);

    this.#runtime.updateTest(uuid, (test) => {
      const titlePath = [...specPath.split('/'), ...suitePath];
      test.fullName = fullName;
      test.titlePath = projectName ? [projectName, ...titlePath] : titlePath;
      test.labels.push(getFrameworkLabel('rstest'));
      test.labels.push(getLanguageLabel());
      test.labels.push(...labels);
      test.labels.push(...getSuiteLabels(suitePath));
      test.labels.push(...getEnvironmentLabels());
      test.labels.push(getHostLabel());
      test.labels.push(
        getThreadLabel(toThreadName(meta[ALLURE_THREAD_META_KEY])),
      );
      test.labels.push(getFallbackTestCaseIdLabel(md5(legacyFullName)));
      test.labels.push(getPackageLabel(result.testPath));
      test.links.push(...links);
      if (result.project)
        test.parameters.push({ name: 'project', value: result.project });
      if (result.retryCount !== undefined)
        test.parameters.push({
          name: 'retry',
          value: String(result.retryCount),
          excluded: true,
        });
      applyStatus(test, result, this.#maskSensitiveData);
    });

    const runtimeMessages = meta[ALLURE_RUNTIME_MESSAGES_META_KEY];
    const rawRuntimeMessages = Array.isArray(runtimeMessages)
      ? expandMatchers(runtimeMessages)
      : [];
    const filtered =
      this.#reportMatchers === 'failed'
        ? omitPassedMatchers(rawRuntimeMessages)
        : this.#reportMatchers
          ? rawRuntimeMessages
          : rawRuntimeMessages.filter((message) => !isMatcherMessage(message));
    const messages = this.#maskSensitiveData
      ? maskSensitiveMessages([
          ...toRuntimeMessages(readAllureMeta(meta) ?? {}),
          ...filtered,
        ])
      : [...toRuntimeMessages(readAllureMeta(meta) ?? {}), ...filtered];
    if (messages.length) this.#runtime.applyRuntimeMessages(uuid, messages);
    for (const [index, error] of retryErrors.entries()) {
      const retryCount = error.retryCount ?? index;
      const attempt = retryCount + 1;
      const stepUuid = this.#runtime.startStep(uuid, undefined, {
        name: `Attempt ${attempt}`,
        status: Status.FAILED,
        statusDetails: this.#maskSensitiveData
          ? maskStatusDetails(getMessageAndTraceFromError(error))
          : getMessageAndTraceFromError(error),
      });
      if (stepUuid) {
        for (const attachment of result.attachments ?? []) {
          if (attachment.retryCount !== retryCount || !attachment.path)
            continue;
          this.#runtime.writeAttachment(
            uuid,
            stepUuid,
            attachment.name,
            attachment.path,
            {
              contentType: attachment.contentType ?? 'application/octet-stream',
            },
          );
        }
      }
      if (stepUuid) this.#runtime.stopStep(stepUuid);
    }
    for (const attachment of result.attachments ?? []) {
      if (
        attachment.retryCount !== undefined &&
        attachment.retryCount !== result.retryCount
      )
        continue;
      if (!attachment.path) continue;
      this.#runtime.writeAttachment(
        uuid,
        undefined,
        attachment.name,
        attachment.path,
        {
          contentType: attachment.contentType ?? 'application/octet-stream',
        },
      );
    }
    this.#runtime.updateTest(uuid, (test) => normalizeSingleLabels(test));
    this.#runtime.stopTest(uuid, { duration: result.duration ?? 0 });
    this.#runtime.writeTest(uuid);
  }

  async onTestRunEnd(): Promise<void> {
    if (!this.#enabled) return;
    if (!this.#sawSetupFlag && this.#startTimes.size > 0) {
      // eslint-disable-next-line no-console
      console.error(MISSING_SETUP_MESSAGE);
    }
    await this.#fastWriter?.flush();
  }

  onUserConsoleLog(log: UserConsoleLog): void {
    if (!this.#enabled || !this.#reportConsoleErrors || log.type !== 'stderr')
      return;
    const details = this.#maskSensitiveData
      ? maskStatusDetails({ message: log.content, trace: log.trace })
      : { message: log.content, trace: log.trace };
    this.#runtime.applyGlobalRuntimeMessages([
      { type: 'global_error', data: details },
    ]);
  }

  onTestSuiteResult(result: TestResult): void {
    if (!this.#enabled) return;
    const messages = (result.errors ?? []).map((error): RuntimeMessage => {
      const details = getMessageAndTraceFromError(error);
      const data = {
        ...details,
        message: error.message
          ? `${result.name} hook failed: ${error.message}`
          : `${result.name} hook failed`,
      };
      return {
        type: 'global_error',
        data: this.#maskSensitiveData ? maskStatusDetails(data) : data,
      };
    });
    if (messages.length) this.#runtime.applyGlobalRuntimeMessages(messages);
  }
}

const toThreadName = (workerId: unknown): string | undefined =>
  typeof workerId === 'string' || typeof workerId === 'number'
    ? `rstest-worker-${workerId}`
    : undefined;

const MASKED_VALUE = '[masked]';

// Reporter-only configurations can still receive successful steps from workers.
const omitPassedMatchers = (messages: RuntimeMessage[]) => {
  const starts: number[] = [];
  const omit = new Set<number>();
  messages.forEach((message, index) => {
    if (!isMatcherMessage(message)) return;
    if (message.type === 'step_start') starts.push(index);
    if (message.type === 'step_stop') {
      const start = starts.pop();
      if (start !== undefined && message.data.status === Status.PASSED) {
        omit.add(start);
        omit.add(index);
      }
    }
  });
  return omit.size ? messages.filter((_, index) => !omit.has(index)) : messages;
};

const maskSensitiveMessages = (messages: RuntimeMessage[]): RuntimeMessage[] =>
  messages.map((message) => {
    if (isMatcherMessage(message) && message.type === 'step_start') {
      return {
        ...message,
        data: { ...message.data, name: '[masked assertion]' },
      };
    }
    if (
      (message.type === 'metadata' || message.type === 'step_metadata') &&
      message.data.parameters
    ) {
      return {
        ...message,
        data: {
          ...message.data,
          parameters: message.data.parameters.map((parameter) => ({
            ...parameter,
            value: MASKED_VALUE,
          })),
        },
      };
    }
    if (message.type === 'step_stop' && message.data.statusDetails) {
      return {
        ...message,
        data: {
          ...message.data,
          statusDetails: { message: MASKED_VALUE, trace: MASKED_VALUE },
        },
      };
    }
    if (message.type === 'global_error') {
      return { ...message, data: maskStatusDetails(message.data) };
    }
    return message;
  });

const getRetryErrors = (
  result: TestResult,
): Array<NonNullable<TestResult['retryErrors']>[number]> => {
  const retryErrors =
    result.retryErrors ??
    result.errors?.filter((error) => error.retryCount !== undefined);
  const grouped = new Map<
    number,
    NonNullable<TestResult['retryErrors']>[number]
  >();
  for (const error of retryErrors ?? []) {
    const retryCount = error.retryCount ?? 0;
    if (retryCount < (result.retryCount ?? 0) && !grouped.has(retryCount))
      grouped.set(retryCount, error);
  }
  return [...grouped.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, error]) => error);
};

const maskStatusDetails = (details: StatusDetails): StatusDetails => ({
  ...details,
  ...(details.message === undefined ? {} : { message: MASKED_VALUE }),
  ...(details.trace === undefined ? {} : { trace: MASKED_VALUE }),
  ...(details.actual === undefined ? {} : { actual: MASKED_VALUE }),
  ...(details.expected === undefined ? {} : { expected: MASKED_VALUE }),
});

const applyStatus = (
  test: { status?: Status; stage: Stage; statusDetails: StatusDetails },
  result: Pick<TestResult, 'errors' | 'retryCount'> & {
    status: TestResult['status'] | 'pass' | 'fail';
  },
  maskSensitiveData = false,
): void => {
  if (result.status === 'pass' || result.status === 'passed') {
    test.status = Status.PASSED;
    test.stage = Stage.FINISHED;
  } else if (result.status === 'fail' || result.status === 'failed') {
    const errors = result.errors ?? [];
    const error =
      errors.find(
        (candidate) =>
          result.retryCount !== undefined &&
          candidate.retryCount === result.retryCount,
      ) ?? errors[0];
    test.status = error ? getStatusFromError(error) : Status.BROKEN;
    test.statusDetails = error
      ? maskSensitiveData
        ? maskStatusDetails(getMessageAndTraceFromError(error))
        : getMessageAndTraceFromError(error)
      : {};
    test.stage = Stage.FINISHED;
  } else {
    test.status = Status.SKIPPED;
    test.stage = Stage.PENDING;
  }
};

const SINGLE_LABELS = new Set<string>([
  LabelName.SEVERITY,
  LabelName.OWNER,
  LabelName.LEAD,
  LabelName.ALLURE_ID,
  LabelName.PARENT_SUITE,
  LabelName.SUITE,
  LabelName.SUB_SUITE,
]);

const normalizeSingleLabels = (test: { labels: Label[] }): void => {
  test.labels = test.labels.filter(({ name }, index, labels) => {
    if (!SINGLE_LABELS.has(name)) return true;
    return !labels.slice(index + 1).some((label) => label.name === name);
  });
};
