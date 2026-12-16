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
    window: {dispatchEvent() {}}, Event: class {constructor(type) {this.type=type;}},
    editor: element('editor'),
  });
  vm.runInContext(`let root='book',projGen=1,docRequest=0,editorRevision=0,currentDoc=null,dirty=false,recoveryConflict=false,skipDraftPrompt=false;`,context);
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

test('typing while another chapter loads keeps the current text and recovery draft', async () => {
  const h=restoreHarness(null,'other chapter');
  let finishRead;
  h.context.cmd=() => new Promise(resolve => {finishRead=resolve;});
  h.read(`currentDoc={path:'original.txt',body:'original'}; editor.value='original'`);
  const pending=h.read(`openDoc('other.txt')`);
  await new Promise(setImmediate);
  h.read(`editor.value='new text typed while loading'; dirty=true; editorRevision++`);
  finishRead({path:'other.txt',body:'other chapter',title:'Other',meta:[]});
  assert.equal(await pending,null);
  assert.equal(h.read('currentDoc.path'),'original.txt');
  assert.equal(h.element('editor').value,'new text typed while loading');
  assert.equal(h.read('dirty'),true);
  assert.deepEqual(h.removed,[]);
});

test('typing and autosaving while a chapter loads cannot restore a stale read', async () => {
  const h=restoreHarness(null,'stale');
  let finishRead;
  h.context.cmd=() => new Promise(resolve => {finishRead=resolve;});
  h.read(`currentDoc={path:'001.txt',body:'old'}; editor.value='old'`);
  const pending=h.read(`openDoc('001.txt')`);
  await new Promise(setImmediate);
  h.read(`editor.value='new saved text'; editorRevision++; currentDoc.body=editor.value; dirty=false`);
  finishRead({path:'001.txt',body:'old',title:'Chapter',meta:[]});
  assert.equal(await pending,null);
  assert.equal(h.element('editor').value,'new saved text');
});

function projectHarness(extra = {}) {
  const waiting=new Map();
  const elements=new Map();
  const context=vm.createContext(Object.assign({
    leaveDraft:async()=>true,
    cmdq:(_name,{root})=>new Promise(resolve=>waiting.set(root,resolve)),
    localStorage:{setItem(){}},
    resetProjectState(){}, setProjState(){}, loadDocs:async()=>{},
    $:id=>{
      if(!elements.has(id)) elements.set(id,{value:'',textContent:'',classList:{add(){}}});
      return elements.get(id);
    },
  },extra));
  vm.runInContext(`let root='original',projGen=1,docRequest=0,projectRequest=0,editorRevision=0,dirty=false;`,context);
  const start=source.indexOf('async function openProject(');
  vm.runInContext(source.slice(start,source.indexOf('\n$("openProj")',start)),context);
  return {waiting,read:code=>vm.runInContext(code,context)};
}

test('typing while another book loads keeps the current project',async()=>{
  const h=projectHarness();
  const pending=h.read(`openProject('other')`);
  await new Promise(setImmediate);
  h.read('editorRevision++; dirty=true');
  h.waiting.get('other')({ok:{title:'Other'}});
  assert.equal(await pending,'cancelled');
  assert.equal(h.read('root'),'original');
  assert.equal(h.read('dirty'),true);
});

test('the last requested book wins when project responses arrive out of order',async()=>{
  const h=projectHarness();
  const older=h.read(`openProject('older')`);
  const newer=h.read(`openProject('newer')`);
  await new Promise(setImmediate);
  h.waiting.get('older')({ok:{title:'Older'}});
  assert.equal(await older,'cancelled');
  h.waiting.get('newer')({ok:{title:'Newer'}});
  assert.equal(await newer,true);
  assert.equal(h.read('root'),'newer');
});

test('openProject offers the saved workspace and reports "restored" when applied',async()=>{
  const applied=projectHarness({window:{workspaceApi:{offerRestore:async()=>true}}});
  const pending=applied.read(`openProject('other')`);
  await new Promise(setImmediate);
  applied.waiting.get('other')({ok:{title:'Other'}});
  assert.equal(await pending,'restored');
  assert.equal(applied.read('root'),'other');
  // відмова від пропозиції — звичайний результат true (callers відкривають останню главу)
  const declined=projectHarness({window:{workspaceApi:{offerRestore:async()=>false}}});
  const pending2=declined.read(`openProject('other')`);
  await new Promise(setImmediate);
  declined.waiting.get('other')({ok:{title:'Other'}});
  assert.equal(await pending2,true);
});

test('a chapter click cannot cross books while leaving a draft', async () => {
  const h = restoreHarness(null, 'other book');
  let resume, reads = 0;
  h.context.leaveDraft = () => new Promise(resolve => { resume = resolve; });
  h.context.cmd = async () => { reads++; return {path:'001.txt',body:'wrong',title:'Wrong'}; };
  const pending = h.read("openDoc('001.txt')");
  h.read("root='other'; projGen++; editor.value='another book'");
  resume(true);
  await pending;
  assert.equal(reads, 0);
  assert.equal(h.element('editor').value, 'another book');
});

test('storage quota does not leave the old text paired with a new chapter', async () => {
  const h = restoreHarness(null, 'right text');
  h.context.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  h.element('editor').value = 'old text';
  await h.read("openDoc('001.txt')");
  assert.equal(h.read('currentDoc.path'), '001.txt');
  assert.equal(h.element('editor').value, 'right text');
});

test('two chapter clicks in one tick open the last request', async () => {
  const h = restoreHarness(null, 'text');
  h.context.cmd = async (_, { rel }) => ({path: rel, title: rel, body: rel, meta: []});
  await Promise.all([h.read("openDoc('a.txt')"), h.read("openDoc('b.txt')")]);
  assert.equal(h.element('editor').value, 'b.txt');
});

test('switching books during the list refresh cancels the old open action', async () => {
  let finish;
  const h = projectHarness({loadDocs: () => new Promise(resolve => { finish = resolve; })});
  const pending = h.read("openProject('other')");
  await new Promise(setImmediate);
  h.waiting.get('other')({ok: {title: 'Other'}});
  await new Promise(setImmediate);
  h.read("root='next'; projGen++");
  finish();
  assert.equal(await pending, 'cancelled');
});

test('text export waits for both editors and refuses stale or unsaved content', async () => {
  for (const scenario of ['ok','conflict','changed','new input']) {
    const calls = [], controls = {};
    const ctx = vm.createContext({
      root: 'book', projGen: 1, dirty: true,
      $: id => controls[id] ||= {}, t: key => key, alert() {},
      saveDoc: async () => { calls.push('main'); ctx.dirty = false; return true; },
      window: {workspaceApi: {beforePathChange: async () => {
        calls.push('split');
        if (scenario === 'changed') ctx.projGen++;
        if (scenario === 'new input') ctx.dirty = true;
        return scenario !== 'conflict';
      }}},
      cmd: async (_, {root, format}) => calls.push(root + '/' + format),
    });
    const start = source.indexOf('for (const [id, format] of [["exportTxt"');
    vm.runInContext(source.slice(start, source.indexOf('window.addEventListener', start)), ctx);
    await controls.exportEpub.onclick();
    assert.deepEqual(calls, scenario === 'ok' ? ['main','split','book/epub'] : ['main','split']);
    assert.equal(controls.exportEpub.disabled, false);
  }
});
