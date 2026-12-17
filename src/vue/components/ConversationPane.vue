<template>
  <section
    ref="paneElement"
    class="agent-ui-theme agent-ui-conversation-pane"
    data-agent-ui-surface="canvas"
    :aria-busy="effectiveTranscriptBusy || effectiveHistoryLoading"
    :aria-label="ariaLabel"
    :data-agent-ui-generating="effectiveTranscriptBusy ? 'true' : undefined"
    @click="handleConversationClick"
    @dragover="handleDragOver"
    @drop="handleDrop"
    @paste.capture="handlePaste"
  >
    <ConversationHistoryLoader
      v-if="showHistoryLoader"
      class="agent-ui-conversation-pane__history-loader"
    />

    <WorkbenchLayout
      v-else
      class="agent-ui-conversation-pane__layout"
      scroll-mode="child"
    >
      <MessageListView
        :source-slots="$slots"
        v-if="started"
        ref="messageList"
        class="agent-ui-conversation-pane__messages"
        data-agent-ui-surface="content"
        :actions-disabled="effectiveActionsDisabled"
        :active-turn-id="effectiveActiveTurnId"
        :answered-client-request-ids="displayAnsweredClientRequestIds"
        :aria-label="ariaLabel"
        :busy="effectiveTranscriptBusy"
        :can-delete-turn="effectiveCanDeleteTurn"
        :can-edit-turn="effectiveCanEditTurn"
        :can-fork-turn="effectiveCanForkTurn"
        :can-retry-turn="effectiveCanRetryTurn"
        :deleting-turn-id="deletingTurnId"
        :empty-label="emptyTitle"
        :follow-ups-disabled="effectiveFollowUpsDisabled"
        :has-older-messages="effectiveHasOlderHistory"
        :hidden-client-request-ids="hiddenQuestionRequestIds"
        :render-strategy="effectiveRenderStrategy"
        :work-phases="effectiveCapabilities.workPhases"
        :loading-older-messages="effectiveLoadingOlderHistory"
        :initial-message-batch-size="initialMessageBatchSize"
        :message-batch-size="messageBatchSize"
        :message-text-selection="messageTextSelection"
        :messages="effectiveMessages"
        :mention-groups="effectiveMentionGroups"
        :open-image="openImage"
        :plugins="effectivePlugins"
        :presentation="effectivePresentation"
        :reset-key="effectiveConversationKey"
        :scroll-to-bottom-label="scrollToBottomLabel"
        :show-tool-details="showToolDetails"
        :skills="effectiveSkills"
        :tool-visibility="toolVisibility"
        :transform-message="dismissedQuestionIds.size > 0 || activeComposerRequestItemIds.size > 0 || activeComposerConfirmationRequestIds.size > 0 ? transformTranscriptMessage : transformMessage"
        :turns="effectiveTurns"
        @cancel="cancel"
        @client-response="respondToClientRequest"
        @copy-message="copyMessage"
        @delete-turn="deleteTurn"
        @edit-turn="editTurn"
        @fork-turn="forkTurn"
        @load-older-messages="loadOlderHistory"
        @load-turn-history="loadTurnHistory"
        @message-text-selection-change="emit('messageTextSelectionChange', $event)"
        @open-link="handleConversationLink"
        @open-visualization="handleVisualization"
        @quote-message="quoteMessage"
        @retry-turn="retryTurn"
        @send-follow-up="sendFollowUp"
      />

      <div v-else class="agent-ui-conversation-pane__hero">
        <slot name="empty" :title="emptyTitle" :description="emptyDescription">
          <div class="agent-ui-conversation-pane__hero-copy">
            <h1>{{ emptyTitle }}</h1>
            <p v-if="emptyDescription">{{ emptyDescription }}</p>
          </div>
        </slot>
      </div>

      <template #footer>
        <footer ref="footerElement" class="agent-ui-conversation-pane__footer">
          <slot v-if="$slots['composer-replacement']" name="composer-replacement" />
          <template v-else>
          <p v-if="effectiveError" class="agent-ui-conversation-pane__error" role="alert">{{ effectiveError }}</p>
          <div v-if="activeApproval" class="agent-ui-conversation-pane__approvals">
            <slot name="approval" :approval="activeApproval">
              <ApprovalPrompt
                :key="activeApproval.id"
                :approval="activeApproval"
                :disabled="effectiveDisabled"
                @resolve="(decision, scope) => resolveApproval(activeApproval!.id, decision, scope)"
              />
            </slot>
          </div>
          <ChatConfirmationRequest
            v-else-if="activeConfirmation"
            :key="activeConfirmation.id"
            class="agent-ui-conversation-pane__confirmation-composer"
            :request="activeConfirmation"
            @client-response="respondToClientRequest"
          />
          <ChatQuestionRequest
            v-else-if="expandedQuestionRequest"
            :key="expandedQuestionRequest.id"
            class="agent-ui-conversation-pane__question-composer"
            :answered-client-request-ids="displayAnsweredClientRequestIds"
            :request="expandedQuestionRequest"
            @client-response="respondToClientRequest"
          />
          <template v-else>
          <slot name="before-composer" />
          <ChatComposerShelf
            class="agent-ui-conversation-pane__composer-shelf"
            :disabled="effectiveDisabled"
            :goal="effectiveGoal"
            :presentation="effectivePresentation.shelf"
            :queued-prompts="effectiveQueuedPrompts"
            :queued-prompt-edit-disabled="localDraft.length > 0"
            :queued-prompt-steer-disabled="!effectiveCapabilities.steerPrompt"
            :turn-git-diff="effectiveTurnGitDiff"
            @clear-goal="clearGoal"
            @delete-queued-prompt="deleteQueuedPrompt"
            @edit-queued-prompt="editQueuedPrompt"
            @edit-goal="editGoal"
            @steer-queued-prompt="steerQueuedPrompt"
          >
            <template v-if="$slots['composer-drawers']" #drawers="scope">
              <slot name="composer-drawers" v-bind="scope" />
            </template>
            <template v-if="$slots['composer-shelf-actions']" #actions="scope">
              <slot name="composer-shelf-actions" v-bind="scope" />
            </template>
          </ChatComposerShelf>
          <Composer
            :key="effectiveConversationKey ?? 'no-conversation'"
            ref="composer"
            class="agent-ui-conversation-pane__composer"
            :autofocus="autofocus"
            :attach-enabled="effectiveAttachEnabled"
            :capabilities="effectiveCapabilities"
            :can-continue-interrupted-turn="canContinueInterruptedTurn"
            :commands="effectiveCommands"
            :composer-state="localComposerState"
            :context-usage="effectiveContextUsage"
            :disabled="effectiveDisabled"
            :draft="localDraft"
            :empty-send-prompt="emptySendPrompt"
            :follow-up-behavior="effectiveFollowUpBehavior"
            :files="effectiveFiles"
            :has-attachments="selectedAttachments.length > 0"
            :has-external-content="hasComposerContext"
            :interrupt-armed="escapeInterruptArmed"
            :plugins="effectivePlugins"
            :prompt-history="effectivePromptHistory"
            :prompt-history-loading="promptHistoryLoading"
            :queued-prompt-id="effectiveQueuedPrompts[0]?.id ?? null"
            :is-sending="effectiveBusy"
            :leading-menu-items="effectiveLeadingMenuItems"
            :menu-items="effectiveMenuItems"
            :mention-groups="effectiveMentionGroups"
            :model-catalog-status="effectiveModelCatalogStatus"
            :models="effectiveModels"
            :placeholder="effectivePlaceholder"
            :suggested-prompt="effectiveSuggestedPrompt"
            :permission="effectivePermission"
            :plan-mode="effectivePlanMode"
            :presentation="effectivePresentation"
            :selected-model-id="effectiveSelectedModelId"
            :selected-reasoning-effort="effectiveSelectedReasoningEffort"
            :selected-service-tier="effectiveSelectedServiceTier"
            :harnesses="effectiveHarnesses"
            :harness="effectiveHarness"
            :skill-catalog-status="effectiveSkillCatalogStatus"
            :skills="effectiveSkills"
            :transcribe-audio="transcribeAudio"
            @error="handleComposerError"
            @attach="selectAttachments"
            @continue-interrupted-turn="continueInterruptedTurn"
            @interrupt="interrupt"
            @menu-select="menuSelect"
            @mention-select="mentionSelect"
            @request-skills="requestSkills"
            @select-permission="selectPermission"
            @send="submit"
            @steer="steer"
            @steer-queued-prompt="steerQueuedPrompt"
            @update:model-id="updateModelId"
            @update:model-selection="dispatchControllerAction('updateSettings', $event)"
            @update:composer-state="updateComposerState"
            @update:plan-mode="updatePlanMode"
            @update:reasoning-effort="updateReasoningEffort"
            @update:service-tier="updateServiceTier"
            @update:harness="updateHarness"
          >
            <template #before-meta>
              <span
                v-if="pendingQuestionRequests.length > 0"
                class="agent-ui-conversation-pane__pending-question"
              >
                <button
                  class="agent-ui-conversation-pane__pending-question-cancel agent-ui-interactive"
                  data-appearance="text"
                  type="button"
                  aria-label="Cancel pending question"
                  @click="cancelPendingQuestion(pendingQuestionRequests[0]!.id)"
                >
                  <MessageQuestionIcon class="agent-ui-conversation-pane__pending-question-icon" aria-hidden="true" />
                  <CircleXIcon class="agent-ui-conversation-pane__pending-question-remove" aria-hidden="true" />
                </button>
                <button
                  class="agent-ui-conversation-pane__pending-question-open agent-ui-interactive"
                  data-appearance="text"
                  type="button"
                  :aria-label="pendingQuestionRequests.length === 1 ? 'Pending question' : `${pendingQuestionRequests.length} pending questions`"
                  @click="openedQuestionId = pendingQuestionRequests[0]!.id"
                >
                  {{ pendingQuestionRequests.length === 1 ? 'Pending question' : `${pendingQuestionRequests.length} pending questions` }}
                </button>
              </span>
            </template>
            <template #before>
              <div
                v-if="selectedAttachments.length > 0"
                class="agent-ui-conversation-pane__attachments"
                aria-label="Prompt attachments"
              >
                <div
                  v-for="(attachment, index) in selectedAttachments"
                  :key="attachment.id"
                  class="agent-ui-conversation-pane__attachment"
                >
                  <img
                    v-if="attachment.previewUrl"
                    class="agent-ui-conversation-pane__attachment-preview"
                    :src="attachment.previewUrl"
                    :alt="attachment.name"
                  >
                  <span v-else class="agent-ui-conversation-pane__attachment-file" aria-hidden="true">📎</span>
                  <span class="agent-ui-conversation-pane__attachment-name" :title="attachment.name">
                    {{ attachment.name }}
                  </span>
                  <span class="agent-ui-conversation-pane__attachment-actions">
                    <slot
                      name="composer-attachment-actions"
                      :attachments="selectedAttachments"
                      :index="index"
                      :disabled="effectiveDisabled"
                    />
                    <button
                      type="button"
                      class="agent-ui-conversation-pane__attachment-remove agent-ui-interactive"
                      :aria-label="`Remove ${attachment.name}`"
                      :disabled="effectiveDisabled"
                      @click="removeAttachment(attachment.id)"
                    >
                      <XIcon aria-hidden="true" />
                    </button>
                  </span>
                </div>
              </div>
              <slot name="composer-context" :disabled="effectiveDisabled" />
            </template>
            <template v-if="$slots['menu-icon']" #menu-icon="scope"><slot name="menu-icon" v-bind="scope" /></template>
            <template v-if="$slots['menu-item']" #menu-item="scope"><slot name="menu-item" v-bind="scope" /></template>
            <template v-if="$slots['suggestion-item']" #suggestion-item="scope"><slot name="suggestion-item" v-bind="scope" /></template>
            <template v-if="$slots.mention" #mention="scope"><slot name="mention" v-bind="scope" /></template>
            <template v-if="$slots['composer-after-input']" #after-input><slot name="composer-after-input" /></template>
            <template v-if="$slots['composer-after']" #after><slot name="composer-after" /></template>
          </Composer>
          <slot name="after-composer" />
          </template>
          </template>
        </footer>
      </template>
    </WorkbenchLayout>
  </section>
