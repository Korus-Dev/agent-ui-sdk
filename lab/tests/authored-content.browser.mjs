import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { chromium, webkit } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));
const source = name => JSON.stringify(path.join(root, 'src/vue', name));
const cacheDir = await mkdtemp(path.join(tmpdir(), 'sdk-authored-content-'));
const fixtureId = '\0authored-content';
const server = await createServer({
  configFile: false, root, cacheDir, optimizeDeps: { noDiscovery: true, include: ['vue', '@tabler/icons-vue', 'fix-webm-duration', 'beautiful-mermaid'] },
  plugins: [vue(), {
    name: 'authored-content-fixture',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url !== '/authored-content') return next();
        response.setHeader('Content-Type', 'text/html');
        response.end('<!doctype html><body class="agent-ui-theme"><div id="app"></div><script type="module" src="/authored-content.js"></script>');
      });
    },
    resolveId(id) { if (id === '/authored-content.js') return fixtureId; },
    load(id) {
      if (id !== fixtureId) return;
      return `
        import { createApp, h, ref } from 'vue';
        import Composer from ${source('components/Composer.vue')};
        import { provideMentionPresentation } from ${source('chat/mention-presentation.ts')};
        import MarkdownAnnotations from ${JSON.stringify(path.join(root, 'lab/tests/fixtures/MarkdownAnnotations.vue'))};
        import Message from ${source('components/Message.vue')};
        import MessageEditor from ${source('chat/ChatMessageEditor.vue')};
        import { promptContentDispatchText } from '@korus-dev/multi-agent-sdk/prompt';
        import ${source('styles.css')};
        const state = ref({text:'',selectionStart:0,selectionEnd:0});
        const submitted = ref(null);
        const attachmentOnly = ref(false);
        const catalogs = ref(true);
        const history = ref(undefined);
        const editing = ref(false);
        const externalContext = ref(false);
        window.contextSteers = [];
        const artwork = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14"/>');
        const skill = {name:'cp',displayName:'Commit-Push',path:'/skills/cp/SKILL.md',iconSmall:artwork,enabled:true};
        const plugin = {id:'computer-use@openai-bundled',name:'computer-use',displayName:'Computer Use',iconUrl:artwork,brandColor:'#ff0000',enabled:true};
        const groups = [{id:'agents',label:'Agents',items:[{id:'agent-1',value:'agent:1',label:'Alex'}]}];
        window.authoredFixture = {
          clearCatalogs() { catalogs.value = false; },
          reload() { const {prompt,options}=submitted.value; submitted.value={prompt:promptContentDispatchText(options.content,prompt)}; },
          edit() { editing.value=true; },
          recall() { const {prompt,options}=submitted.value; catalogs.value=false; state.value={text:'',selectionStart:0,selectionEnd:0}; history.value=[options?.content?promptContentDispatchText(options.content,prompt):prompt]; },
          contextOnly() { this.reset(); externalContext.value=true; window.contextSteers=[]; },
          attachmentOnly(authored) { this.reset(); attachmentOnly.value=true; submitted.value={prompt:'(no user instructions)',options:authored?{content:[{type:'text',text:'(no user instructions)'}]}:undefined}; },
          reset() { attachmentOnly.value=false; externalContext.value=false; history.value=undefined; editing.value=false; state.value={text:'',selectionStart:0,selectionEnd:0}; catalogs.value=true; },
          restore() { const {prompt,options}=submitted.value; state.value={text:prompt,content:options?.content,selectionStart:prompt.length,selectionEnd:prompt.length}; },
          read() { return {state:state.value,submitted:submitted.value}; },
        };
        createApp({setup() {
          provideMentionPresentation(({ groupId }) => groupId === 'agents' ? { icon:null, class:'contact' } : undefined);
          return ()=>h('main',[
          h(MarkdownAnnotations),
          h(Composer,{capabilities:{skills:true,steerPrompt:true},disabled:false,isSending:externalContext.value,hasExternalContent:externalContext.value,suggestedPrompt:externalContext.value?'Suggested follow-up':undefined,followUpBehavior:'steer',composerState:state.value,promptHistory:history.value,
            skills:catalogs.value?[skill]:[],plugins:catalogs.value?[plugin]:[],mentionGroups:catalogs.value?groups:[],
            'onUpdate:composerState':value=>state.value=value,
            onSend:(prompt,options)=>submitted.value={prompt,options},
            onSteer:(prompt,options)=>window.contextSteers.push({prompt,options}),
          }),
          submitted.value?h(Message,{message:{id:'submitted',role:'user',status:'complete',kind:attachmentOnly.value?'steer':undefined,
            parts:[{type:'text',text:submitted.value.prompt},...(attachmentOnly.value?[{type:'attachment',attachment:{kind:'image',name:'reference.svg',path:'/mock/reference.svg',url:'/lab/public/attachment-preview.svg',mimeType:'image/svg+xml'}}]:[])],metadata:{promptContent:submitted.value.options?.content}},
            skills:catalogs.value?[skill]:[],plugins:catalogs.value?[plugin]:[],mentionGroups:catalogs.value?groups:[]}):null,
          submitted.value?.options?.content?h('button',{onClick:()=>editing.value=true},'Edit saved prompt'):null,
          editing.value?h(MessageEditor,{key:submitted.value.prompt,content:submitted.value.prompt,
            promptContent:submitted.value.options.content,cancelLabel:'Cancel',inputLabel:'Edit submitted prompt',saveLabel:'Resubmit',
            onSave:(prompt,options)=>window.inlineSubmission={prompt,options}}):null,
        ])}}).mount('#app');
      `;
    },
  }], server: { port: 0 },
});
let browser;
const appearance = element => {
  const style = getComputedStyle(element);
  return Object.fromEntries(['color', 'padding', 'borderRadius', 'fontSize', 'fontWeight', 'lineHeight', 'gap']
    .map(key => [key, style[key]]));
};
const chipFill = element => {
  const context = document.createElement('canvas').getContext('2d');
  context.fillStyle = getComputedStyle(element).backgroundColor;
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data];
};
const iconAppearance = element => ({
  paths: [...element.querySelectorAll('path')].map(path => path.getAttribute('d')),
  color: getComputedStyle(element).color,
  visible: element.getBoundingClientRect().width > 0,
  width: getComputedStyle(element).width, height: getComputedStyle(element).height,
});
const textAlignment = element => {
  const anchor = element.closest('[data-prompt-mention]') ?? element;
  let previous = anchor.previousSibling;
  while (previous && (previous.nodeType === Node.COMMENT_NODE || !previous.textContent?.trim())) previous = previous.previousSibling;
  const range = document.createRange(); range.selectNodeContents(previous);
  const text = range.getBoundingClientRect();
  const pill = element.getBoundingClientRect();
  return pill.y + pill.height / 2 - text.y - text.height / 2;
};
async function focusEnd(locator) {
  await locator.focus();
  await locator.evaluate(element => {
    const range = document.createRange(); range.selectNodeContents(element); range.collapse(false);
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  });
}
try {
  await server.listen();
  for (const engine of [chromium, webkit]) {
    browser = await engine.launch();
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    page.on('pageerror', error => console.error(error.message));
    await page.goto(new URL('authored-content', server.resolvedUrls.local[0]).href);
    const editor = page.locator('.chat-composer [role="textbox"]');
    await editor.pressSequentially('$cp');
    await page.locator('.chat-composer__send').click();
    assert.equal(await page.locator('.chat-user-text').innerText(), '$cp');
    assert.equal(await page.locator('.chat-user-text__mention').count(), 0);

    await editor.pressSequentially('$cp then $cp');
    assert.equal(await editor.locator('[data-skill-name]').count(), 0);
    await page.getByRole('option', { name: 'Commit-Push', exact: true }).waitFor();
    await editor.press('Enter');
    await editor.locator('[data-skill-name="cp"]').waitFor();
    const skillPill = editor.locator('[data-skill-name="cp"] .chat-mention-chip');
    const skillStyle = await skillPill.evaluate(appearance);
    assert.deepEqual(await skillPill.evaluate(chipFill), [249, 251, 255, 255], 'Draft chips use 35% of the light primary container');
    const skillIcon = await skillPill.locator('svg').evaluate(iconAppearance);
    const skillAlignment = await skillPill.evaluate(textAlignment);
    await page.locator('.chat-composer__send').click();
    const messageSkill = page.locator('.chat-user-text__mention--skill');
    assert.deepEqual(await messageSkill.evaluate(chipFill), [244, 247, 255, 255], 'Sent chips use 70% against the gray bubble');
    assert.deepEqual(await messageSkill.evaluate(appearance), skillStyle, 'Skill pills must match composer styling');
    assert.deepEqual(await messageSkill.locator('svg').evaluate(iconAppearance), skillIcon, 'Skill fallback icons must match');
    const messageSkillAlignment = await messageSkill.evaluate(textAlignment);
    assert(Math.abs(messageSkillAlignment - skillAlignment) <= 0.5, `Skill alignment: composer ${skillAlignment}px, message ${messageSkillAlignment}px`);
    const expected = [
      { type: 'text', text: '$cp then ' },
      { type: 'mention', kind: 'skill', id: '/skills/cp/SKILL.md', value: 'cp', label: 'Commit-Push' },
    ];
    assert.deepEqual(await page.evaluate(() => window.authoredFixture.read().submitted), {
      prompt: '$cp then Commit-Push', options: { content: expected },
    });
    await page.evaluate(() => window.authoredFixture.clearCatalogs());
    assert.equal(await page.locator('.chat-user-text__mention--skill').innerText(), 'Commit-Push');
    await page.evaluate(() => window.authoredFixture.restore());
    await editor.locator('[data-skill-name="cp"]').waitFor();
    await focusEnd(editor); await editor.pressSequentially(' done');
    assert.deepEqual((await page.evaluate(() => window.authoredFixture.read().state)).content,
      [...expected, { type: 'text', text: ' done' }]);

    assert.equal(await editor.locator('[data-skill-name]').count(), 1, 'Draft restore must not duplicate chips');
    await page.getByRole('button', { name: 'Edit saved prompt', exact: true }).click();
    const inline = page.getByRole('textbox', { name: 'Edit submitted prompt' });
    await focusEnd(inline);
    await inline.evaluate(element => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', ' pasted'); clipboardData.setData('text/html', '<b> pasted</b>');
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    assert.equal(await inline.textContent(), '$cp then Commit-Push pasted');
    assert.equal(await inline.locator('b').count(), 0);
    assert.equal(await editor.locator('[data-skill-name]').count(), 1, 'Inline paste must not alter another draft');
    await inline.press('ControlOrMeta+z');
    assert.equal(await inline.textContent(), '$cp then Commit-Push');
    assert.equal(await editor.locator('[data-skill-name]').count(), 1, 'Inline undo must not alter another draft');
    await inline.press('ControlOrMeta+Shift+z');
    assert.equal(await inline.textContent(), '$cp then Commit-Push pasted');
    assert.equal(await editor.locator('[data-skill-name]').count(), 1, 'Inline redo must not alter another draft');
    assert.equal(await editor.textContent(), '$cp then Commit-Push done', 'Inline editing must leave the other draft text unchanged');
    await page.getByRole('button', { name: 'Resubmit', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.inlineSubmission), {
      prompt: '$cp then Commit-Push pasted', options: { content: [...expected, { type: 'text', text: ' pasted' }] },
    });

    await page.screenshot({ path: `/tmp/sdk-authored-content-${engine.name()}.png` });
    await page.evaluate(() => window.authoredFixture.recall());
    await focusEnd(editor); await editor.press('ArrowUp');
    await editor.locator('[data-skill-name="cp"]').waitFor();
    assert.equal(await editor.textContent(), '$cp then Cp');
    assert.equal(await page.locator('.chat-composer-skill-menu').count(), 0);
    await editor.press('Enter');
    assert.deepEqual((await page.evaluate(() => window.authoredFixture.read().submitted)).options.content, [expected[0], { ...expected[1], label: 'Cp' }]);
    await page.evaluate(() => window.authoredFixture.reset());
    const composerHeight = () => editor.evaluate(element => element.closest('.chat-composer').getBoundingClientRect().height);
    const singleLineHeight = await composerHeight();
    await page.addStyleTag({ content: '.contact { --agent-ui-mention-color: #3a6951; --agent-ui-mention-background: #effbeb }' });
    await focusEnd(editor); await editor.pressSequentially('@Al');
    await page.locator('.chat-composer-at-menu__item').filter({ hasText: 'Alex' }).waitFor();
    assert.equal(await composerHeight(), singleLineHeight, 'Typing a single line keeps the empty composer height');
    await editor.press('Enter');
    await editor.locator('[data-mention-value="agent:1"]').waitFor();
    const contactStyle = await editor.locator('.contact').evaluate(appearance);
    assert.equal(contactStyle.color, 'rgb(58, 105, 81)');
    assert.deepEqual(await editor.locator('.contact').evaluate(chipFill), [239, 251, 235, 255]);
    assert.equal(await editor.locator('.contact svg').count(), 0);
    assert.equal(await composerHeight(), singleLineHeight, 'A mention chip must not increase the single-line composer height');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    assert.equal(await composerHeight(), singleLineHeight, 'The same mention stays visible at single-line height in dark mode');
    await page.evaluate(() => { delete document.documentElement.dataset.theme; });
    await page.locator('.chat-composer__send').click();
    assert.deepEqual((await page.evaluate(() => window.authoredFixture.read().submitted)).options.content, [
      { type: 'mention', kind: 'custom', id: 'agent-1', value: 'agent:1', label: 'Alex', groupId: 'agents' },
    ]);
    await page.evaluate(() => window.authoredFixture.clearCatalogs());
    assert.deepEqual(await page.locator('.chat-user-text .contact').evaluate(appearance), contactStyle);
    assert.deepEqual(await page.locator('.chat-user-text .contact').evaluate(chipFill), [239, 251, 235, 255]);
    assert.equal(await page.locator('.chat-user-text__mention--custom').innerText(), 'Alex');
    await page.evaluate(() => window.authoredFixture.reload());
    assert.equal(await page.locator('.chat-user-text__mention--custom').innerText(), 'Alex', 'Agent links restore pills without authored metadata or catalogs');
    await page.evaluate(() => window.authoredFixture.recall());
    await focusEnd(editor); await editor.press('ArrowUp');
    await editor.locator('[data-mention-value="agent:1"]').waitFor();
    assert.equal(await editor.textContent(), 'Alex');
    await editor.press('Enter');
    assert.equal((await page.evaluate(() => window.authoredFixture.read().submitted)).options.content[0].value, 'agent:1');
    await page.evaluate(() => window.authoredFixture.reset());
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1);
    await editor.dispatchEvent('blur');
    await focusEnd(editor); await editor.pressSequentially('Use @computer-use');
    await page.locator('.chat-composer-at-menu__item').filter({ hasText: 'Computer Use' }).waitFor();
    await page.clock.runFor(121); // Cross the earlier blur's 120ms close deadline without real time.
    await editor.press('Enter');
    const composerPill = editor.locator('[data-plugin-name] .chat-mention-chip');
    const composerStyle = await composerPill.evaluate(appearance);
    const composerIcon = await composerPill.locator('svg').evaluate(iconAppearance);
    const pluginAlignment = await composerPill.evaluate(textAlignment);
    await page.locator('.chat-composer__send').click();
    const messagePill = page.locator('.chat-user-text__mention--plugin');
    assert.deepEqual(await messagePill.evaluate(appearance), composerStyle, 'Message pills must use composer pill styling');
    assert.deepEqual(await messagePill.locator('svg').evaluate(iconAppearance), composerIcon, 'Plugin fallback icons must match');
    const messagePluginAlignment = await messagePill.evaluate(textAlignment);
    assert(Math.abs(messagePluginAlignment - pluginAlignment) <= 0.5, `Plugin alignment: composer ${pluginAlignment}px, message ${messagePluginAlignment}px`);
    await page.screenshot({ path: `/tmp/sdk-message-pills-${engine.name()}.png` });
    await page.evaluate(() => window.authoredFixture.recall());
    await focusEnd(editor); await editor.press('ArrowUp');
    await editor.locator('[data-plugin-name="computer-use"]').waitFor();
    assert.equal(await editor.textContent(), 'Use Computer Use');
    await editor.press('Enter');
    assert.equal((await page.evaluate(() => window.authoredFixture.read().submitted)).options.content[1].id, 'computer-use@openai-bundled');
    await page.evaluate(() => window.authoredFixture.reset());
    const href = 'https://x.com/home';
    await focusEnd(editor); await editor.pressSequentially(href);
    await page.locator('.chat-composer__send').click();
    const link = page.getByRole('link', { name: href, exact: true });
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), href);
    await page.context().route(href, route => route.fulfill({ contentType: 'text/html', body: '<p>Isolated link target</p>' }));
    for (const input of ['click', 'keyboard']) {
      const opened = page.waitForEvent('popup');
      if (input === 'click') await link.click();
      else { await link.focus(); await link.press('Enter'); }
      const popup = await opened;
      await popup.waitForLoadState('domcontentloaded');
      assert.equal(popup.url(), href);
      await popup.close();
    }
    await page.screenshot({ path: `/tmp/sdk-plain-url-${engine.name()}.png` });
    await page.evaluate(() => window.authoredFixture.contextOnly());
    await focusEnd(editor);
    assert.equal(await editor.textContent(), '');
    await page.locator('.chat-composer__send').click();
    await editor.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.contextSteers.map(entry => entry.prompt)), ['', ''],
      'Host annotations must submit by click or Enter without accepting the suggested prompt');
    await editor.press('ControlOrMeta+Enter');
    assert.equal((await page.evaluate(() => window.authoredFixture.read().submitted)).prompt, '',
      'The alternate queue shortcut also forwards context-only work');
    await editor.dblclick();
    assert.equal(await editor.textContent(), 'Suggested follow-up', 'Double-click accepts the suggestion');
    assert.equal(await page.evaluate(() => window.contextSteers.length), 2, 'Double-click never submits');
    assert.equal(await editor.evaluate(element => {
      const selection = getSelection();
      return selection.isCollapsed && selection.anchorNode?.parentElement === element
        && selection.anchorOffset === element.textContent.length;
    }), true, 'Accepted suggestion leaves the caret at the end');
    await editor.press('ControlOrMeta+z');
    assert.equal(await editor.textContent(), '', 'Suggestion acceptance can be undone');
    await editor.dblclick();
    await editor.dblclick({ position: { x: 20, y: 8 } });
    assert.equal(await editor.textContent(), 'Suggested follow-up', 'A second double-click preserves the draft');
    assert.ok(await editor.evaluate(() => getSelection().toString().length > 0), 'Existing draft retains native word selection');
    for (const authored of [false, true]) {
      await page.setViewportSize({ width: authored ? 390 : 900, height: 700 });
      await page.evaluate(authored => window.authoredFixture.attachmentOnly(authored), authored);
      await page.locator('.chat-attachment-block__preview').waitFor();
      await page.waitForFunction(() => document.querySelector('.chat-attachment-block__preview')?.naturalWidth > 0);
      assert.equal(await page.locator('.chat-message__stack').count(), 0, 'Attachment-only prompts have no placeholder bubble');
      assert.equal(await page.locator('.chat-message--steer-below').textContent().then(text => text.trim()), 'Steered conversation');
      assert.equal((await page.evaluate(() => window.authoredFixture.read().submitted)).prompt, '(no user instructions)',
        'Hiding the placeholder must preserve the submitted payload');
    }
    await page.screenshot({ path: `/tmp/sdk-attachment-only-${engine.name()}.png` });
    console.log(`${engine.name()}: literal triggers, explicit skill/agent chips, draft restoration and inline paste/undo/resubmit preserve authored content; plain URLs open by click and keyboard.`);
    await page.setViewportSize({ width: 1000, height: 700 });
    const markdown = page.locator('#markdown-annotations .markdown-panel').first();
    const target = markdown.locator('strong').last();
    await target.scrollIntoViewIfNeeded();
    const bounds = await target.boundingBox();
    await page.mouse.move(bounds.x + 1, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2, { steps: 12 });
    await page.mouse.up();
    const action = markdown.locator('[data-markdown-annotate]');
    await page.evaluate(() => {
      document.body.style.setProperty('--agent-ui-state-hover', 'rgb(0 0 0 / 8%)');
      document.body.style.setProperty('--agent-ui-state-pressed', 'rgb(0 0 0 / 16%)');
    });
    async function checkOpaque(control) {
      const alpha = () => control.evaluate(element => {
        const context = document.createElement('canvas').getContext('2d');
        context.fillStyle = getComputedStyle(element).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        return context.getImageData(0, 0, 1, 1).data[3];
      });
      await control.hover();
      assert.equal(await alpha(), 255, 'Hover must stay opaque over document text');
      await page.mouse.down();
      assert.equal(await alpha(), 255, 'Pressed controls must stay opaque');
      await page.mouse.up();
    }
    await checkOpaque(action);
    const comment = page.locator('.annotation-popup input');
    await comment.waitFor({ state: 'visible' });
    assert.equal(await comment.getAttribute('placeholder'), 'What should change?');
    assert.equal(await comment.evaluate(element => element === document.activeElement), true);
    assert.equal(await page.evaluate(() => CSS.highlights.get('markdown-annotation-focus')?.size), 1,
      'The native selected passage stays highlighted while its comment is focused');
    await comment.fill('Saved second occurrence');
    await page.evaluate(() => {
      document.body.style.setProperty('--agent-ui-primary-container-color', '#0f2f4f');
      document.body.style.setProperty('--agent-ui-on-primary-container-color', '#dce7ff');
    });
    assert.equal(await target.evaluate(element => getComputedStyle(element, '::highlight(markdown-annotation-focus)').backgroundColor), 'rgb(15, 47, 79)', 'Passage paint follows the shared semantic highlight material');
    assert.equal(await target.evaluate(element => getComputedStyle(element, '::highlight(markdown-annotation-focus)').color), 'rgb(220, 231, 255)');
    await page.screenshot({path: `/tmp/sdk-markdown-selection-${engine.name()}.png`});
    await page.locator('.annotation-popup button[type="submit"]').click();
    await page.waitForFunction(() => window.markdownFixture.read().length === 1);
    const savedPassage = await page.evaluate(() => window.markdownFixture.read()[0]);
    assert.equal(savedPassage.text, 'repeat');
    assert.equal(savedPassage.anchor.document.id, 'doc-A');
    const numbered = markdown.locator('[data-markdown-annotation="note-2"]');
    assert.equal(await numbered.textContent(), '1');
    assert.equal(await numbered.getAttribute('title'), savedPassage.comment);
    assert.equal(await page.evaluate(() => [...CSS.highlights.get('markdown-annotations')][0].toString()), 'repeat');
    await checkOpaque(numbered);
    await comment.press('Escape');
    await target.hover();
    assert.equal(await target.evaluate(element => element.closest('.markdown-panel__content').title), savedPassage.comment);
    await target.click();
    await page.clock.runFor(300);
    await comment.waitFor({ timeout: 2500 });
    assert.equal(await comment.inputValue(), savedPassage.comment);
    await comment.press('Escape');
    await target.dblclick();
    await page.clock.runFor(300);
    await action.waitFor({ timeout: 2500 });
    assert.equal(await page.evaluate(() => getSelection().toString().trim()), 'repeat');
    await action.click();
    assert.equal(await comment.inputValue(), '', 'Selecting an annotated word starts a new comment');
    await comment.press('Escape');
    await page.evaluate(() => window.markdownFixture.remount());
    await markdown.locator('.markdown-panel__document').evaluate(element => { element.scrollTop = 0; });
    await page.evaluate(() => window.markdownFixture.reveal());
    assert.equal(await page.evaluate(() => CSS.highlights.get('markdown-annotation-focus')?.size), 1);
    await page.clock.runFor(2000);
    assert.equal(await page.evaluate(() => CSS.highlights.has('markdown-annotation-focus')), false);
    assert.equal(await page.evaluate(() => CSS.highlights.get('markdown-annotations')?.size), 1);
    await markdown.locator('.markdown-panel__document').evaluate(element => { element.scrollTop = 0; });
    const otherScroll = await page.locator('#markdown-annotations .markdown-panel').last().locator('.markdown-panel__document').evaluate(element => element.scrollTop);
    assert.deepEqual(await page.evaluate(() => window.markdownFixture.reveal(true)), { annotationId: 'note-2', status: 'resolved' });
    await comment.waitFor({ state: 'visible' });
    assert.equal(await comment.inputValue(), 'Saved second occurrence');
    assert.equal(await comment.evaluate(element => element === document.activeElement), true);
    const targetVisible = await target.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const pane = element.closest('.markdown-panel__document').getBoundingClientRect();
      return rect.top >= pane.top && rect.bottom <= pane.bottom;
    });
    assert.ok(targetVisible, 'Remount reveal scrolls the exact second occurrence into its own pane');
    assert.equal(await page.locator('#markdown-annotations .markdown-panel').last().locator('.markdown-panel__document').evaluate(element => element.scrollTop), otherScroll);
    await page.screenshot({path: `/tmp/sdk-markdown-reveal-${engine.name()}.png`});
    await comment.press('Escape');
    await markdown.locator('.markdown-panel__document').evaluate(element => { element.scrollTop -= 30; element.dispatchEvent(new Event('scroll')); });
    await page.waitForFunction(() => {
      const panel = document.querySelector('#markdown-annotations .markdown-panel');
      const marker = panel.querySelector('[data-markdown-annotation]')?.getBoundingClientRect();
      const target = [...panel.querySelectorAll('strong')].at(-1).getBoundingClientRect();
      return marker && Math.abs(marker.top + 7 - target.top) < 2;
    });
    await page.evaluate(() => window.markdownFixture.overlap());
    await markdown.locator('[data-markdown-annotation="overlap"]').waitFor();
    await markdown.locator('[data-markdown-annotation="note-2"]').click({ timeout: 5000 });
    assert.equal(await comment.inputValue(), 'Saved second occurrence');
    await comment.press('Escape');
    await markdown.locator('[data-markdown-annotation="overlap"]').click({ timeout: 5000 });
    assert.equal(await comment.inputValue(), 'Overlapping comment');
    await comment.press('Escape');
    await page.evaluate(() => window.markdownFixture.removeOverlap());
    await page.setViewportSize({ width: 760, height: 700 });
    await page.waitForFunction(() => {
      const panel = document.querySelector('#markdown-annotations .markdown-panel');
      const marker = panel.querySelector('[data-markdown-annotation]')?.getBoundingClientRect();
      const target = [...panel.querySelectorAll('strong')].at(-1).getBoundingClientRect();
      return marker && Math.abs(marker.left - 2 - target.right) < 2 && Math.abs(marker.top + 7 - target.top) < 2;
    }, null, { timeout: 5000 });
    await page.evaluate(() => {
      const spacer = document.createElement('div'); spacer.style.height = '1000px'; document.body.append(spacer);
      window.scrollBy(0, 40);
    });
    await page.waitForFunction(() => {
      const panel = document.querySelector('#markdown-annotations .markdown-panel');
      const marker = panel.querySelector('[data-markdown-annotation]')?.getBoundingClientRect();
      const target = [...panel.querySelectorAll('strong')].at(-1).getBoundingClientRect();
      return marker && Math.abs(marker.top + 7 - target.top) < 2;
    }, null, { timeout: 5000 });
    await page.screenshot({path: `/tmp/sdk-markdown-annotations-${engine.name()}.png`});
    await markdown.locator('strong').first().scrollIntoViewIfNeeded();
    await markdown.locator('strong').first().dblclick();
    await page.keyboard.press('Shift+ArrowRight');
    assert.equal(await page.evaluate(() => getSelection().toString()), 'repeat.');
    await markdown.locator('[data-markdown-annotate]').click();
    await comment.fill('Keyboard passage');
    await page.locator('.annotation-popup button[type="submit"]').click();
    await page.waitForFunction(() => window.markdownFixture.read()[0]?.comment === 'Keyboard passage');
    assert.equal(await page.evaluate(() => window.markdownFixture.read()[0].text), 'repeat.', 'Keyboard completion captures the current extended passage');
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      const section = document.querySelector('#markdown-annotations'); section.style.marginTop = '200px';
      const pane = section.querySelector('.markdown-panel__document'); pane.scrollTop = 200; pane.dispatchEvent(new Event('scroll'));
    });
    const hiddenMarker = markdown.locator('[data-markdown-annotation="note-2"]');
    assert.equal(await hiddenMarker.evaluate(element => getComputedStyle(element).visibility), 'hidden', 'Off-pane passage markers cannot overlay other application content');
    await markdown.locator('h1').evaluate(element => {
      element.style.textAlign = 'right';
      element.closest('.markdown-panel__document').scrollTop = 0;
      const range = document.createRange();
      range.selectNodeContents(element);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await action.click();
    await comment.fill('Heading comment');
    await comment.press('Enter');
    await page.waitForFunction(() => window.markdownFixture.read()[0]?.comment === 'Heading comment');
    const outline = markdown.locator('.markdown-panel__outline-toggle');
    for (const open of [false, true]) {
      if (open) await outline.click();
      await page.waitForFunction(() => {
        const panel = document.querySelector('#markdown-annotations .markdown-panel');
        const marker = panel.querySelector('[data-markdown-annotation]').getBoundingClientRect();
        const outline = panel.querySelector('.markdown-panel__outline-toggle').getBoundingClientRect();
        const pane = panel.querySelector('.markdown-panel__document').getBoundingClientRect();
        return marker.right <= pane.right && marker.left >= pane.left && marker.top >= outline.bottom;
      }, null, { timeout: 3000 });
    }
    await page.evaluate(async () => {
      await window.markdownFixture.edge();
      const section = document.querySelector('#markdown-annotations');
      section.firstElementChild.style.cssText = 'position:fixed;right:0;bottom:0;width:220px;height:48px;display:flex';
      section.querySelector('.markdown-panel__content p').style.textAlign = 'right';
    });
    const edgeText = markdown.locator('strong');
    const edgeBounds = await edgeText.boundingBox();
    await page.mouse.move(edgeBounds.x + 1, edgeBounds.y + edgeBounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(edgeBounds.x + edgeBounds.width - 1, edgeBounds.y + edgeBounds.height / 2, {steps: 8});
    await page.mouse.up();
    const edgeAction = markdown.locator('[data-markdown-annotate]');
    assert.ok(await edgeAction.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
    }), 'The Annotate action stays reachable at the bottom-right viewport edge');
    await edgeAction.click();
    await comment.fill('Edge comment');
    await page.locator('.annotation-popup button[type="submit"]').click();
    await page.waitForFunction(() => window.markdownFixture.read()[0]?.comment === 'Edge comment');
    assert.equal(await page.evaluate(() => window.markdownFixture.read()[0].text), 'edge');
    const edgeMarker = markdown.locator('[data-markdown-annotation="note-2"]');
    assert.ok(await edgeMarker.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
    }), 'The saved passage marker stays reachable at the viewport edge');
    await edgeMarker.click();
    assert.equal(await comment.inputValue(), 'Edge comment');
    await comment.press('Escape');
    console.log(engine.name() + ': Markdown native selection, retained highlight, remount edit focus and marker scroll verified.');
    await browser.close(); browser = undefined;
  }
} finally {
  await browser?.close(); await server.close(); await rm(cacheDir, { recursive: true, force: true });
}
