<template>
  <slot v-if="block.type === 'user-text'" name="text" :block="block" :content="block.content" user>
    <ChatUserText
      class="chat-message-block chat-message-block--text"
      :content="block.content"
      :prompt-content="block.promptContent"
      :mention-groups="mentionGroups"
      :plugins="plugins"
      :skills="skills"
    >
      <template v-if="$slots.mention" #mention="scope"><slot name="mention" v-bind="scope" /></template>
    </ChatUserText>
  </slot>
  <slot v-else-if="block.type === 'text'" name="text" :block="block" :content="block.content" :user="false">
    <div
      class="agent-ui-theme chat-message-block chat-message-block--text agent-ui-markdown"
      @click="copyCodeBlock"
    >
      <div v-for="chunk in markdownChunks" :key="chunk.start" class="chat-markdown-chunk" v-html="chunk.html" />
    </div>
  </slot>
  <div
    v-else-if="block.type === 'reasoning'"
    class="agent-ui-theme chat-message-block chat-message-block--reasoning agent-ui-markdown"
    @click="copyCodeBlock"
  >
    <div v-for="chunk in markdownChunks" :key="chunk.start" class="chat-markdown-chunk" v-html="chunk.html" />
  </div>
  <ChatHtmlBlock v-else-if="block.type === 'html'" :source="block.source" :title="block.title" :complete="block.complete" />
  <ChatCustomBlock v-else-if="block.type === 'custom'" :language="block.language" :code="block.code" :complete="block.complete" />
  <slot v-else-if="block.type === 'mermaid'" name="mermaid" :block="block" :code="block.code">
    <ChatMermaidBlock :code="block.code" />
  </slot>
  <slot v-else-if="block.type === 'visualization'" name="visualization" :block="block">
    <ChatVisualizationBlock
      :path="block.path"
      :title="block.title"
      @open-visualization="emit('open-visualization', $event)"
    />
  </slot>
  <slot v-else-if="block.type === 'media'" name="media" :block="block" :media="block.media">
    <ChatMediaBlock :media="block.media" :open-image="openImage" />
  </slot>
  <ChatQuestionRequest
    v-else-if="block.type === 'question'"
    :historical="block.historical"
    :answered-client-request-ids="answeredClientRequestIds"
    :request="block.request"
    @client-response="emit('client-response', $event)"
  />
  <slot
    v-else-if="block.type === 'attachment'"
    name="attachment"
    :attachment="block.attachment"
    :block="block"
  >
    <ChatAttachmentBlock :attachment="block.attachment" :open-image="openImage" />
  </slot>
  <slot v-else-if="block.type === 'tool'" name="tool" :block="block" :tool-call="block.toolCall">
    <ChatToolCall
      :answered-client-request-ids="answeredClientRequestIds"
      :show-tool-details="showToolDetails"
      :tool-call="block.toolCall"
      @cancel="emit('cancel')"
      @client-response="emit('client-response', $event)"
      @open-link="emit('open-link', $event)"
    />
  </slot>
  <slot v-else-if="block.type === 'tool-group'" name="tool" :block="block" :tool-calls="block.toolCalls">
    <ChatToolGroup
      :activity-title="block.activityTitle"
      :answered-client-request-ids="answeredClientRequestIds"
      :show-tool-details="showToolDetails"
      :tool-calls="block.toolCalls"
      @cancel="emit('cancel')"
      @client-response="emit('client-response', $event)"
      @open-link="emit('open-link', $event)"
    />
  </slot>
  <ChatWorkGroup
    v-else-if="block.type === 'work-group'"
    :active="block.active"
    :continuation="block.continuation"
    :final-started="block.finalStarted"
  >
    <template v-for="(child, index) in block.blocks" :key="child.type === 'tool' ? child.toolCall.id : `${child.type}-${index}`">
      <slot name="block" :block="child" :block-index="index">
        <ChatMessageBlock
          :answered-client-request-ids="answeredClientRequestIds"
          :block="child"
          :follow-ups-disabled="followUpsDisabled"
          :mention-groups="mentionGroups"
          :open-image="openImage"
          :plugins="plugins"
          :show-tool-details="showToolDetails"
          :skills="skills"
          @cancel="emit('cancel')"
          @client-response="emit('client-response', $event)"
          @open-link="emit('open-link', $event)"
          @open-visualization="emit('open-visualization', $event)"
          @send-follow-up="emit('send-follow-up', $event)"
        >
          <template v-if="$slots.block" #block="scope"><slot name="block" v-bind="scope" /></template>
          <template v-if="$slots.text" #text="scope"><slot name="text" v-bind="scope" /></template>
          <template v-if="$slots.tool" #tool="scope"><slot name="tool" v-bind="scope" /></template>
        </ChatMessageBlock>
      </slot>
    </template>
  </ChatWorkGroup>
  <ChatFollowUps
    v-else-if="block.type === 'follow-ups'"
    :disabled="followUpsDisabled"
    :prompts="block.prompts"
    @send-follow-up="emit('send-follow-up', $event)"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import ChatAttachmentBlock from './ChatAttachmentBlock.vue'
