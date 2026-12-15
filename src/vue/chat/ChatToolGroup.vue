<template>
  <ChatToolCall
    v-if="singleConfirmationToolCall"
    :answered-client-request-ids="answeredClientRequestIds"
    :tool-call="singleConfirmationToolCall"
    @cancel="emit('cancel')"
    @client-response="emit('client-response', $event)"
    @open-link="emit('open-link', $event)"
  />
  <section v-else class="agent-ui-theme chat-tool-group">
    <component
      v-if="rows.length === 0 || headerToolCall || completedToolCalls.length > 0"
      :is="canExpand && !headerToolCall ? 'button' : 'div'"
      class="chat-tool-group__header"
      data-appearance="text"
      :class="{ 'chat-tool-group__header--static': !canExpand, 'agent-ui-interactive': canExpand && !headerToolCall }"
      :type="canExpand && !headerToolCall ? 'button' : undefined"
      @click="toggleExpanded"
    >
      <ChatToolCall
        v-if="headerToolCall"
        class="chat-tool-group__active"
        summary-only
        :expandable="canExpand"
        :details-expanded="expanded"
        @toggle-details="toggleExpanded"
        :answered-client-request-ids="answeredClientRequestIds"
        :show-tool-details="toolDetailsEnabled"
        :tool-call="headerToolCall"
        @cancel="emit('cancel')"
        @client-response="emit('client-response', $event)"
        @open-link="emit('open-link', $event)"
      />
      <template v-else>
        <span
          class="chat-tool-group__title"
          :data-label="summary"
        >
          {{ summary }}
        </span>
        <span v-if="lineDiff" class="chat-tool-group__diff" aria-label="Total line changes">
          <ChatAnimatedDiffStat
            v-if="lineDiff.addedLines"
            kind="added"
            label="Total added lines"
            :value="lineDiff.addedLines"
          />
          <ChatAnimatedDiffStat
            v-if="lineDiff.removedLines"
            kind="deleted"
            label="Total removed lines"
            :value="lineDiff.removedLines"
          />
        </span>
        <component v-if="canExpand" :is="expanded ? ChevronUp : ChevronDown" class="chat-tool-group__chevron" :size="15" />
      </template>
    </component>

    <ChatFoldTransition :open="expanded">
      <div class="chat-tool-group__body">
        <ChatToolCall
          v-for="toolCall in completedToolCalls"
          :key="toolCall.id"
          :answered-client-request-ids="answeredClientRequestIds"
          :headerless="isSingleTool"
          :show-tool-details="toolDetailsEnabled"
          :tool-call="toolCall"
          @cancel="emit('cancel')"
          @client-response="emit('client-response', $event)"
          @open-link="emit('open-link', $event)"
        />
      </div>
    </ChatFoldTransition>

    <TransitionGroup
      v-if="statusContainerVisible"
      name="chat-tool-group-running"
      tag="div"
      class="chat-tool-group__running"
      :class="{ 'chat-tool-group__running--after-completed': expanded }"
      aria-live="polite"
      @before-leave="captureStatusHeight"
      @after-leave="hideEmptyStatusContainer"
    >
      <div
        v-for="toolCall in statusToolCalls"
        :key="toolCall.id"
        class="chat-tool-group__running-item"
        :data-running-group="groupTitle in toolCall && isActiveToolCall(toolCall) || undefined"
      >
        <div class="chat-tool-group__running-item-content">
          <ChatToolCall
            class="chat-tool-group__active"
            :summary-only="!toolDetailsEnabled"
            :answered-client-request-ids="answeredClientRequestIds"
            :show-tool-details="toolDetailsEnabled"
            :tool-call="toolCall"
            @cancel="emit('cancel')"
            @client-response="emit('client-response', $event)"
            @open-link="emit('open-link', $event)"
          />
        </div>
      </div>
    </TransitionGroup>
  </section>
</template>

<script setup lang="ts">
import { ChevronDown, ChevronUp } from '../shared/icons/app-icons'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import type { ClientRequestResponse } from './contracts'
import type { ConversationLink } from './contracts'
import ChatAnimatedDiffStat from './ChatAnimatedDiffStat.vue'
import ChatFoldTransition from './ChatFoldTransition.vue'
import ChatToolCall from './ChatToolCall.vue'
import { getToolGroupLineDiff, parseToolStatusDescriptor } from './tool-status'
import type { MessageToolCall } from './types'
import { getMessageToolCallArgs } from './types'
import { defaultToolPresentationResolver, groupTitle, pendingApprovalItemsKey, streamingToolIdKey, useToolPresentation, type ToolPresentation } from './tool-presentation'
import { useToolCallDetails } from './tool-call-details'

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
const props = withDefaults(defineProps<{
  activityTitle?: string
  answeredClientRequestIds?: ReadonlySet<string>
  showToolDetails?: boolean
  toolCalls: MessageToolCall[]
}>(), {
  showToolDetails: undefined,
})
const emit = defineEmits<{
  cancel: []
  'client-response': [response: ClientRequestResponse]
  'open-link': [link: ConversationLink]
}>()
// Stryker restore all

