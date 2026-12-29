<template>
  <article
    ref="panelRoot"
    class="markdown-panel"
    :class="{
      'markdown-panel--outline-enabled': outlineEnabled,
      'markdown-panel--outline-open': outlineOpen && headings.length > 0,
    }"
    :aria-busy="state === 'loading'"
  >
    <button
      v-if="headings.length"
      ref="outlineToggle"
      class="markdown-panel__outline-toggle agent-ui-interactive"
      type="button"
      :aria-label="$t('surface.markdownPanel.outline')"
      :title="$t('surface.markdownPanel.outline')"
      :aria-expanded="outlineOpen"
      :aria-controls="outlineId"
      @click="outlineOpen = !outlineOpen"
    >
      <ListIcon aria-hidden="true" />
      {{ $t('surface.markdownPanel.outline') }}
    </button>
    <nav
      v-if="outlineOpen && headings.length"
      :id="outlineId"
      class="markdown-panel__outline"
      :aria-label="$t('surface.markdownPanel.documentOutline')"
    >
      <ol>
        <li v-for="heading in headings" :key="heading.id">
          <button
            class="agent-ui-interactive"
            type="button"
            :aria-label="$t('surface.markdownPanel.headingLevel', { title: heading.text, level: heading.level })"
            :title="heading.text"
            :class="{
              'markdown-panel__heading--top': heading.depth === 0,
              'markdown-panel__heading--section': heading.depth === 1,
            }"
            :aria-current="activeHeading === heading.id ? 'location' : undefined"
            :style="{ '--outline-depth': heading.depth }"
            @click="navigateToHeading(heading)"
          >{{ heading.text }}</button>
        </li>
      </ol>
    </nav>
    <div ref="documentRoot" class="markdown-panel__document" @scroll="updateActiveHeading">
      <div
        v-if="state === 'loading'"
        class="markdown-panel__empty agent-ui-text-shimmer"
      > {{ $t('surface.markdownPanel.loadingMarkdown') }} </div>
      <div
        v-else-if="state === 'error'"
        class="markdown-panel__empty markdown-panel__empty--error"
      >
        {{ error ?? $t('surface.markdownPanel.unableToLoadMarkdown') }}
      </div>
      <div
        v-else-if="content.trim()"
        class="markdown-panel__content agent-ui-markdown"
        :title="hoveredComment"
        :class="{ 'markdown-panel__content--annotated': hoveredComment !== undefined }"
        @mousemove="hoveredComment = passageAt($event)?.annotation.comment"
        @mouseleave="hoveredComment = undefined"
        @mousedown="cancelPassageClick"
        @contextmenu="openLinkMenu"
        @click="activateContent"
        @auxclick="activateContent"
        v-html="renderedMarkdown"
      />
      <div
        v-else
        class="markdown-panel__empty"
      > {{ $t('surface.markdownPanel.noMarkdownContent') }} </div>
    </div>
    <button
      v-for="marker in annotationMarkers"
      :key="marker.annotation.id"
      :data-markdown-annotation="marker.annotation.id"
      type="button"
      data-variant="primary"
      data-appearance="solid"
      :aria-label="$t('surface.markdownPanel.editAnnotation', { number: marker.number })"
      :title="marker.annotation.comment"
      class="markdown-panel__annotation agent-ui-interactive"
      :style="marker.style"
      @pointerdown.prevent
      @click="activateAnnotation(marker)"
    >{{ marker.number }}</button>
    <button
      v-if="annotationSelection && !annotationDraft"
      type="button"
      data-markdown-annotate
      class="markdown-panel__annotate agent-ui-interactive"
      :style="annotationActionStyle"
      @pointerdown.prevent
      @click="startAnnotation"
    >{{ $t('surface.markdownPanel.annotate') }}</button>
    <AnnotationPopup
      v-if="annotationDraft"
      :key="annotationDraft.id"
      :anchor="annotationDraft.rect"
      :description="annotationDraft.input.text"
      :label="$t('surface.markdownPanel.annotationComment')"
      :placeholder="$t('surface.markdownPanel.commentPlaceholder')"
      :submit-label="$t(annotationDraft.id === undefined ? 'surface.markdownPanel.saveAnnotation' : 'surface.markdownPanel.saveChanges')"
      :initial-value="annotationDraft.input.comment"
      strategy="fixed"
      @submit="submitAnnotation"
      @cancel="dismissAnnotation"
    />
    <AppContextMenu v-if="linkMenu" v-bind="linkMenu" />
  </article>
