/* toolpanel.js — side-by-side переклад, каталог моделей, bark-дублі,
   vars-матриця, episode-дашборд. У стилі chapters.test.cjs: віртуальний DOM +
   мок-інвоки (наявні model_catalog/barks/var_audit/episode_validate/set_model
   та контрактні translation_segments/translation_mt/translation_set). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function matchesSel(el, sel) {
  if (sel.startsWith('.')) return sel.slice(1).split('.').every((c) => el.classList.contains(c));
  const m = /^\[([\w-]+)\]$/.exec(sel);
  if (m) return el.dataset[m[1]] !== undefined;
  return el.tag === sel;
}

function harness(overrides = {}) {
  const elements = new Map();
  const winHandlers = new Map();
  const store = new Map();
  const calls = [];
  const q = Object.assign({
    translation_segments: async () => ({ ok: [] }),
    translation_mt: async () => ({ ok: { translated: 0, violations: 0, errors: [], segments: [] } }),
    model_catalog: async () => ({ ok: [] }),
    set_model: async () => ({ ok: null }),
    barks: async () => ({ ok: [] }),
    var_audit: async () => ({ ok: [] }),
    episode_validate: async () => ({ ok: {} }),
  }, overrides.q || {});
  const c = Object.assign({ translation_set: async () => null }, overrides.c || {});

  class El {
    constructor(tag = 'div') {
      this.tag = tag; this.parent = null; this.children = []; this.dataset = {};
      this.attrs = {}; this.handlers = {}; this.value = ''; this.textContent = '';
      this.title = ''; this.type = ''; this.disabled = false; this.selected = false;
      this.checked = false; this.rows = 0; this.innerHTML = '';
      this._cls = new Set(); this._id = '';
      this.classList = {
        add: (...ks) => ks.forEach((k) => this._cls.add(k)),
        remove: (...ks) => ks.forEach((k) => this._cls.delete(k)),
        contains: (k) => this._cls.has(k),
        toggle: (k, on) => { const v = on === undefined ? !this._cls.has(k) : !!on; if (v) this._cls.add(k); else this._cls.delete(k); return v; },
      };
    }
    get className() { return [...this._cls].join(' '); }
    set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get id() { return this._id; }
    set id(v) { this._id = v; elements.set(v, this); }
    setAttribute(k, v) { this.attrs[k] = v; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...items) { for (const it of items) { it.parent = this; this.children.push(it); } }
    appendChild(it) { this.append(it); return it; }
    insertBefore(node, ref) {
      node.parent = this;
      const i = ref ? this.children.indexOf(ref) : -1;
      if (i >= 0) this.children.splice(i, 0, node); else this.children.push(node);
      return node;
    }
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
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (matchesSel(c, sel)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    closest(sel) { let n = this; while (n) { if (matchesSel(n, sel)) return n; n = n.parent; } return null; }
    focus() {}
    click() { return this.onclick && this.onclick(); }
  }

  const $ = (id) => {
    if (!elements.has(id)) { const e = new El('div'); e._id = id; elements.set(id, e); }
    return elements.get(id);
  };
  const document = {
    readyState: 'complete',
    body: new El('body'),
    createElement: (tag) => new El(tag),
    createTextNode: (s) => { const n = new El('#text'); n.textContent = s; return n; },
    addEventListener: () => {},
  };
  for (const id of ['editorHead', 'editorPane', 'statusbar']) $(id);

  const context = vm.createContext({
    $, document,
    window: {
      addEventListener: (k, fn) => { if (!winHandlers.has(k)) winHandlers.set(k, []); winHandlers.get(k).push(fn); },
      dispatchEvent: (ev) => { for (const fn of winHandlers.get(ev.type) || []) fn(ev); },
    },
    Event: class { constructor(type) { this.type = type; } },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    lang: 'uk', root: 'book', currentDoc: null, dirty: false, saveDoc: async () => true,
    cmd: async (name, args) => { calls.push([name, args]); return c[name] ? await c[name](args) : null; },
    cmdq: async (name, args) => { calls.push([name, args]); return q[name] ? await q[name](args) : { ok: null }; },
    setTimeout, clearTimeout,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../ui/toolpanel.js'), 'utf8'), context);
  const tick = () => new Promise(setImmediate);
  const fire = (type) => context.window.dispatchEvent(new context.Event(type));
  // пошук елементів за класом у всьому панелі
  const withCls = (cls) => $('toolpanel').querySelectorAll('.' + cls);
  return { $, context, calls, store, tick, fire, withCls };
}

const CAT = {
  ok: [
    { id: 'generate-uk', label: 'Генерація тексту', hint: 'чернетки', options: [
      { id: 'lapa-v0.1.2', label: 'Lapa', note: 'укр', local: true },
      { id: 'llama-3.1-8b', label: 'Llama', note: '', local: true },
      { id: 'byok-cloud', label: 'Хмара', note: 'опційно', local: false },
    ] },
    { id: 'translate', label: 'Переклад', hint: '', options: [
      { id: 'nllb-200', label: 'NLLB', note: '', local: true },
      { id: 'byok-cloud', label: 'Хмара', note: '', local: false },
    ] },
  ],
};

async function openTranslations(overrides = {}) {
  const rows = [
    {id:1, doc_path:'a.txt', source_text:'Перша', translated_text:'First', status:'mt', violations:[]},
    {id:2, doc_path:'a.txt', source_text:'Друга', translated_text:'Second', status:'draft', violations:[]},
  ];
  const h = harness({q:{translation_segments:async()=>({ok:rows}),...overrides.q}, c:overrides.c});
  h.context.currentDoc={path:'a.txt'};
  h.$('btnToolpanel').click(); await h.tick(); await h.tick();
  return h;
}

test('failed translation save keeps the text and status instead of pretending approval', async () => {
  const h=await openTranslations({c:{translation_set:async()=>{throw Error('Disk full');}}});
  const row=h.withCls('tp-seg')[0]; row.querySelector('.tp-seg-text').value='My unsaved translation';
  await row.querySelector('.tp-approve').click();
  assert.equal(row.querySelector('.tp-status').classList.contains('st-mt'),true);
  assert.equal(row.querySelector('.tp-seg-text').value,'My unsaved translation');
  assert.equal(row.querySelector('.tp-approve').disabled,false);
});

test('saving one translation never erases unsaved text in another segment', async () => {
  const h=await openTranslations(); const rows=h.withCls('tp-seg');
  rows[1].querySelector('.tp-seg-text').value='Unsubmitted author draft';
  await rows[0].querySelector('.tp-approve').click();
  assert.equal(h.withCls('tp-seg')[1].querySelector('.tp-seg-text').value,'Unsubmitted author draft');
  assert.equal(rows[0].querySelector('.tp-status').classList.contains('st-approved'),true);
});

test('old translation responses cannot populate a different project with the same chapter path', async () => {
  let finish;
  const h=harness({q:{translation_segments:()=>new Promise(resolve=>{finish=resolve;})}});
  h.context.currentDoc={path:'a.txt'}; h.$('btnToolpanel').click(); await h.tick();
  h.context.root='other book';
  finish({ok:[{id:1,source_text:'Old project',translated_text:'Old text',status:'mt'}]});
  await h.tick();
  assert.equal(h.withCls('tp-seg').length,0);
});

test('machine translation aborts if the manuscript cannot be saved', async () => {
  const h=await openTranslations(); h.context.dirty=true; h.context.saveDoc=async()=>false;
  await h.withCls('tp-mt-btn')[0].click();
  assert.equal(h.calls.filter(([name])=>name==='translation_mt').length,0);
  assert.equal(h.withCls('tp-mt-btn')[0].disabled,false);
});

test('machine translation persists manual segment drafts before asking the model to fill blanks', async () => {
  const h=await openTranslations();
  h.withCls('tp-seg')[1].querySelector('.tp-seg-text').value='Manual draft not submitted yet';
  await h.withCls('tp-mt-btn')[0].click();
  const writes=h.calls.filter(([name])=>name==='translation_set' || name==='translation_mt');
  assert.deepEqual(writes.map(([name])=>name),['translation_set','translation_mt']);
  assert.equal(writes[0][1].text,'Manual draft not submitted yet');
  assert.equal(writes[0][1].status,'draft');
  assert.equal(writes[0][1].root,'book');
});

test('language changes preserve unsubmitted translation text', async () => {
  const h=await openTranslations();
  h.withCls('tp-seg')[1].querySelector('.tp-seg-text').value='Unsubmitted translation';
  h.context.lang='en'; h.fire('writer-language-changed');
  assert.equal(h.withCls('tp-seg')[1].querySelector('.tp-seg-text').value,'Unsubmitted translation');
});

test('segment editing is locked during model generation and unlocked on failure', async () => {
  let finish;
  const h=await openTranslations({q:{translation_mt:()=>new Promise(resolve=>{finish=resolve;})}});
  const pending=h.withCls('tp-mt-btn')[0].click(); await h.tick();
  assert.equal(h.withCls('tp-seg')[0].querySelector('.tp-seg-text').disabled,true);
  finish({err:'Local model is unavailable'}); await pending;
  assert.equal(h.withCls('tp-seg')[0].querySelector('.tp-seg-text').disabled,false);
});

/* ================= 1. SIDE-BY-SIDE ПЕРЕКЛАД ================= */

