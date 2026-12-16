/* Keyboard workspace. Uses the same protected open/save path as the sidebar. */
(() => {
  const text = {
    ru: {split_conflict:'Файл изменён извне. Сохрани свою версию отдельной копией.',split_copy:'Сохранить копию',quick_open:'Перейти к главе', commands:'Команды', focus:'Режим фокуса', exit_focus:'Выйти из фокуса', find:'Найти и заменить', find_ph:'Найти фразу…', query:'Название или несколько букв…', command_query:'Что сделать?', empty:'Ничего не найдено', loading:'Загрузка глав…', keys:'↑ ↓ выбрать · Enter открыть · Esc закрыть', close:'Закрыть', match_case:'Учитывать регистр', previous:'Предыдущее совпадение', next:'Следующее совпадение', find_count:'{current} из {total}', regex:'Регулярное выражение', regex_bad:'Неверный шаблон', replace:'Заменить', replace_all:'Заменить все', replace_ph:'Заменить на…', no_chapter:'Сначала открой главу', new_chapter:'Создать главу', book_search:'Поиск по книге', library:'Мои книги', save:'Сохранить главу', split:'Разделить', split_save:'Сохранить', split_close:'Закрыть разделённый редактор', split_dirty:'Не сохранено', split_saved:'Сохранено в {t}', draft_q:'Восстановить несохранённый текст?', save_err:'Не удалось сохранить', save_mismatch:'Файл не совпал с текстом', ws_save:'Сохранить рабочее место', ws_restore:'Восстановить рабочее место', ws_saved:'Рабочее место сохранено', ws_prompt:'Восстановить сохранённое рабочее место (вкладки и разделённый редактор)?', ws_none:'Сохранённого рабочего места нет', check:'Проверить книгу', theme:'Сменить тему', export_txt:'Экспорт книги в TXT', export_epub:'Экспорт книги в EPUB', history:'История версий', load_error:'Не удалось загрузить главы. Попробуй ещё раз.'},
    uk: {split_conflict:'Файл змінено ззовні. Збережи свою версію окремою копією.',split_copy:'Зберегти копію',quick_open:'Перейти до глави', commands:'Команди', focus:'Режим фокусу', exit_focus:'Вийти з фокусу', find:'Знайти і замінити', find_ph:'Знайти фразу…', query:'Назва або кілька літер…', command_query:'Що зробити?', empty:'Нічого не знайдено', loading:'Завантаження глав…', keys:'↑ ↓ вибрати · Enter відкрити · Esc закрити', close:'Закрити', match_case:'Враховувати регістр', previous:'Попередній збіг', next:'Наступний збіг', find_count:'{current} з {total}', regex:'Регулярний вираз', regex_bad:'Шаблон невірний', replace:'Замінити', replace_all:'Замінити всі', replace_ph:'Замінити на…', no_chapter:'Спочатку відкрий главу', new_chapter:'Створити главу', book_search:'Пошук у книзі', library:'Мої книги', save:'Зберегти главу', split:'Розділити', split_save:'Зберегти', split_close:'Закрити роздільний редактор', split_dirty:'Не збережено', split_saved:'Збережено о {t}', draft_q:'Відновити недозбережений текст?', save_err:'Не вдалося зберегти', save_mismatch:'Файл не збігся з текстом', ws_save:'Зберегти робоче місце', ws_restore:'Відновити робоче місце', ws_saved:'Робоче місце збережено', ws_prompt:'Відновити збережене робоче місце (вкладки та роздільний редактор)?', ws_none:'Збереженого робочого місця немає', check:'Перевірити книгу', theme:'Змінити тему', export_txt:'Експорт книги у TXT', export_epub:'Експорт книги у EPUB', history:'Історія версій', load_error:'Не вдалося завантажити глави. Спробуй ще раз.'},
    en: {split_conflict:'The file changed outside the editor. Save your version as a separate copy.',split_copy:'Save a copy',quick_open:'Go to chapter', commands:'Commands', focus:'Focus mode', exit_focus:'Leave focus mode', find:'Find and replace', find_ph:'Find a phrase…', query:'Title or a few letters…', command_query:'What would you like to do?', empty:'No results', loading:'Loading chapters…', keys:'↑ ↓ select · Enter open · Esc close', close:'Close', match_case:'Match case', previous:'Previous match', next:'Next match', find_count:'{current} of {total}', regex:'Regular expression', regex_bad:'Bad pattern', replace:'Replace', replace_all:'Replace all', replace_ph:'Replace with…', no_chapter:'Open a chapter first', new_chapter:'Create chapter', book_search:'Search book', library:'My books', save:'Save chapter', split:'Split', split_save:'Save', split_close:'Close split editor', split_dirty:'Unsaved', split_saved:'Saved at {t}', draft_q:'Restore unsaved text?', save_err:'Could not save', save_mismatch:'File did not match the text', ws_save:'Save workspace', ws_restore:'Restore workspace', ws_saved:'Workspace saved', ws_prompt:'Restore the saved workspace (tabs and split editor)?', ws_none:'No saved workspace yet', check:'Check book', theme:'Toggle theme', export_txt:'Export book to TXT', export_epub:'Export book to EPUB', history:'Version history', load_error:'Could not load chapters. Please try again.'},
  };
  const tr = (key, params = {}) => {
    let result = (text[lang] || text.en)[key] || key;
    for (const [name, value] of Object.entries(params)) result = result.replaceAll(`{${name}}`, String(value));
    return result;
  };
  let mode = 'chapters', entries = [], filtered = [], active = 0, paletteRequest = 0, previousFocus;
  let matches = [], matchIndex = -1;
  const palette = $('workspacePalette'), input = $('workspaceQuery'), list = $('workspaceResults');
  const finder = $('chapterFind'), query = $('chapterFindQuery'), replaceInput = $('chapterFindReplace');

  function showStudio() { document.querySelector('nav [data-tab="studio"]').click(); }
  function showChapters() {
    setFocusMode(false);
    showStudio();
    document.querySelector('.stab[data-stab="chapters"]').click();
  }
  function setFocusMode(enabled) {
    if (enabled) showStudio();
    document.body.classList.toggle('focus-mode', enabled);
    $('focusMode').setAttribute('aria-pressed', String(enabled));
    $('focusMode').textContent = tr(enabled ? 'exit_focus' : 'focus');
    if (currentDoc) editor.focus();
  }
  function commands() {
    return [
      ['quick_open', 'Ctrl+O', () => openPalette('chapters'), !!root],
      ['find', 'Ctrl+F', openFind, !!currentDoc],
      ['replace', '', () => { openFind(); replaceInput.focus(); }, !!currentDoc],
      ['split', '', () => toggleSplit(), !!root],
      ['book_search', 'Ctrl+Shift+F', () => {showChapters(); $('bookLookup')?.setAttribute('open', ''); $('searchQuery').focus();}, !!root],
      ['new_chapter', '', () => {showChapters(); $('newDocTitle').focus();}, !!root],
      ['save', 'Ctrl+S', () => saveDoc(), !!currentDoc],
      ['ws_save', '', () => saveWorkspaceNow(), !!root],
      ['ws_restore', '', () => restoreWorkspaceNow(), !!root],
      ['check', '', () => $('btnCheck').click(), !!root],
      ['focus', 'Ctrl+Shift+F11', () => setFocusMode(!document.body.classList.contains('focus-mode')), !!currentDoc],
      ['library', '', () => {setFocusMode(false); showSetup(false);}, true],
      ['theme', '', () => $('themeBtn').click(), true],
      ['export_txt', '', () => $('exportTxt').click(), !!root],
      ['export_epub', '', () => $('exportEpub').click(), !!root],
      ['history', '', () => { showStudio(); if ($('historyPanel').classList.contains('hidden')) $('btnHistory').click(); }, !!currentDoc],
    ].filter(([, , , enabled]) => enabled).map(([key, detail, run]) => ({title:tr(key), detail, run}))
      .concat(window.chapterTools?.commands?.() || [], window.authorTools?.commands?.() || []);
  }
  function renderResults() {
    const selected = filtered[active];
    list.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement('p'); empty.className = 'workspace-empty'; empty.textContent = tr('empty'); list.append(empty);
      input.removeAttribute('aria-activedescendant');
      return;
    }
    filtered.forEach((entry, index) => {
      const row = document.createElement('div');
      row.id = `workspace-result-${index}`; row.className = 'workspace-result'; row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(entry === selected));
      const title = document.createElement('span'); title.textContent = entry.title;
      const detail = document.createElement('small'); detail.textContent = entry.detail || '';
      row.append(title, detail); row.onclick = () => runEntry(entry); list.append(row);
    });
    input.setAttribute('aria-activedescendant', `workspace-result-${active}`);
    list.children[active]?.scrollIntoView({block:'nearest'});
  }
  function filterResults() {
    filtered = WriterTools.rankEntries(entries, input.value); active = 0; renderResults();
  }
  function closePalette(restoreFocus = true) {
    paletteRequest++;
    input.setAttribute('aria-expanded', 'false');
    palette.classList.add('hidden');
    if (restoreFocus && previousFocus?.isConnected) previousFocus.focus();
  }
  async function runEntry(entry) {
    const gen = projGen;
    closePalette(false);
    if (entry.path) {
      const opened = await openDoc(entry.path);
      if (opened && gen === projGen) {showStudio(); editor.focus();}
      else if (previousFocus?.isConnected) previousFocus.focus();
    } else await entry.run();
  }
  async function openPalette(nextMode = 'chapters') {
    if (!$('setup').classList.contains('hidden') || !$('wizard').classList.contains('hidden')) return;
    if (nextMode === 'chapters' && !root) {showSetup(false); return;}
    if (palette.classList.contains('hidden')) previousFocus = document.activeElement;
    mode = nextMode; entries = []; filtered = []; active = 0;
    const request = ++paletteRequest, gen = projGen;
    $('workspaceTitle').textContent = tr(mode === 'chapters' ? 'quick_open' : 'commands');
    input.value = ''; input.placeholder = tr(mode === 'chapters' ? 'query' : 'command_query');
    list.replaceChildren(); input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'true');
    palette.classList.remove('hidden'); input.focus();
    if (mode === 'commands') {entries = commands(); filterResults(); return;}
    list.textContent = tr('loading');
    const result = await cmdq('list_docs');
    if (request !== paletteRequest || gen !== projGen || palette.classList.contains('hidden')) return;
    if (result.err != null) {list.textContent = tr('load_error'); return;}
    const last = localStorage.getItem('skri.lastdoc:' + root);
    entries = result.ok.map(doc => ({title:doc.title, detail:doc.path, path:doc.path}));
    entries.sort((a, b) => Number(b.path === last) - Number(a.path === last));
    filterResults();
  }

  /* ================= ПОШУК І ЗАМІНА =================
     Заміна пише в editor.value і надсилає той самий подійний input,
     що й друкований текст, — брудний стан, чернетка та лічильники
     оновлює існуюча обгортка редактора. */
  function fireEditorInput() {
    if (typeof editor.dispatchEvent === 'function') editor.dispatchEvent(new Event('input'));
  }
  function refreshFind(select = false, direction = 0) {
    if (finder.classList.contains('hidden')) return;
    const useRegex = $('chapterFindRegex').checked;
    const pattern = currentDoc && query.value ? WriterTools.findPattern(query.value, $('chapterFindCase').checked, useRegex) : null;
    matches = pattern ? WriterTools.findMatches(editor.value, query.value, $('chapterFindCase').checked, useRegex) : [];
    if (!matches.length) matchIndex = -1;
    else if (direction) matchIndex = (matchIndex + direction + matches.length) % matches.length;
    else matchIndex = Math.max(0, matches.findIndex(match => match.start >= editor.selectionStart));
    $('chapterFindCount').textContent = useRegex && query.value && !pattern
      ? tr('regex_bad')
      : tr('find_count', {current:matchIndex + 1, total:matches.length});
    $('chapterFindPrevious').disabled = $('chapterFindNext').disabled = !matches.length;
    $('chapterFindReplaceOne').disabled = $('chapterFindReplaceAll').disabled = !matches.length;
    if (select && matchIndex >= 0) {
      const match = matches[matchIndex];
      const focused = document.activeElement;
      editor.focus(); editor.setSelectionRange(match.start, match.end);
      // Reuse the editor's tested byte/line navigation overlay to reveal the line.
      flashLineNumber(editor.value.slice(0, match.start).split('\n').length - 1);
      if (finder.contains(focused)) focused.focus();
    }
  }
  function replaceOne() {
    if (!currentDoc || !matches.length) return;
    const useRegex = $('chapterFindRegex').checked;
    const pattern = WriterTools.findPattern(query.value, $('chapterFindCase').checked, useRegex);
    if (!pattern) return;
    const index = matchIndex >= 0 && matchIndex < matches.length ? matchIndex : 0;
    const match = matches[index];
    let replacement;
    if (useRegex) {
      // Sticky mode anchors the selected match while retaining lookarounds,
      // captures and replacement tokens relative to the entire manuscript.
      const single = new RegExp(pattern.source, pattern.flags.replace('g', 'y'));
      single.lastIndex = match.start;
      const body = editor.value;
      editor.value = body.replace(single, replaceInput.value);
      replacement = editor.value.slice(match.start, editor.value.length - (body.length - match.end));
    } else {
      replacement = replaceInput.value;
      editor.value = editor.value.slice(0, match.start) + replacement + editor.value.slice(match.end);
    }
    editor.setSelectionRange(match.start + replacement.length, match.start + replacement.length);
    fireEditorInput();
    refreshFind(true);
  }
  function replaceAllMatches() {
    if (!currentDoc || !matches.length) return;
    const useRegex = $('chapterFindRegex').checked;
    const pattern = WriterTools.findPattern(query.value, $('chapterFindCase').checked, useRegex);
    if (!pattern) return;
    const replacement = replaceInput.value;
    // у звичайному режимі $ у заміні — літерал, тому функція-замінник
    editor.value = editor.value.replace(pattern, useRegex ? replacement : () => replacement);
    editor.setSelectionRange(0, 0);
    fireEditorInput();
    refreshFind(true);
  }
  function openFind() {
    if (!currentDoc) return;
    showStudio();
    const selection = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    if (selection && !selection.includes('\n')) query.value = selection;
    finder.classList.remove('hidden'); query.focus(); query.select(); refreshFind();
  }
  function closeFind() {finder.classList.add('hidden'); if (currentDoc) editor.focus();}

  /* ================= РОЗДІЛЕНИЙ РЕДАКТОР (split view) =================
     Вкладки (docTabs) лишаються для ліворуч панелі; права панель сама
     обирає главу зі списку. Власні чернетки не витісняють лівий редактор. */
  const splitCol = $('splitCol'), splitEditor = $('splitEditor'), splitSelect = $('splitChapter'), splitState = $('splitState');
  let splitOpen = false, splitPath = null, splitDoc = null, splitDirty = false;
  let splitRequest = 0, splitListRequest = 0, splitSaving = false, splitRoot = null, splitRevision = 0, splitConflict = false;
  const splitDraftKey = (path, project = root) => 'skri.split-draft:' + JSON.stringify([project,path]);

  function updateSplitState() {
    splitState.textContent = splitConflict ? tr('split_conflict') : splitDirty ? tr('split_dirty') : '';
    $('splitSaveCopy').classList.toggle('hidden', !splitConflict);
  }
  async function fillSplitChapters(preferPath) {
    const gen = projGen, request = ++splitListRequest, revision = splitRevision;
    const result = await cmdq('list_docs');
    if (result.err != null || gen !== projGen || !splitOpen || request !== splitListRequest || revision !== splitRevision) return;
    const docs = Array.isArray(result.ok) ? result.ok : [];
    splitSelect.replaceChildren();
    for (const doc of docs) {
      const option = document.createElement('option');
      option.value = doc.path; option.textContent = doc.title || doc.path;
      splitSelect.append(option);
    }
    // за можливості — глава, відмінна від ліворуч, щоб панелі не дублювались
    const target = preferPath && docs.some(doc => doc.path === preferPath) ? preferPath
      : ((docs.find(doc => !currentDoc || doc.path !== currentDoc.path) || docs[0]) || {}).path;
    if (target) await openSplitChapter(target, false);
    else { splitDoc = null; splitPath = null; splitEditor.value = ''; updateSplitState(); }
  }
  async function openSplitChapter(path, quiet) {
    if (!path) return;
    if (splitDirty && splitPath !== path && !(await saveSplit())) {
      splitSelect.value = splitPath || '';
      return;
    }
    const request = ++splitRequest, gen = projGen, revision = splitRevision;
    const result = await cmdq('read_doc', { rel: path });
    if (request !== splitRequest || gen !== projGen || !splitOpen) return;
    if (result.err != null || revision !== splitRevision) { splitSelect.value = splitPath || ''; return; }
    const doc = result.ok || {};
    splitDoc = { path: doc.path || path, body: String(doc.body == null ? '' : doc.body).replace(/\r\n/g, '\n'), title: doc.title };
    splitPath = splitDoc.path;
    splitSelect.value = splitPath;
    splitEditor.value = splitDoc.body;
    splitEditor.disabled = false;
    splitDirty = false;
    splitConflict = false;
    try {
      const draft = JSON.parse(localStorage.getItem(splitDraftKey(splitPath)) || localStorage.getItem(draftKey({ path: splitPath }, root)) || 'null');
      if (draft && typeof draft.body === 'string' && draft.body !== splitEditor.value) {
        if (quiet || confirm(tr('draft_q'))) {
          splitEditor.value = draft.body; splitDirty = true;
          splitConflict = typeof draft.base_body !== 'string' || draft.base_body.replace(/\r\n/g,'\n') !== splitDoc.body;
        }
        else localStorage.removeItem(splitDraftKey(splitPath));
      }
    } catch { /* пошкоджену чернетку ігноруємо — як в openDoc */ }
    updateSplitState();
  }
  function rememberSplitDraft() {
    if (!splitDoc) return;
    try {
      localStorage.setItem(splitDraftKey(splitDoc.path), JSON.stringify({ body: splitEditor.value, base_body: splitConflict ? null : splitDoc.body, updated: Date.now() }));
      updateSplitState();
    } catch { splitState.textContent = tr('save_err'); }
  }
  async function saveSplit() {
    if (!splitDoc || splitSaving) return false;
    if (splitConflict) { updateSplitState(); return false; }
    const doc = splitDoc, project = root, body = splitEditor.value, gen = projGen, request = splitRequest;
    splitSaving = true;
    try {
      const saved = await cmdq('save_doc_checked', { root: project, rel: doc.path, body, expected_body: doc.body });
      if (gen !== projGen || request !== splitRequest || splitDoc !== doc) return false;
      if (saved.err != null) {
        if (saved.err.includes('EXTERNAL_CHANGE')) { splitConflict = true; rememberSplitDraft(); updateSplitState(); }
        else splitState.textContent = tr('save_err');
        return false;
      }
      const check = await cmdq('read_doc', { root: project, rel: doc.path });
      if (gen !== projGen || request !== splitRequest || splitDoc !== doc) return false;
      const disk = check.err == null && check.ok ? String(check.ok.body == null ? '' : check.ok.body).replace(/\r\n/g, '\n') : null;
      if (disk !== body) { splitState.textContent = tr('save_mismatch'); return false; }
      splitDoc = check.ok;
      splitDirty = splitEditor.value !== body;
      if (splitDirty) rememberSplitDraft();
      else localStorage.removeItem(splitDraftKey(doc.path, project));
      splitState.textContent = splitDirty
        ? tr('split_dirty')
        : tr('split_saved', { t: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
      return !splitDirty;
    } finally { splitSaving = false; }
  }
  async function toggleSplit(force, preferPath) {
    const open = force === undefined ? !splitOpen : !!force;
    if (open === splitOpen) { if (open && preferPath && preferPath !== splitPath) await openSplitChapter(preferPath, true); return; }
    if (open && !root) { showSetup(false); return; }
    if (!open && splitRoot === root && (splitSaving || (splitDirty && !(await saveSplit())))) return;
    splitOpen = open;
    splitCol.classList.toggle('hidden', !open);
    $('btnSplit').setAttribute('aria-pressed', String(open));
    if (!open) { splitRequest++; splitListRequest++; splitDoc = null; splitPath = null; splitRoot = null; splitConflict = false; splitDirty = false; splitEditor.value = ''; updateSplitState(); return; }
    splitRoot = root;
    splitEditor.disabled = true;
    await fillSplitChapters(preferPath || null);
    if (splitOpen) splitEditor.focus();
  }
  $('btnSplit').onclick = () => toggleSplit();
  $('splitClose').onclick = () => toggleSplit(false);
  $('splitSave').onclick = () => saveSplit();
  $('splitSaveCopy').onclick = async () => {
    if (!splitDoc || splitSaving) return;
    const doc = splitDoc, project = root, body = splitEditor.value, gen = projGen, request = splitRequest;
    splitSaving = true;
    try {
      const result = await cmdq('save_doc_copy',{root:project,title:doc.title + ' (' + tr('split_copy') + ')',body});
      if (result.err != null) { if (request === splitRequest && gen === projGen) splitState.textContent = tr('save_err'); return; }
      // Preserve edits made while the copy was being created.
      if (request !== splitRequest || gen !== projGen || splitDoc !== doc) return;
      if (splitEditor.value !== body) { rememberSplitDraft(); return; }
      localStorage.removeItem(splitDraftKey(doc.path,project));
      splitDoc = result.ok; splitPath = result.ok.path; splitDirty = false; splitConflict = false;
      $('btnReloadDocs').click();
      await fillSplitChapters(splitPath);
    } finally { splitSaving = false; }
  };
  splitSelect.addEventListener('change', () => openSplitChapter(splitSelect.value, false));
  splitEditor.addEventListener('input', () => { splitRevision++; if (!splitDoc) return; splitDirty = true; rememberSplitDraft(); });

  /* ================= ЗБЕРЕЖЕНЕ РОБОЧЕ МІСЦЕ =================
     Вкладки + активна глава + split-стан — в localStorage per-проєкт
     (той самий патерн ключів, що skri.draft:/skri.lastdoc:). */
  function workspaceKey() { return 'skri.workspace:' + root; }
  function readSavedWorkspace() {
    try { return JSON.parse(localStorage.getItem(workspaceKey()) || 'null'); } catch { return null; }
  }
  function saveWorkspaceNow(quiet = false) {
    if (!root) return false;
    const state = {
      tabs: window.chaptersApi ? window.chaptersApi.listTabs() : (currentDoc ? [currentDoc.path] : []),
      active: currentDoc ? currentDoc.path : null,
      split: splitOpen && splitPath ? { open: true, path: splitPath } : { open: false },
    };
    try { localStorage.setItem(workspaceKey(), JSON.stringify(state)); } catch { /* сховище недоступне */ }
    if (!quiet) $('saveState').textContent = tr('ws_saved');
    return true;
  }
  async function applySavedWorkspace(state) {
    if (!state) return false;
    if (window.chaptersApi && Array.isArray(state.tabs)) window.chaptersApi.setTabs(state.tabs);
    if (state.active) { try { await openDoc(state.active); } catch { /* видалену главу пропускаємо */ } }
    if (state.split && state.split.open && state.split.path) await toggleSplit(true, state.split.path);
    return true;
  }
  // пропозиція при відкритті проєкту — не примусово (викликає openProject)
  async function offerRestore() {
    if (!root) return false;
    const state = readSavedWorkspace();
    if (!state) return false;
    const hasSomething = state.active || (state.split && state.split.open) || (Array.isArray(state.tabs) && state.tabs.length);
    if (!hasSomething) return false;
    if (!confirm(tr('ws_prompt'))) return false;
    return await applySavedWorkspace(state);
  }
  async function restoreWorkspaceNow() {
    const state = readSavedWorkspace();
    if (!state) { $('saveState').textContent = tr('ws_none'); return false; }
    return await applySavedWorkspace(state);
  }
  async function remapPaths(renames) {
    const remap = path => renames.get(path) || path;
    const drafts = [];
    for (const [from,to] of renames) {
      const value = localStorage.getItem(splitDraftKey(from));
      if (value != null) drafts.push([splitDraftKey(to),value]);
      localStorage.removeItem(splitDraftKey(from));
    }
    for (const [key,value] of drafts) localStorage.setItem(key,value);
    const state = readSavedWorkspace();
    if (state) {
      if (Array.isArray(state.tabs)) state.tabs = state.tabs.map(remap);
      if (state.active) state.active = remap(state.active);
      if (state.split?.path) state.split.path = remap(state.split.path);
      localStorage.setItem(workspaceKey(), JSON.stringify(state));
    }
    if (splitOpen) {
      splitRequest++;
      splitPath = remap(splitPath);
      if (splitDoc) splitDoc.path = splitPath;
      await fillSplitChapters(splitPath);
    }
  }
  window.workspaceApi = { saveNow: saveWorkspaceNow, offerRestore, restore: restoreWorkspaceNow,
    beforePathChange: async () => !splitSaving && (!splitDirty || await saveSplit()), remapPaths };

  function translate() {
    document.querySelectorAll('[data-workspace-text]').forEach(el => {el.textContent = tr(el.dataset.workspaceText);});
    document.querySelectorAll('[data-workspace-label]').forEach(el => {el.setAttribute('aria-label', tr(el.dataset.workspaceLabel)); el.title = tr(el.dataset.workspaceLabel);});
    $('focusMode').textContent = tr(document.body.classList.contains('focus-mode') ? 'exit_focus' : 'focus');
    query.placeholder = tr('find_ph');
    replaceInput.placeholder = tr('replace_ph');
    if (!palette.classList.contains('hidden')) openPalette(mode);
    refreshFind();
  }
  $('quickOpen').onclick = () => openPalette('chapters');
  $('commandPalette').onclick = () => openPalette('commands');
  $('focusMode').onclick = () => setFocusMode(!document.body.classList.contains('focus-mode'));
  $('openChapterFind').onclick = openFind;
  $('workspaceClose').onclick = () => closePalette();
  palette.addEventListener('click', event => {if (event.target === palette) closePalette();});
  input.addEventListener('input', filterResults);
  $('chapterFindClose').onclick = closeFind;
  $('chapterFindNext').onclick = () => refreshFind(true, 1);
  $('chapterFindPrevious').onclick = () => refreshFind(true, -1);
  $('chapterFindReplaceOne').onclick = replaceOne;
  $('chapterFindReplaceAll').onclick = replaceAllMatches;
  query.addEventListener('input', () => refreshFind());
  $('chapterFindRegex').addEventListener('change', () => refreshFind());
  $('chapterFindCase').addEventListener('change', () => refreshFind());
  finder.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (event.target === replaceInput) { replaceOne(); return; }
    refreshFind(true, event.shiftKey ? -1 : 1);
  });
  editor.addEventListener('input', () => refreshFind());
  window.addEventListener('writer-language-changed', translate);
  window.addEventListener('writer-document-changed', () => {
    closePalette(false); refreshFind();
    if (splitOpen && splitRoot !== root) toggleSplit(false); // інший проєкт — права панель закривається
  });
  window.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const key = WriterTools.shortcutKey(event), mod = event.ctrlKey || event.metaKey;
    if (!palette.classList.contains('hidden')) {
      if (event.key === 'Escape') {event.preventDefault(); closePalette(); return;}
      if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === input ? $('workspaceClose') : input).focus(); return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (filtered.length) {active = (active + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length; renderResults();} return;
      }
      if (event.key === 'Enter') {event.preventDefault(); if (filtered[active]) runEntry(filtered[active]); return;}
    }
    if (!$('setup').classList.contains('hidden') || !$('wizard').classList.contains('hidden')) return;
    if (mod && !event.altKey && key === 's' && document.activeElement === splitEditor) {event.preventDefault(); saveSplit(); return;}
    else if (mod && !event.altKey && key === 'o') {event.preventDefault(); openPalette('chapters');}
    else if (mod && !event.altKey && key === 'p') {event.preventDefault(); openPalette('commands');}
    else if (mod && !event.altKey && key === 'f') {
      event.preventDefault();
      if (event.shiftKey) {setFocusMode(false); showChapters(); $('bookLookup')?.setAttribute('open', ''); $('searchQuery').focus();} else openFind();
    }
    else if (mod && event.shiftKey && event.key === 'F11') {event.preventDefault(); setFocusMode(!document.body.classList.contains('focus-mode'));}
    else if (event.key === 'Escape' && !finder.classList.contains('hidden')) {event.preventDefault(); closeFind();}
    else if (event.key === 'Escape' && document.body.classList.contains('focus-mode')) {event.preventDefault(); setFocusMode(false);}
  });
  translate();
})();
