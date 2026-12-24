'use strict';

/*
 * Satrine Side By Side - main process state and actions.
 * One factory: createSideBySide(ctx). main.js passes its state accessors and helpers, so the split
 * state, its layout, the page context submenu and the rules that end the split live here instead of
 * in main.js. The pure geometry and title helpers are in lib/side-by-side.js.
 */

const sideBySideLib = require('./side-by-side');

const SIDE_BY_SIDE_GAP = sideBySideLib.SIDE_BY_SIDE_GAP;

function createSideBySide(ctx) {
  // { leftId, rightId } or null
  let split = null;

  function log(line) { ctx.log(line); }

  function isPane(id) {
    return Boolean(split && (split.leftId === id || split.rightId === id));
  }

  /** The split pane that is in HTML5 full screen (for example a video player's full-screen button), or null. */
  function fullscreenId() {
    if (!split) return null;
    const tabs = ctx.getTabs();
    for (const id of [split.leftId, split.rightId]) {
      const tab = tabs.get(id);
      if (tab && tab.htmlFullscreen && tab.wc && !tab.wc.isDestroyed()) return id;
    }
    return null;
  }

  /** What the window state snapshot sends as sideBySide: {leftId, rightId, fullscreenId} or null. */
  function snapshot() {
    return split ? { leftId: split.leftId, rightId: split.rightId, fullscreenId: fullscreenId() } : null;
  }

  function clear() {
    if (!split) return false;
    const prev = split;
    split = null;
    log(`Side By Side ended (${prev.leftId} | ${prev.rightId}).`);
    return true;
  }

  function stop() {
    if (!clear()) return false;
    ctx.applyLayout();
    ctx.broadcast();
    return true;
  }

  function start(leftId, rightId) {
    const tabs = ctx.getTabs();
    const left = tabs.get(leftId);
    const right = tabs.get(rightId);
    if (!left || !right || left.id === right.id) return false;
    if (left.hibernated || right.hibernated) {
      ctx.notify('Wake the tab before you put it side by side.', 'warning');
      return false;
    }
    if (Boolean(left.private) !== Boolean(right.private)) {
      ctx.notify('Private tabs stay with private tabs in Side By Side.', 'warning');
      return false;
    }
    const adv = ctx.getAdvanced();
    if (adv && typeof adv.isMultiViewActive === 'function' && adv.isMultiViewActive()) {
      // MultiView is turned off, but the split layout below is the only layout pass:
      // no extra MultiView layout and state broadcast in between.
      try { if (typeof adv.stopMultiView === 'function') adv.stopMultiView({ relayout: false }); } catch (err) { log(`Side By Side MultiView stop error: ${err.message}`); }
    }
    if (split && split.leftId === left.id && split.rightId === right.id) {
      ctx.activateTab(left.id);
      return true;
    }
    split = { leftId: left.id, rightId: right.id };
    ctx.setActiveTabId(left.id);
    ctx.onTabActivated(left);
    ctx.applyLayout();
    ctx.sendThemeToTab(left);
    ctx.broadcast();
    log(`Side By Side started (${left.id} | ${right.id}).`);
    return true;
  }

  function openNewTabBeside(tab) {
    const tabs = ctx.getTabs();
    if (!tab || !tabs.has(tab.id)) return Promise.resolve(null);
    const opts = { active: true, sideBySideWith: tab.id };
    if (tab.private) opts.private = true;
    else if (tab.containerId) opts.containerId = tab.containerId;
    return ctx.createTab(ctx.newTabUrl, opts).then((created) => {
      const win = ctx.getWin();
      if (created && win && !win.isDestroyed()) {
        try { win.webContents.focus(); } catch (_) { /* ignore */ }
        ctx.sendCommand('focus-address');
      }
      return created;
    });
  }

  /** The Side By Side submenu for the page context menu of a tab. */
  function buildMenuItem(tab) {
    const submenu = [];
    const inSplit = Boolean(sideBySideLib.splitSideForTab(split, tab.id));
    if (inSplit) {
      submenu.push({ label: 'Stop Side by Side', click: () => { stop(); } });
      submenu.push({ type: 'separator' });
    }
    submenu.push({
      label: 'Open a New Tab on the Right',
      click: () => { openNewTabBeside(tab).catch((err) => log(`Side By Side new tab error: ${err.message}`)); },
    });
    const others = sideBySideLib.sideBySideCandidates(ctx.getTabs(), tab.id);
    if (others.length) {
      submenu.push({ type: 'separator' });
      for (const item of others) {
        submenu.push({
          label: sideBySideLib.sideBySideMenuItemLabel(item.title),
          click: () => { start(tab.id, item.id); },
        });
      }
    }
    return { label: 'Side By Side', submenu };
  }

  /**
   * Lay out both Side By Side panes. Returns false when there is no split or the split ended
   * (the full-screen tab layout, MultiView or the normal layout then runs). A page in HTML5 full
   * screen is laid out by main.js before this runs, so the split state and snapshot stay.
   */
  function applyBounds() {
    if (!split) return false;
    const adv = ctx.getAdvanced();
    if (adv && typeof adv.isMultiViewActive === 'function' && adv.isMultiViewActive()) {
      clear();
      return false;
    }
    const tabs = ctx.getTabs();
    const left = tabs.get(split.leftId);
    const right = tabs.get(split.rightId);
    if (!left || !right || left.id === right.id || left.hibernated || right.hibernated
      || !left.wc || left.wc.isDestroyed() || !right.wc || right.wc.isDestroyed()) {
      clear();
      return false;
    }
    const contentLayout = ctx.getContentLayout();
    const ready = !contentLayout.overlay && contentLayout.width > 2 && contentLayout.height > 2;
    const rects = ready ? sideBySideLib.sideBySideRects(contentLayout, SIDE_BY_SIDE_GAP) : null;
    for (const tab of tabs.values()) {
      try {
        if (!tab.view || !tab.wc || tab.wc.isDestroyed()) continue;
        const pane = rects ? (tab.id === left.id ? rects.left : (tab.id === right.id ? rects.right : null)) : null;
        if (pane) {
          tab.view.setBounds(pane);
          tab.view.setVisible(true);
        } else {
          tab.view.setVisible(false);
        }
      } catch (err) {
        log(`side by side layout error: ${err.message}`);
      }
    }
    return true;
  }

  /**
   * A tab was added. A tab created "beside" another tab becomes the right pane of the split; any
   * other new foreground tab ends an active split.
   */
  function onTabCreated({ id, active = false, besideId = null } = {}) {
    if (besideId) {
      split = { leftId: besideId, rightId: id };
      ctx.setActiveTabId(id);
    } else if (active && split && id !== split.leftId && id !== split.rightId) {
      clear();
    }
  }

  /** Switching to a tab that is not part of Side By Side ends the split. */
  function onTabActivated(id) {
    if (split && !isPane(id)) clear();
  }

  /** Closing either pane ends Side By Side. */
  function onTabClosed(id) {
    if (isPane(id)) clear();
  }

  return {
    buildMenuItem,
    clear,
    stop,
    start,
    openNewTabBeside,
    applyBounds,
    snapshot,
    isPane,
    onTabCreated,
    onTabActivated,
    onTabClosed,
  };
}

module.exports = { createSideBySide };