const expanded = ref(false)
function captureStatusHeight(element: Element) {
  if (element.hasAttribute('data-running-group')) element.setAttribute('hidden', '')
  else (element as HTMLElement).style.setProperty('--tool-status-height', `${element.getBoundingClientRect().height}px`)
}
const recentlyCompletedIds = ref<ReadonlySet<string>>(new Set())
const recentCompletionTimers = new Map<string, ReturnType<typeof setTimeout>>()
const recentCompletionRetentionMs = 3_000
const providedToolDetails = useToolCallDetails()
const toolDetailsEnabled = computed(() => props.showToolDetails ?? providedToolDetails.value)

const present = useToolPresentation()
const streamingId = inject(streamingToolIdKey, undefined)
const approvals = inject(pendingApprovalItemsKey, undefined)
const runs = computed(() => {
  if (toolDetailsEnabled.value || present === defaultToolPresentationResolver) return
  const result: { group?: ToolPresentation['group'], calls: MessageToolCall[] }[] = []
  for (const toolCall of props.toolCalls) {
    const { id, itemId, kind, metadata, state, status } = toolCall
    const descriptor = parseToolStatusDescriptor(status)
    const group = (state === 'running' || state === 'completed') && !approvals?.value.has(itemId ?? id)
      && !descriptor?.params?.requestId && !metadata?.requestId && descriptor?.action !== 'confirm_tool'
      ? present({ toolCall, descriptor, kind, metadata })?.group : undefined
    const last = result.at(-1)
    if (group && last?.group?.key === group.key) last.calls.push(toolCall)
    else result.push({ group, calls: [toolCall] })
  }
  return result
})
const liveTail = computed(() => {
  const tail = runs.value?.at(-1)
  if (tail?.group && (!streamingId || streamingId.value === tail.calls.at(-1)?.id)) return tail.calls
})
const inFlight = computed(() => liveTail.value?.some(isActiveToolCall))
const settling = ref(false)
watch([inFlight, () => props.toolCalls.length], ([active, size], [wasActive, oldSize], onCleanup) => {
  settling.value = active === false && (size > oldSize || (size === oldSize && !!wasActive))
  if (!settling.value) return
  const timer = setTimeout(() => { settling.value = false }, 300)
  onCleanup(() => clearTimeout(timer))
}, { flush: 'sync' })

const rows = computed<MessageToolCall[]>(() => runs.value?.flatMap(({ group, calls }) => {
  if (!group) return calls
  const first = calls[0]!
  if (calls === liveTail.value && (inFlight.value || settling.value)) {
    return [{ ...first, state: 'running' as const, done: false, [groupTitle]: group.runningTitle }]
  }
  const completed = calls.filter(call => !isActiveToolCall(call))
  if (!completed.length) return []
  const row = { ...completed[0]!, id: first.id }
  return completed.length === 1 ? [row] : [{ ...row, [groupTitle]: group.completedTitle(completed.length) }]
}) ?? props.toolCalls)

const isSingleTool = computed(() => rows.value.length === 1)
const singleConfirmationToolCall = computed(() => {
  const first = rows.value[0]
  return isSingleTool.value && first && isConfirmationTool(first) ? first : undefined
})
const completedToolCalls = computed(() => rows.value.filter((toolCall) => !isActiveToolCall(toolCall)))
const headerToolCall = computed(() => (
  !props.activityTitle && isSingleTool.value && completedToolCalls.value.length === 1
    ? rows.value[0]
    : undefined
))
const statusToolCalls = computed(() => rows.value.filter((toolCall) => (
  isActiveToolCall(toolCall)
  || (
    !expanded.value
    && recentlyCompletedIds.value.has(toolCall.id)
    && headerToolCall.value?.id !== toolCall.id
  )
)))
const statusContainerVisible = ref(statusToolCalls.value.length > 0)
const lineDiff = computed(() => getToolGroupLineDiff(props.toolCalls))
const canExpand = computed(() => (
  Boolean(props.activityTitle)
  || rows.value.length > 1
  || (toolDetailsEnabled.value && rows.value.some(hasToolDetails))
))
const summary = computed(() => {
  if (completedToolCalls.value.length > 0) {
    const completed = `${formatActions(completedToolCalls.value.length)} done`
    return props.activityTitle ? `${props.activityTitle} · ${completed}` : completed
  }

  return props.activityTitle ?? 'No actions'
})

watch(
  () => new Map(rows.value.map(call => [call.id, isActiveToolCall(call)])),
  (current, previous) => {
    for (const [id, active] of current) {
      if (active) clearRecentCompletion(id)
      else if (previous.get(id)) retainCompletedTool(id)
    }
    for (const id of recentlyCompletedIds.value) {
      if (!current.has(id)) clearRecentCompletion(id)
    }
  },
  { flush: 'sync' },
)

