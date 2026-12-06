/* Keyboard workspace. Uses the same protected open/save path as the sidebar. */
(() => {
  const text = {
    ru: {quick_open:'Перейти к главе', commands:'Команды', focus:'Режим фокуса', exit_focus:'Выйти из фокуса', find:'Найти в главе', query:'Название или несколько букв…', command_query:'Что сделать?', empty:'Ничего не найдено', loading:'Загрузка глав…', keys:'↑ ↓ выбрать · Enter открыть · Esc закрыть', close:'Закрыть', match_case:'Учитывать регистр', previous:'Предыдущее совпадение', next:'Следующее совпадение', find_count:'{current} из {total}', no_chapter:'Сначала открой главу', new_chapter:'Создать главу', book_search:'Поиск по книге', library:'Мои книги', save:'Сохранить главу', check:'Проверить книгу', theme:'Сменить тему', export_txt:'Экспорт книги в TXT', export_epub:'Экспорт книги в EPUB', history:'История версий', load_error:'Не удалось загрузить главы. Попробуй ещё раз.'},
    uk: {quick_open:'Перейти до глави', commands:'Команди', focus:'Режим фокусу', exit_focus:'Вийти з фокусу', find:'Знайти у главі', query:'Назва або кілька літер…', command_query:'Що зробити?', empty:'Нічого не знайдено', loading:'Завантаження глав…', keys:'↑ ↓ вибрати · Enter відкрити · Esc закрити', close:'Закрити', match_case:'Враховувати регістр', previous:'Попередній збіг', next:'Наступний збіг', find_count:'{current} з {total}', no_chapter:'Спочатку відкрий главу', new_chapter:'Створити главу', book_search:'Пошук у книзі', library:'Мої книги', save:'Зберегти главу', check:'Перевірити книгу', theme:'Змінити тему', export_txt:'Експорт книги у TXT', export_epub:'Експорт книги у EPUB', history:'Історія версій', load_error:'Не вдалося завантажити глави. Спробуй ще раз.'},
    en: {quick_open:'Go to chapter', commands:'Commands', focus:'Focus mode', exit_focus:'Leave focus mode', find:'Find in chapter', query:'Title or a few letters…', command_query:'What would you like to do?', empty:'No results', loading:'Loading chapters…', keys:'↑ ↓ select · Enter open · Esc close', close:'Close', match_case:'Match case', previous:'Previous match', next:'Next match', find_count:'{current} of {total}', no_chapter:'Open a chapter first', new_chapter:'Create chapter', book_search:'Search book', library:'My books', save:'Save chapter', check:'Check book', theme:'Toggle theme', export_txt:'Export book to TXT', export_epub:'Export book to EPUB', history:'Version history', load_error:'Could not load chapters. Please try again.'},
  };
  const tr = (key, params = {}) => {
    let result = (text[lang] || text.en)[key] || key;
    for (const [name, value] of Object.entries(params)) result = result.replaceAll(`{${name}}`, String(value));
    return result;
  };
  let mode = 'chapters', entries = [], filtered = [], active = 0, paletteRequest = 0, previousFocus;
  let matches = [], matchIndex = -1;
  const palette = $('workspacePalette'), input = $('workspaceQuery'), list = $('workspaceResults');
  const finder = $('chapterFind'), query = $('chapterFindQuery');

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
      ['book_search', 'Ctrl+Shift+F', () => {showChapters(); $('searchQuery').focus();}, !!root],
      ['new_chapter', '', () => {showChapters(); $('newDocTitle').focus();}, !!root],
      ['save', 'Ctrl+S', () => saveDoc(), !!currentDoc],
      ['check', '', () => $('btnCheck').click(), !!root],
      ['focus', 'Ctrl+Shift+F11', () => setFocusMode(!document.body.classList.contains('focus-mode')), !!currentDoc],
      ['library', '', () => {setFocusMode(false); showSetup(false);}, true],
      ['theme', '', () => $('themeBtn').click(), true],
      ['export_txt', '', () => $('exportTxt').click(), !!root],
      ['export_epub', '', () => $('exportEpub').click(), !!root],
      ['history', '', () => { showStudio(); if ($('historyPanel').classList.contains('hidden')) $('btnHistory').click(); }, !!currentDoc],
    ].filter(([, , , enabled]) => enabled).map(([key, detail, run]) => ({title:tr(key), detail, run}));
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

  function refreshFind(select = false, direction = 0) {
    if (finder.classList.contains('hidden')) return;
    matches = currentDoc ? WriterTools.findMatches(editor.value, query.value, $('chapterFindCase').checked) : [];
    if (!matches.length) matchIndex = -1;
    else if (direction) matchIndex = (matchIndex + direction + matches.length) % matches.length;
    else matchIndex = Math.max(0, matches.findIndex(match => match.start >= editor.selectionStart));
    $('chapterFindCount').textContent = tr('find_count', {current:matchIndex + 1, total:matches.length});
    $('chapterFindPrevious').disabled = $('chapterFindNext').disabled = !matches.length;
    if (select && matchIndex >= 0) {
      const match = matches[matchIndex];
      const focused = document.activeElement;
      editor.focus(); editor.setSelectionRange(match.start, match.end);
      // Reuse the editor's tested byte/line navigation overlay to reveal the line.
      flashLineNumber(editor.value.slice(0, match.start).split('\n').length - 1);
      if (finder.contains(focused)) focused.focus();
    }
  }
  function openFind() {
    if (!currentDoc) return;
    showStudio();
    const selection = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    if (selection && !selection.includes('\n')) query.value = selection;
    finder.classList.remove('hidden'); query.focus(); query.select(); refreshFind();
  }
  function closeFind() {finder.classList.add('hidden'); if (currentDoc) editor.focus();}

  function translate() {
    document.querySelectorAll('[data-workspace-text]').forEach(el => {el.textContent = tr(el.dataset.workspaceText);});
    document.querySelectorAll('[data-workspace-label]').forEach(el => {el.setAttribute('aria-label', tr(el.dataset.workspaceLabel)); el.title = tr(el.dataset.workspaceLabel);});
    $('focusMode').textContent = tr(document.body.classList.contains('focus-mode') ? 'exit_focus' : 'focus');
    query.placeholder = tr('find');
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
  query.addEventListener('input', () => refreshFind());
  $('chapterFindCase').addEventListener('change', () => refreshFind());
  finder.addEventListener('keydown', event => {
    if (event.key === 'Enter') {event.preventDefault(); refreshFind(true, event.shiftKey ? -1 : 1);}
  });
  editor.addEventListener('input', () => refreshFind());
  window.addEventListener('writer-language-changed', translate);
  window.addEventListener('writer-document-changed', () => {closePalette(false); refreshFind();});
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
    if (mod && !event.altKey && key === 'o') {event.preventDefault(); openPalette('chapters');}
    else if (mod && !event.altKey && key === 'p') {event.preventDefault(); openPalette('commands');}
    else if (mod && !event.altKey && key === 'f') {
      event.preventDefault();
      if (event.shiftKey) {setFocusMode(false); showChapters(); $('searchQuery').focus();} else openFind();
    }
    else if (mod && event.shiftKey && event.key === 'F11') {event.preventDefault(); setFocusMode(!document.body.classList.contains('focus-mode'));}
    else if (event.key === 'Escape' && !finder.classList.contains('hidden')) {event.preventDefault(); closeFind();}
    else if (event.key === 'Escape' && document.body.classList.contains('focus-mode')) {event.preventDefault(); setFocusMode(false);}
  });
  translate();
})();
