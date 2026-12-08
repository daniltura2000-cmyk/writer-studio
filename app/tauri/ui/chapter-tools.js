/* Author inspector. Prose stays in TXT; plans travel with the book sidecar. */
(() => {
  const strings = {
    uk:{outline:'Структура глави',outline_hint:'Заголовки # / ## та розділювачі сцен ***. Натисни, щоб перейти.',empty:'Додай заголовок або *** між сценами.',scene:'Сцена',plan:'План і ціль глави',stage:'Етап роботи',idea:'Ідея',draft:'Чернетка',revision:'Редагування',done:'Готово',synopsis:'Що має відбутися у главі?',goal:'Ціль: слів у главі',goal_hint:'0 — без цілі. Це обсяг глави, не денна норма.',save:'Зберегти план',reload:'Перечитати з диска',discard:'Відкинути незбережені зміни плану та перечитати його з диска?',loading:'Завантаження плану…',saved:'План збережено',unsaved:'План не збережено',error:'Не вдалося зберегти або прочитати план. Чернетка залишилась у цьому вікні.',conflict:'План змінено в іншому вікні. Скопіюй свої нотатки перед перечитуванням з диска.',none:'Спочатку відкрий главу',invalid:'Ціль має бути цілим числом від 0 до 1 000 000.',reading:'хв читання',words:'слів',recovered:'Відновлено чернетку плану. Натисни «Зберегти план».'},
    ru:{outline:'Структура главы',outline_hint:'Заголовки # / ## и разделители сцен ***. Нажми для перехода.',empty:'Добавь заголовок или *** между сценами.',scene:'Сцена',plan:'План и цель главы',stage:'Этап работы',idea:'Идея',draft:'Черновик',revision:'Редактирование',done:'Готово',synopsis:'Что должно произойти в главе?',goal:'Цель: слов в главе',goal_hint:'0 — без цели. Это объём главы, не дневная норма.',save:'Сохранить план',reload:'Перечитать с диска',discard:'Отбросить несохранённые изменения плана и перечитать с диска?',loading:'Загрузка плана…',saved:'План сохранён',unsaved:'План не сохранён',error:'Не удалось сохранить или прочитать план. Черновик остался в этом окне.',conflict:'План изменён в другом окне. Скопируй заметки перед чтением с диска.',none:'Сначала открой главу',invalid:'Цель должна быть целым числом от 0 до 1 000 000.',reading:'мин чтения',words:'слов',recovered:'Восстановлен черновик плана. Нажми «Сохранить план».'},
    en:{outline:'Chapter outline',outline_hint:'Use # / ## headings and *** scene breaks. Click to navigate.',empty:'Add a heading or *** between scenes.',scene:'Scene',plan:'Chapter plan and goal',stage:'Writing stage',idea:'Idea',draft:'Draft',revision:'Revision',done:'Done',synopsis:'What should happen in this chapter?',goal:'Target chapter word count',goal_hint:'0 disables the goal. This measures chapter length, not daily writing.',save:'Save plan',reload:'Reload from disk',discard:'Discard unsaved plan changes and reload from disk?',loading:'Loading plan…',saved:'Plan saved',unsaved:'Plan not saved',error:'Could not save or read the plan. Your draft remains in this window.',conflict:'Another window changed this plan. Copy your notes before reloading from disk.',none:'Open a chapter first',invalid:'Enter a whole number between 0 and 1,000,000.',reading:'min read',words:'words',recovered:'Plan draft recovered. Choose Save plan.'}
  };
  const tr = key => (strings[lang] || strings.en)[key] || key;
  const fields = $('chapterPlanFields'), synopsis = $('chapterSynopsis'), stage = $('chapterStage'), goal = $('chapterGoal');
  const drafts = new Map();
  let context = null, expected = null, request = 0, state = 'none', timer;
  const keyOf = (book, path) => 'skri.plan:' + JSON.stringify([book,path]);
  const same = ctx => ctx && ctx.book === root && ctx.gen === projGen && ctx.path === currentDoc?.path;
  const value = () => ({synopsis:synopsis.value, stage:stage.value, goal:Number(goal.value)});
  function message(key) { state = key; $('chapterPlanState').textContent = tr(key); }
  function getDraft(key) {
    if (drafts.has(key)) return drafts.get(key);
    try {
      const draft = JSON.parse(localStorage.getItem(key) || 'null');
      const valid = plan => plan && typeof plan.synopsis === 'string' && ['idea','draft','revision','done'].includes(plan.stage);
      return valid(draft?.plan) && valid(draft?.expected) && Number.isInteger(draft.expected.goal)
        && (typeof draft.plan.goal === 'string' || typeof draft.plan.goal === 'number') ? draft : null;
    } catch { return null; }
  }
  function putDraft(key, draft) {
    if (draft) drafts.set(key,draft); else drafts.delete(key);
    try { if (draft) localStorage.setItem(key,JSON.stringify(draft)); else localStorage.removeItem(key); } catch { /* In-memory draft survives storage failures. */ }
  }
  function remember() {
    if (!same(context) || !expected || fields.disabled) return;
    putDraft(context.key, {plan:{...value(), goal:goal.value}, expected});
    message('unsaved'); refreshProgress();
  }
  function refreshProgress() {
    const button = $('chapterProgress');
    button.classList.toggle('hidden', !currentDoc);
    if (!currentDoc) return;
    const target = same(context) && Number.isInteger(Number(goal.value)) && Number(goal.value) > 0 ? Number(goal.value) : 0;
    const progress = WriterTools.writingProgress(editor.value, target);
    button.textContent = `${progress.minutes} ${tr('reading')}` + (target ? ` · ${progress.words} / ${target} ${tr('words')} · ${progress.percent}%` : '');
    button.title = tr('plan');
  }
  function renderOutline() {
    const list = $('chapterOutlineList'); list.replaceChildren();
    if (!currentDoc) { list.textContent = tr('none'); return; }
    const entries = WriterTools.chapterOutline(editor.value);
    if (!entries.length) { list.textContent = tr('empty'); return; }
    let scene = 1, active = -1;
    entries.forEach((entry,index) => { if (entry.offset <= editor.selectionStart) active = index; });
    entries.forEach((entry,index) => {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = entry.scene ? `${tr('scene')} ${++scene}` : entry.title;
      button.style.paddingLeft = `${8 + (entry.level - 1) * 12}px`;
      if (index === active) button.setAttribute('aria-current','location');
      button.onclick = () => { editor.focus(); editor.setSelectionRange(entry.offset,entry.offset); flashLineNumber(entry.line); renderOutline(); };
      list.append(button);
    });
  }
  async function load(discard = false) {
    const token = ++request;
    const keep = discard && same(context);
    if (!keep) { context = null; expected = null; synopsis.value = ''; stage.value = 'draft'; goal.value = '0'; }
    fields.disabled = true;
    $('chapterPlanTitle').textContent = currentDoc?.title || '';
    message(currentDoc ? 'loading' : 'none'); renderOutline(); refreshProgress();
    if (!currentDoc || !root) return;
    const ctx = {book:root,path:currentDoc.path,gen:projGen,key:keyOf(root,currentDoc.path)};
    const result = await cmdq('chapter_plan',{root:ctx.book,rel:ctx.path});
    if (token !== request || !same(ctx)) return;
    if (result.err != null) { fields.disabled = !keep; message('error'); return; }
    context = ctx;
    if (discard) putDraft(ctx.key,null); // Commit discard only after successful disk read.
    const draft = getDraft(ctx.key);
    const plan = draft?.plan || result.ok;
    expected = draft?.expected || result.ok;
    synopsis.value = plan.synopsis; stage.value = plan.stage; goal.value = String(plan.goal);
    fields.disabled = false; message(draft ? 'recovered' : 'saved'); refreshProgress();
  }
  async function save() {
    if (!same(context) || !expected || fields.disabled) return;
    const plan = value();
    if (!goal.value.trim() || !Number.isInteger(plan.goal) || plan.goal < 0 || plan.goal > 1000000) { message('invalid'); return; }
    remember();
    const ctx = context, token = ++request, before = expected, pendingDraft = JSON.stringify(getDraft(context.key));
    fields.disabled = true;
    const result = await cmdq('save_chapter_plan',{root:ctx.book,rel:ctx.path,plan,expected:before});
    // A navigation/reload may have enabled editing again before this reply.
    // Only clear the exact draft submitted by this operation.
    if (result.err == null && JSON.stringify(getDraft(ctx.key)) === pendingDraft) putDraft(ctx.key,null);
    if (token !== request || !same(ctx)) return;
    fields.disabled = false;
    if (result.err != null) { message(result.err.includes('PLAN_CONFLICT') ? 'conflict' : 'error'); return; }
    expected = result.ok; message('saved'); refreshProgress();
  }
  function reveal(which = 'chapterOutline') {
    if (document.body.classList.contains('focus-mode')) $('focusMode').click();
    document.querySelector('nav [data-tab="studio"]').click();
    document.querySelector('.stab[data-stab="chapters"]').click();
    $(which).open = true; $(which).scrollIntoView({block:'nearest'});
  }
  function translate() {
    document.querySelectorAll('[data-chapter-text]').forEach(el => {el.textContent = tr(el.dataset.chapterText);});
    $('chapterPlanState').textContent = tr(state); refreshProgress(); renderOutline();
  }
  window.chapterTools = {
    saveIfFocused:el => {
      if (![synopsis,stage,goal,$('chapterPlanSave')].includes(el)) return false;
      save(); return true;
    },
    commands:() => currentDoc ? [{title:tr('outline'),detail:'',run:() => reveal()}, {title:tr('plan'),detail:'',run:() => reveal('chapterPlan')}] : [],
    remapPaths(moves) {
      const pending = [];
      for (const [from,to] of moves) {
        const oldKey = keyOf(root,from), draft = getDraft(oldKey);
        if (draft) pending.push([keyOf(root,to),draft]);
        putDraft(oldKey,null);
      }
      for (const [key,draft] of pending) putDraft(key,draft);
      if (context) context = {...context,path:moves.get(context.path) || context.path,key:keyOf(root,moves.get(context.path) || context.path)};
    }
  };
  synopsis.addEventListener('input',remember); stage.addEventListener('change',remember); goal.addEventListener('input',remember);
  $('chapterPlanSave').onclick = save;
  $('chapterPlanReload').onclick = () => {
    if (context && getDraft(context.key) && !confirm(tr('discard'))) return;
    return load(true);
  };
  $('btnChapterTools').onclick = () => reveal();
  $('chapterProgress').onclick = () => reveal('chapterPlan');
  editor.addEventListener('input',() => {refreshProgress(); clearTimeout(timer); timer = setTimeout(renderOutline,150);});
  editor.addEventListener('click',renderOutline);
  editor.addEventListener('keyup',event => {if (event.key.startsWith('Arrow')) renderOutline();});
  window.addEventListener('writer-document-changed',() => load());
  window.addEventListener('writer-language-changed',translate);
  translate(); load();
})();
