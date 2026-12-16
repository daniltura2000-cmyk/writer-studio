/* chapters.js — вкладки, перейменування/порядок, історія версій, беклінки та
   [[посилання]]. У stylі workspace.test.cjs: віртуальний DOM + мок-інвоки нових
   Rust-команд (rename_doc, reorder_docs, list_versions, restore_version,
   backlinks) через cmd/cmdq. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function matchesSel(el, sel) {
  if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
  const m = /^\[([\w-]+)\]$/.exec(sel);
  if (m) {
    const key = m[1].startsWith('data-')
      ? m[1].slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())
      : m[1];
    return el.dataset[key] !== undefined;
  }
  return el.tag === sel;
}

class El {
  constructor(tag = 'div') {
    this.tag = tag; this.parent = null; this.children = []; this.dataset = {};
    this.attrs = {}; this.handlers = {}; this.value = ''; this.textContent = '';
    this.title = ''; this.type = ''; this.disabled = false; this.maxLength = 0;
    this.innerHTML = ''; this._cls = new Set();
    this.classList = {
      add: (...ks) => ks.forEach((k) => this._cls.add(k)),
      remove: (...ks) => ks.forEach((k) => this._cls.delete(k)),
      contains: (k) => this._cls.has(k),
      toggle: (k, on) => { const v = on === undefined ? !this._cls.has(k) : !!on; if (v) this._cls.add(k); else this._cls.delete(k); return v; },
    };
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(...items) { for (const it of items) { it.parent = this; this.children.push(it); } }
  replaceChildren(...items) { this.children = []; this.textContent = ''; this.append(...items); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  addEventListener(k, fn) { (this.handlers[k] = this.handlers[k] || []).push(fn); }
  fire(k, ev) { for (const fn of this.handlers[k] || []) fn(ev); }
  querySelector(sel) {
    for (const c of this.children) {
      if (matchesSel(c, sel)) return c;
      const deep = c.querySelector(sel);
      if (deep) return deep;
    }
    return null;
  }
  querySelectorAll(sel) { return this.children.flatMap(c => [...(matchesSel(c,sel)?[c]:[]), ...c.querySelectorAll(sel)]); }
  closest(sel) { let n = this; while (n) { if (matchesSel(n, sel)) return n; n = n.parent; } return null; }
  focus() {}
}

function harness(overrides = {}) {
  const elements = new Map();
  const q = Object.assign({
    list_docs: async () => [],
    list_versions: async () => [],
    backlinks: async () => [],
    read_doc: async () => ({ body: '', title: '' }),
  }, overrides.q || {});
  const c = Object.assign({
    rename_doc: async () => 'renamed.txt',
    reorder_docs: async (a) => a.paths,
    restore_version: async () => 'copy.txt',
  }, overrides.c || {});
  const calls = [], opened = [], remembers = [];
  let loads = 0;
  const winHandlers = new Map();
  const store = new Map();
  const context = vm.createContext({
    $: (id) => { if (!elements.has(id)) elements.set(id, new El('div')); return elements.get(id); },
    document: { createElement: (tag) => new El(tag) },
    window: {
      addEventListener: (k, fn) => { if (!winHandlers.has(k)) winHandlers.set(k, []); winHandlers.get(k).push(fn); },
      dispatchEvent: (ev) => { for (const fn of winHandlers.get(ev.type) || []) fn(ev); },
    },
    Event: class { constructor(type) { this.type = type; } },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    t: (k) => k,
    editor: new El('textarea'),
    cmd: async (name, args) => { calls.push([name, args]); return c[name] ? c[name](args) : null; },
    cmdq: async (name, args) => { calls.push([name, args]); return { ok: q[name] ? await q[name](args) : null }; },
    openDoc: async (p) => { opened.push(p); context.currentDoc = { path: p, title: 'T:' + p, body: '' }; fireDoc(); return context.currentDoc; },
    loadDocs: async () => { loads++; },
    updateCounts: () => {},
    rememberDraft: () => { remembers.push(context.currentDoc && context.currentDoc.path); },
    currentDoc: null, dirty: false, root: 'book', projGen: 1, docRequest: 1, saveDoc: async () => true,
    setTimeout, clearTimeout,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../ui/chapters.js'), 'utf8'), context);
  context.$('historyPanel').classList.add('hidden'); // як у index.html
  function fireDoc() { context.window.dispatchEvent(new context.Event('writer-document-changed')); }
  const tick = () => new Promise(setImmediate);
  return { $: context.$, context, calls, opened, remembers, store, fireDoc, tick, loadCount: () => loads };
}

// рядок списку глав, як його рендерить loadDocs (спрощено до операцій)
function docRow(h, path, title) {
  const row = new El('div'); row.classList.add('docrow');
  const docBtn = new El('button'); docBtn.classList.add('doc');
  const ren = new El('button'); ren.dataset.rename = path;
  row.append(docBtn, ren);
  h.context.__rows = h.context.__rows || [];
  return { row, docBtn, ren };
}
function clickDocList(h, target) { h.$('docList').fire('click', { target }); }
test('current-title action uses the existing protected chapter rename', async()=>{
  const h=harness();h.context.currentDoc={path:'a.txt',title:'Начало',body:'Text'};h.fireDoc();
  const {row,docBtn}=docRow(h,'a.txt','Начало');docBtn.dataset.path='a.txt';h.$('docList').append(row);
  assert.equal(h.context.window.chaptersApi.renameCurrent(),true);
  const input=row.querySelector('input');assert.equal(input.value,'Начало');input.value='Платформа';
  input.fire('keydown',{key:'Enter',preventDefault(){}});await h.tick();
  const rename=h.calls.find(([name])=>name==='rename_doc');assert.equal(rename[1].path,'a.txt');assert.equal(rename[1].new_title,'Платформа');
});

/* ================= 1. ВКЛАДКИ ================= */

