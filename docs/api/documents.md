# Documents

File classification and diff-overview contracts from `@korus-dev/agent-ui-sdk/documents`, and the document panels from the root. For usage, see the [documents guide](/guide/documents).

## File kinds

```ts
type FileKind = 'code' | 'test' | 'docs' | 'other';
const fileKinds: readonly FileKind[];

type KindStats = { addedLines: number; removedLines: number; changedFiles: number };
type KindBreakdown = Record<FileKind, KindStats>;
```

| Export | Purpose |
| --- | --- |
| `classifyFile(path)` | Decide a changed file's kind from its path alone |
| `isLockfile(path)` | True for dependency lockfiles (npm, Yarn, pnpm, Cargo, Poetry, Go, Composer, Bundler, and others). Application files with a `.lock` extension stay visible |
| `emptyKindStats()` | A zeroed `KindBreakdown` |
| `addFileToKindStats(stats, path, added, removed)` | Add one file to a breakdown |
| `mergeKindStats(...breakdowns)` | Sum breakdowns; `undefined` entries are skipped |

`classifyFile` returns `other` for generated directories (`node_modules`, `vendor`, `dist`, `coverage`, `.git`, …), lockfiles, source maps, minified files and tool configuration; `test` for test files and test directories; `docs` for documentation files and directories; and `code` for recognized source extensions.

## Diff overview

```ts
type DiffOverviewFile = {
  readonly key: string;
  readonly directory: string;
  readonly fullPath: string;
  readonly name: string;
  readonly iconKind: 'javascript' | 'typescript' | 'vue' | 'code';
  readonly openable: boolean;
  readonly addedLines: number;
  readonly removedLines: number;
};

type DiffOverviewSlot = {
  files: DiffOverviewFile[];
  /** Focus a file and emit select; the host controls whether the overview remains visible. */
  select(path: string): Promise<void>;
};
```

Both types are also exported from the root.

## Panels

### DiffPreviewPanel