</template>

<script setup lang="ts" generic="Payload = unknown">
import { parseToolStatusDescriptor } from '../chat/tool-status';
import type { AgentRequest, AgentRequestResponse } from '@korus-dev/multi-agent-sdk';
import { requestResponseFromApproval, requestResponseFromClientResponse } from '../session-request-response';
import { questionPayload, isQuestionRequest, isConfirmationRequest, type ConversationRequest } from '../chat/conversation-request';
import { computed, nextTick, provide, ref, shallowReactive, watch } from 'vue';
import { promptContentDispatchText } from '@korus-dev/multi-agent-sdk/prompt';
import type { ConversationRenderStrategy } from '../chat/contracts';
import type { PromptReferenceAttachment, ProviderApprovalRequest, ProviderApprovalDecision, ProviderApprovalScope, PluginSummary, Turn, ReferenceSendPromptOptions } from '@korus-dev/multi-agent-sdk';
import type { HostAttachment } from '@korus-dev/agent-ui-sdk/host';
import type { ComposerMenuItem, ComposerMenuSelectableItem } from '../composer-menu';
import type {
  ConversationPaneActions,
  ConversationPaneControllerSource,
  ConversationPaneState,
} from '../conversation-pane-controller';
import { resolveConversationPaneValue } from '../conversation-pane-controller';
import type { ChatMessage, MessageToolCall } from '../chat/types';
import type { ToolVisibility } from '../chat/tool-visibility';
import type { MessageBlock } from '../chat/message-blocks';
import type {
  MessageImage,
  MessageImageContext,
  MessageImageOpenHandler,
} from '../chat/message-image';
import type {
  ConversationVisualization,
  ConversationVisualizationOpenHandler,
} from '../chat/visualization';
import type { MessageTextSelection } from '../chat/message-text-selection';
import { stripMessageContext } from '../chat/message-blocks';
import type { QueuedChatPrompt } from '../chat/queued-prompts';
import { renderedChatMessage, type ConversationMessageInput } from '../chat/renderer-message-adapter';
import type {
  ContextUsage,
  FileSearchItem,
  PermissionOption,
  Capabilities,
  CommandSummary,
  ConversationPresentation,
  ModelOption,
  SkillSummary,
  ClientRequestResponse,
  ChatTranscription,
  ConversationLink,
  ReasoningEffort,
  ThreadGoal,
  TurnGitDiff,
} from '../chat/contracts';
import { resolveConversationPresentation } from '../chat/contracts';
import { provideImagePreviewReader } from '../chat/host-image-previews';
import { defaultCapabilities } from '../chat/default-capabilities';
import { composerCommandsWithGoals } from '../chat/composer-goal-commands';
import { conversationLinkFromHref } from '../chat/conversation-links';
import {
  ingestAttachments,
  pickAttachments,
  useHostCapabilities,
  type AttachmentIngester,
  type AttachmentPicker,
} from '../native-capabilities';
import type { ComposerState } from '../composer-state';
import type { ComposerMentionGroup, ComposerMentionItem } from '../chat/composer-mentions-custom';
import { normalizeComposerState } from '../composer-state';
import { useConversationEscapeInterrupt } from '../chat/use-conversation-escape-interrupt';
import { CircleXIcon, MessageQuestionIcon, X as XIcon } from '../shared/icons/app-icons';
import ChatQuestionRequest from '../chat/ChatQuestionRequest.vue';
import ChatConfirmationRequest from '../chat/ChatConfirmationRequest.vue';
import ChatComposerShelf from '../chat/ChatComposerShelf.vue';
import { pendingApprovalItemsKey } from '../chat/tool-presentation';
import { questionResponsesKey } from '../chat/message-work-state';
import Composer from './Composer.vue';
import type { HarnessChoice } from './HarnessModelSelector.vue';
import ApprovalPrompt from './ApprovalPrompt.vue';
import ConversationHistoryLoader from './ConversationHistoryLoader.vue';
import MessageListView from './MessageListView';
import WorkbenchLayout from './WorkbenchLayout.vue';

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
const props = withDefaults(defineProps<{
  ariaLabel?: string;
  actionsDisabled?: boolean;
  activeTurnId?: string | null;
  answeredClientRequestIds?: ReadonlySet<string>;
  /** Pending requests the person answers: approvals, questions and tool confirmations. */
  requests?: readonly AgentRequest[];
  permissions?: readonly PermissionOption[];
  attachEnabled?: boolean;
  attachments?: readonly HostAttachment[];
  autofocus?: boolean;
  capabilities?: Capabilities;
  /** Controlled state/actions adapter. When supplied, it takes precedence over controlled prop inputs. */
  controller?: ConversationPaneControllerSource<Payload>;
  busy?: boolean;
  canDeleteTurn?: boolean;
  canEditTurn?: boolean;
  canForkTurn?: boolean;
  canRetryTurn?: boolean;
  commands?: readonly CommandSummary[];
  composerState?: ComposerState;
  contextUsage?: ContextUsage | null;
  conversationKey?: string | number | null;
  disabled?: boolean;
  emptySendPrompt?: string;
  followUpBehavior?: 'queue' | 'steer';
  emptyDescription?: string;
  emptyTitle?: string;
  error?: string | null;
  escapeInterrupt?: boolean;
  files?: readonly FileSearchItem[];
  followUpsDisabled?: boolean;
  goal?: ThreadGoal | null;
  hasComposerContext?: boolean;
  hasOlderHistory?: boolean;
  historyLoading?: boolean;
  renderStrategy?: ConversationRenderStrategy;
  /** @deprecated Use renderStrategy instead. */
  lazyMessages?: boolean;
  initialMessageBatchSize?: number;
  loadingOlderHistory?: boolean;
  messageBatchSize?: number;
  messageTextSelection?: boolean;
  leadingMenuItems?: readonly ComposerMenuItem<Payload>[];
  menuItems?: readonly ComposerMenuItem<Payload>[];
  mentionGroups?: readonly ComposerMentionGroup<Payload>[];
  messages?: readonly (ChatMessage | ConversationMessageInput)[];
  turns?: readonly Turn[];
  modelCatalogStatus?: 'notLoaded' | 'loading' | 'loaded' | 'error';
  models?: readonly ModelOption[];
  modelValue?: string;
  openImage?: MessageImageOpenHandler;
  openConversationLink?: (link: ConversationLink) => void | Promise<void>;
  openVisualization?: ConversationVisualizationOpenHandler;
  pickAttachments?: AttachmentPicker;
  ingestAttachments?: AttachmentIngester;
  placeholder?: string;
  suggestedPrompt?: string;
  promptHistory?: readonly string[];
  readPromptHistory?: () => readonly string[] | Promise<readonly string[]>;
  permission?: string | null;
  planMode?: boolean;
  plugins?: readonly PluginSummary[];
  presentation?: ConversationPresentation;
  queuedPrompts?: readonly QueuedChatPrompt[];
  selectedModelId?: string | null;
  selectedReasoningEffort?: ReasoningEffort | null;
  selectedServiceTier?: string | null;
  harnesses?: readonly HarnessChoice[];
  harness?: string;
  scrollToBottomLabel?: string;
  showToolDetails?: boolean;
  skillCatalogStatus?: 'notLoaded' | 'loading' | 'loaded' | 'error';
  skills?: readonly SkillSummary[];
  transformMessage?: (message: ChatMessage | ConversationMessageInput, index: number) => ChatMessage | ConversationMessageInput;
  transcribeAudio?: ChatTranscription;
  toolVisibility?: ToolVisibility;
  turnGitDiff?: TurnGitDiff | null;
}>(), {
  ariaLabel: 'Conversation',
  attachEnabled: true,
  attachments: () => [],
  escapeInterrupt: true,
  autofocus: false,
  busy: undefined,
  canDeleteTurn: true,
  canEditTurn: true,
  canForkTurn: false,
  canRetryTurn: true,
  disabled: undefined,
  emptyDescription: '',
  emptyTitle: 'Start a conversation',
  historyLoading: undefined,
  lazyMessages: undefined,
  initialMessageBatchSize: 50,
  leadingMenuItems: () => [],
  messageBatchSize: 25,
  menuItems: () => [],
  modelValue: '',
  planMode: undefined,
  showToolDetails: undefined,
  scrollToBottomLabel: 'Scroll to bottom',
});

