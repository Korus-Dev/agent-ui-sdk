// @vitest-environment jsdom
import { DOMWrapper, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MarkdownAnnotationRevealResult } from '../../../src/vue/documents/markdown-annotations';
import AnnotationPopup from '../../../src/vue/documents/AnnotationPopup.vue';
import MarkdownPanel from '../../../src/vue/documents/MarkdownPanel.vue';

afterEach(() => vi.restoreAllMocks());

async function mountDocument(content: string, attachTo?: HTMLElement) {
  const wrapper = mount(MarkdownPanel, { attachTo, props: { content, outlineEnabled: true } });
  await nextTick();
  return wrapper;
}

describe('MarkdownPanel', () => {
  it('keeps multiple diagrams independent and replaces them when document content changes', async () => {
    const wrapper = await mountDocument('```mermaid\nflowchart LR\n  A --> B\n```\n\n```mermaid\nflowchart RL\n  Client --> API\n```');
    try {
      expect(wrapper.findAll('svg[role="img"]')).toHaveLength(2);
      const ids = wrapper.findAll('svg[role="img"] [id]').map(element => element.attributes('id'));
      expect(new Set(ids).size).toBe(ids.length);

      await wrapper.setProps({ content: '# Replacement\n\n> ```mermaid\n> flowchart LR\n>   Start --> Finish\n> ```\n\nAfter replacement.' });
      expect(wrapper.get('blockquote svg[role="img"]').text()).toContain('Finish');
      expect(wrapper.text()).not.toContain('Client');
      expect(wrapper.text()).toContain('After replacement.');
    } finally { wrapper.unmount(); }
  });

  it('keeps invalid Mermaid readable without enabling authored HTML or losing the rest of the document', async () => {
    const source = 'not-a-diagram <script>run()</script>';
    const wrapper = await mountDocument('# Analysis\n\n```mermaid\n' + source + '\n```\n\nStill readable.\n\n<script>run()</script>');
    try {
      expect(wrapper.get('pre code').text()).toBe(source);
      expect(wrapper.find('svg[role="img"]').exists()).toBe(false);
      expect(wrapper.find('script').exists()).toBe(false);
      expect(wrapper.text()).toContain('Still readable.');
    } finally { wrapper.unmount(); }
  });

  it('renders markdown using the shared markdown surface', () => {
    const wrapper = mount(MarkdownPanel, {
      props: {
        content: '# Notes\n\n[Read docs](docs/architecture.md)\n\n```ts\nconst ok = true\n```',
      },
    });

    expect(wrapper.get('.markdown-panel__content').classes()).toContain('agent-ui-markdown');
    expect(wrapper.get('h1').text()).toBe('Notes');
    expect(wrapper.get('a').attributes('href')).toBe('docs/architecture.md');
    expect(wrapper.text()).toContain('const ok = true');
    expect(wrapper.find('[aria-expanded]').exists()).toBe(false);
  });

  it('builds an optional hierarchy from rendered headings, excluding code and unsafe markup', async () => {
    const wrapper = await mountDocument([
      '# **Notes** & `tips`',
      '### [Detail](docs/architecture.md)',
      '## Notes',
      '## Notes',
      '## Notes-2',
      '#',
      '# ![Diagram](diagram.png)',
      '```md\n# Not a heading\n```',
      '    # Neither is this',
      '<h1 onclick="alert(1)">Raw HTML</h1>',
      '## [Unsafe](javascript:alert(1))',
    ].join('\n\n'));

    const toggle = wrapper.get('button[aria-expanded]');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('nav').exists()).toBe(false);
    await toggle.trigger('click');
    const rows = wrapper.findAll('nav button');
    expect(rows.map(row => row.text())).toStrictEqual(['Notes & tips', 'Detail', 'Notes', 'Notes', 'Notes-2', 'Diagram', 'Unsafe']);
    expect(rows.map(row => row.attributes('aria-label'))).toStrictEqual([
      'Notes & tips (heading level 1)', 'Detail (heading level 3)', 'Notes (heading level 2)',
      'Notes (heading level 2)', 'Notes-2 (heading level 2)', 'Diagram (heading level 1)', 'Unsafe (heading level 2)',
    ]);
    const anchors = wrapper.findAll('h1,h2,h3').map(heading => heading.attributes('id')).filter(Boolean);
    expect(new Set(anchors).size).toBe(anchors.length);
    expect(wrapper.get('.markdown-panel__content a').attributes('href')).toBe('docs/architecture.md');
    expect(wrapper.find('[onclick]').exists()).toBe(false);
    expect(wrapper.find('[href^="javascript:"]').exists()).toBe(false);
    await toggle.trigger('click');
    expect(wrapper.find('nav').exists()).toBe(false);
    expect(wrapper.get('h1 strong').text()).toBe('Notes');
  });

  it('keeps the full label available when a long outline row is truncated', async () => {
    const wrapper = await mountDocument('# Guide\n\n## A long section title');
    await wrapper.get('button[aria-expanded]').trigger('click');
    const row = wrapper.findAll('nav button')[1]!;
    expect(row.attributes('title')).toBe('A long section title');
    expect(row.attributes('aria-label')).toBe('A long section title (heading level 2)');
    expect(getComputedStyle(row.element).textOverflow).toBe('ellipsis');
    expect(getComputedStyle(row.element).whiteSpace).toBe('nowrap');
  });

  it('uses quieter weights for deeper headings and emphasizes the active section', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const wrapper = await mountDocument('# Guide\n\n## Setup\n\n### Details', host);
      await wrapper.get('button[aria-expanded]').trigger('click');
      const rows = wrapper.findAll('nav button');
      Object.defineProperty(wrapper.get('.markdown-panel__document').element, 'scrollTo', { configurable: true, value: vi.fn() });
      await rows[0]!.trigger('click');
      expect(getComputedStyle(rows[0]!.element).fontWeight).toBe('var(--font-weight-bold)');
      expect(getComputedStyle(rows[1]!.element).fontWeight).toBe('var(--font-weight-semibold)');
      expect(getComputedStyle(rows[2]!.element).fontWeight).toBe('var(--font-weight-regular)');
      await rows[1]!.trigger('click');
      expect(rows[1]!.attributes('aria-current')).toBe('location');
      expect(getComputedStyle(rows[1]!.element).fontWeight).toBe('var(--font-weight-semibold)');
      expect(getComputedStyle(rows[0]!.element).fontWeight).toBe('var(--font-weight-bold)');
      expect(getComputedStyle(rows[2]!.element).fontWeight).toBe('var(--font-weight-regular)');
    } finally {
      host.remove();
    }
  });

  it('offers the outline through a compact floating icon control', async () => {
    const wrapper = await mountDocument('# Guide');
    const toggle = wrapper.get('button[aria-expanded]');
    expect(toggle.attributes('aria-label')).toBe('Outline');
    expect(toggle.attributes('title')).toBe('Outline');
    expect(toggle.text()).toBe('Outline');
    expect(toggle.find('svg').exists()).toBe(true);
    expect(getComputedStyle(toggle.element).position).toBe('absolute');
    await toggle.trigger('click');
    expect(wrapper.find('nav').exists()).toBe(true);
  });

  it('navigates duplicate headings within its own scroll pane and tracks manual scrolling', async () => {
    const pair = mount({
      components: { MarkdownPanel },
      template: '<MarkdownPanel content="# Start\n\n## Repeat\n\n## Repeat" outline-enabled /><MarkdownPanel content="# Start\n\n## Repeat" outline-enabled />',
    });
    await nextTick();
    const [wrapper, other] = pair.findAllComponents(MarkdownPanel);
    if (!wrapper || !other) throw new Error('Expected two markdown panels.');
    await wrapper.get('button[aria-expanded]').trigger('click');
    const viewport = wrapper.get('.markdown-panel__document').element as HTMLElement;
    Object.defineProperties(viewport, {
      clientHeight: { configurable: true, value: 100 },
      scrollHeight: { configurable: true, value: 650 },
    });
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ top: 40 } as DOMRect);
    wrapper.findAll('h1,h2').forEach((heading, index) => {
      vi.spyOn(heading.element, 'getBoundingClientRect').mockImplementation(() => ({ top: 48 + index * 300 - viewport.scrollTop } as DOMRect));
    });
    const scrollTo = vi.fn((options: ScrollToOptions) => { viewport.scrollTop = options.top ?? 0; });
    Object.defineProperty(viewport, 'scrollTo', { configurable: true, value: scrollTo });
    await wrapper.get('.markdown-panel__document').trigger('scroll');
    const rows = wrapper.findAll('nav button');
    expect(rows[0]!.attributes('aria-current')).toBe('location');
    await rows[2]!.trigger('click');
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 600, behavior: 'auto' });
    expect(rows[2]!.attributes('aria-current')).toBe('location');
    expect((other.get('.markdown-panel__document').element as HTMLElement).scrollTop).toBe(0);
    expect(other.get('h1').attributes('id')).not.toBe(wrapper.get('h1').attributes('id'));

    viewport.scrollTop = 320;
    await wrapper.get('.markdown-panel__document').trigger('scroll');
    expect(rows[1]!.attributes('aria-current')).toBe('location');
    expect(rows[2]!.attributes('aria-current')).toBeUndefined();
    viewport.scrollTop = 550;
    await wrapper.get('.markdown-panel__document').trigger('scroll');
    expect(rows[2]!.attributes('aria-current')).toBe('location');
  });

  it('replaces outline targets and removes controls for empty, loading and error documents', async () => {
    const wrapper = await mountDocument('# Old');
    await wrapper.get('button[aria-expanded]').trigger('click');
    await wrapper.setProps({ content: '## New\n\n### Child' });
    expect(wrapper.findAll('nav button').map(row => row.text())).toStrictEqual(['New', 'Child']);
    expect(wrapper.find('h1').exists()).toBe(false);
    const scrollTo = vi.fn();
    Object.defineProperty(wrapper.get('.markdown-panel__document').element, 'scrollTo', { configurable: true, value: scrollTo });
    vi.spyOn(wrapper.get('h3').element, 'getBoundingClientRect').mockReturnValue({ top: 200 } as DOMRect);
    await wrapper.findAll('nav button')[1]!.trigger('click');
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 192, behavior: 'auto' });
    for (const props of [{ content: '#\n\n##' }, { content: 'No headings' }, { content: ' ' }, { content: '# Hidden', state: 'loading' as const }, { state: 'error' as const }]) {
      await wrapper.setProps(props);
      expect(wrapper.find('nav').exists()).toBe(false);
      expect(wrapper.find('button[aria-expanded]').exists()).toBe(false);
    }
    await wrapper.setProps({ content: '# Back', state: 'idle' });
    expect(wrapper.get('button[aria-expanded]').attributes('aria-expanded')).toBe('false');
  });

  it('disconnects layout tracking on replacement and unmount', async () => {
    const observers: { callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(callback: ResizeObserverCallback) { observers.push({ callback, disconnect: this.disconnect }); }
    });
    const wrapper = await mountDocument('# First\n\n## Second');
    await wrapper.get('button[aria-expanded]').trigger('click');
    const viewport = wrapper.get('.markdown-panel__document').element;
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ top: 10 } as DOMRect);
    vi.spyOn(wrapper.get('h1').element, 'getBoundingClientRect').mockReturnValue({ top: -200 } as DOMRect);
    vi.spyOn(wrapper.get('h2').element, 'getBoundingClientRect').mockReturnValue({ top: 12 } as DOMRect);
    observers[0]!.callback([], {} as ResizeObserver);
    await nextTick();
    expect(wrapper.findAll('nav button')[1]!.attributes('aria-current')).toBe('location');
    await wrapper.setProps({ content: '# Replacement' });
    expect(observers[0]!.disconnect).toHaveBeenCalledOnce();
    wrapper.unmount();
    expect(observers[1]!.disconnect).toHaveBeenCalledOnce();
  });

  it('preserves a native text selection when expanding and collapsing the outline', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const wrapper = mount(MarkdownPanel, { attachTo: host, props: { content: '# Notes\n\nSelect **formatted** text.', outlineEnabled: true } });
    try {
      await nextTick();
      const range = document.createRange();
      range.selectNodeContents(wrapper.get('.markdown-panel__content p').element);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      const toggle = wrapper.get('button[aria-expanded]');
      await toggle.trigger('click');
      expect(selection.toString()).toBe('Select formatted text.');
      await toggle.trigger('click');
      expect(selection.toString()).toBe('Select formatted text.');
      selection.removeAllRanges();
    } finally {
      wrapper.unmount();
      host.remove();
    }
  });

  it('shows loading and error states', async () => {
    const loadingWrapper = mount(MarkdownPanel, {
      props: {
        content: '',
        state: 'loading',
      },
    });

    expect(loadingWrapper.text()).toContain('Loading markdown...');

    const errorWrapper = mount(MarkdownPanel, {
      props: {
        content: '',
        state: 'error',
        error: 'Could not read README.md',
      },
    });

    expect(errorWrapper.text()).toContain('Could not read README.md');
  });

  it('shows default error and empty states', () => {
    const errorWrapper = mount(MarkdownPanel, {
      props: {
        content: '',
        state: 'error',
      },
    });

    expect(errorWrapper.text()).toContain('Unable to load markdown.');

    const emptyWrapper = mount(MarkdownPanel, {
      props: {
        content: '   ',
      },
    });

    expect(emptyWrapper.text()).toContain('No markdown content.');
  });
});