test('відкриті глави стають вкладками, активна підсвічена', () => {
  const h = harness();
  h.context.currentDoc = { path: 'a.txt', title: 'Alpha' };
  h.fireDoc();
  const bar = h.$('docTabs');
  assert.equal(bar.children.length, 1);
  assert.equal(bar.children[0].classList.contains('active'), true);
  assert.equal(bar.children[0].querySelector('.doctab-label').textContent, 'Alpha');
  h.context.currentDoc = { path: 'b.txt', title: 'Beta' };
  h.fireDoc();
  assert.equal(bar.children.length, 2);
  assert.equal(bar.children[1].classList.contains('active'), true);
  assert.equal(bar.children[0].classList.contains('active'), false);
  assert.equal(bar.classList.contains('hidden'), false);
});

test("перемикання вкладки запам'ятовує чернетку й відкриває мовчки", async () => {
  const h = harness();
  h.context.currentDoc = { path: 'a.txt', title: 'Alpha' };
  h.fireDoc();
  h.context.currentDoc = { path: 'b.txt', title: 'Beta' };
  h.fireDoc();
  h.context.dirty = true;
  const seen = [];
  const origOpen = h.context.openDoc;
  h.context.saveDoc = async () => { seen.push("saved"); h.context.dirty = false; return true; };
  h.context.openDoc = async (p, restore) => { seen.push(restore); return origOpen(p); };
  await h.$('docTabs').children[0].onclick();
  assert.deepEqual(seen, ["saved", true]);
  assert.deepEqual(h.opened, ['a.txt']); // відкрито ту главу, по якій клікнули
});

test('закриття вкладки перемикає на сусідню, останнє — порожнить редактор', async () => {
  const h = harness();
  for (const p of ['a.txt', 'b.txt']) {
    h.context.currentDoc = { path: p, title: 'T' + p };
    h.fireDoc();
  }
  const closeOf = (i) => h.$('docTabs').children[i].children[1];
  closeOf(1).onclick({ stopPropagation() {} }); // закрити Beta (активну)
  await h.tick();
  assert.equal(h.$('docTabs').children.length, 1);
  assert.equal(h.context.currentDoc.path, 'a.txt'); // перехід на сусідню
  closeOf(0).onclick({ stopPropagation() {} }); // закрити останню
  await h.tick();
  assert.equal(h.$('docTabs').children.length, 0);
  assert.equal(h.context.currentDoc, null);
  assert.equal(h.$('editorEmpty').classList.contains('hidden'), false);
  assert.equal(h.context.editor.value, '');
});

/* ================= 2. ПЕРЕЙМЕНУВАННЯ ТА ПОРЯДОК ================= */