defineSlots<{
  'after-composer'(): unknown;
  approval(props: { approval: ProviderApprovalRequest }): unknown;
  'before-composer'(): unknown;
  'composer-replacement'(): unknown;
  'composer-after'(): unknown;
  'composer-after-input'(): unknown;
  'composer-attachment-actions'(props: {
    attachments: readonly HostAttachment[];
    disabled: boolean;
    index: number;
  }): unknown;
  'composer-context'(props: { disabled: boolean }): unknown;
  'composer-drawers'(props: { disabled: boolean }): unknown;
  'composer-shelf-actions'(props: { disabled: boolean }): unknown;
  empty(props: { description: string; title: string }): unknown;
  'menu-icon'(props: { item: ComposerMenuItem<Payload> }): unknown;
  'menu-item'(props: { item: ComposerMenuItem<Payload> }): unknown;
  mention(props: {
    group: ComposerMentionGroup;
    item: ComposerMentionItem;
    surface: 'composer' | 'message';
  }): unknown;
  'suggestion-item'(props: {
    active: boolean;
    group: ComposerMentionGroup;
    item: ComposerMentionItem;
    surface: string;
  }): unknown;
  message(props: { index: number; message: ChatMessage }): unknown;
  'message-actions'(props: { disabled: boolean; index: number; message: ChatMessage }): unknown;
  'message-attachment'(props: {
    attachment: Extract<MessageBlock, { type: 'attachment' }>['attachment'];
    block: Extract<MessageBlock, { type: 'attachment' }>;
    index: number;
    message: ChatMessage;
  }): unknown;
  'message-block'(props: { block: MessageBlock; blockIndex: number; index: number; message: ChatMessage }): unknown;
  'message-header'(props: { index: number; message: ChatMessage }): unknown;
  'message-status'(props: { index: number; message: ChatMessage; status: 'streaming' }): unknown;
  'message-text'(props: { block: Extract<MessageBlock, { type: 'text' | 'user-text' }>; content: string; index: number; message: ChatMessage; user: boolean }): unknown;
  'message-thinking'(props: { index: number; message: ChatMessage }): unknown;
  'message-tool'(props: {
    block: Extract<MessageBlock, { type: 'tool' | 'tool-group' }>;
    index: number;
    message: ChatMessage;
    toolCall?: Extract<MessageBlock, { type: 'tool' }>['toolCall'];
    toolCalls?: Extract<MessageBlock, { type: 'tool-group' }>['toolCalls'];
  }): unknown;
}>();

const emit = defineEmits<{
  attach: [];
  requestSkills: [];
  attachmentsChange: [attachments: readonly HostAttachment[]];
  cancel: [];
  respond: [response: AgentRequestResponse];
  copyMessage: [index: number];
  clearGoal: [];
  continueInterruptedTurn: [];
  deleteTurn: [turnId: string];
  deleteQueuedPrompt: [promptId: string];
  updateQueuedPrompt: [promptId: string, prompt: string, options?: ReferenceSendPromptOptions];
  editGoal: [];
  editTurn: [payload: { content: string; turnId: string; options?: import('@korus-dev/multi-agent-sdk').ReferenceSendPromptOptions }];
  forkTurn: [turnId: string];
  loadOlderHistory: [];
  loadTurnHistory: [turnId: string];
  error: [message: string | null];
  interrupt: [];
  menuSelect: [item: ComposerMenuSelectableItem<Payload>];
  messageTextSelectionChange: [selection: MessageTextSelection | null];
  mentionSelect: [item: ComposerMentionItem<Payload>, group: ComposerMentionGroup<Payload>];
  openLink: [link: ConversationLink];
  openVisualization: [visualization: ConversationVisualization];
  quoteMessage: [index: number];
  retryTurn: [turnId: string];
  sendFollowUp: [prompt: string];
  submit: [prompt: string, options?: ReferenceSendPromptOptions];
  steer: [prompt: string, options?: ReferenceSendPromptOptions];
  steerQueuedPrompt: [promptId: string, prompt?: string, options?: ReferenceSendPromptOptions];
  'update:modelId': [modelId: string];
  'update:permission': [permission: string];
  'update:composerState': [state: ComposerState];
  'update:modelValue': [value: string];
  'update:planMode': [enabled: boolean];
  'update:reasoningEffort': [reasoningEffort: ReasoningEffort];
  'update:serviceTier': [serviceTier: string | null];
  'update:harness': [harness: string];
}>();
// Stryker restore all

const hostCapabilities = useHostCapabilities();
const questionResponses = shallowReactive(new Map<string, ClientRequestResponse['payload']>());
provide(questionResponsesKey, questionResponses);
const openedQuestionId = ref<string | null>(null);
const locallyDismissedQuestionIds = ref<ReadonlySet<string>>(new Set());

const composer = ref<{ focus(options?: { preserveSelection?: boolean }): void } | null>(null);
const footerElement = ref<HTMLElement | null>(null);
const messageList = ref<{ scrollToBottom(): void } | null>(null);
const paneElement = ref<HTMLElement | null>(null);
const effectiveController = computed(() => resolveConversationPaneValue(props.controller));
const effectiveControllerState = computed<ConversationPaneState | undefined>(() => {
  const controller = effectiveController.value;
  return controller ? resolveConversationPaneValue(controller.state) : undefined;
});
const effectiveControllerActions = computed<ConversationPaneActions<Payload> | undefined>(() => {
  const controller = effectiveController.value;
  return controller ? resolveConversationPaneValue(controller.actions) : undefined;
});
if (effectiveControllerActions.value?.readImagePreview) {
  provideImagePreviewReader(async reference => {
    const preview = await effectiveControllerActions.value?.readImagePreview?.(reference);
    return preview ?? hostCapabilities?.readImagePreview?.(reference) ?? null;
  });
}
function controlledValue<T>(read: (state: ConversationPaneState) => T, fallback: () => T): T {
  const state = effectiveControllerState.value;
  return state ? read(state) : fallback();
}

