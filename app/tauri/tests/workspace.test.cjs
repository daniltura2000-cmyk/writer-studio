const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const tools = require('../ui/workspace-tools.js');

test('quick switcher ranks exact, prefix and fuzzy Cyrillic chapter titles', () => {
  const rows = [{title:'За горизонтом', detail:'001.txt'}, {title:'Горизонт'}, {title:'Горизонт подій'}, {title:'Інша глава'}];
  assert.deepEqual(tools.rankEntries(rows, 'горизонт').map(row => row.title), ['Горизонт','Горизонт подій','За горизонтом']);
  assert.deepEqual(tools.rankEntries(rows, 'згз').map(row => row.title), ['За горизонтом']);
  assert.equal(tools.rankEntries(rows, 'not found').length, 0);
  assert.deepEqual(tools.rankEntries(rows, ''), rows);
});

test('quick switcher also finds filenames and treats punctuation literally', () => {
  const rows = [{title:'Глава [1]',detail:'001-Початок.txt'}, {title:'Інша глава',detail:'002.txt'}];
  assert.deepEqual(tools.rankEntries(rows, '[1]'), [rows[0]]);
  assert.deepEqual(tools.rankEntries(rows, '001'), [rows[0]]);
});

test('find searches literal text with correct textarea offsets after emoji', () => {
  const body='👩‍💻 Міра [x]. МІРА [x].';
  const matches=tools.findMatches(body, 'міра');
  assert.deepEqual(matches.map(match => body.slice(match.start, match.end)), ['Міра','МІРА']);
  assert.equal(matches[0].start, body.indexOf('Міра'));
  assert.equal(tools.findMatches(body, '[x].').length, 2);
  assert.equal(tools.findMatches(body, '.*').length, 0);
  assert.equal(tools.findMatches(body, '', false).length, 0);
  assert.equal(tools.findMatches(body, 'Міра', true).length, 1);
});