test('переклад: сегменти рендеряться side-by-side, «Прийняти» шле translation_set', async () => {
  const h = harness({
    q: {
      translation_segments: async () => ({ ok: [
        { id: 1, doc_path: 'a.txt', para_idx: 0, source_text: 'Кальдрін вийшов.', translated_text: 'Kaldrin walked.', status: 'mt', violations: [] },
        { id: 2, doc_path: 'a.txt', para_idx: 1, source_text: 'Меч «Тиша».', translated_text: '', status: 'draft', violations: ['Тиша → the Hush'] },
      ] }),
    },
  });
  h.context.currentDoc = { path: 'a.txt' };
  h.$('btnToolpanel').click(); // відкрити панель → вкладка «Переклад»
  await h.tick(); await h.tick();
  const segs = h.withCls('tp-seg');
  assert.equal(segs.length, 2);
  assert.equal(segs[0].querySelector('.tp-seg-src').textContent, 'Кальдрін вийшов.');
  assert.equal(segs[0].querySelector('.tp-seg-text').value, 'Kaldrin walked.');
  assert.equal(segs[0].querySelector('.tp-status').classList.contains('st-mt'), true);
  assert.equal(segs[1].querySelector('.tp-status').textContent, 'Чернетка');
  assert.match(segs[1].querySelector('.tp-viol').textContent, /Тиша → the Hush/);
  // «Прийняти як переклад людини» — статус human + текст із textarea
  segs[0].querySelector('.tp-accept').click();
  await h.tick(); await h.tick();
  const setCalls = h.calls.filter(([n]) => n === 'translation_set');
  assert.deepEqual(JSON.parse(JSON.stringify(setCalls)),
    [['translation_set', { root: 'book', segment_id: 1, text: 'Kaldrin walked.', status: 'human' }]]);
  assert.equal(h.withCls('tp-seg')[0].querySelector('.tp-status').classList.contains('st-human'), true);
  // «Схвалити» — approved
  h.withCls('tp-seg')[1].querySelector('.tp-approve').click();
  await h.tick(); await h.tick();
  const last = h.calls.filter(([n]) => n === 'translation_set').at(-1);
  assert.equal(last[1].status, 'approved');
  assert.equal(last[1].segment_id, 2);
});