const effectiveComposerState = computed(() => controlledValue(
  (state) => state.composer?.state,
  () => props.composerState,
));
const effectiveAttachments = computed(() => controlledValue(
  (state) => state.composer?.attachments ?? [],
  () => props.attachments,
));
const initialComposerState = normalizeComposerState(effectiveComposerState.value ?? (
  effectiveControllerState.value
    ? { text: '', selectionStart: 0, selectionEnd: 0 }
    : {
      text: props.modelValue,
      selectionStart: props.modelValue.length,
      selectionEnd: props.modelValue.length,
    }
));
const localComposerState = ref<ComposerState>(initialComposerState);
const localDraft = ref(initialComposerState.text);
const editingQueuedPromptId = ref<string | null>(null);
const deletingTurnId = ref<string | null>(null);
type PendingControlledSubmission = {
  adoptedConversationKey: string | number | null;
  canAdoptConversationKey: boolean;
  hasAdoptedConversationKey: boolean;
  priorMessageIds: ReadonlySet<string | undefined>;
  message: ConversationMessageInput;
  originConversationKey: string | number | null;
  prompt: string;
};
const pendingControlledSubmission = ref<PendingControlledSubmission | null>(null);
let optimisticSubmissionSequence = 0;
let deleteOperation = 0;
const localError = ref<string | null>(null);
const localErrorSource = ref<'action' | 'composer' | null>(null);
const selectedAttachments = ref<HostAttachment[]>([...effectiveAttachments.value]);
const promptHistoryByConversation = new Map<string | number, readonly string[]>();
const loadedPromptHistory = ref<readonly string[]>([]);
const promptHistoryLoading = ref(false);
let promptHistoryRequest = 0;
const authoritativeMessages = computed(() => controlledValue(
  (state) => state.identity.messages,
  () => props.messages ?? [],
));
const effectiveMessages = computed<readonly (ChatMessage | ConversationMessageInput)[]>(() => {
  const messages = authoritativeMessages.value;
  const pending = pendingControlledSubmission.value;
  if (!pending || messages.some((message) => matchesPendingSubmission(message, pending))) return messages;
  return [...messages, pending.message];
});
const effectiveActiveTurnId = computed(() => controlledValue(
  (state) => state.identity.activeTurnId,
  () => props.activeTurnId,
));
const effectiveTurns = computed(() => controlledValue(
  (state) => state.identity.turns,
  () => props.turns ?? [],
));
const canContinueInterruptedTurn = computed(() => (
  !effectiveBusy.value
  && effectiveActiveTurnId.value == null
  && (effectiveTurns.value ?? []).at(-1)?.status === 'interrupted'
));
const visiblePromptHistory = computed(() => effectiveMessages.value.flatMap((message) => {
  const chatMessage = renderedChatMessage(message);
  if (chatMessage.role !== 'user') return [];
  const content = stripMessageContext(chatMessage.promptContent
    ? promptContentDispatchText(chatMessage.promptContent, chatMessage.content) : chatMessage.content);
  return content && content !== '(no user instructions)' ? [content] : [];
}));
const configuredPromptHistory = computed(() => controlledValue(
  (state) => state.composer?.promptHistory,
  () => props.promptHistory,
));
const effectivePromptHistory = computed(() => mergePromptHistories(
  configuredPromptHistory.value ?? loadedPromptHistory.value,
  visiblePromptHistory.value,
));
const effectiveAnsweredClientRequestIds = computed(() => controlledValue(
  (state) => state.thread?.answeredClientRequestIds,
  () => props.answeredClientRequestIds ?? undefined,
));
// Equivalent question sets must not invalidate every row on each text delta.
function retainRequestIds(previous: ReadonlySet<string> | undefined, ids: Iterable<string>): ReadonlySet<string> {
  const next = new Set(ids);
  return previous && next.size === previous.size && [...next].every(id => previous.has(id)) ? previous : next;
}
const displayAnsweredClientRequestIds = computed<ReadonlySet<string>>((previous) => retainRequestIds(previous, [
  ...(effectiveAnsweredClientRequestIds.value ?? []),
  ...questionResponses.keys(),
]));
const effectiveRequests = computed<readonly AgentRequest[]>(() => controlledValue(
  (state) => state.thread?.requests ?? [],
  () => props.requests ?? [],
));
const effectiveClientRequests = computed<readonly ConversationRequest[]>(() => effectiveRequests.value
  .filter((request): request is ConversationRequest => request.kind !== 'approval'));
const supersededQuestionIds = computed<ReadonlySet<string>>(() => {
  const ids = new Set<string>();
  const turns = new Map((effectiveTurns.value ?? []).map((turn, index) => [turn.id, index]));
  const messages = authoritativeMessages.value.map(renderedChatMessage);
  for (const [questionIndex, message] of messages.entries()) {
    for (const part of message.parts ?? []) {
      if (part.type !== 'question' || questionPayload(part.request).delivery !== 'async') continue;
      const questionTurnId = part.request.turnId ?? message.turnId;
      const questionTurnIndex = questionTurnId ? turns.get(questionTurnId) : undefined;
      if (messages.some((candidate, userIndex) => {
        if (candidate.role !== 'user') return false;
        const userTurnIndex = candidate.turnId ? turns.get(candidate.turnId) : undefined;
        if (questionTurnIndex !== undefined && userTurnIndex !== undefined
          && userTurnIndex !== questionTurnIndex) return userTurnIndex > questionTurnIndex;
        return userIndex > questionIndex;
      })) ids.add(part.request.id);
    }
  }
  return ids;
});
const dismissedQuestionIds = computed<ReadonlySet<string>>(() => new Set([
  ...locallyDismissedQuestionIds.value,
  ...supersededQuestionIds.value,
]));
const pendingQuestionRequests = computed(() => {
  const requests: Extract<ConversationRequest, { kind: 'question' }>[] = [];
  const seen = new Set<string>();
  for (const request of effectiveClientRequests.value) {
    if (!isQuestionRequest(request) || questionPayload(request).delivery !== 'tool'
      || questionPayload(request).questions.length === 0
      || displayAnsweredClientRequestIds.value.has(request.id)) continue;
    seen.add(request.id);
    requests.push(request);
  }
  for (const message of effectiveMessages.value) {
    for (const part of renderedChatMessage(message).parts ?? []) {
      if (
        part.type !== 'question'
        || part.historical === true
        || questionPayload(part.request).questions.length === 0
        || seen.has(part.request.id)
        || displayAnsweredClientRequestIds.value.has(part.request.id)
        || dismissedQuestionIds.value.has(part.request.id)
      ) continue;
      seen.add(part.request.id);
      requests.push(part.request);
    }
  }
  return requests;
});
const expandedQuestionRequest = computed(() => (
  pendingQuestionRequests.value.find((request) => questionPayload(request).delivery === 'tool')
  ?? pendingQuestionRequests.value.find((request) => request.id === openedQuestionId.value)
  ?? pendingQuestionRequests.value.find((request) => {
    if (questionPayload(request).delivery !== 'async') return true;
    const turn = effectiveTurns.value?.find((candidate) => candidate.id === request.turnId);
    return turn ? turn.status === 'inProgress' : request.turnId === effectiveActiveTurnId.value;
  })
));
const hiddenQuestionRequestIds = computed<ReadonlySet<string>>((previous) => retainRequestIds(previous,
  pendingQuestionRequests.value.map((request) => request.id),
));
const activeConfirmation = computed(() => effectiveClientRequests.value.find(
  (request): request is Extract<ConversationRequest, { kind: 'toolConfirmation' }> => (
    isConfirmationRequest(request) && !displayAnsweredClientRequestIds.value.has(request.id)
  ),
));
const activeComposerRequestItemIds = computed<ReadonlySet<string>>(() => new Set(
  effectiveClientRequests.value
    .filter((request) => isConfirmationRequest(request)
      ? !displayAnsweredClientRequestIds.value.has(request.id)
      : questionPayload(request).delivery === 'tool')
    .map((request) => request.itemId).filter((id): id is string => id !== undefined),
));
const activeComposerConfirmationRequestIds = computed<ReadonlySet<string>>(() => new Set(
  effectiveClientRequests.value.filter(request => isConfirmationRequest(request)
    && !displayAnsweredClientRequestIds.value.has(request.id)).map(request => request.id),
));
function transformTranscriptMessage(message: ChatMessage | ConversationMessageInput, index: number): ChatMessage | ConversationMessageInput {
  const transformed = props.transformMessage?.(message, index) ?? message;
  const chatMessage = renderedChatMessage(transformed);
  const isHiddenTool = (toolCall: MessageToolCall) => {
    if (activeComposerRequestItemIds.value.has(toolCall.itemId ?? toolCall.id)) return true;
    const status = parseToolStatusDescriptor(toolCall.status);
    const requestId = status?.params?.requestId;
    return status?.action === 'confirm_tool' && typeof requestId === 'string'
      && activeComposerConfirmationRequestIds.value.has(requestId);
  };
  if (!chatMessage.parts?.some((part) => (
    (part.type === 'question' && dismissedQuestionIds.value.has(part.request.id))
    || (part.type === 'tool' && isHiddenTool(part.toolCall))
  )) && !chatMessage.toolCalls?.some(isHiddenTool)) return transformed;
  return {
    ...chatMessage,
    parts: chatMessage.parts?.filter((part) => (
      part.type !== 'tool' || !isHiddenTool(part.toolCall)
    )).map((part) => (
      part.type === 'question' && dismissedQuestionIds.value.has(part.request.id)
        ? { ...part, historical: true }
        : part
    )),
    toolCalls: chatMessage.toolCalls?.filter((toolCall) => !isHiddenTool(toolCall)),
  };
}
const effectiveApprovals = computed(() => effectiveRequests.value
  .flatMap(request => request.kind === 'approval' ? [request.approval as ProviderApprovalRequest] : []));
