# Vue providers

Scoped providers configure behavior for a subtree without changing component props. Call them during Vue `setup`; descendants use the nearest provider.

| Provider | Reader | Purpose |
| --- | --- | --- |
| `provideChatTranslate` | `useChatTranslate` | Translation, with SDK English defaults |
| `provideToolCallDetails` | `useToolCallDetails` | Raw tool disclosure policy, disabled by default |
| `provideToolPresentation` | `useToolPresentation` | App-owned tool icons and titles |
| `provideMentionPresentation` | `useMentionPresentation` | [Inline mention icons and styling](/guide/composer#mention-presentation) |
| `provideLinkMenu` | Conversation and Markdown links | [Web link menus](#web-link-menus) |
| `provideHostCapabilities` | `useHostCapabilities` | Clipboard, attachments, speech and image ports |
| `customBlocksKey` | `useCustomBlocks` | Components for assistant code fences |

```vue
<script setup lang="ts">
import { provideChatTranslate, provideToolCallDetails, provideToolPresentation } from '@korus-dev/agent-ui-sdk';

provideToolCallDetails(true);
provideChatTranslate((key, params) => i18n.t(key, params));
provideToolPresentation(({ toolCall }) =>
  toolCall.function === 'search' ? { title: 'Searching the knowledge base' } : undefined);
</script>
```

## Translation

Every string the SDK renders goes through one translate function. The default returns English from a built-in table of `chat.*` keys (for example `chat.actions.copy`, `chat.work.doneViewDetailsFor`, `chat.contextUsage.usedAndLeft`) with `{name}` placeholders.

Provide your own to localize, falling back to the default for keys you do not handle:

```ts
import { defaultChatTranslate, provideChatTranslate } from '@korus-dev/agent-ui-sdk';

provideChatTranslate((key, params) => messages[key]
  ? format(messages[key], params)
  : defaultChatTranslate(key, params));
```

Document and browser panels take a separate `translate` prop (`BrowserTranslator`) because they can be used without a conversation.

## Tool call details

Raw tool inputs and outputs are hidden by default. Enable them for a trusted subtree:

```ts
provideToolCallDetails(true);
```

The `showToolDetails` prop on `ConversationPane`, `MessageList` and `Message` overrides the provider. Review sensitive content before enabling disclosure; tool arguments can contain secrets and file contents.

## Tool presentation

A resolver receives the tool call, its status descriptor, kind and metadata:

```ts
type ToolPresentationResolver = (context: {
  toolCall: MessageToolCall;
  descriptor?: ToolStatusDescriptor;
  kind?: string;
  metadata?: Readonly<Record<string, unknown>>;
}) => ToolPresentation | undefined;
```

Return `undefined` to retain defaults, `{ icon: null }` to suppress the icon, or a title and icon override.

Set [`group`](/api/vue#providers) to show neighboring calls with the same key in one row. The running title stays visible for 300 ms after the last call completes, unless another action starts or the turn ends. One success keeps its own title. Multiple successes use `completedTitle(count)`. Approvals and failures stay separate, and raw details show every call.

The default presentation uses semantic tool actions for verbs and icons and reports failed and canceled outcomes even when no action descriptor is available.

```ts
provideToolPresentation(({ toolCall, kind }) => {
  if (kind === 'imageGeneration') return { icon: PaletteIcon };
  if (toolCall.function.startsWith('mcp__relay__')) return { title: 'Relay operation' };
});
```

Prefer this scoped provider over `registerToolTitlePresenter`, a compatibility global that applies to every tree.

## Host capabilities

`provideHostCapabilities(capabilities, options?)` supplies the [host capability](/guide/native-capabilities) port to a subtree. When none is provided, `useHostCapabilities` falls back to `window.agentUiHostCapabilities`, which `exposeNativeRendererApi` installs from your preload.

```ts
provideHostCapabilities(myCapabilities, { imagePreviewBudgetBytes: 32 * 1024 * 1024 });
```

Passing `imagePreviewBudgetBytes` creates a bounded preview pool for restored images that is cleared when the scope is disposed. `getGlobalHostCapabilities()` reads the global directly; `getNativeRendererApi()` is a deprecated alias.

Use the scoped provider in tests and in apps that render several conversations with different hosts.

### Keeping image previews across conversation switches

A pane's own pool is cleared when the pane unmounts, so switching away and back loads its images again. To keep them, let a long-lived ancestor, such as the shell that hosts conversation tabs or split panes, own one bounded cache, and give each pane an owner:

```ts
// In the ancestor
provideImagePreviewCache({ budgetBytes: 64 * 1024 * 1024 });

// In each pane
provideHostCapabilities(paneCapabilities, { imagePreviewOwner: () => conversationId });
```

Each pane keeps reading through its own capabilities, and previews are kept apart per owner. When a pane comes back, a conversation image it already showed is displayed at once, with no new read or decode. Only immutable `conversation-image:` references whose bytes the SDK holds are kept after a pane goes away; file paths and URLs owned by the host are read again. The cache is cleared when the ancestor is disposed. Without `provideImagePreviewCache` or without an owner, each pane uses its own pool as before.

## Custom blocks

Register Vue components for assistant code fences by language. See [custom blocks](/guide/messages-tools#custom-blocks).

```ts
app.provide(customBlocksKey, { chart: ChartBlock });
```

## Web link menus

Right-clicking HTTP and HTTPS links offers external navigation and copying through the available host capabilities or browser APIs. To add an in-app action, register a callback above the conversation or document. The application chooses which tab receives the URL.

```ts
import { provideLinkMenu } from '@korus-dev/agent-ui-sdk';

provideLinkMenu({
  openInApp: href => workspace.openBrowserTab(href),
  labels: { inApp: 'Open in workspace' },
});
```

All fields in `LinkMenuOptions` are optional. Both `openInApp` and `openExternal` receive the original URL and return `void` or `Promise<void>`. Override individual labels with `title`, `inApp`, `external` and `copy`. Supply `onError(error)` to show failures in your own UI. Pass `false` to `provideLinkMenu` to leave context menus to the host. Normal clicks, file links and page anchors keep their existing behavior.