describe('MarkdownPanel annotations', () => {
  const annotationDocument = { id: 'doc-A', revision: 'r1' };
  const content = 'First repeat.\n\nSecond **repeat**.';
  const mounted: ReturnType<typeof mount>[] = [];
  afterEach(() => {
    mounted.splice(0).forEach(wrapper => wrapper.unmount());
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });
  async function annotated(props: Record<string, unknown> = {}) {
    const wrapper = mount(MarkdownPanel, { attachTo: document.body, props: { content, annotationDocument, annotatable: true, ...props } });
    mounted.push(wrapper);
    await nextTick();
    return wrapper;
  }
  async function selectRepeat(wrapper: Awaited<ReturnType<typeof annotated>>) {
    const range = document.createRange();
    range.selectNodeContents(wrapper.get('strong').element);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    await wrapper.get('.markdown-panel__content').trigger('mouseup');
  }
  it('captures the selected formatted occurrence as document-relative text and context', async () => {
    const wrapper = await annotated();
    await selectRepeat(wrapper);
    await wrapper.get('[data-markdown-annotate]').trigger('click');
    const popup = document.body.querySelector<HTMLFormElement>('.annotation-popup')!;
    const input = popup.querySelector('input')!;
    expect(input.placeholder).toBe('What should change?');
    expect(popup.querySelector('button[type="submit"]')?.getAttribute('aria-label')).toBe('Add annotation');
    input.value = '  Clarify this  ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    popup.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await nextTick();
    expect(JSON.parse(JSON.stringify(wrapper.emitted('annotate')))).toEqual([[{
      anchor: { version: 1, document: annotationDocument, start: 20, end: 26, exact: 'repeat', prefix: 'First repeat.Second ', suffix: '.' },
      text: 'repeat', comment: 'Clarify this',
    }]]);
  });
  it.each(['collapsed', 'outside', 'cross-panel', 'whitespace', 'generated math'])('removes an obsolete offer when selection becomes %s', async kind => {
    const wrapper = await annotated();
    await selectRepeat(wrapper);
    expect(wrapper.find('[data-markdown-annotate]').exists()).toBe(true);
    const range = document.createRange();
    const outside = document.createElement('p');
    outside.textContent = 'other'; document.body.append(outside);
    if (kind === 'collapsed') range.setStart(wrapper.get('strong').element.firstChild!, 0);
    if (kind === 'outside') range.selectNodeContents(outside);
    if (kind === 'cross-panel') { range.setStart(wrapper.get('strong').element.firstChild!, 0); range.setEnd(outside.firstChild!, 3); }
    if (kind === 'whitespace') { const text = wrapper.get('p').element.firstChild!; range.setStart(text, 5); range.setEnd(text, 6); }
    if (kind === 'generated math') { const math = document.createElement('span'); math.className = 'katex'; math.textContent = 'formula'; wrapper.get('p').element.append(math); range.selectNodeContents(math); }
    window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range);
    await wrapper.get('.markdown-panel__content').trigger('mouseup');
    expect(wrapper.find('[data-markdown-annotate]').exists()).toBe(false);
    expect(wrapper.emitted('annotate')).toBeUndefined();
  });
  it.each([{ annotatable: false }, { annotationDocument: undefined }, { state: 'loading' }, { state: 'error' }])('keeps capture disabled with %j', async props => {
    const wrapper = await annotated(props);
    if (wrapper.find('strong').exists()) await selectRepeat(wrapper);
    expect(wrapper.find('[data-markdown-annotate]').exists()).toBe(false);
    expect(wrapper.emitted('annotate')).toBeUndefined();
  });

  it.each([
    ['source', { content: 'First repeat.\n\nSecond **repeat**. Changed' }],
    ['document identity', { annotationDocument: { id: 'doc-B', revision: 'r1' } }],
    ['revision', { annotationDocument: { id: 'doc-A', revision: 'r2' } }],
    ['loading', { state: 'loading' }], ['error', { state: 'error' }], ['disabled creation', { annotatable: false }],
  ])('invalidates a pending comment on %s change', async (_name, props) => {
    const wrapper = await annotated();
    await selectRepeat(wrapper);
    await wrapper.get('[data-markdown-annotate]').trigger('click');
    const popup = wrapper.getComponent(AnnotationPopup);
    await wrapper.setProps(props as never);
    expect(document.body.querySelector('.annotation-popup')).toBeNull();
    popup.vm.$emit('submit', 'late comment');
    await nextTick();
    expect(wrapper.emitted('annotate')).toBeUndefined();
  });

  const saved = { id: 'note-2', anchor: { version: 1 as const, document: annotationDocument, start: 20, end: 26, exact: 'repeat', prefix: 'First repeat.Second ', suffix: '.' }, text: 'repeat', comment: 'Original' };
  const commentInput = () => new DOMWrapper(document.querySelector<HTMLInputElement>('.annotation-popup input')!);
  it('keeps an unsaved draft when the host recreates the same document identity', async () => {
    const wrapper = await annotated();
    await selectRepeat(wrapper);
    await wrapper.get('[data-markdown-annotate]').trigger('click');
    await commentInput().setValue('Unfinished');

    await wrapper.setProps({ annotationDocument: { ...annotationDocument } });
    expect(document.querySelector<HTMLInputElement>('.annotation-popup input')?.value).toBe('Unfinished');
    await wrapper.setProps({ annotationDocument: { ...annotationDocument, revision: 'r2' } });
    expect(document.querySelector('.annotation-popup')).toBeNull();
  });

  it('isolates drafts when activating a different marker without a pointerdown', async () => {
    const other = { ...saved, id: 'other', comment: 'Second comment' };
    const wrapper = await annotated({ annotations: [saved, other] });
    await wrapper.get('[data-markdown-annotation="note-2"]').trigger('click');
    await commentInput().setValue('Unsaved first edit');

    // Keyboard activation focuses the marker and clicks it without an outside pointerdown.
    const marker = wrapper.get<HTMLButtonElement>('[data-markdown-annotation="other"]');
    marker.element.focus();
    await marker.trigger('click');
    await nextTick();
    const input = commentInput();
    expect(input.element.value).toBe(other.comment);
    expect(document.activeElement).toBe(input.element);
    await input.setValue('Revised second comment');
    await new DOMWrapper(input.element.form!).trigger('submit');
    expect(wrapper.emitted('updateAnnotation')).toEqual([[{ ...other, comment: 'Revised second comment' }]]);
  });

  it('shows a saved passage comment and emits a controlled edit for its opaque ID', async () => {
    const wrapper = await annotated({ annotatable: false, annotations: [saved] });
    const marker = wrapper.get('[data-markdown-annotation="note-2"]');
    expect(marker.attributes('aria-label')).toBe('Edit annotation 1');
    expect(marker.attributes('title')).toBe('Original');
    expect(marker.text()).toBe('1');
    await marker.trigger('click');
    const popup = wrapper.getComponent(AnnotationPopup);
    expect(popup.props('initialValue')).toBe('Original');
    popup.vm.$emit('submit', 'Revised');
    await nextTick();
    expect(wrapper.emitted('updateAnnotation')).toEqual([[{ ...saved, comment: 'Revised' }]]);
    expect(saved.comment).toBe('Original');
    expect(wrapper.emitted('annotate')).toBeUndefined();
  });

  it('keeps review numbers separate from the stable edit target across removal and renumbering', async () => {
    const onEditAnnotation = vi.fn();
    const other = { ...saved, id: 'other' };
    const wrapper = await annotated({ annotations: [other, saved], onEditAnnotation });
    const marker = () => wrapper.get('[data-markdown-annotation="note-2"]');
    expect(marker().text()).toBe('2');
    await wrapper.setProps({ annotations: [saved] });
    expect(marker().text()).toBe('1');
    await wrapper.setProps({ annotations: [{ ...saved, number: 7 }] });
    expect(marker().text()).toBe('7');
    await marker().trigger('click');
    expect(onEditAnnotation).toHaveBeenCalledWith(saved.id);
    expect(document.querySelector('.annotation-popup')).toBeNull();
  });

  it('keeps saved highlights independent across panels and releases reveal emphasis after two seconds', async () => {
    vi.useFakeTimers();
    const highlights = new Map<string, Set<Range>>();
    vi.stubGlobal('CSS', { highlights });
    vi.stubGlobal('Highlight', Set);
    try {
      const first = await annotated({ annotations: [saved] });
      const second = await annotated({ annotations: [saved] });
      const ranges = () => [...(highlights.get('markdown-annotations') ?? [])];
      expect(ranges().map(range => range.toString())).toEqual(['repeat', 'repeat']);
      await reveal(first, saved.id);
      expect(highlights.get('markdown-annotation-focus')?.size).toBe(1);
      vi.advanceTimersByTime(2000);
      expect(highlights.has('markdown-annotation-focus')).toBe(false);
      await first.setProps({ annotations: [] });
      expect(ranges()).toHaveLength(1);
      expect(second.get('strong').element.contains(ranges()[0]!.startContainer)).toBe(true);
      await second.setProps({ annotationDocument: { ...annotationDocument, revision: 'r2' } });
      expect(highlights.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('cancels a saved comment edit without changing host data', async () => {
    const wrapper = await annotated({ annotations: [saved] });
    await wrapper.get('[data-markdown-annotation="note-2"]').trigger('click');
    wrapper.getComponent(AnnotationPopup).vm.$emit('cancel');
    await nextTick();
    expect(wrapper.emitted('updateAnnotation')).toBeUndefined();
    expect(saved.comment).toBe('Original');
    expect(document.body.querySelector('.annotation-popup')).toBeNull();
  });
  it('keeps overlapping saved annotations independently editable', async () => {
    const overlapping = { ...saved, id: 'other-note', comment: 'Other' };
    const wrapper = await annotated({ annotations: [saved, overlapping] });
    await wrapper.get('[data-markdown-annotation="other-note"]').trigger('click');
    wrapper.getComponent(AnnotationPopup).vm.$emit('submit', 'Other revision');
    await nextTick();
    expect(wrapper.emitted('updateAnnotation')).toEqual([[{ ...overlapping, comment: 'Other revision' }]]);
    await wrapper.get('[data-markdown-annotation="note-2"]').trigger('click');
    expect(wrapper.getComponent(AnnotationPopup).props('initialValue')).toBe('Original');
  });

  function reveal(wrapper: Awaited<ReturnType<typeof annotated>>, id: string, options?: { edit?: boolean }) {
    return (wrapper.vm as unknown as { revealAnnotation(id: string, options?: { edit?: boolean }): Promise<MarkdownAnnotationRevealResult> }).revealAnnotation(id, options);
  }
  it.each([false, true])('reveals the saved occurrence after remount with edit=%s', async edit => {
    const initial = await annotated({ annotations: [saved] });
    initial.unmount(); mounted.splice(mounted.indexOf(initial), 1);
    const other = await annotated({ annotationDocument: { id: 'doc-B', revision: 'r1' }, annotations: [saved] });
    const wrapper = await annotated({ outlineEnabled: true, annotations: [saved] });
    const viewport = wrapper.get('.markdown-panel__document').element as HTMLElement;
    const scrollTo = vi.fn(); Object.defineProperty(viewport, 'scrollTo', { value: scrollTo, configurable: true });
    expect(await reveal(wrapper, 'note-2', { edit })).toEqual({ annotationId: 'note-2', status: 'resolved' });
    expect(scrollTo).toHaveBeenCalledOnce();
    expect(other.find('[data-markdown-annotation]').exists()).toBe(false);
    if (edit) {
      expect(document.activeElement).toBe(document.body.querySelector('.annotation-popup input'));
      expect((document.activeElement as HTMLInputElement).value).toBe('Original');
    } else {
      expect(document.activeElement).toBe(wrapper.get('[data-markdown-annotation="note-2"]').element);
      expect(document.body.querySelector('.annotation-popup')).toBeNull();
    }
  });

  it.each([
    ['unknown ID', [], 'missing'],
    ['wrong document', [{ ...saved, anchor: { ...saved.anchor, document: { id: 'doc-B', revision: 'r1' } } }], 'missing'],
    ['duplicate IDs', [saved, { ...saved }], 'ambiguous'],
    ['changed revision', [{ ...saved, anchor: { ...saved.anchor, document: { id: 'doc-A', revision: 'r0' } } }], 'changed'],
    ['different position', [{ ...saved, anchor: { ...saved.anchor, start: 6, end: 12 } }], 'changed'],
    ['different quote', [{ ...saved, anchor: { ...saved.anchor, exact: 'Repeat' } }], 'changed'],
    ['different context', [{ ...saved, anchor: { ...saved.anchor, prefix: 'Other ' } }], 'changed'],
  ])('reports %s without searching for another matching passage', async (_name, annotations, status) => {
    const wrapper = await annotated({ annotations });
    const sentinel = document.createElement('button'); document.body.append(sentinel); sentinel.focus();
    const scrollTo = vi.fn(); Object.defineProperty(wrapper.element, 'scrollTo', { value: scrollTo });
    expect(await reveal(wrapper, 'note-2', { edit: true })).toEqual({ annotationId: 'note-2', status });
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(sentinel);
    expect(document.body.querySelector('.annotation-popup')).toBeNull();
  });
  it.each(['loading', 'error'])('reports a saved target missing in a %s document', async state => {
    const wrapper = await annotated({ state, annotations: [saved] });
    expect(await reveal(wrapper, 'note-2')).toEqual({ annotationId: 'note-2', status: 'missing' });
  });

  it.each(['content', 'identity', 'annotations', 'unmount', 'newer reveal'])('prevents stale reveal after %s', async change => {
    const wrapper = await annotated({ annotations: [saved] });
    const scrollTo = vi.fn(); Object.defineProperty(wrapper.element, 'scrollTo', { value: scrollTo });
    const pending = reveal(wrapper, 'note-2', { edit: true });
    let newest: Promise<MarkdownAnnotationRevealResult> | undefined;
    if (change === 'content') void wrapper.setProps({ content: content + ' changed' });
    if (change === 'identity') void wrapper.setProps({ annotationDocument: { id: 'doc-B', revision: 'r1' } } as never);
    if (change === 'annotations') void wrapper.setProps({ annotations: [] } as never);
    if (change === 'unmount') { wrapper.unmount(); mounted.splice(mounted.indexOf(wrapper), 1); }
    if (change === 'newer reveal') newest = reveal(wrapper, 'note-2');
    expect(await pending).toEqual({ annotationId: 'note-2', status: 'changed' });
    if (newest) expect((await newest).status).toBe('resolved');
    else expect(scrollTo).not.toHaveBeenCalled();
    expect(document.body.querySelector('.annotation-popup')).toBeNull();
  });

  it('captures a keyboard selection across ordinary visible Markdown blocks', async () => {
    const wrapper = await annotated({ content: 'One **bold**.\n\nTwo `code`.' });
    const range = document.createRange();
    range.setStart(wrapper.get('strong').element.firstChild!, 0);
    range.setEnd(wrapper.get('code').element.firstChild!, 4);
    window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range);
    await wrapper.get('.markdown-panel__content').trigger('keyup', { key: 'ArrowRight', shiftKey: true });
    await wrapper.get('[data-markdown-annotate]').trigger('click');
    wrapper.getComponent(AnnotationPopup).vm.$emit('submit', 'Across blocks');
    await nextTick();
    expect(wrapper.emitted('annotate')).toEqual([[{
      anchor: { version: 1, document: annotationDocument, start: 4, end: 17, exact: 'bold.Two code', prefix: 'One ', suffix: '.' },
      text: 'bold.Two code', comment: 'Across blocks',
    }]]);
  });

});