provide(pendingApprovalItemsKey, computed(() => new Set(effectiveApprovals.value.map(approval => approval.itemId))));
const activeApproval = computed(() => effectiveApprovals.value[0]);
const effectiveBusy = computed(() => controlledValue(
  (state) => state.identity.busy ?? false,
  () => props.busy ?? false,
));
const effectiveTranscriptBusy = computed(() => (
  effectiveBusy.value || pendingControlledSubmission.value !== null
));
const {
  armed: escapeInterruptArmed,
  clear: clearEscapeInterruptArm,
} = useConversationEscapeInterrupt({
  root: paneElement,
  busy: () => effectiveBusy.value,
  enabled: () => props.escapeInterrupt,
  onInterrupt: interrupt,
});
const effectiveConversationKey = computed(() => controlledValue(
  (state) => state.identity.conversationKey,
  () => props.conversationKey,
));
const effectiveContextUsage = computed(() => controlledValue(
  (state) => state.thread?.contextUsage,
  () => props.contextUsage,
));
const effectiveDisabled = computed(() => controlledValue(
  (state) => state.identity.disabled ?? false,
  () => props.disabled ?? false,
));
const effectiveError = computed(() => (
  localError.value
  ?? controlledValue(
    (state) => state.identity.error,
    () => props.error ?? null,
  )
  ?? null
));
// Host-controlled recovery clears action failures only after an actual transition
// to enabled and explicitly error-free. Composer errors have their own lifecycle.
watch([
  effectiveDisabled,
  () => effectiveControllerState.value ? effectiveControllerState.value.identity.error : props.error,
], ([disabled, error], [previousDisabled, previousError]) => {
  if (disabled === false && error === null
    && (previousDisabled !== false || previousError !== null)
    && localErrorSource.value === 'action') {
    localError.value = null;
    localErrorSource.value = null;
  }
});
const effectiveGoal = computed(() => controlledValue(
  (state) => state.thread?.goal ?? null,
  () => props.goal ?? null,
));
const effectiveHistoryLoading = computed(() => controlledValue(
  (state) => state.history?.loading ?? false,
  () => props.historyLoading ?? false,
));
const effectiveRenderStrategy = computed<ConversationRenderStrategy>(() => (
  props.renderStrategy ?? (props.lazyMessages === false ? 'eager' : 'lazy')
));
const effectiveHasOlderHistory = computed(() => controlledValue(
  (state) => state.history?.hasOlder ?? false,
  () => props.hasOlderHistory ?? false,
));
const effectiveLoadingOlderHistory = computed(() => controlledValue(
  (state) => state.history?.loadingOlder ?? false,
  () => props.loadingOlderHistory ?? false,
));
const effectiveModelCatalogStatus = computed(() => controlledValue(
  (state) => state.catalogs?.modelCatalogStatus,
  () => props.modelCatalogStatus,
));
const effectiveModels = computed(() => controlledValue(
  (state) => state.catalogs?.models,
  () => props.models,
));
const effectivePermission = computed(() => controlledValue(
  (state) => state.composer?.permission,
  () => props.permission,
));
const effectivePlanMode = computed(() => controlledValue(
  (state) => state.composer?.planMode,
  () => props.planMode,
));
const effectivePlugins = computed(() => controlledValue(
  (state) => state.catalogs?.plugins,
  () => props.plugins,
));
const effectiveMentionGroups = computed(() => controlledValue(
  (state) => state.catalogs?.mentionGroups,
  () => props.mentionGroups,
) as readonly ComposerMentionGroup<Payload>[] | undefined);
const effectivePresentation = computed(() => resolveConversationPresentation(props.presentation));
const effectiveQueuedPrompts = computed(() => controlledValue(
  (state) => state.thread?.queuedPrompts ?? [],
  () => props.queuedPrompts ?? [],
));
const effectiveSelectedModelId = computed(() => controlledValue(
  (state) => state.composer?.selectedModelId,
  () => props.selectedModelId,
));
const effectiveSelectedReasoningEffort = computed(() => controlledValue(
  (state) => state.composer?.selectedReasoningEffort,
  () => props.selectedReasoningEffort,
));
const effectiveSelectedServiceTier = computed(() => controlledValue(
  (state) => state.composer?.selectedServiceTier,
  () => props.selectedServiceTier,
));
const effectiveHarnesses = computed(() => controlledValue(
  (state) => state.composer?.harnesses,
  () => props.harnesses,
));
const effectiveHarness = computed(() => controlledValue(
  (state) => state.composer?.harness,
  () => props.harness,
));
const effectiveSkillCatalogStatus = computed(() => controlledValue(
  (state) => state.catalogs?.skillCatalogStatus,
  () => props.skillCatalogStatus,
));
const effectiveSkills = computed(() => controlledValue(
  (state) => state.catalogs?.skills,
  () => props.skills,
));
const effectiveTurnGitDiff = computed(() => controlledValue(
  (state) => state.thread?.turnGitDiff,
  () => props.turnGitDiff,
));
const effectiveAttachEnabled = computed(() => controlledValue(
  (state) => state.policy?.attachEnabled ?? true,
  () => props.attachEnabled !== false,
));
const effectiveCapabilities = computed<Capabilities>(() => ({
  ...defaultCapabilities,
  ...(effectiveControllerState.value
    ? effectiveControllerState.value.capabilities
    : props.capabilities),
  permissions: effectiveControllerState.value?.capabilities?.permissions
    ?? (effectiveControllerState.value
      ? defaultCapabilities.permissions
      : props.permissions ?? props.capabilities?.permissions)
    ?? defaultCapabilities.permissions,
}));
const effectiveCommands = computed(() => controlledValue(
  (state) => state.catalogs?.commands ?? [],
  () => props.commands ?? [],
));
const effectiveFiles = computed(() => controlledValue(
  (state) => state.catalogs?.files ?? [],
  () => props.files,
));
const effectiveLeadingMenuItems = computed(() => controlledValue(
  (state) => state.composer?.leadingMenuItems ?? [],
  () => props.leadingMenuItems,
));
const effectiveMenuItems = computed(() => controlledValue(
  (state) => state.composer?.menuItems ?? [],
  () => props.menuItems,
));
const effectivePlaceholder = computed(() => controlledValue(
  (state) => state.composer?.placeholder,
  () => props.placeholder,
));
const effectiveSuggestedPrompt = computed(() => controlledValue(
  (state) => state.composer?.suggestedPrompt,
  () => props.suggestedPrompt,
));
const effectiveFollowUpBehavior = computed(() => controlledValue(
  (state) => state.composer?.followUpBehavior ?? 'queue',
  () => props.followUpBehavior ?? 'queue',
));
const effectiveCanDeleteTurn = computed(() => controlledValue(
  (state) => state.policy?.canDeleteTurn ?? true,
  () => props.canDeleteTurn,
));
const effectiveCanEditTurn = computed(() => controlledValue(
  (state) => state.policy?.canEditTurn ?? true,
  () => props.canEditTurn,
));
const effectiveCanForkTurn = computed(() => controlledValue(
  (state) => state.policy?.canForkTurn ?? false,
  () => props.canForkTurn,
));
const effectiveCanRetryTurn = computed(() => controlledValue(
  (state) => state.policy?.canRetryTurn ?? true,
  () => props.canRetryTurn,
));
const effectiveActionsDisabled = computed(() => (
  controlledValue((state) => state.policy?.actionsDisabled ?? false, () => props.actionsDisabled ?? false)
));
const effectiveFollowUpsDisabled = computed(() => (
  effectiveBusy.value
  || controlledValue((state) => state.policy?.followUpsDisabled ?? false, () => props.followUpsDisabled ?? false)
));
const showHistoryLoader = computed(() => effectiveHistoryLoading.value);
const started = computed(() => (
  effectiveMessages.value.length > 0 || effectiveBusy.value || effectiveApprovals.value.length > 0
));

watch(() => Boolean(activeApproval.value || activeConfirmation.value || expandedQuestionRequest.value), async (pending, wasPending) => {
  if (pending || !wasPending) return;
  const focused = document.activeElement;
  if (!focused || !footerElement.value?.contains(focused)) return;
  const conversationKey = effectiveConversationKey.value;
  await nextTick();
  // Restore only this request's focus; never steal it from another pane or a
  // control the user selected while the host was resolving the request.
  if (effectiveConversationKey.value === conversationKey
    && (document.activeElement === focused || document.activeElement === document.body)) {
    composer.value?.focus({ preserveSelection: true });
  }
});

watch(() => props.modelValue, () => {
  if (effectiveController.value || props.composerState) return;
  if (props.modelValue === localDraft.value) return;
  localDraft.value = props.modelValue;
  localComposerState.value = {
    text: props.modelValue,
    selectionStart: props.modelValue.length,
    selectionEnd: props.modelValue.length,
  };
});

watch(effectiveComposerState, (state) => {
  if (!state) return;
  const normalized = normalizeComposerState(state);
  localComposerState.value = normalized;
  localDraft.value = normalized.text;
}, { deep: true });

watch(effectiveAttachments, (attachments) => {
  selectedAttachments.value = [...attachments];
});

watch(effectiveAttachEnabled, (enabled) => {
  if (!enabled && selectedAttachments.value.length > 0) replaceAttachments([]);
});

watch(effectiveConversationKey, (conversationKey, previousConversationKey) => {
  openedQuestionId.value = null;
  locallyDismissedQuestionIds.value = new Set();
  const pending = pendingControlledSubmission.value;
  if (pending) {
    if (
      pending.canAdoptConversationKey
      && !pending.hasAdoptedConversationKey
      && (previousConversationKey ?? null) === pending.originConversationKey
    ) {
      pendingControlledSubmission.value = {
        ...pending,
        adoptedConversationKey: conversationKey ?? null,
        hasAdoptedConversationKey: true,
      };
    } else if (
      (conversationKey ?? null) !== pending.originConversationKey
      && (conversationKey ?? null) !== pending.adoptedConversationKey
    ) {
      pendingControlledSubmission.value = null;
    }
  }
  deleteOperation += 1;
  deletingTurnId.value = null;
  clearEscapeInterruptArm();
  editingQueuedPromptId.value = null;
  localError.value = null;
  const incoming = normalizeComposerState(effectiveComposerState.value ?? (
    effectiveController.value
      ? { text: '', selectionStart: 0, selectionEnd: 0 }
      : {
        text: props.modelValue,
        selectionStart: props.modelValue.length,
        selectionEnd: props.modelValue.length,
      }
  ));
  localComposerState.value = incoming;
  localDraft.value = incoming.text;
});

watch(authoritativeMessages, (messages) => {
  const pending = pendingControlledSubmission.value;
  if (!pending) return;
  if (messages.some((message) => matchesPendingSubmission(message, pending))) {
    pendingControlledSubmission.value = null;
    return;
  }
  if (pending.hasAdoptedConversationKey && messages.length > 0) {
    pendingControlledSubmission.value = null;
  }
});

watch([effectiveMessages, effectiveTurns], () => {
  const turnId = deletingTurnId.value;
  if (!turnId) return;
  const turnStillPresent = effectiveTurns.value?.some((turn) => turn.id === turnId)
    || effectiveMessages.value.some((message) => renderedChatMessage(message).turnId === turnId);
  if (turnStillPresent) return;
  deleteOperation += 1;
  deletingTurnId.value = null;
});