import ChatQuestionRequest from './ChatQuestionRequest.vue'
import ChatFollowUps from './ChatFollowUps.vue'
import ChatMediaBlock from './ChatMediaBlock.vue'
import ChatMermaidBlock from './ChatMermaidBlock.vue'
import ChatHtmlBlock from './ChatHtmlBlock.vue'
import ChatCustomBlock from './ChatCustomBlock.vue'
import ChatToolGroup from './ChatToolGroup.vue'
import ChatToolCall from './ChatToolCall.vue'
import ChatUserText from './ChatUserText.vue'
import ChatVisualizationBlock from './ChatVisualizationBlock.vue'
import ChatWorkGroup from './ChatWorkGroup.vue'
import { createIncrementalMarkdown } from './message-markdown'
import { escapeHtml } from './html-escape'
import { copyTextToClipboard } from './message-actions'
import { useChatTranslate } from './chat-i18n'
import type { MessageBlock, RenderedMessageBlock } from './message-blocks'
import type { ClientRequestResponse, ConversationLink } from './contracts'
import type { PluginSummary, SkillSummary } from '@korus-dev/multi-agent-sdk';
import type { MessageImageOpenHandler } from './message-image'
import type { ConversationVisualization } from './visualization'
import type { ComposerMentionGroup, ComposerMentionItem } from './composer-mentions-custom'
import { useHostCapabilities } from '../native-capabilities'

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
defineSlots<{
  block(props: { block: MessageBlock; blockIndex: number }): unknown
  attachment(props: {
    attachment: Extract<MessageBlock, { type: 'attachment' }>['attachment']
    block: Extract<MessageBlock, { type: 'attachment' }>
  }): unknown
  media(props: { block: Extract<MessageBlock, { type: 'media' }>; media: Extract<MessageBlock, { type: 'media' }>['media'] }): unknown
  mermaid(props: { block: Extract<MessageBlock, { type: 'mermaid' }>; code: string }): unknown
  mention(props: { group: ComposerMentionGroup; item: ComposerMentionItem; surface: 'message' }): unknown
  visualization(props: { block: Extract<MessageBlock, { type: 'visualization' }> }): unknown
  text(props: { block: Extract<MessageBlock, { type: 'text' | 'user-text' }>; content: string; user: boolean }): unknown
  tool(props: {
    block: Extract<MessageBlock, { type: 'tool' | 'tool-group' }>
    toolCall?: Extract<MessageBlock, { type: 'tool' }>['toolCall']
    toolCalls?: Extract<MessageBlock, { type: 'tool-group' }>['toolCalls']
  }): unknown
}>()

const props = withDefaults(defineProps<{
  block: RenderedMessageBlock
  answeredClientRequestIds?: ReadonlySet<string>
  followUpsDisabled?: boolean
  mentionGroups?: readonly ComposerMentionGroup[]
  openImage?: MessageImageOpenHandler
  plugins?: readonly PluginSummary[]
  showToolDetails?: boolean
  skills?: readonly SkillSummary[]
}>(), {
  showToolDetails: undefined,
})

const emit = defineEmits<{
  cancel: []
  'client-response': [response: ClientRequestResponse]
  'open-link': [link: ConversationLink]
  'open-visualization': [visualization: ConversationVisualization]
  'send-follow-up': [prompt: string]
}>()
// Stryker restore all

const t = useChatTranslate()
const hostCapabilities = useHostCapabilities()
const incrementalMarkdown = createIncrementalMarkdown()
const markdownChunks = computed(() => {
  const block = props.block
  if (block.type !== 'text' && block.type !== 'reasoning') return []
  const chunks = incrementalMarkdown(block.content, t('chat.code.copy'))
  if (block.type !== 'text' || block.phase !== 'partial_answer' || !block.deliveredAt) return chunks
  // Date parsing alone also accepts date-only strings and would invent a time of midnight.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(block.deliveredAt)) return chunks
  const last = chunks.at(-1)
  const delivered = new Date(block.deliveredAt)
  if (!last || !Number.isFinite(delivered.getTime()) || delivered.toISOString().slice(0, 19) !== block.deliveredAt.slice(0, 19)) return chunks

  // Put the time inside the final paragraph or list item, leaving cached Markdown and copied text untouched.
  const label = delivered.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const time = `<time class="chat-reply-time" datetime="${delivered.toISOString()}">${escapeHtml(label)}</time>`
  const html = last.html.replace(/((?:<\/(?:p|li|ol|ul|blockquote|h[1-6])>\s*)*)$/, time + '$1')
  return [...chunks.slice(0, -1), { ...last, html }]
})
const copyResetTimers = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>()

async function copyCodeBlock(event: MouseEvent) {
  const target = event.target instanceof Element ? event.target : null
  const button = target?.closest<HTMLButtonElement>('[data-chat-code-copy]')
  if (!button) return
  const code = button.closest('.chat-code-block')?.querySelector('pre code')?.textContent
  if (code === undefined) return

  await copyTextToClipboard(code, hostCapabilities)
  button.dataset.copied = 'true'
  button.setAttribute('aria-label', t('chat.code.copied'))
  button.title = t('chat.code.copied')
  const previousTimer = copyResetTimers.get(button)
  clearTimeout(previousTimer)
  copyResetTimers.set(button, setTimeout(() => {
    button.removeAttribute('data-copied')
    button.setAttribute('aria-label', t('chat.code.copy'))
    button.title = t('chat.code.copy')
    copyResetTimers.delete(button)
  }, 2_000))
}

onBeforeUnmount(() => {
  for (const timer of copyResetTimers.values()) clearTimeout(timer)
  copyResetTimers.clear()
})
</script>

<style scoped>
.chat-markdown-chunk {
  display: contents;
}

.chat-message-block--text {
  white-space: normal;
  overflow-wrap: anywhere;
}

.chat-message-block--text :deep(.chat-reply-time) {
  margin-inline-start: var(--space-3);
  color: var(--color-text-muted);
  font-size: 0.8em;
  white-space: nowrap;
}

.chat-message-block--reasoning {
  color: var(--color-text-muted);
  font-size: var(--font-size-14);
  font-weight: var(--font-weight-light);
  line-height: var(--line-height-20);
}

</style>
