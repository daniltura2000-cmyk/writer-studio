const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');

function harness() {
  const elements = new Map();
  const drafts = [];
  let releaseWrite;
  const waiting = new Promise(resolve => { releaseWrite = resolve; });
  const context = vm.createContext({
    $: id => {
      if (!elements.has(id)) elements.set(id, { textContent: '', className: '', disabled: false, classList: { add() {}, remove() {} } });
      return elements.get(id);
    },
    sameRoot: (a,b) => a === b,
    t: key => key,
    alert() {},
    Date,
    localStorage: { removeItem: key => drafts.push(['remove', key]) },
    rememberDraft: () => drafts.push(['remember']),
    draftKey: () => 'draft',
    loadDocs: async () => {},
    cmdq: async name => name === 'save_doc_checked' ? waiting : { ok: { path: '001.txt', project_root: 'book', body: 'saved', meta: [] } },
  });
  vm.runInContext(`let root='book', projGen=1, docRequest=1, dirty=true, recoveryConflict=false; let currentDoc={path:'001.txt', project_root:'book', body:'old'}; let editor={value:'saved'};`, context);
  const start = source.indexOf('let saving = false;');
  vm.runInContext(source.slice(start, source.indexOf('// порівняння коренів:', start)), context);
  return { context, releaseWrite, drafts, read: code => vm.runInContext(code, context) };
}

test('publishing metadata changing during save does not lose the saved revision', async () => {
  const h = harness();
  const pending = h.read('saveDoc()');
  h.read(`currentDoc={...currentDoc,meta:[['pub_status','scheduled']]}`);
  h.releaseWrite({ ok: null });
  assert.equal(await pending, true);
  assert.equal(h.read('dirty'), false);
  assert.equal(h.read('currentDoc.body'), 'saved');
});

test('typing during a save retains the newer draft', async () => {
  const h = harness();
  const pending = h.read('saveDoc()');
  h.read(`editor.value='newer'; dirty=true`);
  h.releaseWrite({ ok: null });
  assert.equal(await pending, false);
  assert.equal(h.read('dirty'), true);
  assert.equal(h.read('editor.value'), 'newer');
  assert.deepEqual(h.drafts, [['remember']]);
});

test('a completed save from another book cannot replace the current editor', async () => {
  const h = harness();
  const pending = h.read('saveDoc()');
  h.read(`projGen++; root='other'; currentDoc={path:'002.txt',project_root:'other',body:'other'}; editor.value='other draft'`);
  h.releaseWrite({ ok: null });
  assert.equal(await pending, false);
  assert.equal(h.read('currentDoc.path'), '002.txt');
  assert.equal(h.read('editor.value'), 'other draft');
  assert.deepEqual(h.drafts, []);
});

test('autosave survives an update to publication metadata', () => {
  let callback, saves=0;
  const context = vm.createContext({clearTimeout() {}, setTimeout(fn) {callback=fn;}, saveDoc() {saves++;}});
  vm.runInContext(`let currentDoc={path:'001.txt'}, projGen=1, docRequest=1, dirty=true, saving=false, autosaveTimer;`, context);
  const start=source.indexOf('function scheduleAutosave()');
  vm.runInContext(source.slice(start, source.indexOf('editor.addEventListener', start)), context);
  vm.runInContext(`scheduleAutosave(); currentDoc={...currentDoc,meta:[]};`, context);
  callback();
  assert.equal(saves, 1);
});

test('recovered draft cannot silently replace a changed file', async () => {
  const h = harness();
  h.read(`recoveryConflict=true`);
  assert.equal(await h.read('saveDoc(true)'), false);
  assert.equal(h.read('editor.value'), 'saved');
  assert.equal(h.read('dirty'), true);
});

test('draft base distinguishes our edits, external changes and legacy drafts', () => {
  const context=vm.createContext({});
  const start=source.indexOf('function draftConflictsWithDisk(');
  vm.runInContext(source.slice(start, source.indexOf('function draftKey(',start)), context);
  assert.equal(vm.runInContext(`draftConflictsWithDisk({base_body:'same\\r\\n'}, 'same\\n')`,context),false);
  assert.equal(vm.runInContext(`draftConflictsWithDisk({base_body:'old'}, 'external')`,context),true);
  assert.equal(vm.runInContext(`draftConflictsWithDisk({body:'legacy'}, 'external')`,context),true);
});

function restoreHarness(draft, diskBody, accept = true) {
  const elements = new Map();
  const removed = [];
  let scheduled = 0;
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, { value:'',textContent:'',className:'',classes, classList:{
        add: key => classes.add(key), remove: key => classes.delete(key),
        toggle: (key, enabled) => enabled ? classes.add(key) : classes.delete(key),
      }});
    }
    return elements.get(id);
  }
  const context = vm.createContext({
    $: element,
    leaveDraft: async () => true,
    cmd: async () => ({path:'001.txt',body:diskBody,title:'Chapter',meta:[]}),
    localStorage: {getItem: () => JSON.stringify(draft),setItem() {},removeItem: key => removed.push(key)},
    confirm: () => accept,
    t: key => key,
    scheduleAutosave: () => scheduled++,
    renderDocMeta() {}, updateCounts() {},
    document: {querySelectorAll: () => []},
    editor: element('editor'),
  });
  vm.runInContext(`let root='book',projGen=1,docRequest=0,currentDoc=null,dirty=false,recoveryConflict=false;`,context);
  const restoreStart=source.indexOf('function draftConflictsWithDisk(');
  vm.runInContext(source.slice(restoreStart,source.indexOf('function rememberDraft()',restoreStart)),context);
  const openStart=source.indexOf('async function openDoc(');
  vm.runInContext(source.slice(openStart,source.indexOf('\nconst editor =',openStart)),context);
  return {context,removed,element,scheduled:()=>scheduled,read:code=>vm.runInContext(code,context)};
}

test('restoring an unchanged-base draft resumes autosave', async () => {
  const h=restoreHarness({body:'recovered',base_body:'original'},'original');
  await h.read(`openDoc('001.txt')`);
  assert.equal(h.element('editor').value,'recovered');
  assert.equal(h.read('dirty'),true);
  assert.equal(h.read('recoveryConflict'),false);
  assert.equal(h.scheduled(),1);
});

test('restoring over an external change offers a copy and does not autosave', async () => {
  const h=restoreHarness({body:'recovered',base_body:'original'},'external');
  await h.read(`openDoc('001.txt')`);
  assert.equal(h.element('editor').value,'recovered');
  assert.equal(h.read('recoveryConflict'),true);
  assert.equal(h.element('btnSaveCopy').classes.has('hidden'),false);
  assert.equal(h.scheduled(),0);
});

test('declining recovery keeps disk text and removes the stale draft', async () => {
  const h=restoreHarness({body:'recovered',base_body:'original'},'original',false);
  await h.read(`openDoc('001.txt')`);
  assert.equal(h.element('editor').value,'original');
  assert.equal(h.read('dirty'),false);
  assert.equal(h.removed.length,1);
  assert.equal(h.scheduled(),0);
});
