import { computed, type ComputedRef } from 'vue';
import { normalizePromptContent } from '@korus-dev/multi-agent-sdk/prompt';
import type { Message, MessagePart as HarnessMessagePart } from '@korus-dev/multi-agent-sdk';
import type { ChatMessage, MessagePart, MessageToolCall, ToolExecutionState } from './types';

/** A harness message as the pane renders it: which session it belongs to is the host's concern. */
export type ConversationMessageInput = Omit<Message, 'agentId' | 'deferredContent' | 'createdAt'> & { createdAt?: string };
export type ChatMessageInput = ChatMessage | ConversationMessageInput;

// Rendering receives immutable snapshots or Vue-reactive objects. A weak key
// keeps settled conversions shared by the list, turn and message without owning
// their lifetime; reactive in-place updates invalidate the computed normally.
const renderedMessages = new WeakMap<ChatMessageInput, ComputedRef<ChatMessage>>();
export function renderedChatMessage(message: ChatMessageInput): ChatMessage {
  let cached = renderedMessages.get(message);
  if (!cached) {
    cached = computed(() => chatMessageFromInput(message));
    renderedMessages.set(message, cached);
  }
  return cached.value;
}

export function chatMessagesFromInputs(messages: readonly ChatMessageInput[]): ChatMessage[] {
  return messages.map(chatMessageFromInput);
}

export function chatMessageFromInput(message: ChatMessageInput): ChatMessage {
  return settleTerminalMessageToolCalls(
    'content' in message ? message : conversationMessageToChatMessage(message),
  );
}

export function conversationMessageToChatMessage(message: ConversationMessageInput): ChatMessage {
  const contentParts: string[] = [];
  const parts: MessagePart[] = [];
  const toolCalls: MessageToolCall[] = [];
  const turnId = message.turnId;

  for (const part of message.parts) {
    if (part.type === 'tool') {
      const toolCall = rendererToolPartToToolCall(message, part, toolCalls.length);
      toolCalls.push(toolCall);
      parts.push({ type: 'tool', toolCall });
    } else if (part.type === 'attachment') {
      parts.push({
        type: 'attachment',
        attachment: { ...part.attachment },
      });
    } else if (part.type === 'media') {
      const phase = part.phase ?? (part.itemId?.startsWith('original-image:') ? 'commentary' : undefined);
      parts.push({
        type: 'media',
        media: { ...part.media },
        ...(phase ? { phase } : {}),
      });
    } else if (part.type === 'reasoning') {
      parts.push({
        type: 'reasoning',
        summary: part.summary,
        itemId: part.itemId,
        summaryIndex: part.summaryIndex,
      });
    } else if (part.type === 'question') {
      parts.push({ ...part });
    } else if (part.type === 'text') {
      contentParts.push(part.text);
      parts.push({
        type: 'text',
        content: part.text,
        ...(part.itemId ? { itemId: part.itemId } : {}),
        ...(part.phase ? { phase: part.phase } : {}),
        ...(part.phase === 'partial_answer' && 'deliveredAt' in part && typeof part.deliveredAt === 'string'
          ? { deliveredAt: part.deliveredAt } : {}),
      });
    } else {
      contentParts.push(part.text);
      parts.push({ type: 'text', content: part.text });
    }
  }

  return settleTerminalMessageToolCalls({
    content: contentParts.join('\n\n'),
    ...(message.metadata?.promptContent === undefined ? {} : { promptContent: normalizePromptContent(message.metadata.promptContent) }),
    createdAt: message.createdAt,
    id: message.id,
    parts,
    role: message.role === 'user' ? 'user' : 'assistant',
    streaming: message.status === 'streaming',
    toolCalls,
    ...(turnId ? { turnId } : {}),
    ...(message.kind === 'compaction' ? { compactionStatus: message.status === 'streaming' ? 'running' : 'completed' } : {}),
    type: message.kind === 'compaction' ? 'compaction' : message.kind === 'steer' ? 'steer' : 'text',
  });
}

function settleTerminalMessageToolCalls(message: ChatMessage): ChatMessage {
  if (message.streaming === true) return message;

  const settledCalls = new Map<MessageToolCall, MessageToolCall>();
  let changed = false;
  const settle = (toolCall: MessageToolCall): MessageToolCall => {
    const cached = settledCalls.get(toolCall);
    if (cached) return cached;
    if (toolCall.done === true && toolCall.state !== 'running') {
      return toolCall;
    }

    changed = true;
    const settled = {
      ...toolCall,
      done: true,
      ...(toolCall.state === 'running' ? {
        state: 'error' as const,
        status: terminalToolStatus(toolCall.status),
      } : {}),
    };
    settledCalls.set(toolCall, settled);
    return settled;
  };

  const toolCalls = message.toolCalls?.map(settle);
  const parts = message.parts?.map((part) => (
    part.type === 'tool' ? { ...part, toolCall: settle(part.toolCall) } : part
  ));
  return changed ? { ...message, parts, toolCalls } : message;
}

function terminalToolStatus(status: string | undefined): string {
  if (status?.trim().startsWith('{')) {
    try {
      const descriptor = JSON.parse(status) as Record<string, unknown>;
      return JSON.stringify({ ...descriptor, phase: 'failed' });
    } catch {
      // A stale running label is less useful than a stable terminal fallback.
    }
  }
  return 'failed';
}

function rendererToolPartToToolCall(message: ConversationMessageInput, part: Extract<HarnessMessagePart, { type: 'tool' }>, index: number): MessageToolCall {
  const turnId = message.turnId;
  return {
    args: part.input ?? (part.body ? { output: part.body } : undefined),
    done: part.status !== 'running',
    function: part.title,
    id: part.id || `${message.id}-tool-${index}`,
    ...(part.kind ? { kind: part.kind } : {}),
    itemId: part.id || `${message.id}-tool-${index}`,
    messageId: message.id,
    ...(part.metadata ? { metadata: { ...part.metadata } } : {}),
    result: rendererToolPartResult(part),
    state: rendererToolStatusToState(part.status),
    status: part.statusText ?? part.status,
    ...(turnId ? { turnId } : {}),
  };
}

function rendererToolPartResult(part: Extract<HarnessMessagePart, { type: 'tool' }>): unknown {
  if (isRecord(part.output) && 'structuredContent' in part.output) {
    return part.output.structuredContent;
  }

  return part.body ?? part.output;
}

function rendererToolStatusToState(status: Extract<HarnessMessagePart, { type: 'tool' }>['status']): ToolExecutionState {
  if (status === 'running') {
    return 'running';
  }

  return status === 'failed' ? 'error' : 'completed';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
