import { ImagePreviewPool, imagePreviewCacheKey, imagePreviewPoolKey, type ImagePreviewPoolView } from './chat/image-preview-pool';
import type {
  HostCapabilities,
  HostAttachment,
  HostAttachmentInput,
  NativeRendererApi,
} from '@korus-dev/agent-ui-sdk/host';
import {
  hasInjectionContext,
  inject,
  onScopeDispose,
  provide,
  toValue,
  type InjectionKey,
  type MaybeRefOrGetter,
} from 'vue';

type NativeWindow = Window & {
  agentUiHostCapabilities?: NativeRendererApi;
};

const hostCapabilitiesKey: InjectionKey<HostCapabilities | undefined> = Symbol(
  'agent-ui-sdk-host-capabilities',
);

export type AttachmentPicker = () => Promise<HostAttachment[]>;
export type AttachmentIngester = (
  files: readonly HostAttachmentInput[],
) => Promise<HostAttachment[]>;

export type HostCapabilitiesOptions = {
  /** Bounds a preview pool for this subtree, cleared when the subtree is disposed. */
  imagePreviewBudgetBytes?: number;
  viewportImageLoading?: boolean;
  /**
   * Joins the preview cache of an ancestor (`provideImagePreviewCache`) instead of a pool of its own. Previews are
   * kept per owner, such as a conversation identity, and survive this subtree being unmounted and mounted again.
   */
  imagePreviewOwner?: MaybeRefOrGetter<string>;
};

export function provideHostCapabilities(
  capabilities: HostCapabilities | undefined,
  options?: HostCapabilitiesOptions,
): HostCapabilities | undefined {
  provide(hostCapabilitiesKey, capabilities);
  const read = (reference: string) => /^(?:data:image\/|https?:|blob:|\/\/)/i.test(reference)
    ? Promise.resolve(reference) : capabilities?.readImagePreview?.(reference) ?? Promise.resolve(null);
  const cache = options?.imagePreviewOwner === undefined ? undefined : inject(imagePreviewCacheKey, undefined);
  if (cache) {
    const owner = () => toValue(options!.imagePreviewOwner!);
    const view: ImagePreviewPoolView = {
      viewport: cache.viewport,
      owner,
      acquire: reference => cache.acquire(reference, read, owner()),
      release: entry => cache.release(entry),
      load: (entry, explicit) => cache.load(entry, explicit),
      visibilityChanged: (entry, width) => cache.visibilityChanged(entry, width),
    };
    // The ancestor owns the cache: unmounting this subtree only releases its uses.
    provide(imagePreviewPoolKey, view);
  } else if (options?.imagePreviewBudgetBytes && options.imagePreviewBudgetBytes > 0) {
    const pool = new ImagePreviewPool(read, options.imagePreviewBudgetBytes, options.viewportImageLoading);
    provide(imagePreviewPoolKey, pool);
    onScopeDispose(() => pool.clear());
  }
  return capabilities;
}

/**
 * One bounded preview cache for every pane below a long-lived ancestor, such as an app shell with conversation tabs
 * or split panes. Panes join it with `provideHostCapabilities(..., { imagePreviewOwner })`; it is cleared when this
 * scope is disposed.
 */
export function provideImagePreviewCache(options: { budgetBytes: number; viewportImageLoading?: boolean }): void {
  if (!(options.budgetBytes > 0)) return;
  const cache = new ImagePreviewPool(() => Promise.resolve(null), options.budgetBytes, options.viewportImageLoading ?? true);
  provide(imagePreviewCacheKey, cache);
  onScopeDispose(() => cache.clear());
}

export function useHostCapabilities(): HostCapabilities | undefined {
  const fallback = getGlobalHostCapabilities();
  return hasInjectionContext() ? inject(hostCapabilitiesKey, fallback) : fallback;
}

export function getGlobalHostCapabilities(): HostCapabilities | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as NativeWindow).agentUiHostCapabilities;
}

/** @deprecated Use `getGlobalHostCapabilities` or the scoped provider. */
export function getNativeRendererApi(): NativeRendererApi | undefined {
  return getGlobalHostCapabilities();
}

export async function pickAttachments(
  override?: AttachmentPicker,
  capabilities: HostCapabilities | undefined = getGlobalHostCapabilities(),
): Promise<HostAttachment[]> {
  const pick = override ?? capabilities?.pickAttachments;
  return pick ? pick() : [];
}

export async function ingestAttachments(
  files: readonly File[],
  override?: AttachmentIngester,
  capabilities: HostCapabilities | undefined = getGlobalHostCapabilities(),
): Promise<HostAttachment[]> {
  if (files.length === 0) return [];
  const ingest = override ?? capabilities?.ingestAttachments;
  if (!ingest) return [];

  const inputs = await Promise.all(files.map(async (file) => ({
    name: file.name,
    ...(file.type ? { mimeType: file.type } : {}),
    data: await file.arrayBuffer(),
  })));
  return ingest(inputs);
}