watch(effectiveQueuedPrompts, (prompts) => {
  const editingId = editingQueuedPromptId.value;
  if (editingId && !prompts.some((prompt) => prompt.id === editingId)) {
    editingQueuedPromptId.value = null;
  }
});

watch([
  effectiveConversationKey,
  () => effectiveControllerActions.value?.readPromptHistory,
  configuredPromptHistory,
  () => props.readPromptHistory,
], () => { void loadPromptHistory(); }, { immediate: true });

async function loadPromptHistory(): Promise<void> {
  const request = ++promptHistoryRequest;
  const key = effectiveConversationKey.value;
  promptHistoryLoading.value = false;
  loadedPromptHistory.value = [];
  if (key == null || configuredPromptHistory.value !== undefined) return;

  const cached = promptHistoryByConversation.get(key);
  if (cached) {
    loadedPromptHistory.value = cached;
    return;
  }

  const controlledLoader = effectiveControllerActions.value?.readPromptHistory ?? props.readPromptHistory;
  if (!controlledLoader) return;

  promptHistoryLoading.value = true;
  try {
    const prompts = await controlledLoader();
    if (request !== promptHistoryRequest || effectiveConversationKey.value !== key) return;
    const bounded = [...prompts].slice(-100);
    promptHistoryByConversation.set(key, bounded);
    loadedPromptHistory.value = bounded;
  } catch {
    // Prompt recall is an optional enhancement; visible messages remain usable.
  } finally {
    if (request === promptHistoryRequest) promptHistoryLoading.value = false;
  }
}

function mergePromptHistories(
  older: readonly string[],
  visible: readonly string[],
): readonly string[] {
  const maximumOverlap = Math.min(older.length, visible.length);
  let overlap = maximumOverlap;
  while (overlap > 0) {
    const olderStart = older.length - overlap;
    if (visible.slice(0, overlap).every((prompt, index) => prompt === older[olderStart + index])) break;
    overlap -= 1;
  }
  return [...older, ...visible.slice(overlap)].slice(-100);
}

function submit(prompt: string, composerOptions?: Pick<ReferenceSendPromptOptions, 'inputMethod' | 'content'>): void {
  updateDraft('');
  const queuedPromptId = editingQueuedPromptId.value;
  if (queuedPromptId) {
    editingQueuedPromptId.value = null;
    updateQueuedPrompt(queuedPromptId, prompt, composerOptions);
    replaceAttachments([]);
    return;
  }
  const options = sendOptionsForAttachments(selectedAttachments.value, composerOptions);
  const previousDismissedQuestions = dismissPendingQuestions();
  messageList.value?.scrollToBottom();
  void nextTick(() => messageList.value?.scrollToBottom());
  if (effectiveController.value) {
    const controlledSubmit = effectiveControllerActions.value?.submit;
    if (controlledSubmit) {
      const optimisticMessageId = beginControlledSubmission(prompt, selectedAttachments.value, options?.content);
      void runControlledAction(
        async () => {
          const result = await controlledSubmit(prompt, options);
          if (result?.renderOptimisticMessage === false) clearPendingControlledSubmission(optimisticMessageId);
          else if (result?.sentPrompt !== undefined) adoptSentPrompt(optimisticMessageId, result.sentPrompt);
        },
        () => {
          clearPendingControlledSubmission(optimisticMessageId);
          locallyDismissedQuestionIds.value = previousDismissedQuestions;
        },
      );
    }
    replaceAttachments([]);
    return;
  }
  if (options) emit('submit', prompt, options);
  else emit('submit', prompt);
  replaceAttachments([]);
}

function dismissPendingQuestions(): ReadonlySet<string> {
  const previous = locallyDismissedQuestionIds.value;
  locallyDismissedQuestionIds.value = new Set([
    ...previous,
    ...pendingQuestionRequests.value
      .filter((request) => questionPayload(request).delivery === 'async')
      .map((request) => request.id),
  ]);
  openedQuestionId.value = null;
  return previous;
}

function cancelPendingQuestion(id: string): void {
  if (!pendingQuestionRequests.value.some((request) => request.id === id)) return;
  const response: ClientRequestResponse = { id, payload: { answers: {}, cancelled: true } };
  questionResponses.set(id, response.payload);
  locallyDismissedQuestionIds.value = new Set([...locallyDismissedQuestionIds.value, id]);
  openedQuestionId.value = null;
  respondToClientRequest(response);
}

function continueInterruptedTurn(): void {
  if (dispatchControllerAction('continueInterruptedTurn')) return;
  if (effectiveController.value) return;
  emit('continueInterruptedTurn');
}

function beginControlledSubmission(
  prompt: string,
  attachments: readonly HostAttachment[],
  content?: ReferenceSendPromptOptions['content'],
): string | null {
  if (effectiveBusy.value || pendingControlledSubmission.value) return null;
  const id = `agent-ui-optimistic-user-${++optimisticSubmissionSequence}`;
  pendingControlledSubmission.value = {
    adoptedConversationKey: null,
    canAdoptConversationKey: authoritativeMessages.value.length === 0,
    hasAdoptedConversationKey: false,
    priorMessageIds: new Set(authoritativeMessages.value.map(message => renderedChatMessage(message).id)),
    originConversationKey: effectiveConversationKey.value ?? null,
    prompt,
    message: {
      id,
      role: 'user',
      status: 'complete',
      createdAt: new Date().toISOString(),
      ...(content ? { metadata: { promptContent: content } } : {}),
      parts: [
        { type: 'text', text: prompt },
        ...attachments.map((attachment) => ({
          type: 'attachment' as const,
          attachment: {
            kind: attachment.type,
            name: attachment.name,
            mimeType: attachment.mimeType,
            ...(attachment.previewUrl ? { url: attachment.previewUrl } : {}),
          },
        })),
      ],
    },
  };
  return id;
}

function matchesPendingSubmission(
  message: ChatMessage | ConversationMessageInput,
  pending: PendingControlledSubmission,
): boolean {
  const candidate = renderedChatMessage(message);
  return !pending.priorMessageIds.has(candidate.id) && candidate.role === 'user' && stripMessageContext(candidate.content) === pending.prompt;
}

/** Hosts may decorate the typed prompt; match the transcript against what they actually sent. */
function adoptSentPrompt(messageId: string | null, sentPrompt: string): void {
  const pending = pendingControlledSubmission.value;
  if (!messageId || pending?.message.id !== messageId) return;
  const adopted = { ...pending, prompt: stripMessageContext(sentPrompt) };
  pendingControlledSubmission.value = authoritativeMessages.value.some((message) => matchesPendingSubmission(message, adopted))
    ? null
    : adopted;
}

function clearPendingControlledSubmission(messageId: string | null): void {
  if (messageId && pendingControlledSubmission.value?.message.id === messageId) {
    pendingControlledSubmission.value = null;
  }
}

function loadTurnHistory(turnId: string): void {
  if (dispatchControllerAction('loadTurnHistory', turnId)) return;
  if (effectiveController.value) return;
  emit('loadTurnHistory', turnId);
}

function loadOlderHistory(): void {
  if (dispatchControllerAction('loadOlderHistory')) return;
  if (effectiveController.value) return;
  emit('loadOlderHistory');
}

function quoteMessage(index: number): void {
  const message = effectiveMessages.value[index];
  if (!message) return;
  const chatMessage = renderedChatMessage(message);
  const content = stripMessageContext(chatMessage.content);
  if (chatMessage.role !== 'user' || !content) return;
  updateDraft(content);
  if (dispatchControllerAction('quoteMessage', index)) return;
  if (effectiveController.value) return;
  emit('quoteMessage', index);
}

function editGoal(): void {
  if (!effectiveGoal.value?.objective.trim()) return;
  const goalCommand = composerCommandsWithGoals(effectiveCommands.value, effectiveCapabilities.value.goals)
    .find(command => (command.slashName ?? command.name) === 'goal' && command.composerMode);
  if (!goalCommand) return;
  const objective = effectiveGoal.value.objective;
  updateComposerState({
    text: objective,
    selectionStart: objective.length,
    selectionEnd: objective.length,
    activeCommandId: goalCommand.id,
  });
  if (dispatchControllerAction('editGoal')) return;
  if (effectiveController.value) return;
  emit('editGoal');
}

function handleConversationClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const anchor = target?.closest('a[href]');
  if (!anchor) return;

  const href = anchor.getAttribute('href')?.trim() ?? '';
  if (!href || href.startsWith('#')) return;

  event.preventDefault();
  const link = conversationLinkFromHref(href);
  if (!link) return;
  handleConversationLink(link);
}

function handleConversationLink(link: ConversationLink): void {
  if (dispatchControllerAction('openLink', link)) return;
  if (effectiveController.value) return;
  emit('openLink', link);
  if (props.openConversationLink) {
    void Promise.resolve(props.openConversationLink(link)).catch(setLocalError);
    return;
  }
  if (link.kind === 'external') {
    if (hostCapabilities) void hostCapabilities.openExternal(link.href).catch(setLocalError);
    else window.open(link.href, '_blank', 'noopener,noreferrer');
  }
}

function handleVisualization(visualization: ConversationVisualization): void {
  if (dispatchControllerAction('openVisualization', visualization)) return;
  if (effectiveController.value) return;
  emit('openVisualization', visualization);
  if (props.openVisualization) {
    void Promise.resolve(props.openVisualization(visualization)).catch(setLocalError);
  }
}