test('машинний переклад: кнопка викликає translation_mt і перемальовує стани', async () => {
  const h = harness({
    q: {
      translation_segments: async () => ({ ok: [
        { id: 1, para_idx: 0, source_text: 'Текст', translated_text: '', status: 'draft', violations: [] },
      ] }),
      translation_mt: async () => ({ ok: {
        translated: 1, violations: 0, errors: [],
        segments: [{ id: 1, para_idx: 0, source_text: 'Текст', translated_text: 'Text', status: 'mt', violations: [] }],
      } }),
    },
  });
  h.context.currentDoc = { path: 'a.txt' };
  h.$('btnToolpanel').click();
  await h.tick(); await h.tick();
  h.withCls('tp-mt-btn')[0].click();
  await h.tick(); await h.tick();
  const mt = h.calls.filter(([n]) => n === 'translation_mt');
  assert.equal(mt.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(mt[0][1])), { root: 'book', rel: 'a.txt', source_lang: 'uk', target_lang: 'en' });
  const seg = h.withCls('tp-seg')[0];
  assert.equal(seg.querySelector('.tp-seg-text').value, 'Text');
  assert.equal(seg.querySelector('.tp-status').classList.contains('st-mt'), true);
});

/* ================= 2. КАТАЛОГ МОДЕЛЕЙ ================= */

