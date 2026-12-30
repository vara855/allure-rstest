import type { AttachmentOptions } from 'allure-js-commons';
import type { RuntimeMessage } from 'allure-js-commons/sdk';
import { uint8ArrayToBase64 } from 'allure-js-commons/sdk';
import { BaseRstestTestRuntime } from './runtime.js';

const toBase64 = (content: Buffer | Uint8Array | string): string =>
  typeof content === 'string'
    ? uint8ArrayToBase64(new TextEncoder().encode(content))
    : uint8ArrayToBase64(content instanceof Uint8Array ? content : new Uint8Array(content));

export class RstestBrowserTestRuntime extends BaseRstestTestRuntime {
  override sendMessageSync(message: RuntimeMessage): void {
    if (message.type === 'attachment_path' || message.type === 'global_attachment_path') {
      throw new Error('allure-rstest: path attachments are unavailable in browser mode.');
    }
    super.sendMessageSync(message);
  }

  async attachment(name: string, content: Buffer | Uint8Array | string, options: AttachmentOptions) {
    await this.sendMessage({
      type: 'attachment_content',
      data: {
        name,
        content: toBase64(content),
        encoding: 'base64',
        contentType: options.contentType,
        fileExtension: options.fileExtension,
        wrapInStep: true,
        timestamp: Date.now(),
      },
    });
  }

  async globalAttachment(
    name: string,
    content: Buffer | Uint8Array | string,
    options: AttachmentOptions,
  ) {
    await this.sendMessage({
      type: 'global_attachment_content',
      data: {
        name,
        content: toBase64(content),
        encoding: 'base64',
        contentType: options.contentType,
        fileExtension: options.fileExtension,
      },
    });
  }

  protected override syncAttachment(
    sendMessageSync: (message: RuntimeMessage) => void,
    name: string,
    content: Buffer | Uint8Array | string,
    options: AttachmentOptions,
  ) {
    sendMessageSync({
      type: 'attachment_content',
      data: {
        name,
        content: toBase64(content),
        encoding: 'base64',
        contentType: options.contentType,
        fileExtension: options.fileExtension,
        wrapInStep: true,
        timestamp: Date.now(),
      },
    });
  }

  protected override syncGlobalAttachment(
    sendMessageSync: (message: RuntimeMessage) => void,
    name: string,
    content: Buffer | Uint8Array | string,
    options: AttachmentOptions,
  ) {
    sendMessageSync({
      type: 'global_attachment_content',
      data: {
        name,
        content: toBase64(content),
        encoding: 'base64',
        contentType: options.contentType,
        fileExtension: options.fileExtension,
      },
    });
  }
}
