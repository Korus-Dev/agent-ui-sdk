import { inject, provide, type Component, type InjectionKey } from 'vue';
import type { PromptMention } from '@korus-dev/multi-agent-sdk';

export type MentionPresentationContext = Pick<PromptMention, 'kind' | 'id' | 'groupId'> & {
  surface: 'composer' | 'message';
  /** Stable catalog value for an app-defined mention, including after restore. */
  value?: string;
};

export type MentionPresentation = {
  /** Use a Vue component for a custom glyph or null to hide the icon. */
  icon?: Component | null;
  /** A CSS class survives native contenteditable insertion and undo. */
  class?: string;
};

export type MentionPresentationResolver = (mention: MentionPresentationContext) => MentionPresentation | undefined;

const key: InjectionKey<MentionPresentationResolver> = Symbol('agent-ui-mention-presentation');

/** Customize inline chips without changing catalogs, picker rows or saved prompts. */
export function provideMentionPresentation(resolve: MentionPresentationResolver): void {
  provide(key, resolve);
}

export function useMentionPresentation(): MentionPresentationResolver {
  return inject(key, () => undefined);
}