test("перейменування йде через rename_doc і переприв'язує все", async () => {
  const h = harness({
    q: { list_docs: async () => [{ path: '001.txt', title: 'Стара' }] },
    c: { rename_doc: async () => '001-new.txt' },
  });
  await h.context.cmdq('list_docs'); // сіємо кеш назв
  h.context.currentDoc = { path: '001.txt', title: 'Стара' };
  h.fireDoc();
  h.store.set('skri.draft:book|001.txt', '{"body":"x"}');
  const { row, ren } = docRow(h, '001.txt');
  clickDocList(h, ren);
  const form = row.children.find((ch) => ch.className === 'docrename-form');
  assert.ok(form, "з'являється inline-форма перейменування");
  const input = form.children[0];
  assert.equal(input.value, 'Стара');
  input.value = 'Нова';
  form.children[1].onclick(); // ✓ підтвердити
  await h.tick(); await h.tick();
  // args створені у vm-реалмі — порівнюємо через серіалізацію
  assert.equal(JSON.stringify(h.calls.filter(([n]) => n === 'rename_doc')),
    JSON.stringify([['rename_doc', { root: 'book', path: '001.txt', new_title: 'Нова' }]]));
  assert.equal(h.context.currentDoc.path, '001-new.txt');
  assert.equal(h.context.currentDoc.title, 'Нова');
  assert.equal(h.$('docTitle').textContent, 'Нова');
  assert.equal(h.store.get('skri.lastdoc:book'), '001-new.txt');
  assert.equal(h.store.has('skri.draft:book|001.txt'), false);
  assert.equal(h.store.get('skri.draft:book|001-new.txt'), '{"body":"x"}'); // чернетка пішла за главою
  assert.equal(h.$('docTabs').children[0].querySelector('.doctab-label').textContent, 'Нова');
});

test('скасоване перейменування не чіпає нічого', async () => {
  const h = harness({ q: { list_docs: async () => [{ path: '001.txt', title: 'Стара' }] } });
  await h.context.cmdq('list_docs');
  const { row, docBtn, ren } = docRow(h, '001.txt');
  clickDocList(h, ren);
  const form = row.children.find((ch) => ch.className === 'docrename-form');
  form.children[0].fire('keydown', { key: 'Escape', preventDefault() {} });
  await h.tick();
  assert.equal(h.calls.filter(([n]) => n === 'rename_doc').length, 0);
  assert.equal(row.children.length, 2); // лишились кнопка глави і кнопка ✎
  assert.equal(docBtn.classList.contains('hidden'), false); // кнопка глави повернулась
});

test("стрілки переупорядковують глави через reorder_docs і переприв'язують шляхи", async () => {
  const h = harness({
    q: {
      list_docs: async () => [{ path: '001-a.txt', title: 'A' }, { path: '002-b.txt', title: 'B' }],
      backlinks: async () => [],
    },
    c: { reorder_docs: async (a) => a.paths.map((p, i) => (i === 0 ? '001-b.txt' : '002-a.txt')) },
  });
  await h.context.cmdq('list_docs');
  h.context.currentDoc = { path: '001-a.txt', title: 'A' };
  h.fireDoc();
  const mv = new El('button');
  mv.dataset.movePath = '001-a.txt';
  mv.dataset.moveDir = '1';
  clickDocList(h, mv);
  await h.tick(); await h.tick();
  const reorders = h.calls.filter(([n]) => n === 'reorder_docs');
  assert.equal(reorders.length, 1);
  assert.deepEqual(reorders[0][1].paths, ['002-b.txt', '001-a.txt']); // обмін місцями
  assert.equal(h.context.currentDoc.path, '002-a.txt'); // активну главу переприв'язано
  assert.equal(h.store.get('skri.lastdoc:book'), '002-a.txt');
  const tab = h.$('docTabs').children[0];
  assert.equal(tab.querySelector('.doctab-label').textContent, 'A'); // назва вижила
});

test('обмін однакових назв не змішує активну вкладку та дві чернетки', async () => {
  const a='001-same.txt', b='002-same.txt';
  const h=harness({q:{list_docs:async()=>[{path:a,title:'Same'},{path:b,title:'Same'}],backlinks:async()=>[]},
    c:{reorder_docs:async()=>[a,b]}});
  await h.context.cmdq('list_docs');
  h.context.currentDoc={path:a,title:'Same'};h.fireDoc();
  h.context.currentDoc={path:b,title:'Same'};h.fireDoc();
  h.store.set('skri.draft:book|'+a,'draft A');h.store.set('skri.draft:book|'+b,'draft B');
  const mv=new El('button');mv.dataset.movePath=b;mv.dataset.moveDir='-1';clickDocList(h,mv);
  await h.tick();await h.tick();
  assert.equal(h.context.currentDoc.path,a);
  assert.equal(h.store.get('skri.draft:book|'+a),'draft B');
  assert.equal(h.store.get('skri.draft:book|'+b),'draft A');
  assert.deepEqual(Array.from(h.context.window.chaptersApi.listTabs()),[b,a]);
});

