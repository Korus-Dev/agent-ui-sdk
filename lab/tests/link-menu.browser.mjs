import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({
  configFile: new URL('../vite.config.ts', import.meta.url).pathname,
  server: { port: 0 },
});
try {
  await server.listen();
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async text => { window.copied = text; } },
      }));
      await page.goto(server.resolvedUrls.local[0]);
      await page.getByRole('button', { name: /Link menus/ }).click();
      await page.getByRole('button', { name: 'Link surface' }).waitFor();
      const link = page.getByRole('link', { name: /Rainline/ });
      const menu = page.getByRole('menu', { name: 'Link actions' });
      const href = 'https://example.com/weather?q=rain#map';
      for (const surface of ['Conversation', 'Markdown']) {
        if (surface === 'Markdown') {
          await page.getByLabel('Theme').selectOption('dark');
          await page.getByRole('button', { name: 'Link surface' }).click();
          await page.getByRole('menuitemradio', { name: 'Markdown' }).click();
          await page.locator('.markdown-panel').waitFor();
        }
        await link.hover();
        await link.evaluate(anchor => {
          anchor.focus();
          getSelection().selectAllChildren(anchor);
        });
        if (surface === 'Conversation') await page.getByText('Add selected context').waitFor();
        await link.click({ button: 'right' });
        await menu.waitFor();
        await page.getByText('Add selected context').waitFor({ state: 'hidden' });
        assert.deepEqual(await link.evaluate(a => [document.activeElement === a, getSelection().isCollapsed, getComputedStyle(a).outlineStyle]), [false, true, 'none']);
        await menu.getByText('Open in built-in browser').click();
        await page.getByText('In-app browser · ' + href).waitFor();
        await link.locator('svg').click({ button: 'right' });
        await menu.getByText('Open in external browser').click();
        await page.getByText('External browser · ' + href).waitFor();
        await link.click({ button: 'right' });
        await menu.getByText('Copy link').click();
        assert.equal(await page.evaluate(() => { const result = window.copied; delete window.copied; return result; }), href);
        await link.click({ button: 'right' });
        await page.keyboard.press('Escape');
        await menu.waitFor({ state: 'hidden' });
        console.log(engine.name(), surface, 'passed');
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
