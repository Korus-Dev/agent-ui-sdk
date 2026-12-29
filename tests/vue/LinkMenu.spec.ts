// @vitest-environment jsdom
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { h } from 'vue';
import { expect, it, vi } from 'vitest';
import { MarkdownPanel, MessageList, provideHostCapabilities, provideLinkMenu } from '../../src/vue';

const href = 'https://example.com/docs?q=storm#map';
const content = `[Weather](${href}) [File](notes.md)`;
const body = new DOMWrapper(document.body);

it('replaces a selected chat link with the browser and copy menu without intercepting files', async () => {
  const wrapper = mount(MessageList, { attachTo: document.body, props: {
    messages: [{ role: 'assistant', id: 'm', content }], messageTextSelection: true,
  } });
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn() } });
  const external = vi.spyOn(window, 'open').mockReturnValue(null);
  try {
    const link = wrapper.get<HTMLAnchorElement>('a');
    link.element.focus();
    window.getSelection()!.selectAllChildren(link.element);
    await link.get('span').trigger('contextmenu', { button: 2 });
    const menu = body.get('[role="menu"]');
    expect(document.activeElement).not.toBe(link.element);
    expect(window.getSelection()!.isCollapsed).toBe(true);
    const items = menu.findAll('[role="menuitem"]');
    expect(items.map(item => item.text())).toEqual(['Open in external browser', 'Copy link']);
    await items[0]!.trigger('click');
    expect(external).toHaveBeenCalledWith(href, '_blank', 'noopener,noreferrer');
    await wrapper.get('a[href="notes.md"]').trigger('contextmenu');
    expect(body.find('[role="menu"]').exists()).toBe(false);
  } finally { external.mockRestore(); wrapper.unmount(); vi.unstubAllGlobals(); }
});

it('opens a Markdown link in the provided browser and copies the full target from its icon', async () => {
  const openInApp = vi.fn();
  const writeText = vi.fn();
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const wrapper = mount({ setup() {
    provideLinkMenu({ openInApp, labels: { inApp: 'Open in workspace' } });
    return () => h(MarkdownPanel, { content });
  } });
  try {
    const icon = wrapper.get('a svg');
    await icon.trigger('contextmenu');
    const first = body.get('[role="menuitem"]');
    expect(first.text()).toBe('Open in workspace');
    await first.trigger('click');
    expect(openInApp).toHaveBeenCalledWith(href);
    await icon.trigger('contextmenu');
    await body.findAll('[role="menuitem"]').at(-1)!.trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(href);
    expect(body.find('[role="menu"]').exists()).toBe(false);
  } finally { wrapper.unmount(); vi.unstubAllGlobals(); }
});

it('respects host permissions and lets a subtree keep the native menu', async () => {
  const wrapper = mount({ setup() {
    provideHostCapabilities({
      capabilities: { clipboard: false, externalLinks: true, attachments: false, transcription: false },
      openExternal: vi.fn(), copyToClipboard: vi.fn(), pickAttachments: vi.fn(),
      ingestAttachments: vi.fn(), transcribeAudio: vi.fn(),
    });
    const Native = { setup() {
      provideLinkMenu(false);
      return () => h(MarkdownPanel, { content });
    } };
    return () => [h(MarkdownPanel, { content }), h(Native)];
  } });
  const panels = wrapper.findAll('article');
  const native = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  panels[1]!.get('a').element.dispatchEvent(native);
  expect(native.defaultPrevented).toBe(false);
  await panels[0]!.get('a').trigger('contextmenu');
  expect(body.get('[role="menu"]').findAll('[role="menuitem"]').map(item => item.text())).toEqual(['Open in external browser']);
});
