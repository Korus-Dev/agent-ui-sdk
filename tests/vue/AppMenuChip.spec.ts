// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import AppMenuChip from '../../src/vue/shared/menu/AppMenuChip.vue';
import type { AppMenuItem } from '../../src/vue/shared/menu/app-menu';

const items: AppMenuItem[] = [
  { id: 'recent', type: 'radio', label: 'Recent activity', checked: true },
  { id: 'name', type: 'radio', label: 'Alphabetical', checked: false },
];

describe('AppMenuChip', () => {
  it('shows the current choice, opens the shared menu and reports the selection', async () => {
    const wrapper = mount(AppMenuChip, { props: { label: 'Recent', ariaLabel: 'Sort by', items } });
    await vi.waitFor(() => expect(wrapper.find('.app-menu-chip').exists()).toBe(true));
    const chip = wrapper.get('.app-menu-chip');
    expect(chip.text()).toBe('Recent');
    expect(chip.attributes('aria-label')).toBe('Sort by');
    await chip.trigger('click');
    await vi.waitFor(() => expect(document.body.querySelector('.app-menu__item')).not.toBeNull());
    const rows = Array.from(document.body.querySelectorAll<HTMLElement>('.app-menu__item'));
    expect(rows.map((row) => row.textContent?.trim())).toEqual(['Recent activity', 'Alphabetical']);
    rows[1]!.click();
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('select')).toStrictEqual([['name']]);
  });

  it('lets the trigger describe the current choice for assistive technology', async () => {
    const wrapper = mount(AppMenuChip, { props: { label: 'Recent', ariaLabel: 'Sort by', triggerLabel: 'Sort repositories by recent activity', items } });
    await vi.waitFor(() => expect(wrapper.get('.app-menu-chip').attributes('aria-label')).toBe('Sort repositories by recent activity'));
  });
});
