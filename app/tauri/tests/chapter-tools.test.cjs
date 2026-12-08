const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const tools = require('../ui/workspace-tools.js');
test('outline preserves UTF16 offsets and CRLF, hierarchy, scene breaks and setext headings', () => {
  const body = '👩‍💻 вступ\r\n# Початок\r\nТекст\r\n\r\n***\r\n\r\n## Лист ###\r\nДруга частина\r\n===\r\n';
  const rows = tools.chapterOutline(body);
  assert.deepEqual(rows.map(r=>[r.title,r.level,r.scene]),[['Початок',1,false],['',1,true],['Лист',2,false],['Друга частина',1,false]]);
  for(const row of rows) assert.equal(body.slice(row.offset).split('\n')[0],body.split('\n')[row.line]);
  assert.equal(rows[0].offset,body.indexOf('# Початок'));
});
test('outline ignores fenced code including mismatched and shorter closing fences',()=>{
  const body='````js\n# code\n```\n***\n````\n# Real\n~~~\n## code\n~~~\n### End';
  assert.deepEqual(tools.chapterOutline(body).map(r=>r.title),['Real','End']);
  assert.deepEqual(tools.chapterOutline('Plain text without headings'),[]);
  assert.deepEqual(tools.chapterOutline('# C#\n## Why###\n### End ###').map(r=>r.title),['C#','Why###','End']);
});
test('progress uses the editor word-count convention and caps completed targets',()=>{
  assert.deepEqual(tools.writingProgress(''),{words:0,minutes:0,percent:0});
  assert.deepEqual(tools.writingProgress('  Міра\nбачить лист. ',2),{words:3,minutes:1,percent:100});
  assert.equal(tools.writingProgress('one two',4).percent,50);
  assert.equal(tools.writingProgress('one two',0).percent,0);
});
function harness() {
  const elements=new Map(),handlers=new Map(),store=new Map();
  class Element {
    constructor(){this.value='';this.textContent='';this.disabled=false;this.children=[];this.handlers={};this.style={};this.attrs={};this.selectionStart=0;this.classList={toggle(){},remove(){}};}
    addEventListener(k,fn){this.handlers[k]=fn;}
    replaceChildren(){this.children=[];this.textContent='';}
    append(el){this.children.push(el);}
    setAttribute(k,v){this.attrs[k]=v;}
    focus(){} scrollIntoView(){} click(){return this.onclick?.();}
    setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}
  }
  const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  const initial={synopsis:'Saved',stage:'draft',goal:10};
  const context=vm.createContext({$,lang:'uk',root:'book',projGen:1,currentDoc:{path:'001.txt',title:'First'},editor:$('editor'),WriterTools:tools,document:{createElement:()=>new Element(),querySelectorAll:()=>[],querySelector:()=>new Element(),body:new Element()},window:{addEventListener:(k,fn)=>handlers.set(k,fn)},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},cmdq:async(name,args)=>({ok:name==='chapter_plan'?initial:args.plan}),confirm:()=>true,setTimeout,clearTimeout,flashLineNumber:()=>{}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/chapter-tools.js'),'utf8'),context);
  return {$,context,handlers,store,initial};
}
const tick=()=>new Promise(setImmediate);
test('late plan load cannot replace the next chapter or discard draft notes',async()=>{
  const h=harness();await tick();
  h.$('chapterSynopsis').value='Unsaved notes';h.$('chapterSynopsis').handlers.input();
  let finish;h.context.cmdq=()=>new Promise(resolve=>finish=resolve);
  h.context.currentDoc={path:'002.txt',title:'Next'};h.handlers.get('writer-document-changed')();
  h.context.currentDoc={path:'003.txt',title:'Third'};
  finish({ok:{synopsis:'Late',stage:'done',goal:20}});await tick();
  assert.equal(h.$('chapterSynopsis').value,'');
  assert.ok([...h.store.values()].some(raw=>raw.includes('Unsaved notes')));
});
test('save conflict and write errors retain notes; successful save clears draft',async()=>{
  const h=harness();await tick();
  h.$('chapterSynopsis').value='My notes';h.$('chapterSynopsis').handlers.input();
  h.context.cmdq=async()=>({err:'PLAN_CONFLICT'});
  await h.$('chapterPlanSave').click();
  assert.equal(h.$('chapterSynopsis').value,'My notes');assert.equal(h.store.size,1);
  assert.match(h.$('chapterPlanState').textContent,/іншому вікні/);
  h.context.cmdq=async()=>({err:'disk full'});await h.$('chapterPlanSave').click();assert.equal(h.store.size,1);
  h.context.cmdq=async(name,args)=>({ok:args.plan});await h.$('chapterPlanSave').click();assert.equal(h.store.size,0);
});
test('drafts follow cyclic path remaps simultaneously and survive locale changes',async()=>{
  const h=harness();await tick();
  h.$('chapterSynopsis').value='A';h.$('chapterSynopsis').handlers.input();
  const a='skri.plan:'+JSON.stringify(['book','001.txt']),b='skri.plan:'+JSON.stringify(['book','002.txt']);
  h.store.set(b,JSON.stringify({plan:{synopsis:'B',stage:'idea',goal:'0'},expected:h.initial}));
  h.context.window.chapterTools.remapPaths(new Map([['001.txt','002.txt'],['002.txt','001.txt']]));
  assert.equal(JSON.parse(h.store.get(a)).plan.synopsis,'B');assert.equal(JSON.parse(h.store.get(b)).plan.synopsis,'A');
  h.context.lang='en';h.handlers.get('writer-language-changed')();assert.equal(h.$('chapterSynopsis').value,'A');
});
test('invalid targets never invoke writes and heading navigation never changes text',async()=>{
  const h=harness();await tick();let calls=0;h.context.cmdq=async()=>{calls++;return {ok:{}};};
  for(const invalid of ['-1','2.5','1000001','']) {h.$('chapterGoal').value=invalid;await h.$('chapterPlanSave').click();}
  assert.equal(calls,0);
  h.context.editor.value='# First\nBody\n## Next';h.context.editor.handlers.click();
  h.$('chapterOutlineList').children[1].click();assert.equal(h.context.editor.selectionStart,13);
  assert.equal(h.context.editor.value,'# First\nBody\n## Next');
});
test('a late successful save cannot erase a newer draft entered after navigation',async()=>{
  const h=harness();await tick();let finish;
  h.$('chapterSynopsis').value='Submitted';h.$('chapterSynopsis').handlers.input();
  h.context.cmdq=()=>new Promise(resolve=>finish=resolve);
  const saving=h.$('chapterPlanSave').click();
  h.context.currentDoc={path:'002.txt',title:'Next'};h.context.cmdq=async()=>({ok:h.initial});
  await h.handlers.get('writer-document-changed')();
  h.context.currentDoc={path:'001.txt',title:'First'};await h.handlers.get('writer-document-changed')();
  h.$('chapterSynopsis').value='Newer notes';h.$('chapterSynopsis').handlers.input();
  finish({ok:{synopsis:'Submitted',stage:'draft',goal:10}});await saving;
  assert.equal(h.$('chapterSynopsis').value,'Newer notes');
  assert.ok([...h.store.values()].some(raw=>raw.includes('Newer notes')));
});
test('failed explicit reload preserves the visible unsaved plan and its recovery draft',async()=>{
  const h=harness();await tick();
  h.$('chapterSynopsis').value='Do not lose this';h.$('chapterSynopsis').handlers.input();
  h.context.cmdq=async()=>({err:'disk unavailable'});
  await h.$('chapterPlanReload').click();await tick();
  assert.equal(h.$('chapterSynopsis').value,'Do not lose this');
  assert.ok([...h.store.values()].some(raw=>raw.includes('Do not lose this')));
});
test('a malformed stored plan is ignored and Ctrl+S in a plan field saves the plan',async()=>{
  const h=harness();await tick();
  const key='skri.plan:'+JSON.stringify(['book','001.txt']);
  h.store.set(key,JSON.stringify({plan:{synopsis:55},expected:{}}));
  await h.handlers.get('writer-document-changed')();
  assert.equal(h.$('chapterSynopsis').value,'Saved');
  let saved;h.context.cmdq=async(name,args)=>{saved={name,args};return {ok:args.plan};};
  h.$('chapterSynopsis').value='Shortcut saved';
  assert.equal(h.context.window.chapterTools.saveIfFocused(h.context.editor),false);
  assert.equal(h.context.window.chapterTools.saveIfFocused(h.$('chapterSynopsis')),true);await tick();
  assert.equal(saved.name,'save_chapter_plan');assert.equal(saved.args.plan.synopsis,'Shortcut saved');
});