async function openImage(
  image: MessageImage,
  context?: MessageImageContext,
): Promise<boolean> {
  const handler = effectiveController.value
    ? effectiveControllerActions.value?.openImage
    : props.openImage;
  if (!handler) return false;
  localError.value = null;
  try {
    return await handler(image, context) !== false;
  } catch (error) {
    setLocalError(error);
    return true;
  }
}

async function selectAttachments(): Promise<void> {
  if (dispatchControllerAction('attach')) return;
  if (!effectiveController.value) emit('attach');
  if (!effectiveAttachEnabled.value) return;
  try {
    appendAttachments(await pickAttachments(props.pickAttachments, hostCapabilities));
  } catch (error) {
    setLocalError(error);
  }
}

function handleDragOver(event: DragEvent): void {
  if (effectiveAttachEnabled.value && event.dataTransfer?.types.includes('Files')) event.preventDefault();
}

function handleDrop(event: DragEvent): void {
  if (!effectiveAttachEnabled.value) return;
  const files = [...(event.dataTransfer?.files ?? [])];
  if (files.length === 0) return;
  event.preventDefault();
  void ingestFiles(files);
}

function handlePaste(event: ClipboardEvent): void {
  const images = clipboardFiles(event).filter((file) => file.type.startsWith('image/'));
  if (images.length === 0) return;
  // Never let Chromium insert clipboard image HTML into the contenteditable.
  // The composer inserts accompanying plain text while this pane owns the one
  // attachment-ingestion path.
  event.preventDefault();
  if (!effectiveAttachEnabled.value) return;
  void ingestFiles(images);
}

function clipboardFiles(event: ClipboardEvent): File[] {
  const clipboard = event.clipboardData;
  if (!clipboard) return [];
  const files = [...clipboard.files];
  if (files.length > 0) return files;
  return [...(clipboard.items ?? [])]
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
}

async function ingestFiles(files: readonly File[]): Promise<void> {
  try {
    appendAttachments(await ingestAttachments(files, props.ingestAttachments, hostCapabilities));
  } catch (error) {
    setLocalError(error);
  }
}

function appendAttachments(attachments: readonly HostAttachment[]): void {
  const byReference = new Map(selectedAttachments.value.map((attachment) => [attachment.reference, attachment]));
  for (const attachment of attachments) byReference.set(attachment.reference, attachment);
  replaceAttachments([...byReference.values()].slice(0, 20));
}

function removeAttachment(id: string): void {
  replaceAttachments(selectedAttachments.value.filter((attachment) => attachment.id !== id));
}

function replaceAttachments(attachments: HostAttachment[]): void {
  selectedAttachments.value = attachments;
  if (dispatchControllerAction('updateAttachments', attachments)) return;
  if (effectiveController.value) return;
  emit('attachmentsChange', attachments);
}

function sendOptionsForAttachments(
  attachments: readonly HostAttachment[],
  composerOptions?: Pick<ReferenceSendPromptOptions, 'inputMethod' | 'content'>,
): ReferenceSendPromptOptions | undefined {
  if (attachments.length === 0) return composerOptions;
  const surfaceAttachments: PromptReferenceAttachment[] = attachments.map((attachment) => (
    attachment.type === 'image'
      ? {
        type: 'image',
        reference: attachment.reference,
      }
      : {
        type: 'file', reference: attachment.reference,
      }
  ));
  return { ...composerOptions, attachments: surfaceAttachments };
}

function updateDraft(value: string): void {
  updateComposerState({ text: value, selectionStart: value.length, selectionEnd: value.length });
}

async function requestSkills(): Promise<void> {
  if (dispatchControllerAction('requestSkills')) return;
  if (!effectiveController.value) emit('requestSkills');
}

function updateComposerState(state: ComposerState): void {
  const normalized = normalizeComposerState(state);
  localComposerState.value = normalized;
  localDraft.value = normalized.text;
  if (dispatchControllerAction('updateComposerState', normalized)) return;
  if (effectiveController.value) return;
  emit('update:modelValue', normalized.text);
  emit('update:composerState', normalized);
}

function cancel(): void {
  if (dispatchControllerAction('cancel')) return;
  if (effectiveController.value) return;
  emit('cancel');
}

/** Every answer leaves the pane in the shape `Harness.respondToRequest` takes. */
function respond(response: AgentRequestResponse): void {
  if (dispatchControllerAction('respond', response)) return;
  if (effectiveController.value) return;
  emit('respond', response);
}

function respondToClientRequest(response: ClientRequestResponse): void {
  respond(requestResponseFromClientResponse(response));
}

function copyMessage(index: number): void {
  if (dispatchControllerAction('onMessageCopied', index)) return;
  if (effectiveController.value) return;
  emit('copyMessage', index);
}

async function deleteTurn(turnId: string): Promise<void> {
  if (deletingTurnId.value !== null) return;
  const controlledAction = effectiveControllerActions.value?.deleteTurn;
  if (effectiveController.value && !controlledAction) return;

  const operation = ++deleteOperation;
  let waitForControlledState = false;
  deletingTurnId.value = turnId;
  try {
    if (controlledAction) {
      localError.value = null;
      let result: void | Promise<void>;
      try {
        result = controlledAction(turnId);
      } catch (error) {
        setLocalError(error);
        return;
      }
      if (result === undefined) {
        waitForControlledState = true;
        return;
      }
      await runControlledAction(() => result);
      return;
    }
    emit('deleteTurn', turnId);
  } finally {
    if (!waitForControlledState && deleteOperation === operation) deletingTurnId.value = null;
  }
}

function editTurn(payload: { content: string; turnId: string; options?: import('@korus-dev/multi-agent-sdk').ReferenceSendPromptOptions }): void {
  if (dispatchControllerAction('editTurn', payload)) return;
  if (effectiveController.value) return;
  emit('editTurn', payload);
}

function forkTurn(turnId: string): void {
  if (dispatchControllerAction('forkTurn', turnId)) return;
  if (effectiveController.value) return;
  emit('forkTurn', turnId);
}

function retryTurn(turnId: string): void {
  if (dispatchControllerAction('retryTurn', turnId)) return;
  if (effectiveController.value) return;
  emit('retryTurn', turnId);
}

function sendFollowUp(prompt: string): void {
  if (dispatchControllerAction('sendFollowUp', prompt)) return;
  if (effectiveController.value) return;
  emit('sendFollowUp', prompt);
}

function clearGoal(): void {
  if (dispatchControllerAction('clearGoal')) return;
  if (effectiveController.value) return;
  emit('clearGoal');
}

function deleteQueuedPrompt(promptId: string): void {
  if (editingQueuedPromptId.value === promptId) editingQueuedPromptId.value = null;
  if (dispatchControllerAction('deleteQueuedPrompt', promptId)) return;
  if (effectiveController.value) return;
  emit('deleteQueuedPrompt', promptId);
}

function editQueuedPrompt(promptId: string): void {
  if (localDraft.value.length > 0) return;
  const prompt = effectiveQueuedPrompts.value.find((candidate) => candidate.id === promptId);
  if (!prompt) return;
  editingQueuedPromptId.value = promptId;
  updateComposerState({ text: prompt.text, content: prompt.options?.content,
    selectionStart: prompt.text.length, selectionEnd: prompt.text.length });
  composer.value?.focus();
}

function updateQueuedPrompt(promptId: string, prompt: string, options?: ReferenceSendPromptOptions): void {
  if (dispatchControllerAction('updateQueuedPrompt', ...options ? [promptId, prompt, options] as const : [promptId, prompt] as const)) return;
  if (effectiveController.value) return;
  if (options) emit('updateQueuedPrompt', promptId, prompt, options);
  else emit('updateQueuedPrompt', promptId, prompt);
}

function steerQueuedPrompt(promptId: string, prompt?: string, options?: ReferenceSendPromptOptions): void {
  if (!effectiveCapabilities.value.steerPrompt) return;
  if (editingQueuedPromptId.value === promptId) editingQueuedPromptId.value = null;
  if (prompt === undefined) dispatchControllerAction('steerQueuedPrompt', promptId);
  else dispatchControllerAction('steerQueuedPrompt', ...options ? [promptId, prompt, options] as const : [promptId, prompt] as const);
  if (effectiveController.value) return;
  if (prompt === undefined) emit('steerQueuedPrompt', promptId);
  else if (options) emit('steerQueuedPrompt', promptId, prompt, options);
  else emit('steerQueuedPrompt', promptId, prompt);
}

function interrupt(): void {
  clearEscapeInterruptArm();
  if (dispatchControllerAction('interrupt')) return;
  if (effectiveController.value) return;
  emit('interrupt');
}

function steer(prompt: string, composerOptions?: Pick<ReferenceSendPromptOptions, 'inputMethod' | 'content'>): void {
  if (!effectiveCapabilities.value.steerPrompt) {
    submit(prompt, composerOptions);
    return;
  }
  const queuedPromptId = editingQueuedPromptId.value;
  if (queuedPromptId) {
    editingQueuedPromptId.value = null;
    steerQueuedPrompt(queuedPromptId, prompt, composerOptions);
    replaceAttachments([]);
    return;
  }
  const options = sendOptionsForAttachments(selectedAttachments.value, composerOptions);
  if (effectiveController.value) {
    const controlledSteer = effectiveControllerActions.value?.steer;
    if (controlledSteer) {
      const previousDismissedQuestions = dismissPendingQuestions();
      void runControlledAction(
        () => Promise.resolve(controlledSteer(prompt, options)),
        () => { locallyDismissedQuestionIds.value = previousDismissedQuestions; },
      );
    }
    replaceAttachments([]);
    return;
  }
  dismissPendingQuestions();
  if (options) emit('steer', prompt, options);
  else emit('steer', prompt);
  replaceAttachments([]);
}

