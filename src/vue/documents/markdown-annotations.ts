export type MarkdownDocumentIdentity = { id: string; revision: string };
export type MarkdownPassageAnchor = {
  version: 1;
  document: MarkdownDocumentIdentity;
  start: number;
  end: number;
  exact: string;
  prefix: string;
  suffix: string;
};
export type MarkdownAnnotationInput = { anchor: MarkdownPassageAnchor; text: string; comment: string };
export type MarkdownAnnotation = MarkdownAnnotationInput & { id: string; number?: number };
export type MarkdownAnnotationRevealResult = { annotationId: string; status: 'resolved' | 'missing' | 'ambiguous' | 'changed' };

const excluded = 'button,input,textarea,select,svg,.katex,[hidden],[aria-hidden="true"]';

function markdownText(root: HTMLElement) {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || (parent === root && !node.textContent?.trim()) || parent.closest(excluded)) continue;
    let visible = true;
    for (let element: HTMLElement | null = parent; element && element !== root; element = element.parentElement) {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') { visible = false; break; }
    }
    if (visible) nodes.push(node as Text);
  }
  return { nodes, text: nodes.map(node => node.data).join('') };
}

export function captureMarkdownPassage(root: HTMLElement, range: Range, identity: MarkdownDocumentIdentity): MarkdownPassageAnchor | null {
  if (range.collapsed || !root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const { nodes, text } = markdownText(root);
  if ([...root.querySelectorAll(excluded)].some(element => range.intersectsNode(element))) return null;
  const included = nodes.filter(node => range.intersectsNode(node)
    && !(node === range.startContainer && range.startOffset === node.length)
    && !(node === range.endContainer && range.endOffset === 0));
  if (!included.length) return null;
  const first = included[0]!;
  const last = included[included.length - 1]!;
  const offsetOf = (target: Text) => nodes.slice(0, nodes.indexOf(target)).reduce((length, node) => length + node.length, 0);
  const start = offsetOf(first) + (range.startContainer === first ? range.startOffset : 0);
  const end = offsetOf(last) + (range.endContainer === last ? range.endOffset : last.length);
  const exact = text.slice(start, end);
  if (!exact.trim()) return null;
  return { version: 1, document: { ...identity }, start, end: start + exact.length, exact, prefix: text.slice(Math.max(0, start - 32), start), suffix: text.slice(start + exact.length, start + exact.length + 32) };
}

export function resolveMarkdownPassage(root: HTMLElement, anchor: MarkdownPassageAnchor, identity: MarkdownDocumentIdentity): Range | null {
  if (anchor.version !== 1 || anchor.document.id !== identity.id || anchor.document.revision !== identity.revision) return null;
  const { nodes, text } = markdownText(root);
  const { start, end } = anchor;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length
    || text.slice(start, end) !== anchor.exact || text.slice(Math.max(0, start - 32), start) !== anchor.prefix || text.slice(end, end + 32) !== anchor.suffix) return null;
  const range = document.createRange();
  let offset = 0;
  let started = false;
  for (const node of nodes) {
    const next = offset + node.length;
    if (!started && start < next) { range.setStart(node, start - offset); started = true; }
    if (started && end <= next) { range.setEnd(node, end - offset); return range; }
    offset = next;
  }
  return null;
}