test('невдале збереження тексту блокує перестановку файлів', async () => {
  const h=harness({q:{list_docs:async()=>[{path:'001.txt'},{path:'002.txt'}]}});
  await h.context.cmdq('list_docs');h.context.dirty=true;h.context.saveDoc=async()=>false;
  const mv=new El('button');mv.dataset.movePath='001.txt';mv.dataset.moveDir='1';clickDocList(h,mv);
  await h.tick();
  assert.equal(h.calls.filter(([name])=>name==='reorder_docs').length,0);
  assert.equal(h.context.dirty,true);
});

/* ================= 3. ІСТОРІЯ ВЕРСІЙ ================= */

test("історія показує час, розмір і прев'ю; відновлення створює копію", async () => {
  const stamp = '1733058600000000000'; // 2024-12-01 12:00 UTC (наносекунди, як у Rust)
  const h = harness({
    q: {
      list_versions: async () => [{ stamp, file: '1733058600000000000-A.md', size: 2048 }],
      read_doc: async () => ({ body: 'Перший рядок глави\n другий рядок', title: '' }),
    },
    c: { restore_version: async () => 'A (версія).md' },
  });
  h.context.currentDoc = { path: '001.txt', title: 'A' };
  h.fireDoc();
  h.$('btnHistory').onclick();
  await h.tick(); await h.tick();
  const list = h.$('historyList');
  assert.equal(list.children.length, 1);
  const row = list.children[0];
  assert.match(row.querySelector('.ver-time').textContent, /2024/);
  assert.equal(row.querySelector('.ver-size').textContent, '2.0 KB');
  assert.equal(row.querySelector('.ver-preview').textContent, 'Перший рядок глави другий рядок');
  row.children[3].onclick(); // «Відновити в копію»
  await h.tick(); await h.tick();
  assert.equal(JSON.stringify(h.calls.filter(([n]) => n === 'restore_version')),
    JSON.stringify([['restore_version', { path: '001.txt', file: '1733058600000000000-A.md' }]]));
  assert.equal(h.opened.at(-1), 'A (версія).md'); // копія відкрита
  assert.equal(h.context.currentDoc.path, 'A (версія).md');
});

test('запізніла відповідь історії не перекриває іншу главу', async () => {
  let finishA;
  const h = harness({
    q: {
      list_versions: (a) => a.path === 'a.txt'
        ? new Promise((r) => { finishA = r; })
        : Promise.resolve([{ stamp: '2', file: 'B.md', size: 9 }]),
    },
  });
  h.context.currentDoc = { path: 'a.txt', title: 'A' };
  h.fireDoc();
  h.$('btnHistory').onclick(); // історія для a.txt — зависла до finishA
  await h.tick();
  h.context.currentDoc = { path: 'b.txt', title: 'B' };
  h.fireDoc(); // панель відкрита → історія для b.txt
  await h.tick(); await h.tick();
  finishA({ ok: [{ stamp: '1', file: 'A.md', size: 5 }] }); // пізня відповідь
  await h.tick();
  const list = h.$('historyList');
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].querySelector('.ver-size').textContent, '9 B'); // версія B, не A
});

/* ================= 4. БЕКЛІНКИ ТА [[ПОСИЛАННЯ]] ================= */

test('беклінки показують хто посилається, позначку «неоднозначно» і водять по кліку', async () => {
  const h = harness({
    q: {
      backlinks: async () => [
        { from: 'b.txt', title: 'Beta', snippet: '… [[Alpha]] десь тут', ambiguous: false },
        { from: 'c.txt', title: 'Gamma', snippet: 'знову [[Alpha]]', ambiguous: true },
      ],
    },
  });
  h.context.currentDoc = { path: 'a.txt', title: 'Alpha' };
  h.fireDoc();
  await h.tick();
  const box = h.$('backlinksBox');
  assert.equal(box.children.length, 2);
  assert.equal(box.children[0].querySelector('.backlink-from').textContent, 'Beta');
  assert.match(box.children[0].querySelector('.backlink-snippet').textContent, /\[\[Alpha\]\]/);
  assert.equal(box.children[1].querySelector('.amb-badge').textContent, 'ambiguous_badge');
  box.children[0].children[0].onclick(); // перейти до Beta
  await h.tick();
  assert.deepEqual(h.opened, ['b.txt']);
});

