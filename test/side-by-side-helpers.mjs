/*
 * Shared helpers for the Side By Side end-to-end steps in test/e2e.mjs (step 44) and
 * test/advanced-e2e.mjs (step 15): page view and page area readers, split layout checks, and page
 * context menu capture, right-click, submenu read and submenu click.
 */

import assert from 'node:assert/strict';

export function createSideBySideHelpers({ app, page, waitFor }) {
  /** The page views of the main window: url, visible and bounds for every child view. */
  const viewInfo = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => { try { return !x.isDestroyed() && x.webContents.getURL().includes('/app/index.html'); } catch (_) { return false; } });
    if (!w) return [];
    return w.contentView.children.map((child) => {
      let url = ''; let visible = null;
      try { url = child.webContents && !child.webContents.isDestroyed() ? child.webContents.getURL() : ''; } catch (_) { /* ignore */ }
      try { visible = typeof child.getVisible === 'function' ? child.getVisible() : null; } catch (_) { /* ignore */ }
      return { url, visible, bounds: child.getBounds() };
    });
  });

  /** The page area rectangle from the window UI and whether the Side By Side divider is shown. */
  const slotInfo = () => page.evaluate(() => {
    const r = document.getElementById('page-slot').getBoundingClientRect();
    const divider = document.getElementById('side-divider');
    return { x: r.left, y: r.top, width: r.width, height: r.height, divider: Boolean(divider && !divider.hidden) };
  });

  /**
   * Wait for the Side By Side divider and the two visible page views that match leftPart and
   * rightPart, then check that the panes fill equal halves of the page area with a 6 pixel gap.
   */
  const waitForSplitLayout = async (leftPart, rightPart) => {
    const divider = await waitFor(async () => {
      const slot = await slotInfo();
      return slot.divider ? slot : null;
    }, 'the Side By Side divider is shown', 5000, 120);
    const views = await waitFor(async () => {
      const shown = (await viewInfo()).filter((v) => v.visible);
      return shown.length === 2 ? shown : null;
    }, 'both Side By Side page views are visible', 5000, 120);
    const leftView = views.find((v) => v.url.includes(leftPart));
    const rightView = views.find((v) => v.url.includes(rightPart));
    assert.ok(leftView && rightView, `the left pane shows ${leftPart} and the right pane shows ${rightPart}`);
    assert.ok(Math.abs(leftView.bounds.width - rightView.bounds.width) <= 1, `the two panes have equal widths (${leftView.bounds.width} and ${rightView.bounds.width})`);
    assert.equal(leftView.bounds.height, rightView.bounds.height, 'the two panes have equal heights');
    assert.ok(Math.abs(leftView.bounds.height - Math.round(divider.height)) <= 1, 'the panes fill the page area height');
    assert.ok(Math.abs(leftView.bounds.y - Math.round(divider.y)) <= 1, 'the panes start at the top of the page area');
    assert.ok(Math.abs(leftView.bounds.x - Math.round(divider.x)) <= 1, 'the left pane starts at the left edge of the page area');
    assert.ok(Math.abs(rightView.bounds.x + rightView.bounds.width - Math.round(divider.x + divider.width)) <= 1, 'the right pane ends at the right edge of the page area');
    assert.equal(rightView.bounds.x - (leftView.bounds.x + leftView.bounds.width), 6, 'a 6 pixel gap holds the divider');
  };

  /**
   * Capture the real page context menu instead of opening a native popup. The template is kept on
   * globalThis.__sxsPageMenu and the real menu is still built with the original
   * Menu.buildFromTemplate, so Electron validates it. Call restorePageMenu() in a finally block.
   */
  const capturePageMenu = () => app.evaluate(({ Menu }) => {
    if (!globalThis.__sxsOrigBuildMenu) {
      globalThis.__sxsOrigBuildMenu = Menu.buildFromTemplate;
      Menu.buildFromTemplate = function (template) {
        const isPageMenu = Array.isArray(template) && template.some((item) => item && ['Back', 'Reload', 'Side By Side'].includes(item.label));
        if (!isPageMenu) return globalThis.__sxsOrigBuildMenu.call(Menu, template);
        globalThis.__sxsPageMenu = template.map((item) => ({
          label: item.label || '',
          submenu: Array.isArray(item.submenu) ? item.submenu.map((sub) => ({ label: sub.label || '', click: typeof sub.click === 'function' ? sub.click : null })) : null,
        }));
        globalThis.__sxsOrigBuildMenu.call(Menu, template);
        return { popup: () => {} };
      };
    }
    globalThis.__sxsPageMenu = null;
    return true;
  });

  /** Put Menu.buildFromTemplate back and drop the captured menu. */
  const restorePageMenu = () => app.evaluate(({ Menu }) => {
    if (globalThis.__sxsOrigBuildMenu) { Menu.buildFromTemplate = globalThis.__sxsOrigBuildMenu; delete globalThis.__sxsOrigBuildMenu; }
    delete globalThis.__sxsPageMenu;
    return true;
  });

  /** Clear the last captured menu and right-click the page whose URL contains part (default 600,300; the MultiView step uses 120,120). */
  const rightClickPage = (part, x = 600, y = 300) => app.evaluate(({ webContents, BrowserWindow }, wanted) => {
    globalThis.__sxsPageMenu = null;
    const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes(wanted.part); } catch (_) { return false; } });
    if (!wc) return false;
    const bw = BrowserWindow.fromWebContents(wc);
    if (bw) { try { bw.show(); bw.focus(); } catch (_) { /* ignore */ } }
    try { wc.focus(); } catch (_) { /* ignore */ }
    wc.sendInputEvent({ type: 'mouseDown', x: wanted.x, y: wanted.y, button: 'right', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: wanted.x, y: wanted.y, button: 'right', clickCount: 1 });
    return true;
  }, { part, x, y });

  /** Wait for the captured page menu and return the entries of its Side By Side submenu. */
  const sideBySideSubmenu = async () => {
    const menu = await waitFor(async () => {
      const items = await app.evaluate(() => globalThis.__sxsPageMenu || null);
      return items && items.length ? items : null;
    }, 'the page context menu opens', 6000, 150);
    const top = menu.find((item) => item.label === 'Side By Side');
    return top && Array.isArray(top.submenu) ? top.submenu : [];
  };

  /** Click the Side By Side submenu entry whose label contains needle. */
  const clickSubmenu = (needle) => app.evaluate(({ BrowserWindow }, wanted) => {
    const top = (globalThis.__sxsPageMenu || []).find((item) => item.label === 'Side By Side');
    const sub = top && Array.isArray(top.submenu) ? top.submenu.find((item) => typeof item.click === 'function' && item.label.includes(wanted)) : null;
    if (!sub) return false;
    sub.click(sub, BrowserWindow.getFocusedWindow(), {});
    return true;
  }, needle);

  return { viewInfo, slotInfo, waitForSplitLayout, capturePageMenu, restorePageMenu, rightClickPage, sideBySideSubmenu, clickSubmenu };
}
