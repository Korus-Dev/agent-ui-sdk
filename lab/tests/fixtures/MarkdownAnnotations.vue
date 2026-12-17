<template>
  <section id="markdown-annotations" style="display:flex;gap:16px;margin-top:24px">
    <div style="display:flex;width:420px;height:260px">
      <MarkdownPanel v-if="mounted" :key="generation" ref="panel" :content="content" :annotation-document="identity" :annotations="annotations" annotatable outline-enabled @annotate="save" @update-annotation="update" />
    </div>
    <div style="display:flex;width:420px;height:260px">
      <MarkdownPanel :content="content" :annotation-document="{id:'doc-B',revision:identity.revision}" outline-enabled />
    </div>
  </section>
</template>
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import MarkdownPanel from '../../../src/vue/documents/MarkdownPanel.vue';
import type { MarkdownAnnotation, MarkdownAnnotationInput } from '../../../src/vue/documents/markdown-annotations';
const identity = ref({ id: 'doc-A', revision: 'r1' });
const content = ref('# Notes\n\nFirst **repeat**.\n\n' + Array.from({length: 20}, (_, index) => `Paragraph ${index}: visible document content.`).join('\n\n') + '\n\nSecond **repeat**.\n\nFinal paragraph.');
const annotations = ref<MarkdownAnnotation[]>([]);
const mounted = ref(true);
const generation = ref(0);
const panel = ref<InstanceType<typeof MarkdownPanel> | null>(null);
const save = (input: MarkdownAnnotationInput) => { annotations.value = [{...input,id:'note-2'}]; };
const update = (annotation: MarkdownAnnotation) => { annotations.value = annotations.value.map(record => record.id === annotation.id ? annotation : record); };
onMounted(() => Object.assign(window, { markdownFixture: {
  async edge() { identity.value = {id:'doc-A',revision:'r2'}; content.value = '**edge**'; annotations.value = []; await nextTick(); },
  overlap: () => { annotations.value = [...annotations.value, {...annotations.value[0]!, id:'overlap', comment:'Overlapping comment'}]; },
  removeOverlap: () => { annotations.value = annotations.value.filter(record => record.id !== 'overlap'); },
  read: () => JSON.parse(JSON.stringify(annotations.value)),
  async remount() { mounted.value = false; await nextTick(); generation.value++; mounted.value = true; await nextTick(); },
  reveal: (edit = false) => panel.value!.revealAnnotation('note-2', { edit }),
} }));
</script>
<style>
@media (max-width: 800px) { #markdown-annotations { padding-left: 40px; } }
</style>