test('[[посилання]] у тексті стають чипами й відкривають главу', async () => {
  const h = harness({ q: { list_docs: async () => [{ path: 'b.txt', title: 'Beta' }, { path: 'd.txt', title: 'Delta' }] } });
  await h.context.cmdq('list_docs');
  h.context.currentDoc = { path: 'a.txt', title: 'Alpha' };
  h.context.editor.value = 'див. [[Beta]] і [[Невідома]]';
  h.fireDoc();
  const bar = h.$('docLinks');
  assert.equal(bar.classList.contains('hidden'), false);
  const chips = bar.children.filter((ch) => ch.className.startsWith('linkchip'));
  assert.equal(chips.length, 2);
  assert.equal(chips[0].textContent, '[[Beta]]');
  assert.equal(chips[0].disabled, false);
  assert.equal(chips[1].textContent, '[[Невідома]]');
  assert.equal(chips[1].disabled, true); // немає такої глави
  chips[0].onclick();
  await h.tick();
  assert.deepEqual(h.opened, ['b.txt']);
});

test('неоднозначне [[посилання]] бере першу збіжну главу і каже про це', async () => {
  const h = harness({
    q: { list_docs: async () => [{ path: 'b1.txt', title: 'Beta' }, { path: 'b2.txt', title: 'Beta' }] },
  });
  await h.context.cmdq('list_docs');
  h.context.currentDoc = { path: 'a.txt', title: 'Alpha' };
  h.context.editor.value = '[[' + 'Beta' + ']]';
  h.fireDoc();
  const chip = h.$('docLinks').children.find((ch) => ch.className.startsWith('linkchip'));
  assert.equal(chip.title, 'ambiguous_badge');
  chip.onclick();
  await h.tick();
  assert.deepEqual(h.opened, ['b1.txt']);
});

/* ================= РОЗМІТКА СПИСКУ ГЛАВ (app.js) ================= */

test('список глав рендерить кнопки перейменування та стрілки, краї вимкнені', async () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
  const docList = new El('div');
  docList.querySelectorAll = () => [];
  const context = vm.createContext({
    $: (id) => (id === 'docList' ? docList : new El(id)),
    esc: (s) => String(s),
    plural: () => 'слів',
    I18N: { uk: { words: 'слів' } },
    lang: 'uk',
    t: (k) => k,
    cmdq: async () => ({ ok: [
      { path: '001.txt', title: 'А', word_count: 5 },
      { path: '002.txt', title: 'Б', word_count: 7 },
    ] }),
    currentDoc: null, root: 'book', projGen: 1, listRequest: 0,
    openDoc: async () => {},
  });
  const start = appSource.indexOf('async function loadDocs()');
  vm.runInContext(appSource.slice(start, appSource.indexOf('$("btnReloadDocs")', start)), context);
  await vm.runInContext('loadDocs()', context);
  const html = docList.innerHTML;
  assert.match(html, /class="docrow"/);
  assert.match(html, /data-rename="001\.txt"/);
  assert.match(html, /data-move-path="001\.txt" data-move-dir="-1" disabled/); // перша — без ↑
  assert.match(html, /data-move-path="002\.txt" data-move-dir="1" disabled/);  // остання — без ↓
  assert.ok(!/data-move-path="001\.txt" data-move-dir="1" disabled/.test(html));
  assert.ok(!/data-move-path="002\.txt" data-move-dir="-1" disabled/.test(html));
});
/* ================= API ВКЛАДОК (збережене робоче місце) ================= */

test('chaptersApi знімає і відновлює вклад для збереженого робочого місця', () => {
  const h = harness();
  const api = h.context.window.chaptersApi;
  assert.equal(api.listTabs().join(','), '');
  h.context.currentDoc = { path: 'a.txt', title: 'Alpha' };
  h.fireDoc();
  h.context.currentDoc = { path: 'b.txt', title: 'Beta' };
  h.fireDoc();
  assert.equal(api.listTabs().join(','), 'a.txt,b.txt');
  // відновлення: не-рядки відфільтровані, невідома глава показується іменем файлу
  api.setTabs(['b.txt', 'ghost.txt', 42]);
  const bar = h.$('docTabs');
  assert.equal(bar.children.length, 2);
  assert.equal(bar.children[0].querySelector('.doctab-label').textContent, 'Beta');
  assert.equal(bar.classList.contains('hidden'), false);
  api.setTabs([]);
  assert.equal(bar.classList.contains('hidden'), true);
});

test('failed disk write blocks switching and closing the unsaved tab', async () => {
  const h = harness();
  for (const path of ['a.txt', 'b.txt']) {
    h.context.currentDoc = { path, title: path };
    h.fireDoc();
  }
  h.context.dirty = true;
  h.context.saveDoc = async () => false;
  await h.$('docTabs').children[0].onclick();
  await h.$('docTabs').children[1].children[1].onclick({ stopPropagation() {} });
  assert.equal(h.context.currentDoc.path, 'b.txt');
  assert.equal(h.context.dirty, true);
  assert.equal(h.$('docTabs').children.length, 2);
  assert.deepEqual(h.opened, []);
});
