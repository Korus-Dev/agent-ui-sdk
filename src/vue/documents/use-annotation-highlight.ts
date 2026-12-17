import { onBeforeUnmount } from 'vue';

/** The CSS highlight that keeps the passage being commented on visible once the comment box takes focus. */
export const annotationHighlightName = 'code-annotation-focus';

/** Each mounted panel owns only its own ranges in the shared document registry. */
export function useAnnotationHighlight(name = annotationHighlightName, priority = 0) {
  let held: Range[] = [];

  function release(): void {
    const highlight = globalThis.CSS?.highlights?.get(name);
    if (highlight && held.length) {
      for (const range of held) highlight.delete(range);
      if (!highlight.size) CSS.highlights.delete(name);
    }
    held = [];
  }

  function hold(value: Range | Range[] | null): void {
    release();
    if (!value || !globalThis.CSS?.highlights || typeof Highlight === 'undefined') return;
    held = Array.isArray(value) ? value : [value];
    if (!held.length) return;
    const highlight = CSS.highlights.get(name) ?? new Highlight();
    highlight.priority = priority;
    for (const range of held) highlight.add(range);
    CSS.highlights.set(name, highlight);
  }

  onBeforeUnmount(release);
  return { hold, release };
}

/** A copy of the native selection, or null when nothing is selected. */
export function currentSelectionRange(): Range | null {
  const selection = window.getSelection?.();
  return selection && selection.rangeCount > 0 && !selection.getRangeAt(0).collapsed ? selection.getRangeAt(0).cloneRange() : null;
}
