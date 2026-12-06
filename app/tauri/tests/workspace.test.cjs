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
  const context=vm.createContext({$,document,WriterTools:tools,lang:'ru',root:'book',projGen:1,currentDoc:{path:'001.txt'},editor:$('editor'),localStorage:{getItem:()=>null},window:{addEventListener:(key,fn)=>windowHandlers.set(key,fn)},cmdq:async()=>({ok:[{title:'Начало',path:'001.txt'},{title:'Финал',path:'002.txt'}]}),openDoc:async rel=>{opened.push(rel);return {path:rel};},saveDoc:async()=>true,showSetup(){},flashLineNumber:line=>flashed.push(line)});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/workspace.js'),'utf8'),context);
  function key(value,extra={}){const event={key:value,preventDefault(){this.prevented=true;},...extra};windowHandlers.get('keydown')(event);return event;}
  return {$,context,document,opened,flashed,key,windowHandlers};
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
