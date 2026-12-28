// A site's own code can open a chat before the Web Components script defines its element: with show() while the
// loader is the only script on the page, or with the `open` property, which the element takes over once defined.
// Each test serves a site's page and holds the Web Components script back until it lets it go.

import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');

const CHAT = '<aiconnect-chat variant="popup" hide-launcher data-elements-src="/aiconnect-elements.js">'
  + '</aiconnect-chat>';

const PAGES = [
  { name: 'show() with the loader', script: '/aiconnect-loader.js', call: 'chat.show()' },
  { name: 'the open property with the script', script: '/aiconnect-elements.js', call: 'chat.open = true' },
];

// Opens a site's page with its own button and the chat, and presses the button. The returned function lets the
// Web Components script go.
async function pressAsk(page: Page, { script, call }: (typeof PAGES)[number]): Promise<() => void> {
  let release = () => undefined as void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const body = `<!doctype html><button id="ask">Ask</button>${CHAT}
<script>document.querySelector('#ask').onclick = () => {
  const chat = document.querySelector('aiconnect-chat'); ${call};
};</script>
<script src="${script}" async></script>`;
  await page.route('/site.html', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.route('/aiconnect-loader.js', (route) => route.fulfill({ path: LOADER, contentType: 'text/javascript' }));
  await page.route('/aiconnect-elements.js', async (route) => {
    await released;
    await route.continue();
  });
  // The load event waits for the held script, so the page is ready once its document is.
  await page.goto('/site.html', { waitUntil: 'commit' });
  if (script === '/aiconnect-loader.js') {
    // The loader puts the page's tokens in as it starts, in the same run that prepares each chat.
    await page.locator('#aiconnect-tokens').waitFor({ state: 'attached' });
  }
  await page.getByRole('button', { name: 'Ask' }).click();
  return release;
}

for (const site of PAGES) {
  test(`${site.name}, used before the element is defined, opens the chat, and Close closes it`, async ({ page }) => {
    const release = await pressAsk(page, site);
    release();
    const popup = page.locator('aiconnect-chat .aic-popup');
    await expect(popup).toBeVisible();
    await popup.getByRole('button', { name: 'Close' }).click();
    await expect(popup).toBeHidden();
    await expect(page.locator('aiconnect-chat')).not.toHaveAttribute('open');
    await page.getByRole('button', { name: 'Ask' }).click();
    await expect(popup).toBeVisible();
  });
}
