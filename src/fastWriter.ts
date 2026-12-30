import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestResult } from 'allure-js-commons';
import { FileSystemWriter } from 'allure-js-commons/sdk/reporter';

export class FastFileSystemWriter extends FileSystemWriter {
  readonly #resultsDir: string;

  constructor(config: { resultsDir: string }) {
    super(config);
    this.#resultsDir = config.resultsDir;
  }

  writeResult(result: TestResult): void {
    if (!existsSync(this.#resultsDir)) {
      mkdirSync(this.#resultsDir, { recursive: true });
    }

    const path = join(this.#resultsDir, `${result.uuid}-result.json`);
    const tempPath = join(this.#resultsDir, `.allure-write-${randomUUID()}.tmp`);
    const fd = openSync(tempPath, 'wx');
    try {
      try {
        writeFileSync(fd, JSON.stringify(result), 'utf8');
      } finally {
        closeSync(fd);
      }
      renameSync(tempPath, path);
    } catch (error) {
      try {
        rmSync(tempPath, { force: true });
      } catch {
        // Preserve the original write or rename error.
      }
      throw error;
    }
  }
}