| Prop | Type | Purpose |
| --- | --- | --- |
| `diff` | `string` | Unified diff text |
| `state`, `error` | `'idle' \| 'loading' \| 'error'`, `string \| null` | Load state |
| `overview` | `boolean` | Replace the body with the `#overview` slot |
| `groupByKind` | `boolean` | Group files under code, tests, documentation and other |
| `fileKindFilter` | `FileKind \| null` | Limit visible files without changing the patch |
| `focusKind`, `focusSequence` | `FileKind \| null`, `number` | With a new sequence, open only this group and fold the others |
| `excludeLockfiles` | `boolean` | Hide dependency lockfiles |
| `expandAllSignal`, `collapseAllSignal` | `number` | Bump to expand or collapse every file |
| `annotatable` | `boolean` | Line plus button and text-selection comments |
| `omittedFiles` | `DiffOmittedFile[]` | Files whose patch was left out for size: `{ path, addedLines, removedLines }`. See [too-large files](/guide/documents#files-too-large-to-show) |
| `openFileEnabled` | `boolean` | Show the open-file action |
| `wordWrap` | `boolean` | Wrap long lines |
| `translate` | `BrowserTranslator` | Localization |

Events: `select(path)`, `allExpandedChange(isAllExpanded)`, `openFile(filePath)`, `annotate(annotation)`. Slot: `overview` with `{ files, select }`. Exposes `showFiles(paths, location?)`.

### SourcePreviewPanel

`content`, `language`, `path`, `showLineNumbers`, `wordWrap`, `annotatable`, `state`, `error`, `translate`. Event: `annotate(annotation)`.

### MarkdownPanel

`content`, `state`, `error`, `outlineEnabled`, `translate`, plus the opt-in annotation contract below. Event: `openFile(href)`.

### AnnotationPopup

`anchor` (`AnnotationPopupAnchor`), `placement` (`'above' | 'below'`), `strategy` (`'absolute' | 'fixed'`), `width`, `label`, `description`, `placeholder`, `submitLabel`, `initialValue`, `optional`, `commandEnterSubmit`. Events: `submit(comment)`, `command-submit(comment)`, `cancel`.

### CodeSelectionAnnotation

`selection` and `commenting` (both `CodeSelection | null`). Events: `save({ selection, comment })`, `dismiss`.

## Annotation types

```ts
type CodeRange = { path: string; startLine: number; endLine: number; side?: 'old' | 'new' };

type CodeAnnotationInput = CodeRange & {
  text: string;      // the selected code, one source line per line; diff lines carry their +/- marker
  comment: string;
};

type CodeLocation = { path: string; line: number; endLine?: number; side?: 'old' | 'new' };
```

`describeCodeRange(range)` returns text like `src/app.ts lines 4-9`, or `… (before the change)` for the old side.

## Other helpers

| Export | Purpose |
| --- | --- |
| `useCodeSelection(container)` | Takes a ref to an element and tracks the code selection inside it |
| `collectMarkdownHeadings(root, documentId)` | Collect the headings of a rendered element for an outline (`MarkdownHeading[]`) |
| `sanitizeSvg(svg)` | Sanitize SVG before display |
| `fileKindColor` | A `Record<FileKind, string>` of CSS colors for file kind indicators |

### Markdown annotation contract

The following types are exported from the package root (not `/documents`):

```ts
type MarkdownDocumentIdentity = { id: string; revision: string };
type MarkdownPassageAnchor = {
  version: 1;
  document: MarkdownDocumentIdentity;
  start: number;
  end: number;
  exact: string;
  prefix: string;
  suffix: string;
};
type MarkdownAnnotationInput = { anchor: MarkdownPassageAnchor; text: string; comment: string };
type MarkdownAnnotation = MarkdownAnnotationInput & { id: string; number?: number };
type MarkdownAnnotationRevealResult = {
  annotationId: string;
  status: 'resolved' | 'missing' | 'ambiguous' | 'changed';
};
```

`MarkdownPanel` accepts `annotationDocument?: MarkdownDocumentIdentity`, `annotatable?: boolean` (default false) and `annotations?: readonly MarkdownAnnotation[]` (default empty). Identity is required for all annotation features; `annotatable` enables new captures. Saved records remain editable with creation disabled. Events: `annotate(input: MarkdownAnnotationInput)` and `updateAnnotation(annotation: MarkdownAnnotation)`. The app assigns IDs, persists records and supplies updates; the panel does not mutate supplied data.

Saved passages stay highlighted in browsers supporting CSS Custom Highlights. Markers show `number` or the one-based index in `annotations`. Hover a marker or its passage to read the comment. Clicking either opens the built-in editor. Supply `onEditAnnotation?: (id: string) => void` (`@edit-annotation` in templates) to handle those clicks in your own editor instead. Links keep their usual behavior. When passages overlap, the first matching record handles text clicks and each marker targets its own record.

The panel exposes `revealAnnotation(annotationId: string, options?: { edit?: boolean }): Promise<MarkdownAnnotationRevealResult>`. Wait for host document mounting and props assignment, then await this method. It waits for queued Vue updates, validates the saved occurrence, scrolls the local pane, focuses the marker and emphasizes the passage for two seconds. Explicit `edit: true` opens the shared popup with its prefilled input focused, even with a host click handler. Default `edit` is false.

- `resolved`: exactly one valid record at its captured position in the same document/revision.
- `missing`: unknown ID, different document ID or unavailable/empty/loading/error document.
- `ambiguous`: multiple records with the requested ID.
- `changed`: different revision, invalid offsets/quote/context or invalidation by replacement, superseding reveal or unmount. Invalidation into loading/error returns `missing`.

No fuzzy search or rebasing occurs. A changed document must be recaptured or explicitly reconciled by the host. A revision must never identify different Markdown source contents. Source, identity, state and saved-record changes discard pending comments and late results.

Offsets are inclusive start/exclusive end UTF-16 offsets into concatenated eligible rendered text nodes, not Markdown source offsets. Root whitespace inserted between blocks by the renderer contributes no text; text inside blocks retains its actual whitespace. `text` equals `anchor.exact`; `prefix` and `suffix` contain up to 32 UTF-16 units on either side. Stored offsets, quote and context must all match. Repeated text is resolved only at the stored position. IDs and revisions are opaque host strings; they grant no path/provider authority.

Current capture limitation: generated KaTeX and SVG/Mermaid text, images, hidden content and UI controls cannot supply an annotation passage; selections crossing generated content are rejected. Native selection/copy remains available. This does not claim semantic/source mapping for mathematical or diagram labels. Headings, prose, lists, tables and ordinary fenced code are intended text surfaces.