</template>

<script setup lang="ts">
import AppContextMenu from '../shared/menu/AppContextMenu.vue';
import { useLinkMenu } from '../shared/menu/link-menu';
import { renderMarkdown } from '../chat/message-markdown';
import { renderMermaidSVG } from 'beautiful-mermaid';
import { nextTick, computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
import { markdownTranslation } from './messages';
import type { BrowserTranslator } from '../../browser/ui-contracts';
import { ListIcon } from '../shared/icons/app-icons';
import { collectMarkdownHeadings, type MarkdownHeading } from './markdown-outline';
import AnnotationPopup, { type AnnotationPopupAnchor } from './AnnotationPopup.vue';
import { captureMarkdownPassage, resolveMarkdownPassage, type MarkdownAnnotationRevealResult, type MarkdownAnnotation, type MarkdownDocumentIdentity, type MarkdownAnnotationInput } from './markdown-annotations';
import { currentSelectionRange, useAnnotationHighlight } from './use-annotation-highlight';
import { sanitizeSvg } from './visualization-svg';

const { linkMenu, openLinkMenu } = useLinkMenu();
const props = withDefaults(defineProps<{
  translate?: BrowserTranslator;
  content: string;
  error?: string | null;
  outlineEnabled?: boolean;
  annotationDocument?: MarkdownDocumentIdentity;
  annotatable?: boolean;
  annotations?: readonly MarkdownAnnotation[];
  /** Route saved passage and marker clicks to the host's review editor. */
  onEditAnnotation?: (id: string) => void;
  state?: 'idle' | 'loading' | 'error';
}>(), {
  error: null,
  outlineEnabled: false,
  state: 'idle',
});

const translate: BrowserTranslator = (key, parameters) => props.translate?.(key, parameters) ?? markdownTranslation(key, parameters);
const $t = translate;
const documentId = `markdown-${useId()}`;
const emit = defineEmits<{ openFile: [href: string]; annotate: [input: MarkdownAnnotationInput]; updateAnnotation: [annotation: MarkdownAnnotation] }>();
const outlineId = `${documentId}-outline`;
const panelRoot = ref<HTMLElement | null>(null);
const documentRoot = ref<HTMLElement | null>(null);
const headings = shallowRef<MarkdownHeading[]>([]);
const activeHeading = ref<string | null>(null);
const outlineOpen = ref(false);
const outlineToggle = ref<HTMLElement>();
const renderedMarkdown = computed(() => {
  if (props.state !== 'idle' || !props.content.trim()) return '';
  const document = new DOMParser().parseFromString(renderMarkdown(props.content), 'text/html');
  let diagramIndex = 0;
  for (const code of document.querySelectorAll('pre > code.language-mermaid')) {
    try {
      const diagram = document.createElement('div');
      diagram.className = 'markdown-panel__diagram';
      const prefix = `${documentId}-diagram-${diagramIndex++}-`;
      diagram.innerHTML = sanitizeSvg(renderMermaidSVG(code.textContent ?? '', {
        transparent: true,
        bg: 'var(--color-shell-main)',
        fg: 'var(--color-text)',
      }));
      const svg = diagram.firstElementChild!;
      // Keep SVG definitions and styles local when a document has several diagrams.
      for (const element of svg.querySelectorAll('[id]')) element.id = prefix + element.id;
      for (const element of svg.querySelectorAll('*')) {
        for (const attribute of [...element.attributes]) {
          if (attribute.value.includes('url(#')) element.setAttribute(attribute.name, attribute.value.replaceAll('url(#', `url(#${prefix}`));
        }
      }
      for (const style of svg.querySelectorAll('style')) style.textContent = `@scope (.markdown-panel__diagram) { ${style.textContent} }`;
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', translate('visualize.kind.mermaid'));
      code.parentElement!.replaceWith(diagram);
    } catch {
      // Keep invalid or unsupported diagrams readable as ordinary fenced code.
    }
  }
  return document.body.innerHTML;
});
type AnnotationSelection = { input: MarkdownAnnotationInput; range: Range; rect: AnnotationPopupAnchor; id?: string };
const annotationSelection = shallowRef<AnnotationSelection | null>(null);
const annotationDraft = shallowRef<AnnotationSelection | null>(null);
const savedHighlight = useAnnotationHighlight('markdown-annotations');
const annotationHighlight = useAnnotationHighlight('markdown-annotation-focus', 1);
let focusTimer: ReturnType<typeof setTimeout> | undefined;
let passageClick: ReturnType<typeof setTimeout> | undefined;
const hoveredComment = ref<string>();
let annotationGeneration = 0;
const annotationActionStyle = computed(() => {
  const rect = annotationSelection.value?.rect;
  if (!rect) return {};
  const left = Math.max(12, Math.min(rect.x + rect.width - 96, window.innerWidth - 108));
  const top = Math.max(12, Math.min(rect.y + rect.height + 8, window.innerHeight - 44));
  return {
    position: 'fixed' as const,
    left: `${left}px`,
    top: `${clearOutline(left, top, 96, 32)}px`,
  };
});
function selectAnnotation(): void {
  annotationSelection.value = null;
  const root = documentRoot.value?.querySelector<HTMLElement>('.markdown-panel__content');
  const range = currentSelectionRange();
  if (!props.annotatable || !props.annotationDocument || props.state !== 'idle' || !root || !range) return;
  const anchor = captureMarkdownPassage(root, range, props.annotationDocument);
  if (!anchor) return;
  annotationSelection.value = { input: { anchor, text: anchor.exact, comment: '' }, range, rect: rangeRect(range) };
}
function startAnnotation(): void {
  clearTimeout(focusTimer);
  annotationDraft.value = annotationSelection.value;
  annotationHighlight.hold(annotationDraft.value?.range ?? null);
}
function dismissAnnotation(): void {
  annotationGeneration++;
  clearTimeout(focusTimer);
  cancelPassageClick();
  hoveredComment.value = undefined;
  annotationSelection.value = null;
  annotationDraft.value = null;
  annotationHighlight.release();
}
const submitAnnotation = computed(() => {
  const draft = annotationDraft.value;
  return (comment: string) => { if (draft && annotationDraft.value === draft) saveAnnotation(comment); };
});
watch([
  () => props.content,
  () => props.state,
  () => props.annotationDocument?.id,
  () => props.annotationDocument?.revision,
  () => props.annotatable,
], dismissAnnotation, { flush: 'sync' });
onBeforeUnmount(dismissAnnotation);
function saveAnnotation(comment: string): void {
  if (!annotationDraft.value) return;
  const { id, input } = annotationDraft.value;
  if (id !== undefined) emit('updateAnnotation', { ...input, id, comment });
  else emit('annotate', { ...input, comment });
  dismissAnnotation();
  window.getSelection()?.removeAllRanges();
}
type Marker = { annotation: MarkdownAnnotation; number: number; range: Range; style?: Record<string, string> };
const annotationMarkers = shallowRef<Marker[]>([]);
function rangeRect(range: Range): AnnotationPopupAnchor {
  const rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : { x: 12, y: 12, width: 0, height: 0 };
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}
function markerRect(range: Range): AnnotationPopupAnchor {
  const rects = range.getClientRects?.();
  return rects?.length ? rects[rects.length - 1]! : rangeRect(range);
}
function refreshAnnotations(): void {
  const root = documentRoot.value?.querySelector<HTMLElement>('.markdown-panel__content');
  const identity = props.annotationDocument;
  const records = props.annotations ?? [];
  annotationMarkers.value = !root || !identity || props.state !== 'idle' ? [] : records.flatMap((annotation, index) => {
    if (records.filter(candidate => candidate.id === annotation.id).length !== 1 || annotation.text !== annotation.anchor.exact) return [];
    const range = resolveMarkdownPassage(root, annotation.anchor, identity);
    return range ? [{ annotation, range, number: annotation.number ?? index + 1 }] : [];
  });
  savedHighlight.hold(annotationMarkers.value.map(marker => marker.range));
  positionAnnotations();
}

function clearOutline(left: number, top: number, width: number, height: number): number {
  const toggle = outlineToggle.value?.getBoundingClientRect();
  return toggle && left + width > toggle.left && left < toggle.right && top + height > toggle.top && top < toggle.bottom
    ? toggle.bottom + 2 : top;
}

// Scrolling and outline reflow only change geometry. Keep the validated ranges intact.
function positionAnnotations(): void {
  if (annotationSelection.value) annotationSelection.value = { ...annotationSelection.value, rect: rangeRect(annotationSelection.value.range) };
  if (!annotationMarkers.value.length) return;
  const bounds = (props.outlineEnabled ? documentRoot.value : panelRoot.value)?.getBoundingClientRect();
  if (!bounds) return;
  const occupied: { left: number; top: number; width: number }[] = [];
  annotationMarkers.value = annotationMarkers.value.map(marker => {
    const rect = markerRect(marker.range);
    const width = 16 + (String(marker.number).length - 1) * 7;
    const left = Math.max(bounds.left, Math.min(rect.x + rect.width + 2, bounds.right - width, window.innerWidth - width));
    const bottom = Math.min(bounds.bottom, window.innerHeight);
    let top = clearOutline(left, Math.max(bounds.top, Math.min(rect.y - 7, bottom - 16)), width, 16);
    const visible = !bounds.height || (rect.y + rect.height > bounds.top && rect.y < bounds.bottom && rect.x < bounds.right && rect.x + rect.width > bounds.left);
    if (visible) {
      const step = top - bounds.top > 36 + annotationMarkers.value.length * 18 ? -18 : 18;
      while (occupied.some(box => box.left < left + width && box.left + box.width > left && Math.abs(box.top - top) < 18)) top += step;
      occupied.push({ left, top, width });
    }
    return { ...marker, style: { left: `${left}px`, top: `${top}px`, visibility: visible ? 'visible' : 'hidden' } };
  });
}

function passageAt(event: MouseEvent): Marker | undefined {
  if (event.target instanceof Element && event.target.closest('a[href]')) return;
  return annotationMarkers.value.find(({ range }) => Array.from(range.getClientRects?.() ?? []).some(rect =>
    event.clientX >= rect.left && event.clientX < rect.right && event.clientY >= rect.top && event.clientY < rect.bottom));
}
function cancelPassageClick(): void {
  clearTimeout(passageClick);
}
function activateAnnotation(marker: Marker): void {
  dismissAnnotation();
  if (props.onEditAnnotation) props.onEditAnnotation(marker.annotation.id);
  else editAnnotation(marker.annotation, marker.range);
}
function editAnnotation(annotation: MarkdownAnnotation, range: Range): void {
  annotationSelection.value = null;
  annotationDraft.value = { id: annotation.id, input: annotation, range, rect: rangeRect(range) };
  annotationHighlight.hold(range);
}
watch(() => props.annotations, dismissAnnotation, { flush: 'sync', deep: true });
watch(() => [props.content, props.state, props.annotationDocument?.id, props.annotationDocument?.revision, props.annotations], refreshAnnotations, { flush: 'post', deep: true });
onMounted(refreshAnnotations);
watch(() => Boolean(props.annotationDocument && props.annotatable), enabled => {
  document.removeEventListener('mouseup', selectAnnotation);
  document.removeEventListener('keyup', selectAnnotation);
  if (enabled) {
    document.addEventListener('mouseup', selectAnnotation);
    document.addEventListener('keyup', selectAnnotation);
  }
}, { immediate: true });
onBeforeUnmount(() => {
  document.removeEventListener('mouseup', selectAnnotation);
  document.removeEventListener('keyup', selectAnnotation);
});
watch(() => Boolean(props.annotationDocument), enabled => {
  window.removeEventListener('scroll', positionAnnotations, true);
  window.removeEventListener('resize', positionAnnotations);
  if (enabled) {
    window.addEventListener('scroll', positionAnnotations, true);
    window.addEventListener('resize', positionAnnotations);
  }
}, { immediate: true });
onBeforeUnmount(() => {
  window.removeEventListener('scroll', positionAnnotations, true);
  window.removeEventListener('resize', positionAnnotations);
});
async function revealAnnotation(annotationId: string, options: { edit?: boolean } = {}): Promise<MarkdownAnnotationRevealResult> {
  dismissAnnotation();
  const generation = annotationGeneration;
  const stale = () => generation !== annotationGeneration;
  const invalidated = (): MarkdownAnnotationRevealResult => ({ annotationId, status: props.state !== 'idle' ? 'missing' : 'changed' });
  await nextTick();
  await nextTick();
  if (stale()) return invalidated();
  refreshAnnotations();
  const candidates = (props.annotations ?? []).filter(annotation => annotation.id === annotationId);
  if (!props.annotationDocument || props.state !== 'idle' || !documentRoot.value?.querySelector('.markdown-panel__content')) return { annotationId, status: 'missing' };
  if (candidates.length > 1) return { annotationId, status: 'ambiguous' };
  if (!candidates.length || candidates[0]!.anchor.document.id !== props.annotationDocument.id) return { annotationId, status: 'missing' };
  const marker = annotationMarkers.value.find(marker => marker.annotation.id === annotationId);
  if (!marker) return { annotationId, status: 'changed' };
  const viewport = props.outlineEnabled ? documentRoot.value : panelRoot.value;
  if (!viewport) return { annotationId, status: 'missing' };
  const rect = markerRect(marker.range);
  const top = viewport.scrollTop + rect.y - viewport.getBoundingClientRect().top - viewport.clientHeight / 2;
  if (typeof viewport.scrollTo === 'function') viewport.scrollTo({ top, behavior: 'auto' });
  else viewport.scrollTop = top;
  positionAnnotations();
  if (!options.edit) {
    annotationHighlight.hold(marker.range);
    focusTimer = setTimeout(annotationHighlight.release, 2000);
  }
  await nextTick();
  const button = [...(panelRoot.value?.querySelectorAll<HTMLButtonElement>('[data-markdown-annotation]') ?? [])].find(button => button.dataset.markdownAnnotation === annotationId);
  if (stale()) return invalidated();
  button?.focus({ preventScroll: true });
  if (options.edit) {
    editAnnotation(marker.annotation, marker.range);
    await nextTick();
    await nextTick();
  }
  if (stale()) return invalidated();
  return { annotationId, status: 'resolved' };
}
defineExpose({ revealAnnotation });
let resizeObserver: ResizeObserver | undefined;

function activateContent(event: MouseEvent): void {
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
  const href = anchor?.getAttribute('href');
  if (!href) {
    // Give a second press time to start a native word selection.
    if (event.type !== 'click' || event.detail > 1 || !window.getSelection()?.isCollapsed) return;
    const marker = passageAt(event);
    if (marker) passageClick = setTimeout(() => activateAnnotation(marker), 250);
    return;
  }
  if (href.startsWith('#')) return;
  event.preventDefault();
  if (event.type === 'auxclick' && event.button !== 1) return;
  if (/^https?:\/\//iu.test(href)) {
    window.open(href, '_blank', 'noopener,noreferrer');
  } else if (!/^[a-z][a-z\d+.-]*:/iu.test(href) || /^file:/iu.test(href)) {
    emit('openFile', href);
  }
}

function updateActiveHeading(): void {
  const viewport = documentRoot.value;
  if (!viewport || !headings.value.length) return;
  const top = viewport.getBoundingClientRect().top + 16;
  let active = headings.value[0]!;
  for (const heading of headings.value) {
    if (heading.element.getBoundingClientRect().top > top) break;
    active = heading;
  }
  if (viewport.scrollTop > 0 && viewport.clientHeight > 0 && Math.ceil(viewport.scrollTop + viewport.clientHeight) >= viewport.scrollHeight) {
    active = headings.value[headings.value.length - 1]!;
  }
  activeHeading.value = active.id;
}

function navigateToHeading(heading: MarkdownHeading): void {
  const viewport = documentRoot.value;
  if (!viewport) return;
  viewport.scrollTo({
    top: viewport.scrollTop + heading.element.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 8,
    behavior: 'auto',
  });
  activeHeading.value = heading.id;
}

function refreshOutline(): void {
  resizeObserver?.disconnect();
  resizeObserver = undefined;
  const contentRoot = documentRoot.value?.querySelector<HTMLElement>('.markdown-panel__content');
  headings.value = props.outlineEnabled && contentRoot ? collectMarkdownHeadings(contentRoot, documentId) : [];
  activeHeading.value = null;
  if (!headings.value.length) outlineOpen.value = false;
  updateActiveHeading();
  if (contentRoot && (headings.value.length || props.annotationDocument) && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => { updateActiveHeading(); positionAnnotations(); });
    resizeObserver.observe(documentRoot.value!);
    resizeObserver.observe(contentRoot!);
  }
}