test('каталог: перша модель рекомендована і auto; хмара ніколи не авто', async () => {
  const h = harness({ q: { model_catalog: async () => CAT } });
  h.context.currentDoc = { path: 'a.txt' };
  h.$('btnToolpanel').click();
  await h.tick(); await h.tick();
  h.$('toolpanel').querySelectorAll('.tp-tab').find((b) => b.dataset.tpTab === 'models').click();
  await h.tick(); await h.tick();
  const tasks = h.withCls('tp-task');
  assert.equal(tasks.length, 2);
  const opts = h.withCls('tp-opt');
  assert.equal(opts.length, 3); // перша задача вибраною за замовчуванням
  // перша модель: рекомендована, локальна, checked
  assert.equal(opts[0].querySelector('.tp-badge.b-rec').textContent, 'Рекомендовано');
  assert.equal(opts[0].querySelector('.tp-badge.b-local').textContent, 'Локально');
  assert.equal(opts[0].children[0].checked, true);
  // хмара: бейджі «хмара» + «ніколи не авто», НЕ рекомендована, НЕ checked
  const cloud = opts[2];
  assert.equal(cloud.querySelector('.tp-badge.b-cloud').textContent, 'Хмара (свій ключ)');
  assert.equal(cloud.querySelector('.tp-badge.b-never').textContent, 'ніколи не авто');
  assert.equal(cloud.querySelector('.tp-badge.b-rec'), null);
  assert.equal(cloud.children[0].checked, false);
  // ручне перевизначення на хмару → set_model(..., auto:false)
  cloud.children[0].checked = true;
  cloud.children[0].onchange();
  await h.tick(); await h.tick();
  // повернення на рекомендовану → set_model(..., auto:true)
  opts[0].children[0].onchange();
  await h.tick(); await h.tick();
  const sets = h.calls.filter(([n]) => n === 'set_model');
  assert.deepEqual(JSON.parse(JSON.stringify(sets)), [
    ['set_model', { task: 'generate-uk', model: 'byok-cloud', auto: false }],
    ['set_model', { task: 'generate-uk', model: 'lapa-v0.1.2', auto: true }],
  ]);
});

/* ================= 3. BARK-ДУБЛІ ================= */

test('barks: дубль тригера і дубль варіанту позначені бейджем', async () => {
  const h = harness({
    q: { barks: async () => ({ ok: [
      { id: 1, trigger: 'low-hp', conditions: '{}', priority: 2, cooldown: 30, variants: ['Ааа', 'Ббб'], entity_id: null },
      { id: 2, trigger: 'low-hp', conditions: '{}', priority: 1, cooldown: 30, variants: ['Ввв'], entity_id: null },
      { id: 3, trigger: 'boss-hit', conditions: '{}', priority: 1, cooldown: 10, variants: ['Ааа'], entity_id: null },
      { id: 4, trigger: 'solo', conditions: '{}', priority: 1, cooldown: 10, variants: ['Ггг'], entity_id: null },
    ] }) },
  });
  h.$('btnToolpanel').click();
  await h.tick();
  h.$('toolpanel').querySelectorAll('.tp-tab').find((b) => b.dataset.tpTab === 'barks').click();
  await h.tick(); await h.tick();
  const dupBadges = h.withCls('b-dup');
  assert.equal(dupBadges.length, 3, "три рядки з дублями: два тригери + один варіант");
  assert.match(dupBadges[0].textContent, /дубль тригера ×2/);
  const dupRows = h.withCls('tp-dup');
  assert.equal(dupRows.length, 3);
  // solo — без дублів
  const rows = h.$('tpPane-barks').querySelector('.tp-table').children.slice(1);
  assert.equal(rows[3].querySelector('.tp-badge'), null);
});

/* ================= 4. VARS-МАТРИЦЯ ================= */

