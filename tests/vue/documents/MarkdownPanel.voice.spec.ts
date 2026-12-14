// @vitest-environment jsdom
import { mount, flushPromises } from '@vue/test-utils';
import { computed, nextTick, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
const voice = vi.hoisted(() => ({ finish: () => {}, dispose: vi.fn() }));
vi.mock('../../../src/vue/native-capabilities', async original => ({ ...await original<typeof import('../../../src/vue/native-capabilities')>(), getNativeRendererApi: () => ({ capabilities: { transcription: true } }) }));
vi.mock('../../../src/vue/chat/use-chat-composer-voice', () => ({
  useComposerVoice: (options: { onTranscript(text: string): void }) => {
    const recording = ref(false);
    const transcribing = ref(false);
    return {
      isRecording: recording, isTranscribing: transcribing, isStarting: ref(false),
      transcript: ref({finalText: '', partialText: ''}),
      buttonDisabled: ref(false), buttonLabel: computed(() => recording.value ? 'Stop recording' : 'Record voice prompt'), buttonTitle: ref('Record voice prompt'),
      toggle: async () => { recording.value = true; },
      stop: async () => {
        recording.value = false; transcribing.value = true;
        await new Promise<void>(resolve => { voice.finish = resolve; });
        options.onTranscript('late dictated comment'); transcribing.value = false;
        return true;
      },
      cancel: vi.fn(), dispose: voice.dispose,
    };
  },
}));
import MarkdownPanel from '../../../src/vue/documents/MarkdownPanel.vue';
afterEach(() => { document.body.innerHTML = ''; voice.dispose.mockClear(); });
it('ignores delayed dictation submission from a replaced document even while a new comment is open', async () => {
  const wrapper = mount(MarkdownPanel, { attachTo: document.body, props: { content: '**passage**', annotatable: true, annotationDocument: { id: 'doc-A', revision: 'r1' } } });
  const start = async () => {
    const range = document.createRange(); range.selectNodeContents(wrapper.get('strong').element);
    const selection = window.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
    await wrapper.get('.markdown-panel__content').trigger('mouseup');
    await wrapper.get('[data-markdown-annotate]').trigger('click');
  };
  try {
    await start();
    const oldPopup = document.body.querySelector('.annotation-popup')!;
    (oldPopup.querySelector('[aria-label="Record voice prompt"]') as HTMLButtonElement).click();
    await nextTick();
    oldPopup.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await nextTick();
    await wrapper.setProps({ annotationDocument: { id: 'doc-B', revision: 'r1' } });
    expect(voice.dispose).toHaveBeenCalledOnce();
    await start();
    voice.finish(); await flushPromises();
    expect(wrapper.emitted('annotate')).toBeUndefined();
    expect((document.body.querySelector('.annotation-popup input') as HTMLInputElement).value).toBe('');
  } finally { wrapper.unmount(); window.getSelection()?.removeAllRanges(); }
});
