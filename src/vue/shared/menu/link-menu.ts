import { computed, inject, provide, shallowRef, type InjectionKey } from 'vue';
import { conversationLinkFromHref } from '../../chat/conversation-links';
import { copyTextToClipboard } from '../../chat/message-actions';
import { useHostCapabilities } from '../../native-capabilities';
import { ArrowUpRightIcon, CopyIcon, WorldIcon } from '../icons/app-icons';
import type { AppMenuItem } from './app-menu';

export type LinkMenuOptions = {
  openInApp?: (href: string) => void | Promise<void>;
  openExternal?: (href: string) => void | Promise<void>;
  labels?: Partial<Record<'title' | 'inApp' | 'external' | 'copy', string>>;
  onError?: (error: unknown) => void;
};

const key: InjectionKey<LinkMenuOptions | false> = Symbol('link-menu');

/** Configure web links in descendant conversations and Markdown panels, or pass false for native menus. */
export function provideLinkMenu(options: LinkMenuOptions | false): void {
  provide(key, options);
}

export function useLinkMenu() {
  const options = inject(key, {});
  const host = useHostCapabilities();
  const target = shallowRef<{ href: string; x: number; y: number }>();
  const close = () => { target.value = undefined; };

  const items = computed<AppMenuItem[]>(() => {
    if (!options) return [];
    const { labels, openInApp, openExternal } = options;
    const actions: AppMenuItem[] = [];
    if (openInApp) actions.push({ id: 'in-app', type: 'action', label: labels?.inApp ?? 'Open in built-in browser', icon: WorldIcon });
    if (openExternal || !host || host.capabilities.externalLinks) {
      actions.push({ id: 'external', type: 'action', label: labels?.external ?? 'Open in external browser', icon: ArrowUpRightIcon });
    }
    if (host ? host.capabilities.clipboard : navigator.clipboard?.writeText) {
      actions.push({ id: 'copy', type: 'action', label: labels?.copy ?? 'Copy link', icon: CopyIcon });
    }
    return actions;
  });

  function openLinkMenu(event: MouseEvent) {
    if (event.defaultPrevented || !items.value.length || !(event.target instanceof Element)) return;
    const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
    const link = conversationLinkFromHref(anchor?.getAttribute('href') ?? '');
    if (!anchor || link?.kind !== 'external' || !/^https?:\/\//i.test(link.href)) return;
    event.preventDefault();
    // A secondary click can select a link and offer Annotate over the menu.
    const selection = window.getSelection();
    if (selection?.containsNode(anchor, true)) selection.removeAllRanges();
    anchor.blur();
    target.value = { href: link.href, x: event.clientX, y: event.clientY };
  }

  const linkMenu = computed(() => {
    if (!options || !target.value) return;
    const { href, x, y } = target.value;
    const { labels, openInApp, openExternal, onError } = options;
    async function onSelect(id: string) {
      close();
      try {
        if (id === 'in-app') await openInApp?.(href);
        else if (id === 'copy') await copyTextToClipboard(href, host);
        else if (openExternal) await openExternal(href);
        else if (host) await host.openExternal(href);
        else window.open(href, '_blank', 'noopener,noreferrer');
      } catch (error) {
        if (!onError) throw error;
        onError(error);
      }
    }
    return { x, y, items: items.value, ariaLabel: labels?.title ?? 'Link actions', onSelect, onClose: close };
  });
  return { linkMenu, openLinkMenu };
}