function selectPermission(permission: string): void {
  if (dispatchControllerAction('updateSettings', { permission })) return;
  if (effectiveController.value) return;
  emit('update:permission', permission);
}

function resolveApproval(
  approvalId: string,
  decision: ProviderApprovalDecision,
  scope: ProviderApprovalScope,
): void {
  respond(requestResponseFromApproval(approvalId, decision, scope));
}

function updateModelId(modelId: string): void {
  if (effectiveController.value) return;
  emit('update:modelId', modelId);
}

function updatePlanMode(planMode: boolean): void {
  if (dispatchControllerAction('setPlanMode', planMode)) return;
  if (effectiveController.value) return;
  emit('update:planMode', planMode);
}

function updateReasoningEffort(reasoningEffort: ReasoningEffort): void {
  if (effectiveController.value) return;
  emit('update:reasoningEffort', reasoningEffort);
}

function updateServiceTier(serviceTier: string | null): void {
  if (effectiveController.value) return;
  emit('update:serviceTier', serviceTier);
}

function updateHarness(harness: string): void {
  if (dispatchControllerAction('selectHarness', harness)) return;
  if (effectiveController.value) return;
  emit('update:harness', harness);
}

function menuSelect(item: ComposerMenuSelectableItem<unknown>): void {
  if (dispatchControllerAction('menuSelect', item)) return;
  if (effectiveController.value) return;
  emit('menuSelect', item as ComposerMenuSelectableItem<Payload>);
}

function mentionSelect(
  item: ComposerMentionItem,
  group: ComposerMentionGroup,
): void {
  if (dispatchControllerAction('mentionSelect', item, group)) return;
  if (effectiveController.value) return;
  emit(
    'mentionSelect',
    item as ComposerMentionItem<Payload>,
    group as ComposerMentionGroup<Payload>,
  );
}

function dispatchControllerAction(
  name: keyof ConversationPaneActions<Payload>,
  ...args: unknown[]
): boolean {
  const action = effectiveControllerActions.value?.[name] as
    | ((...actionArgs: never[]) => void | Promise<void>)
    | undefined;
  if (!action) return false;
  void runControlledAction(() => Promise.resolve(action(...args as never[])));
  return true;
}

async function runControlledAction(action: () => Promise<unknown>, onError?: () => void): Promise<void> {
  localError.value = null;
  try {
    await action();
  } catch (error) {
    onError?.();
    setLocalError(error);
  }
}

function setLocalError(error: unknown): void {
  localErrorSource.value = 'action';
  localError.value = error instanceof Error ? error.message : String(error);
}

function handleComposerError(error: string | null): void {
  localErrorSource.value = error === null ? null : 'composer';
  localError.value = error;
  emit('error', error);
}

function focusComposer(): void {
  composer.value?.focus();
}

// Stryker disable all: Vue compiler macros cannot be wrapped in mutation activation branches.
defineExpose({ focusComposer });
// Stryker restore all
</script>

<style scoped>
.agent-ui-conversation-pane {
  --agent-ui-conversation-content-width: 860px;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  width: 100%;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  color: var(--agent-ui-text-color, var(--color-text, #202124));
}

.agent-ui-conversation-pane__layout {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  --workbench-layout-footer-padding: var(--space-24) 0 var(--space-12);
  --workbench-layout-footer-background: var(--agent-ui-footer-background, linear-gradient(
    to bottom,
    color-mix(in srgb, var(--color-shell-main) 0%, transparent),
    var(--color-shell-main) 24%
  ));
  --workbench-layout-scrollbar-gutter: var(--space-4);
}

.agent-ui-conversation-pane__messages {
  flex: 1 1 auto;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  --agent-ui-scroll-to-bottom-offset: calc(var(--workbench-layout-footer-offset, 0px) - var(--space-12) + 4px);
  --agent-ui-scroll-to-bottom-size: 40px;
  --message-list-content-width: var(--agent-ui-conversation-content-width);
  --message-list-content-padding-top: var(--space-12);
  --message-list-content-padding-bottom: calc(var(--workbench-layout-footer-offset) + var(--space-12));
  --message-list-padding-inline-start: var(--space-8);
  --message-list-padding-inline-end: var(--space-8);
}

.agent-ui-conversation-pane__hero {
  display: grid;
  flex: 1 1 auto;
  min-height: 0;
  place-items: center;
  padding: var(--space-12) var(--space-16) calc(var(--workbench-layout-footer-offset) + var(--space-12));
}

.agent-ui-conversation-pane__hero-copy {
  display: grid;
  gap: var(--space-2);
  max-width: var(--agent-ui-conversation-content-width);
  text-align: center;
}

.agent-ui-conversation-pane__hero h1,
.agent-ui-conversation-pane__hero p {
  margin: 0;
}

.agent-ui-conversation-pane__hero h1 {
  color: var(--color-text);
  font-size: var(--font-size-24);
  font-weight: var(--font-weight-semibold);
  line-height: var(--line-height-28);
}

.agent-ui-conversation-pane__hero p {
  color: var(--color-text-muted);
  font-size: var(--font-size-14);
  line-height: var(--line-height-20);
}

.agent-ui-conversation-pane__footer {
  display: flex;
  flex-direction: column;
  width: min(calc(100% - var(--space-16) * 2), var(--agent-ui-conversation-content-width));
  margin: 0 auto;
}

.agent-ui-conversation-pane__approvals {
  display: grid;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}

.agent-ui-conversation-pane__confirmation-composer {
  width: 100%;
  box-sizing: border-box;
  max-height: min(70vh, 38rem);
  overflow-y: auto;
  margin-bottom: var(--space-4);
}

.agent-ui-conversation-pane__composer-shelf {
  width: 90%;
  margin: 0 auto;
}

.agent-ui-conversation-pane__composer {
  width: 100%;
  margin: 0 auto var(--space-4);
}

.agent-ui-conversation-pane__question-composer {
  margin: 0 auto var(--space-4);
}

.agent-ui-conversation-pane__pending-question {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: var(--space-1);
  overflow: hidden;
  min-height: 24px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  padding: 0 var(--space-2);
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: var(--font-size-13);
  white-space: nowrap;
}

.agent-ui-conversation-pane__pending-question button {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  border: 0;
  padding: 0;
  --agent-ui-state-rest-foreground: currentColor;
  font: inherit;
}

.agent-ui-conversation-pane__pending-question-open {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.agent-ui-conversation-pane__pending-question-cancel svg {
  width: var(--icon-sm);
  height: var(--icon-sm);
}

.agent-ui-conversation-pane__pending-question-remove {
  display: none;
}

.agent-ui-conversation-pane__pending-question:hover .agent-ui-conversation-pane__pending-question-icon,
.agent-ui-conversation-pane__pending-question-cancel:focus-visible .agent-ui-conversation-pane__pending-question-icon {
  display: none;
}

.agent-ui-conversation-pane__pending-question:hover .agent-ui-conversation-pane__pending-question-remove,
.agent-ui-conversation-pane__pending-question-cancel:focus-visible .agent-ui-conversation-pane__pending-question-remove {
  display: inline;
}

.agent-ui-conversation-pane__attachments {
  display: flex;
  gap: var(--space-4);
  width: 100%;
  margin-top: var(--space-2);
  padding: 0;
  overflow-x: auto;
}

.agent-ui-conversation-pane__attachment {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0;
  align-items: center;
  min-width: 0;
  max-width: 240px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-lowest);
}

.agent-ui-conversation-pane__attachment-preview,
.agent-ui-conversation-pane__attachment-file {
  width: 32px;
  height: 32px;
  margin-inline-end: var(--space-3);
  border-radius: var(--radius-md);
}

.agent-ui-conversation-pane__attachment-preview {
  object-fit: cover;
}

.agent-ui-conversation-pane__attachment-file {
  display: grid;
  place-items: center;
  background: var(--color-surface-low);
}

.agent-ui-conversation-pane__attachment-name {
  overflow: hidden;
  color: var(--color-text);
  font-size: var(--font-size-12);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-ui-conversation-pane__attachment-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-inline-start: var(--space-4);
}

.agent-ui-conversation-pane__attachment-remove {
  display: grid;
  width: 24px;
  height: 24px;
  margin-inline-start: calc(-1 * var(--space-3));
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  place-items: center;
  --agent-ui-state-rest-foreground: var(--color-text-muted);
}

.agent-ui-conversation-pane__attachment-remove svg {
  width: 16px;
  height: 16px;
}

.agent-ui-conversation-pane__history-loader {
  width: min(100%, var(--agent-ui-conversation-content-width));
  margin: 0 auto;
}

.agent-ui-conversation-pane__error {
  margin: 0 0 var(--space-4);
  overflow: hidden;
  color: var(--agent-ui-danger-color, var(--color-error, #b3261e));
  font-size: var(--font-size-13);
  line-height: var(--line-height-18);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

<style>
/* Surface paint sits in a low-priority layer: any unlayered host CSS for a surface wins, whatever its specificity. */
@layer agent-ui-surfaces {
  [data-agent-ui-surface='canvas'] {
    background: var(--agent-ui-canvas-background, var(--agent-ui-surface-color, var(--color-shell-main, #fff)));
  }

  [data-agent-ui-surface='content'] {
    background: var(--agent-ui-content-background, var(--color-shell-main));
  }
}
</style>
