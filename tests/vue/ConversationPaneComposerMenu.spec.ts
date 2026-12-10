// @vitest-environment jsdom

import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import {
  ConversationPane,
  createConversationPaneController,
} from '../../src/vue';

describe('ConversationPane composer menu', () => {
  it('sends one complete selection when switching between models at the same effort', async () => {
    const updateSettings = vi.fn();
    const efforts = ['low', 'high'].map(reasoningEffort => ({ reasoningEffort, description: '' }));
    const serviceTiers = [{ id: 'fast', name: 'Fast', description: '' }];
    const controller = createConversationPaneController({
      state: {
        identity: { messages: [] },
        capabilities: {
          models: true, skills: false, reasoningEffort: true, serviceTier: true,
          planMode: false, goals: false, approvals: false,
          steerPrompt: false, interrupt: false, history: false,
          deleteTurn: false, editTurn: false, retryTurn: false,
        },
        composer: { selectedModelId: 'first', selectedReasoningEffort: 'high', selectedServiceTier: 'fast' },
        catalogs: { models: [
          { id: 'first', model: 'first-model', displayName: 'First', supportedReasoningEfforts: efforts, serviceTiers },
          { id: 'second', model: 'second-model', displayName: 'Second', defaultReasoningEffort: 'low', supportedReasoningEfforts: efforts, serviceTiers },
          { id: 'plain', model: 'plain-model', displayName: 'Plain' },
        ] },
      },
      actions: { updateSettings },
    });
    const wrapper = mount(ConversationPane, { props: { controller } });
    try {
      await wrapper.get('[aria-label="Model and reasoning"]').trigger('click');
      await flushPromises();
      const second = wrapper.findAll('.app-menu__submenu').find(group => group.get('button').text() === 'Second')!;
      await second.trigger('mouseenter');
      await flushPromises();
      await second.findAll('[role="menuitemradio"]').find(item => item.text() === 'high')!.trigger('click');
      expect(updateSettings).toHaveBeenCalledExactlyOnceWith({ model: 'second', reasoningEffort: 'high', serviceTier: 'fast' });

      updateSettings.mockClear();
      await wrapper.get('[aria-label="Model and reasoning"]').trigger('click');
      await flushPromises();
      await wrapper.findAll('[role="menuitemradio"]').find(item => item.text() === 'Plain')!.trigger('click');
      expect(updateSettings).toHaveBeenCalledExactlyOnceWith({ model: 'plain', reasoningEffort: null, serviceTier: null });
    } finally {
      wrapper.unmount();
    }
  });

  it('routes controller leading items between Approval and Plan mode', async () => {
    const menuSelect = vi.fn();
    const permissions = { id: 'permissions', type: 'custom' as const, label: 'Permissions' };
    const controller = createConversationPaneController({
      state: {
        identity: { messages: [] },
        capabilities: {
          models: false, skills: false, reasoningEffort: false, serviceTier: false,
          planMode: true, goals: true, approvals: true, permissions: [{ id: 'ask-for-approval' }],
          steerPrompt: false, interrupt: false, history: false,
          deleteTurn: false, editTurn: false, retryTurn: false,
        },
        catalogs: { commands: [{ id: 'host.goal', name: 'goal', composerMode: { label: 'Goal' } }] },
        composer: {
          permission: 'ask-for-approval',
          leadingMenuItems: [permissions],
          menuItems: [{ id: 'custom', type: 'custom', label: 'Custom' }],
        },
      },
      actions: { menuSelect },
    });
    const wrapper = mount(ConversationPane, { props: { controller } });

    await wrapper.get('button[aria-label="Composer actions"]').trigger('click');

    const menu = wrapper.get('.chat-composer-action-menu').element;
    const labels = Array.from(menu.children).flatMap((child) => {
      const button = child instanceof HTMLButtonElement
        ? child
        : child.querySelector(':scope > button');
      const label = button?.querySelector('.agent-ui-composer-menu-list__label')?.textContent?.trim();
      return label ? [label] : [];
    });
    expect(labels).toStrictEqual(['Permissions', 'Permissions', 'Goal mode', 'Plan mode', 'Custom', 'Add Files & Photos']);

    await wrapper.findAll('button').find((button) => button.text() === 'Permissions' && !button.attributes('aria-haspopup'))!.trigger('click');
    expect(menuSelect).toHaveBeenCalledWith(permissions);
  });
});