onMounted(refreshOutline);
watch(() => [props.content, props.state, props.outlineEnabled, !!props.annotationDocument], refreshOutline, { flush: 'post' });
onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  headings.value = [];
});
</script>

<style scoped>
.markdown-panel {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: auto;
  padding: var(--space-8);
  scrollbar-width: thin;
}

.markdown-panel--outline-enabled {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
  padding: 0;
}

.markdown-panel--outline-open {
  grid-template-columns: minmax(0, min(40%, 220px)) minmax(0, 1fr);
}

.markdown-panel--outline-enabled .markdown-panel__document {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: var(--space-8);
  scrollbar-width: thin;
}

.markdown-panel--outline-open .markdown-panel__document {
  grid-column: 2;
}

.markdown-panel__outline-toggle,
.markdown-panel__outline button {
  border: 0;
  border-radius: var(--radius-sm);
  --agent-ui-state-rest-foreground: var(--color-text-muted);
  --agent-ui-state-hover: var(--color-surface-high);
  --agent-ui-state-selected: var(--color-primary-container);
  --agent-ui-state-selected-foreground: var(--color-on-primary-container);
  --agent-ui-state-focus-ring-offset: -2px;
  font: inherit;
  font-size: var(--font-size-12);
  text-align: left;
  user-select: none;
}