test('vars: сирота і мертвий прапорець підсвічені, чистий рядок — ok', async () => {
  const h = harness({
    q: { var_audit: async () => ({ ok: [
      { var_name: 'flag_a', sets: ['01.md:5'], checks: ['02.md:9'], unsets: [], orphan_check: false, dead_flag: false },
      { var_name: 'flag_orphan', sets: [], checks: ['03.md:1'], unsets: [], orphan_check: true, dead_flag: false },
      { var_name: 'flag_dead', sets: ['04.md:2'], checks: [], unsets: [], orphan_check: false, dead_flag: true },
    ] }) },
  });
  h.$('btnToolpanel').click();
  await h.tick();
  h.$('toolpanel').querySelectorAll('.tp-tab').find((b) => b.dataset.tpTab === 'vars').click();
  await h.tick(); await h.tick();
  const rows = h.$('tpPane-vars').querySelector('.tp-table').children.slice(1);
  assert.equal(rows.length, 3);
  assert.match(rows[0].children[4].textContent, /✔/);
  assert.match(rows[1].children[4].textContent, /перевіряється, але ніде не встановлюється/);
  assert.match(rows[2].children[4].textContent, /мертвий прапорець/);
  assert.equal(rows[1].classList.contains('tp-warn'), true);
  assert.equal(rows[2].classList.contains('tp-warn'), true);
  assert.equal(rows[0].classList.contains('tp-warn'), false);
});

/* ================= 5. EPISODE-ДАШБОРД ================= */

test('episode: red flags, мют-порушення і marks cold open/turns/hook', async () => {
  const h = harness({
    q: { episode_validate: async () => ({ ok: {
      check: {
        passed: false, cold_open: null, turns: 1, hook: null,
        issues: [],
        issues_structured: [
          { code: 'no_cold_open', params: {}, message: 'Нет cold open' },
          { code: 'no_hook', params: {}, message: 'Нет hook' },
        ],
      },
      mute: [
        { scene: 's1', action_lines: 1, dialogue_lines: 9, visual_ratio: 0.1, code: 'mute_violation', verdict: 'гасне', params: {} },
        { scene: 's2', action_lines: 6, dialogue_lines: 2, visual_ratio: 0.75, code: 'visual_pacing_ok', verdict: 'ок', params: {} },
      ],
      rule_hits: ['Правило: «магія» — retcon?'],
      rule_hits_structured: [],
    } }) },
  });
  h.$('btnToolpanel').click();
  await h.tick();
  h.$('toolpanel').querySelectorAll('.tp-tab').find((b) => b.dataset.tpTab === 'episode').click();
  await h.tick();
  h.$('tpEpPath').value = 'manuscript/ep01.md';
  h.withCls('tp-ep-run')[0].click();
  await h.tick(); await h.tick();
  const ev = h.calls.filter(([n]) => n === 'episode_validate');
  assert.equal(ev.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(ev[0][1])), { rel: 'manuscript/ep01.md' });
  const marks = h.withCls('tp-mark');
  assert.equal(marks.length, 3);
  assert.equal(marks[0].classList.contains('bad'), true);  // cold open: немає
  assert.equal(marks[1].classList.contains('bad'), true);  // turns 1 < 2
  assert.match(marks[1].textContent, /≥ 2/);
  assert.equal(marks[2].classList.contains('bad'), true);  // hook: немає
  assert.equal(h.withCls('tp-ep-verdict')[0].classList.contains('warn'), true);
  assert.equal(h.withCls('tp-ep-issue').length, 3); // 2 issues + rule hit
  const redFlags = h.withCls('b-red');
  assert.equal(redFlags.length, 1);
  assert.equal(redFlags[0].textContent, 'red flag');
  const muteRows = h.$('tpPane-episode').querySelectorAll('.tp-table').at(-1).children.slice(1);
  assert.equal(muteRows[0].classList.contains('tp-warn'), true);
  assert.equal(muteRows[1].classList.contains('tp-warn'), false);
});

/* ================= 6. МОВА ================= */

test('зміна мови перемальовує відкриті результати без повторного запиту', async () => {
  const h = harness({
    q: { barks: async () => ({ ok: [
      { id: 1, trigger: 'low-hp', conditions: '{}', priority: 1, cooldown: 5, variants: ['Ааа'] },
    ] }) },
  });
  h.$('btnToolpanel').click();
  await h.tick();
  h.$('toolpanel').querySelectorAll('.tp-tab').find((b) => b.dataset.tpTab === 'barks').click();
  await h.tick(); await h.tick();
  const before = h.calls.filter(([n]) => n === 'barks').length;
  h.context.lang = 'en';
  h.fire('writer-language-changed');
  await h.tick();
  assert.equal(h.calls.filter(([n]) => n === 'barks').length, before, 'без повторного cmd');
  const head = h.$('tpPane-barks').querySelector('.tp-table').children[0];
  assert.equal(head.children[0].textContent, 'trigger');
  assert.equal(head.children[3].textContent, 'cooldown');
});