function harness() {
  const elements=new Map(), windowHandlers=new Map(), opened=[], flashed=[];
  let document;
  class Element {
    constructor(id='') {this.id=id;this.value='';this.textContent='';this.attrs={};this.children=[];this.handlers=new Map();this.checked=false;this.isConnected=true;this.selectionStart=0;this.selectionEnd=0;const classes=new Set();this.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)};}
    setAttribute(k,v){this.attrs[k]=v;}
    removeAttribute(k){delete this.attrs[k];}
    replaceChildren(...items){this.children=items;this.textContent='';}
    append(...items){this.children.push(...items);}
    addEventListener(k,fn){this.handlers.set(k,fn);}
    dispatchEvent(ev){const fn=this.handlers.get(ev.type);if(fn)fn.call(this,ev);return true;}
    focus(){document.activeElement=this;}
    select(){this.selectionStart=0;this.selectionEnd=this.value.length;}
    setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
    scrollIntoView(){}
    contains(el){return this===el || this.children.some(child=>child.contains(el));}
    click(){return this.onclick?.();}
  }
  const $=id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id);};
  document={body:new Element('body'),activeElement:null,createElement:()=>new Element(),querySelector:selector=>$(selector),querySelectorAll:()=>[]};
  for(const id of ['setup','wizard','workspacePalette','chapterFind']) $(id).classList.add('hidden');
  $('chapterFind').append($('chapterFindQuery'),$('chapterFindCase'),$('chapterFindPrevious'),$('chapterFindNext'));
  const store=new Map();
  const context=vm.createContext({$,document,WriterTools:tools,lang:'ru',root:'book',projGen:1,currentDoc:{path:'001.txt'},editor:$('editor'),localStorage:{getItem:k=>(store.has(k)?store.get(k):null),setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},window:{addEventListener:(key,fn)=>windowHandlers.set(key,fn)},cmdq:async()=>({ok:[{title:'Начало',path:'001.txt'},{title:'Финал',path:'002.txt'}]}),openDoc:async rel=>{opened.push(rel);return {path:rel};},saveDoc:async()=>true,showSetup(){},flashLineNumber:line=>flashed.push(line),confirm:()=>true,draftKey:doc=>'skri.draft:book|'+doc.path,Event:class{constructor(type){this.type=type;}}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/workspace.js'),'utf8'),context);
  function key(value,extra={}){const event={key:value,preventDefault(){this.prevented=true;},...extra};windowHandlers.get('keydown')(event);return event;}
  return {$,context,document,opened,flashed,key,windowHandlers,store};
}
const tick=()=>new Promise(setImmediate);

test('closing quick switcher ignores a pending filesystem response',async()=>{
  const h=harness();let finish;
  h.context.cmdq=()=>new Promise(resolve=>{finish=resolve;});
  h.key('o',{ctrlKey:true});
  h.$('workspaceClose').click();
  finish({ok:[{title:'Late',path:'late.txt'}]});await tick();
  assert.equal(h.$('workspacePalette').classList.contains('hidden'),true);
  assert.equal(h.$('workspaceResults').children.length,0);
  assert.deepEqual(h.opened,[]);
});

test('keyboard switcher filters and opens using the protected chapter navigation',async()=>{
  const h=harness();h.context.editor.value='unsaved original';
  h.key('o',{ctrlKey:true});await tick();
  h.$('workspaceQuery').value='фнл';h.$('workspaceQuery').handlers.get('input')();
  h.key('Enter');await tick();
  assert.deepEqual(h.opened,['002.txt']);
  assert.equal(h.context.editor.value,'unsaved original');
  assert.equal(h.$('workspacePalette').classList.contains('hidden'),true);
});

test('cancelled chapter navigation restores focus and preserves the editor',async()=>{
  const h=harness();h.context.editor.focus();h.context.openDoc=async()=>null;
  h.key('o',{ctrlKey:true});await tick();h.key('Enter');await tick();
  assert.equal(h.document.activeElement,h.context.editor);
});

test('find uses unsaved text, wraps both ways and keeps keyboard focus in the search field',()=>{
  const h=harness();h.context.editor.value='👩‍💻 Міра\nМіра';h.context.editor.focus();
  h.key('f',{ctrlKey:true});h.$('chapterFindQuery').value='міра';h.$('chapterFindQuery').handlers.get('input')();
  assert.equal(h.$('chapterFindCount').textContent,'1 из 2');
  h.$('chapterFind').handlers.get('keydown')({key:'Enter',preventDefault(){}});
  assert.equal(h.context.editor.selectionStart,h.context.editor.value.lastIndexOf('Міра'));
  assert.equal(h.document.activeElement,h.$('chapterFindQuery'));
  assert.equal(h.flashed.at(-1),1);
  h.$('chapterFindNext').click();
  assert.equal(h.context.editor.selectionStart,h.context.editor.value.indexOf('Міра'));
  h.$('chapterFindPrevious').click();
  assert.equal(h.context.editor.selectionStart,h.context.editor.value.lastIndexOf('Міра'));
  assert.equal(h.context.editor.value,'👩‍💻 Міра\nМіра');
});

test('focus mode has an exit and global book search reveals the sidebar',()=>{
  const h=harness();h.$('focusMode').click();
  assert.equal(h.document.body.classList.contains('focus-mode'),true);
  h.key('f',{ctrlKey:true,shiftKey:true});
  assert.equal(h.document.body.classList.contains('focus-mode'),false);
  assert.equal(h.document.activeElement,h.$('searchQuery'));
});

test('palette traps Tab and Escape restores the original focus',async()=>{
  const h=harness();h.context.editor.focus();h.key('p',{ctrlKey:true});
  assert.equal(h.document.activeElement,h.$('workspaceQuery'));
  h.key('Tab');assert.equal(h.document.activeElement,h.$('workspaceClose'));
  h.key('Tab');assert.equal(h.document.activeElement,h.$('workspaceQuery'));
  h.key('Escape');assert.equal(h.document.activeElement,h.context.editor);
  assert.equal(h.$('workspacePalette').classList.contains('hidden'),true);
});

test('navigation shortcuts work with the Cyrillic keyboard layout',async()=>{
  const h=harness();h.key('щ',{code:'KeyO',ctrlKey:true});await tick();
  assert.equal(h.$('workspacePalette').classList.contains('hidden'),false);
  assert.equal(h.$('workspaceTitle').textContent,'Перейти к главе');
});

test('WebView2 input without physical key codes supports Russian and Ukrainian shortcuts',async()=>{
  const h=harness();h.key('щ',{code:'',ctrlKey:true});await tick();
  assert.equal(h.$('workspacePalette').classList.contains('hidden'),false);
  h.key('Escape');h.key('а',{code:'',ctrlKey:true});
  assert.equal(h.$('chapterFind').classList.contains('hidden'),false);
  assert.equal(tools.shortcutKey({key:'ы',code:''}),'s');
  assert.equal(tools.shortcutKey({key:'і',code:''}),'s');
  assert.equal(tools.shortcutKey({key:'з',code:''}),'p');
});

test('findPattern/build regex modes and graceful degradation', () => {
  assert.equal(tools.findPattern('м(і)ра', false, true).source, 'м(і)ра');
  assert.equal(tools.findPattern('м(і)ра', true, true).flags.includes('i'), false);
  assert.equal(tools.findPattern('м(і)ра', false, false).source, 'м\\(і\\)ра');
  assert.equal(tools.findPattern('', false, true), null);
  assert.equal(tools.findPattern('(', false, true), null); // хибний regex — без збігів
  const body='Міра і МІРА';
  assert.deepEqual(tools.findMatches(body,'м(і)ра',false,true).map(m=>m.text),['Міра','МІРА']);
  assert.equal(tools.findMatches(body,'(',false,true).length,0);
});

test('replace swaps the current match through the protected editor path', () => {
  const h=harness();h.context.editor.value='Міра і міра';h.context.editor.focus();
  h.$('openChapterFind').click();
  h.$('chapterFindQuery').value='міра';h.$('chapterFindQuery').handlers.get('input')();
  assert.equal(h.$('chapterFindCount').textContent,'1 из 2');
  h.$('chapterFindReplace').value=' mira';
  h.$('chapterFindReplaceOne').click();
  assert.equal(h.context.editor.value,' mira і міра');
  // подія input пішла через обгортку → лічильник перерахував збіги
  assert.equal(h.$('chapterFindCount').textContent,'1 из 1');
  // карет стає на наступний збіг (refreshFind(true) після заміни)
  assert.equal(h.context.editor.selectionStart,8);
});

test('regex replace all expands $1 groups; broken regex degrades to a hint', () => {
  const h=harness();h.context.editor.value='Міра і МІРА';
  h.$('openChapterFind').click();
  h.$('chapterFindQuery').value='м(і)ра';h.$('chapterFindRegex').checked=true;
  h.$('chapterFindQuery').handlers.get('input')();
  assert.equal(h.$('chapterFindCount').textContent,'1 из 2');
  h.$('chapterFindReplace').value='X$1Y';
  h.$('chapterFindReplaceAll').click();
  // $1 поєднує сам збіг — друга літера лишається великою, як у оригіналі
  assert.equal(h.context.editor.value,'XіY і XІY');
  assert.equal(h.$('chapterFindCount').textContent,'0 из 0');
  // хибний regex — підказка замість виключення, кнопки заміни вимкнені
  h.$('chapterFindQuery').value='(';h.$('chapterFindQuery').handlers.get('input')();
  assert.equal(h.$('chapterFindCount').textContent,'Неверный шаблон');
  assert.equal(h.$('chapterFindReplaceAll').disabled,true);
  // вимкнено regex — звичайний літеральний пошук по новому тексту
  h.$('chapterFindRegex').checked=false;h.$('chapterFindQuery').value='X';h.$('chapterFindQuery').handlers.get('input')();
  assert.equal(h.$('chapterFindCount').textContent,'1 из 2');
});

test('Enter inside the replace field replaces instead of navigating', () => {
  const h=harness();h.context.editor.value='міра міра';
  h.$('openChapterFind').click();
  h.$('chapterFindQuery').value='міра';h.$('chapterFindQuery').handlers.get('input')();
  h.$('chapterFindReplace').value='хата';
  h.$('chapterFind').handlers.get('keydown')({key:'Enter',target:h.$('chapterFindReplace'),preventDefault(){}});
  assert.equal(h.context.editor.value,'хата міра');
  // Enter у полі пошуку — як і раніше навігація по збігах
  h.$('chapterFindQuery').value='хата';h.$('chapterFindQuery').handlers.get('input')();
  h.$('chapterFind').handlers.get('keydown')({key:'Enter',preventDefault(){}});
  assert.equal(h.context.editor.value,'хата міра');
  assert.equal(h.context.editor.selectionStart,0);
});

test('split view keeps its own recovery draft and saves via the protected path', async () => {
  const h=harness();
  const docs=[{title:'Начало',path:'001.txt',body:'перша глава'},{title:'Финал',path:'002.txt',body:'остання глава'}];
  h.context.cmdq=async(name,args)=>{
    if(name==='list_docs') return {ok:docs};
    if(name==='read_doc') {const d=docs.find(doc=>doc.path===(args&&args.rel));return d?{ok:{...d}}:{err:'nope'};}
    return {ok:true};
  };
  h.$('btnSplit').click();await tick();await tick();
  assert.equal(h.$('splitCol').classList.contains('hidden'),false);
  assert.equal(h.$('btnSplit').attrs['aria-pressed'],'true');
  assert.equal(h.$('splitChapter').children.length,2);
  // за умовчанням — глава, відмінна від ліворуч
  assert.equal(h.$('splitEditor').value,'остання глава');
  // Чернетка правого редактора не витісняє лівий.
  h.$('splitEditor').value='новий текст';h.$('splitEditor').handlers.get('input')();
  assert.equal(h.$('splitState').textContent,'Не сохранено');
  assert.ok(h.store.has('skri.split-draft:'+JSON.stringify(['book','002.txt'])));
  // збереження: save_doc_checked з expected_body + контрольне читання
  const saves=[];
  h.context.cmdq=async(name,args)=>{saves.push([name,args]);
    if(name==='read_doc') return {ok:{path:'002.txt',body:'новий текст',title:'Финал'}};
    if(name==='list_docs') return {ok:docs};
    return {ok:true};};
  h.$('splitSave').click();await tick();await tick();
  assert.deepEqual(saves.map(s=>s[0]),['save_doc_checked','read_doc']);
  assert.equal(saves[0][1].rel,'002.txt');
  assert.equal(saves[0][1].expected_body,'остання глава');
  assert.equal(saves[0][1].body,'новий текст');
  assert.match(h.$('splitState').textContent,/^Сохранено в \d/);
  // зміна проєкту закриває праву панель
  h.context.root='book2';h.windowHandlers.get('writer-document-changed')();await tick();
  assert.equal(h.$('splitCol').classList.contains('hidden'),true);
  assert.equal(h.$('splitEditor').value,'');
});

test('workspace persists tabs, active chapter and split state per project', async () => {
  const h=harness();
  let restoredTabs=null;
  h.context.window.chaptersApi={listTabs:()=>['001.txt','002.txt'],setTabs:paths=>{restoredTabs=paths;}};
  h.context.currentDoc={path:'002.txt'};
  assert.equal(h.context.window.workspaceApi.saveNow(),true);
  const saved=JSON.parse(h.store.get('skri.workspace:book'));
  assert.deepEqual(saved.tabs,['001.txt','002.txt']);
  assert.equal(saved.active,'002.txt');
  assert.deepEqual(saved.split,{open:false});
  assert.equal(h.$('saveState').textContent,'Рабочее место сохранено');
  // відновлення: вкладки + активна глава (масив приходить із vm-реалму — порівнюємо через join)
  h.opened.length=0;
  assert.equal(await h.context.window.workspaceApi.offerRestore(),true);
  assert.equal(restoredTabs.join(','),'001.txt,002.txt');
  assert.deepEqual(h.opened,['002.txt']);
  // відновлення — пропозиція, не примус: «Скасувати» нічого не чіпає
  h.context.confirm=()=>false;
  assert.equal(await h.context.window.workspaceApi.offerRestore(),false);
  // команда відновлення без збереженого стану
  h.store.delete('skri.workspace:book');
  assert.equal(await h.context.window.workspaceApi.restore(),false);
  assert.equal(h.$('saveState').textContent,'Сохранённого рабочего места нет');
});

test('command palette lists replace, split and workspace commands', async () => {
  const h=harness();
  h.key('p',{ctrlKey:true});await tick();
  const titles=h.$('workspaceResults').children.map(row=>row.children[0].textContent);
  assert.ok(titles.includes('Заменить'));
  assert.ok(titles.includes('Разделить'));
  assert.ok(titles.includes('Сохранить рабочее место'));
  assert.ok(titles.includes('Восстановить рабочее место'));
});

test('saved workspace paths are remapped simultaneously when chapters trade filenames', async () => {
  const h=harness();
  h.store.set('skri.workspace:book',JSON.stringify({tabs:['001.txt','002.txt'],active:'002.txt',split:{open:true,path:'001.txt'}}));
  await h.context.window.workspaceApi.remapPaths(new Map([['001.txt','002.txt'],['002.txt','001.txt']]));
  const saved=JSON.parse(h.store.get('skri.workspace:book'));
  assert.deepEqual(saved,{tabs:['002.txt','001.txt'],active:'001.txt',split:{open:true,path:'002.txt'}});
});
test('split recovery cannot overwrite an external edit using the current disk text as a false base',async()=>{
  const h=harness();let writes=0;
  h.store.set('skri.draft:book|002.txt',JSON.stringify({body:'Recovered text',base_body:'Old disk text'}));
  h.context.cmdq=async name=>{
    if(name==='list_docs')return {ok:[{path:'002.txt',title:'Two'}]};
    if(name==='read_doc')return {ok:{path:'002.txt',body:'External edit',title:'Two'}};
    if(name==='save_doc_checked'){writes++;return {ok:null};}
  };
  await h.$('btnSplit').click();await h.$('splitSave').click();
  assert.equal(h.$('splitEditor').value,'Recovered text');
  assert.equal(writes,0);
});
test('typing while another split chapter loads cannot be replaced by the late response',async()=>{
  const h=harness();
  h.context.cmdq=async name=>name==='list_docs'?{ok:[{path:'002.txt',title:'Two'},{path:'003.txt',title:'Three'}]}:{ok:{path:'002.txt',body:'Original',title:'Two'}};
  await h.$('btnSplit').click();
  let finish;h.context.cmdq=()=>new Promise(resolve=>finish=resolve);
  h.$('splitChapter').value='003.txt';h.$('splitChapter').dispatchEvent({type:'change'});
  h.$('splitEditor').value='New typing';h.$('splitEditor').dispatchEvent({type:'input'});
  finish({ok:{path:'003.txt',body:'Late result',title:'Three'}});await tick();
  assert.equal(h.$('splitEditor').value,'New typing');
  assert.equal(h.$('splitChapter').value,'002.txt');
});
test('closing a split editor invalidates outstanding reads',async()=>{
  const h=harness();let finish;
  h.context.cmdq=async name=>name==='list_docs'?{ok:[{path:'002.txt',title:'Two'}]}:new Promise(resolve=>finish=resolve);
  const opening=h.$('btnSplit').click();await tick();
  await h.$('splitClose').click();
  finish({ok:{path:'002.txt',body:'Late',title:'Two'}});await opening;
  assert.equal(h.$('splitEditor').value,'');assert.equal(h.$('splitCol').classList.contains('hidden'),true);
});
test('left and right drafts for the same chapter remain separate after saving the right pane',async()=>{
  const h=harness();let disk='Disk';
  h.context.cmdq=async(name,args)=>{
    if(name==='list_docs')return {ok:[{path:'001.txt',title:'One'}]};
    if(name==='read_doc')return {ok:{path:'001.txt',body:disk,title:'One'}};
    if(name==='save_doc_checked'){disk=args.body;return {ok:null};}
  };
  await h.$('btnSplit').click();
  const leftKey='skri.draft:book|001.txt';h.store.set(leftKey,JSON.stringify({body:'Left unsaved',base_body:'Disk'}));
  h.$('splitEditor').value='Right unsaved';h.$('splitEditor').dispatchEvent({type:'input'});
  await h.$('splitSave').click();
  assert.equal(disk,'Right unsaved');assert.equal(JSON.parse(h.store.get(leftKey)).body,'Left unsaved');
});
test('conflicting recovered split text can be saved as a new chapter without touching the external file',async()=>{
  const h=harness();const calls=[];
  h.store.set('skri.draft:book|002.txt',JSON.stringify({body:'Recovered',base_body:'Old'}));
  h.context.cmdq=async(name,args)=>{
    calls.push([name,args]);
    if(name==='list_docs')return {ok:[{path:'002.txt',title:'Two'},{path:'003.txt',title:'Copy'}]};
    if(name==='read_doc')return {ok:{path:args.rel,body:args.rel==='003.txt'?'Recovered':'External',title:'Chapter'}};
    if(name==='save_doc_copy')return {ok:{path:'003.txt',body:args.body,title:'Copy'}};
  };
  await h.$('btnSplit').click();
  assert.equal(h.$('splitSaveCopy').classList.contains('hidden'),false);
  await h.$('splitSaveCopy').click();
  assert.equal(calls.filter(c=>c[0]==='save_doc_checked').length,0);
  assert.equal(calls.find(c=>c[0]==='save_doc_copy')[1].body,'Recovered');
  assert.equal(h.$('splitChapter').value,'003.txt');
});
test('new typing during split save blocks a chapter rename until all current text is saved',async()=>{
  const h=harness();let finish;let disk='Disk';
  h.context.cmdq=async(name,args)=>{
    if(name==='list_docs')return {ok:[{path:'002.txt',title:'Two'}]};
    if(name==='read_doc')return {ok:{path:'002.txt',body:disk,title:'Two'}};
    if(name==='save_doc_checked'){disk=args.body;return new Promise(resolve=>finish=resolve);}
  };
  await h.$('btnSplit').click();
  h.$('splitEditor').value='Submitted';h.$('splitEditor').dispatchEvent({type:'input'});
  const changing=h.context.window.workspaceApi.beforePathChange();
  h.$('splitEditor').value='Newer text';h.$('splitEditor').dispatchEvent({type:'input'});
  finish({ok:null});assert.equal(await changing,false);
  assert.equal(h.$('splitEditor').value,'Newer text');
});
test('split drafts survive cyclic chapter renames without swapping their contents',async()=>{
  const h=harness(),a='skri.split-draft:'+JSON.stringify(['book','001.txt']),b='skri.split-draft:'+JSON.stringify(['book','002.txt']);
  h.store.set(a,'A');h.store.set(b,'B');
  await h.context.window.workspaceApi.remapPaths(new Map([['001.txt','002.txt'],['002.txt','001.txt']]));
  assert.equal(h.store.get(a),'B');assert.equal(h.store.get(b),'A');
});
test('a failed split copy keeps the recovered text and conflict actions available',async()=>{
  const h=harness();
  h.store.set('skri.draft:book|002.txt',JSON.stringify({body:'Recovered',base_body:'Old'}));
  h.context.cmdq=async(name,args)=>{
    if(name==='list_docs')return {ok:[{path:'002.txt',title:'Two'}]};
    if(name==='read_doc')return {ok:{path:'002.txt',body:'External',title:'Two'}};
    if(name==='save_doc_copy')return {err:'disk full'};
  };
  await h.$('btnSplit').click();await h.$('splitSaveCopy').click();
  assert.equal(h.$('splitEditor').value,'Recovered');assert.equal(h.$('splitSaveCopy').classList.contains('hidden'),false);
});

test('single regex replacement keeps surrounding context and changes only the selected match', () => {
  const h = harness();
  h.context.editor.value = 'Акт 12. Акт 34.';
  h.$('openChapterFind').click();
  h.$('chapterFindRegex').checked = true;
  h.$('chapterFindQuery').value = '(?<=Акт )(\\d+)(?=\\.)';
  h.$('chapterFindQuery').handlers.get('input')();
  h.$('chapterFindNext').click();
  h.$('chapterFindReplace').value = '№$1';
  h.$('chapterFindReplaceOne').click();
  assert.equal(h.context.editor.value, 'Акт 12. Акт №34.');
});

test('failed split write keeps the current pane and its unsaved text when switching or closing', async () => {
  const h = harness();
  h.context.cmdq = async (name, args) => {
    if (name === 'list_docs') return {ok:[{path:'002.txt'},{path:'003.txt'}]};
    if (name === 'read_doc') return {ok:{path:args.rel,body:'Original'}};
    if (name === 'save_doc_checked') return {err:'Disk full'};
  };
  await h.$('btnSplit').click();
  h.$('splitEditor').value = 'Редакція без копії';
  h.$('splitEditor').dispatchEvent({type:'input'});
  h.$('splitChapter').value = '003.txt';
  h.$('splitChapter').dispatchEvent({type:'change'});
  await tick();
  assert.equal(h.$('splitChapter').value, '002.txt');
  await h.$('splitClose').click();
  assert.equal(h.$('splitCol').classList.contains('hidden'), false);
  assert.equal(h.$('splitEditor').value, 'Редакція без копії');
});