.markdown-panel__outline-toggle {
  position: absolute;
  top: var(--space-4);
  right: var(--space-4);
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 28px;
  padding: 0 var(--space-4);
  border: 1px solid var(--color-border);
  --agent-ui-state-rest: var(--color-shell-main);
  box-shadow: var(--shadow-sm);
}

.markdown-panel__outline-toggle svg {
  width: 14px;
  height: 14px;
}

.markdown-panel__outline {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: var(--space-2) var(--space-2);
  border-right: 1px solid var(--color-border);
  background: var(--color-shell-main);
  scrollbar-width: thin;
}

.markdown-panel__outline ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

.markdown-panel__outline button {
  --outline-depth: 0;
  display: block;
  width: 100%;
  min-height: 30px;
  padding: var(--space-3) var(--space-4);
  padding-left: min(40%, calc(var(--space-4) + var(--outline-depth) * var(--space-8)));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: var(--font-weight-regular);
}

.markdown-panel__outline .markdown-panel__heading--top {
  font-weight: var(--font-weight-bold);
}

.markdown-panel__outline .markdown-panel__heading--section {
  font-weight: var(--font-weight-semibold);
}

.markdown-panel__outline button[aria-current]:not(.markdown-panel__heading--top) {
  font-weight: var(--font-weight-semibold);
}

.markdown-panel__empty {
  color: var(--color-text-muted);
  font-size: var(--font-size-13);
  line-height: var(--line-height-18);
}

.markdown-panel__empty--error {
  color: var(--color-error);
}

.markdown-panel__content :deep(.markdown-panel__diagram svg) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: var(--space-8) auto;
}
</style>

<style scoped>
.markdown-panel__content--annotated {
  cursor: pointer;
}

.markdown-panel__annotation {
  position: fixed;
  z-index: 1;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius-full);
  font: 600 var(--font-size-10) / 1 var(--font-family-ui, var(--font-family-base));
}

.markdown-panel__annotate {
  box-sizing: border-box;
  max-width: calc(100vw - 24px);
  z-index: 2999;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  --agent-ui-state-rest: var(--color-surface-lowest);
  --agent-ui-state-hover: color-mix(in srgb, var(--color-text) 8%, var(--agent-ui-state-rest));
  --agent-ui-state-pressed: color-mix(in srgb, var(--color-text) 16%, var(--agent-ui-state-rest));
  --agent-ui-state-rest-foreground: var(--color-text);
  font: 500 var(--font-size-13) / 1.2 var(--font-family-ui, var(--font-family-base));
}
</style>
