<template>
  <div class="agent-ui-theme chat-user-text agent-ui-markdown">
    <p>
      <template v-for="(token, index) in tokens" :key="`${token.type}-${index}`">
        <span v-if="token.type === 'text'">{{ token.text }}</span>
        <code v-else-if="token.type === 'code'">{{ token.text }}</code>
        <a v-else-if="token.type === 'link'" class="chat-message-link" :href="token.href" target="_blank" rel="noopener noreferrer">{{ token.text }}</a>
        <br v-else-if="token.type === 'line-break'">
        <ChatMentionChip
          v-else-if="token.type === 'file-mention'"
          kind="file"
          :name="token.displayName"
          :title="token.displayName"
          class="chat-user-text__mention chat-user-text__mention--file"
          v-bind="resolveMention({ kind: 'file', id: token.href, surface: 'message' })"
        />
        <slot
          v-else-if="token.type === 'custom-mention'"
          name="mention"
          :group="token.group"
          :item="token.item"
          :token="token"
          surface="message"
        >
          <ChatMentionChip
            kind="custom"
            :name="token.displayName"
            :title="token.item.description || token.displayName"
            class="chat-user-text__mention chat-user-text__mention--custom"
            v-bind="resolveMention({
              kind: 'custom', id: token.item.id, groupId: token.group.id, value: token.item.value, surface: 'message',
            })"
          />
        </slot>
        <ChatMentionChip
          v-else
          :kind="token.type === 'plugin-mention' ? 'plugin' : 'skill'"
          :name="token.displayName"
          class="chat-user-text__mention"
          :class="`chat-user-text__mention--${token.type === 'plugin-mention' ? 'plugin' : 'skill'}`"
          :title="mentionTitle(token)"
          v-bind="resolveMention({
            kind: token.type === 'plugin-mention' ? 'plugin' : 'skill',
            id: mentionId(token, promptContent !== undefined),
            surface: 'message',
          })"
        />
      </template>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PromptPart, PluginSummary, SkillSummary } from '@korus-dev/multi-agent-sdk';
import { useMentionPresentation } from './mention-presentation';
import ChatMentionChip from './ChatMentionChip.vue';
import { mentionId, parseAuthoredUserText, type UserTextToken } from './user-text';
import type { ComposerMentionGroup } from './composer-mentions-custom';

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
const props = withDefaults(defineProps<{
  content: string;
  promptContent?: readonly PromptPart[];
  mentionGroups?: readonly ComposerMentionGroup[];
  plugins?: readonly PluginSummary[];
  skills?: readonly SkillSummary[];
}>(), {
  plugins: () => [],
  mentionGroups: () => [],
  skills: () => [],
});
// Stryker restore all

const resolveMention = useMentionPresentation();
const tokens = computed(() => parseAuthoredUserText(props.content, props.promptContent, props.plugins, props.skills, props.mentionGroups));

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
defineSlots<{
  mention(props: {
    group: Extract<UserTextToken, { type: 'custom-mention' }>['group'];
    item: Extract<UserTextToken, { type: 'custom-mention' }>['item'];
    surface: 'message';
    token: Extract<UserTextToken, { type: 'custom-mention' }>;
  }): unknown;
}>();
// Stryker restore all

function mentionTitle(token: Extract<UserTextToken, { type: 'plugin-mention' | 'skill-mention' }>): string {
  if (token.type === 'plugin-mention') {
    return token.plugin?.shortDescription || token.displayName;
  }
  return token.skill?.shortDescription || token.skill?.description || token.displayName;
}
</script>

<style scoped>
.chat-user-text {
  --chat-mention-tint: 70%;
  white-space: normal;
  overflow-wrap: anywhere;
}

.chat-user-text__mention {
  vertical-align: -2px;
}
</style>