watch(
  [() => statusToolCalls.value.length, expanded, () => headerToolCall.value?.id],
  ([statusCount, isExpanded, headerId]) => {
    if (statusCount > 0) {
      statusContainerVisible.value = true
    } else if (isExpanded || headerId) {
      statusContainerVisible.value = false
    }
  },
  { flush: 'sync' },
)

onBeforeUnmount(() => {
  for (const timer of recentCompletionTimers.values()) clearTimeout(timer)
  recentCompletionTimers.clear()
})

function toggleExpanded() {
  if (!canExpand.value) return
  expanded.value = !expanded.value
}

function formatActions(count: number) {
  return `${count} ${count === 1 ? 'action' : 'actions'}`
}

function retainCompletedTool(id: string) {
  recentlyCompletedIds.value = new Set(recentlyCompletedIds.value).add(id)
  recentCompletionTimers.set(id, setTimeout(() => clearRecentCompletion(id), recentCompletionRetentionMs))
}

function clearRecentCompletion(id: string) {
  const timer = recentCompletionTimers.get(id)
  clearTimeout(timer)
  recentCompletionTimers.delete(id)
  if (!recentlyCompletedIds.value.has(id)) return
  const next = new Set(recentlyCompletedIds.value)
  next.delete(id)
  recentlyCompletedIds.value = next
}

function hideEmptyStatusContainer() {
  if (statusToolCalls.value.length === 0) statusContainerVisible.value = false
}

function isActiveToolCall(toolCall: MessageToolCall) {
  return !toolCall.done && toolCall.state !== 'completed'
}

function isConfirmationTool(toolCall: MessageToolCall) {
  const descriptor = parseToolStatusDescriptor(toolCall.status)
  return (
    (descriptor?.source === 'mcp' || descriptor?.source === 'home') &&
    typeof descriptor.params?.requestId === 'string' &&
    toolCall.state === 'running'
  )
}

function hasToolDetails(toolCall: MessageToolCall) {
  return getMessageToolCallArgs(toolCall) !== undefined
    || (toolCall.result !== undefined && toolCall.result !== null)
}
</script>

<style scoped>
.chat-tool-group__header { -webkit-user-select: none; user-select: none; }
.chat-tool-group {
  width: 100%;
  min-width: 0;
  padding: var(--space-1) 0;
  color: var(--color-text-muted);
}

.chat-tool-group__header {
  display: inline-flex;
  align-items: center;
  gap: var(--space-4);
  max-width: 100%;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  --agent-ui-state-rest-foreground: var(--color-text-muted);
  font: inherit;
  text-align: left;
}

.chat-tool-group__header--static {
  cursor: default;
}

.chat-tool-group__icon,
.chat-tool-group__chevron {
  flex: 0 0 auto;
  width: 15px;
  height: 15px;
  color: var(--color-text-muted);
}

.chat-tool-group__icon--running {
  animation: chat-tool-group-square-pulse 1.2s ease-in-out infinite;
}

.chat-tool-group__active {
  flex: 1 1 auto;
  min-width: 0;
}

.chat-tool-group__running {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
  padding-top: var(--space-2);
}

.chat-tool-group__running-item {
  min-height: var(--line-height-20);
  height: auto;
  overflow: hidden;
}

.chat-tool-group__running-item-content {
  min-height: var(--line-height-20);
  min-width: 0;
}

.chat-tool-group-running-leave-active {
  min-height: 0;
  height: var(--tool-status-height);
  transition:
    height 320ms cubic-bezier(0.4, 0, 0.2, 1),
    opacity 320ms ease;
}

.chat-tool-group-running-leave-active > .chat-tool-group__running-item-content {
  transition: transform 320ms cubic-bezier(0.4, 0, 0.2, 1);
}

.chat-tool-group-running-leave-to {
  height: 0;
  opacity: 0.3;
}

.chat-tool-group-running-leave-to > .chat-tool-group__running-item-content {
  transform: translateY(-100%);
}

.chat-tool-group__running--after-completed {
  padding-top: calc(var(--space-2) + (var(--space-1) * 2));
}

.chat-tool-group__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-size-15);
  line-height: var(--line-height-20);
  font-weight: var(--font-weight-light);
}

.chat-tool-group__diff {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-2);
}

.chat-tool-group__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
  padding-top: var(--space-2);
}

.chat-tool-group__body .chat-tool-call:only-of-type:deep() .chat-tool-call__body {
  padding-top: 0;
}

@media (prefers-reduced-motion: reduce) {
  .chat-tool-group-running-leave-active,
  .chat-tool-group-running-leave-active > .chat-tool-group__running-item-content {
    transition: none;
  }
}

@keyframes chat-tool-group-square-pulse {
  0%,
  100% {
    opacity: 0.55;
    transform: scale(0.88);
  }

  50% {
    opacity: 1;
    transform: scale(1);
  }
}

</style>
