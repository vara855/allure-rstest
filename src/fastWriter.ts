import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestResult } from 'allure-js-commons';
import { FileSystemWriter } from 'allure-js-commons/sdk/reporter';

export class FastFileSystemWriter extends FileSystemWriter {
  readonly #resultsDir: string;
  readonly #slots: Promise<void>[] = Array(8).fill(Promise.resolve());
  #next = 0;
  #error?: unknown;

  constructor(config: { resultsDir: string }) {
    super(config);
    this.#resultsDir = config.resultsDir;
  }

  writeResult(result: TestResult): void {
    if (!existsSync(this.#resultsDir)) {
      mkdirSync(this.#resultsDir, { recursive: true });
    }

    const path = join(this.#resultsDir, `${result.uuid}-result.json`);
    const json = JSON.stringify(result);
    const index = this.#next++ % this.#slots.length;
    this.#slots[index] = this.#slots[index]
      .then(() => this.#write(path, json))
      .catch((error) => {
        this.#error ??= error;
      });
  }

  async flush(): Promise<void> {
    await Promise.all(this.#slots);
    const error = this.#error;
    this.#error = undefined;
    if (error) throw error;
  }

  async #write(path: string, json: string): Promise<void> {
    const tempPath = join(this.#resultsDir, `.allure-write-${randomUUID()}.tmp`);
    const fd = await open(tempPath, 'wx');
    try {
      try {
        await fd.writeFile(json, 'utf8');
      } finally {
        await fd.close();
      }
      await rename(tempPath, path);
    } catch (error) {
      try {
        await rm(tempPath, { force: true });
      } catch {
        // Preserve the original write or rename error.
      }
      throw error;
    }
  }
}
