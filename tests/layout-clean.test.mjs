import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLayoutCleanCss, syncLayoutCleanDom } from '../src/modules/layout-clean.js';

class MockElement {
  constructor(tagName, attrs = {}, text = '') {
    this.tagName = tagName.toUpperCase();
    this.attrs = new Map();
    for (const [k, v] of Object.entries(attrs)) {
      this.attrs.set(k, String(v));
    }
    this.children = [];
    this.parentElement = null;
    this._text = text;
  }

  get id() {
    return this.attrs.get('id') || '';
  }

  get className() {
    return this.attrs.get('class') || '';
  }

  get textContent() {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map((c) => c.textContent).join('');
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
    return this;
  }

  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }

  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }

  removeAttribute(name) {
    this.attrs.delete(name);
  }

  contains(other) {
    if (!other) return false;
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  matchesSingle(sel) {
    const s = sel.trim();
    if (!s) return false;

    // Simple compound selector parser supporting tag, #id, .class, [attr], [attr="val"], [attr*="val"], [attr^="val"]
    let rest = s;
    const tagMatch = rest.match(/^[a-zA-Z0-9-]+/);
    if (tagMatch) {
      if (this.tagName !== tagMatch[0].toUpperCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }

    while (rest.length > 0) {
      if (rest[0] === '#') {
        const m = rest.match(/^#([a-zA-Z0-9_-]+)/);
        if (!m || this.id !== m[1]) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '.') {
        const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
        if (!m) return false;
        const classes = this.className.split(/\s+/).filter(Boolean);
        if (!classes.includes(m[1])) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '[') {
        const m = rest.match(/^\[([a-zA-Z0-9_-]+)(?:(\*|\^)?="([^"]*)")?\]/);
        if (!m) return false;
        const [, attrName, op, expected] = m;
        const actual = this.getAttribute(attrName);
        if (actual === null) return false;
        if (expected !== undefined) {
          if (op === '*') {
            if (!actual.includes(expected)) return false;
          } else if (op === '^') {
            if (!actual.startsWith(expected)) return false;
          } else if (actual !== expected) {
            return false;
          }
        }
        rest = rest.slice(m[0].length);
      } else {
        return false;
      }
    }
    return true;
  }

  matches(selectorList) {
    return selectorList.split(',').some((sel) => this.matchesSingle(sel));
  }

  closest(selectorList) {
    let cur = this;
    while (cur) {
      if (cur.matches(selectorList)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(selectorList) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selectorList)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selectorList) {
    return this.querySelectorAll(selectorList)[0] || null;
  }
}

function el(tag, attrs = {}, childrenOrText = []) {
  if (typeof childrenOrText === 'string') {
    return new MockElement(tag, attrs, childrenOrText);
  }
  const node = new MockElement(tag, attrs);
  if (Array.isArray(childrenOrText)) node.append(...childrenOrText);
  return node;
}

function makeNavItem(href, label, extraAttrs = {}) {
  return el('div', { class: 'nav-item-outer' }, [
    el('div', { class: 'nav-item-inner' }, [
      el('a', { href, ...extraAttrs }, [el('span', {}, label)]),
    ]),
  ]);
}

function createMockDouyinDoc() {
  const aiSlot = makeNavItem('/custom-ai-entry', 'AI 抖音');
  const liveSlot = makeNavItem('https://live.douyin.com/', '直播');
  const gameSlot = makeNavItem('https://www.douyin.com/game', '小游戏');
  const seriesSlot = makeNavItem('/series', '短剧');
  const theaterSlot = makeNavItem('/vs', '放映厅');

  const group1 = el('div', { class: 'nav-group', id: 'g1' }, [
    makeNavItem('/jingxuan', '精选'),
    makeNavItem('/?recommend=1', '推荐'),
    aiSlot,
  ]);
  const div1 = el('div', { class: 'nav-divider', id: 'd1' });
  const group2 = el('div', { class: 'nav-group', id: 'g2' }, [
    makeNavItem('/follow', '关注'),
    makeNavItem('/friend', '朋友'),
    makeNavItem('/user/self', '我的'),
  ]);
  const div2 = el('div', { class: 'nav-divider', id: 'd2' });
  const group3 = el('div', { class: 'nav-group', id: 'g3' }, [liveSlot, gameSlot]);
  const div3 = el('div', { class: 'nav-divider', id: 'd3' });
  const group4 = el('div', { class: 'nav-group', id: 'g4' }, [theaterSlot, seriesSlot]);

  const navList = el('div', { class: 'nav-list' }, [group1, div1, group2, div2, group3, div3, group4]);
  const navRoot = el('div', { id: 'douyin-navigation' }, [navList]);

  const rechargeWrap = el('div', { class: 'header-btn-slot', id: 'hdr-recharge' }, [
    el('a', { href: 'https://pay.douyin.com', 'data-e2e': 'douyin-header-recharge' }, '充钻石'),
  ]);
  const notifyWrap = el('div', { class: 'header-btn-slot', id: 'hdr-notify' }, [
    el('button', {}, '通知'),
  ]);
  const headerRoot = el('div', { id: 'douyin-header' }, [
    el('div', { 'data-e2e': 'douyin-header-right-menu' }, [rechargeWrap, notifyWrap]),
  ]);

  const ownUi = el('div', { id: 'dyw-root' }, [
    el('div', { class: 'own-wrap' }, [el('a', { href: 'https://live.douyin.com/' }, '直播')]),
  ]);

  const body = el('body', {}, [navRoot, headerRoot, ownUi]);
  const doc = {
    body,
    documentElement: body,
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
  };

  return { doc, aiSlot, liveSlot, gameSlot, group1, group2, group3, group4, div1, div2, div3, rechargeWrap, notifyWrap, ownUi };
}

test('buildLayoutCleanCss includes slot-collapse base rules and layout reflow CSS', () => {
  const css = buildLayoutCleanCss({
    cleanLeftNav: true,
    cleanLeftNavLive: true,
    cleanSearchSidebar: true,
  });
  assert.match(css, /data-dyw-hidden-slot="1"/);
  assert.match(css, /--navigation-width:\s*0px/);
  assert.match(css, /:has\(> a\[href\*="live\.douyin\.com"\]\)/);
  assert.match(css, /search-right-sidebar/);
});

test('syncLayoutCleanDom collapses outer nav wrappers, empty groups, and duplicate dividers without leaving gaps', () => {
  const { doc, aiSlot, liveSlot, gameSlot, group1, group2, group3, group4, div1, div2, div3, ownUi } = createMockDouyinDoc();

  const stats = syncLayoutCleanDom(doc, {
    cleanLeftNavAiSearch: true,
    cleanLeftNavLive: true,
    cleanLeftNavGame: true,
  });

  // Outer item wrapper slots are hidden (including text-fallback matched AI 抖音)
  assert.equal(aiSlot.getAttribute('data-dyw-hidden-slot'), '1');
  assert.equal(liveSlot.getAttribute('data-dyw-hidden-slot'), '1');
  assert.equal(gameSlot.getAttribute('data-dyw-hidden-slot'), '1');

  // Empty group3 is collapsed, non-empty groups remain visible
  assert.equal(group3.getAttribute('data-dyw-hidden-group'), '1');
  assert.equal(group1.getAttribute('data-dyw-hidden-group'), null);
  assert.equal(group2.getAttribute('data-dyw-hidden-group'), null);
  assert.equal(group4.getAttribute('data-dyw-hidden-group'), null);

  // Adjacent duplicate divider (div3 after div2) is collapsed, while div1 & div2 remain
  assert.equal(div1.getAttribute('data-dyw-hidden-divider'), null);
  assert.equal(div2.getAttribute('data-dyw-hidden-divider'), null);
  assert.equal(div3.getAttribute('data-dyw-hidden-divider'), '1');

  // Own workbench UI is never touched
  assert.equal(ownUi.children[0].getAttribute('data-dyw-hidden-slot'), null);

  assert.equal(stats.hiddenSlots, 3);
  assert.equal(stats.hiddenGroups, 1);
  assert.equal(stats.hiddenDividers, 1);
});

test('syncLayoutCleanDom collapses trailing dividers and header button wrappers, and restores cleanly when disabled', () => {
  const { doc, group3, group4, div2, div3, rechargeWrap, notifyWrap } = createMockDouyinDoc();

  syncLayoutCleanDom(doc, {
    cleanLeftNavLive: true,
    cleanLeftNavGame: true,
    cleanLeftNavSeries: true,
    cleanRechargeBtn: true,
  });

  // Both bottom groups (group3 & group4) collapsed -> trailing dividers div2 & div3 both hidden
  assert.equal(group3.getAttribute('data-dyw-hidden-group'), '1');
  assert.equal(group4.getAttribute('data-dyw-hidden-group'), '1');
  assert.equal(div2.getAttribute('data-dyw-hidden-divider'), '1');
  assert.equal(div3.getAttribute('data-dyw-hidden-divider'), '1');

  // Header recharge button outer slot hidden, sibling notify button untouched
  assert.equal(rechargeWrap.getAttribute('data-dyw-hidden-slot'), '1');
  assert.equal(notifyWrap.getAttribute('data-dyw-hidden-slot'), null);

  // Disabling all toggles restores every marker cleanly
  const restored = syncLayoutCleanDom(doc, {});
  assert.deepEqual(restored, { hiddenSlots: 0, hiddenGroups: 0, hiddenDividers: 0 });
  assert.equal(group3.getAttribute('data-dyw-hidden-group'), null);
  assert.equal(div2.getAttribute('data-dyw-hidden-divider'), null);
  assert.equal(rechargeWrap.getAttribute('data-dyw-hidden-slot'), null);
});
