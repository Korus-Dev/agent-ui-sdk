<template>
  <span class="chat-mention-chip" :data-agent-ui-mention="kind">
    <slot name="icon">
      <img v-if="iconUrl" class="chat-mention-chip__icon" :src="iconUrl" alt="">
      <component :is="icon ?? defaultIcons[kind]" v-else-if="icon !== null" class="chat-mention-chip__icon" aria-hidden="true" />
    </slot>
    <span class="chat-mention-chip__label">{{ name }}</span>
  </span>
</template>

<script setup lang="ts">
import type { Component } from 'vue';
import type { PromptMention } from '@korus-dev/multi-agent-sdk';
import { AtIcon, FileTextIcon, PlugIcon, SparklesIcon } from '../shared/icons/app-icons';

const defaultIcons = { custom: AtIcon, file: FileTextIcon, plugin: PlugIcon, skill: SparklesIcon };

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
withDefaults(defineProps<{
  icon?: Component | null;
  iconUrl?: string | null;
  kind: PromptMention['kind'];
  name: string;
}>(), {
  iconUrl: null,
});
// Stryker restore all
</script>

<style scoped>
.chat-mention-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 220px;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--agent-ui-mention-background, color-mix(in srgb, var(--color-primary-container) var(--chat-mention-tint, 35%), var(--color-surface-lowest)));
  color: var(--agent-ui-mention-color, var(--color-on-primary-container));
  font-size: var(--font-size-13);
  font-weight: var(--font-weight-regular);
  line-height: 1.2;
  vertical-align: baseline;
  user-select: all;
}

.chat-mention-chip__icon {
  width: var(--icon-sm);
  height: var(--icon-sm);
  flex: 0 0 var(--icon-sm);
  object-fit: contain;
}

/* Keep the same flex baseline when the host hides the glyph. */
.chat-mention-chip:has(> .chat-mention-chip__label:only-child)::before {
  content: "";
  height: var(--icon-sm);
  margin-inline-end: calc(-1 * var(--space-2));
}

.chat-mention-chip__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
