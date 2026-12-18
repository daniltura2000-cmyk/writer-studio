/* Scene planning, saved-work metrics, reusable templates and print preview. */
(() => {
  const words = {
    uk: [
      "Майстерня автора",
      "Дошка сцен",
      "Денна статистика",
      "Шаблони",
      "Нова сцена",
      "Назва",
      "Синопсис",
      "Персонаж / POV",
      "Глава",
      "Без прив’язки",
      "Ідея",
      "Чернетка",
      "Редагування",
      "Готово",
      "Зберегти",
      "Скасувати",
      "Видалити",
      "Відкрити главу",
      "Немає сцен. Створи першу картку.",
      "Не вдалося виконати дію. Введений текст залишено.",
      "Об’єкт змінено. Скопіюй свої нотатки перед повторним відкриттям.",
      "Видалити цю сцену? Текст глави залишиться.",
      "Слів додано",
      "Слів видалено",
      "Чиста зміна",
      "Збережень",
      "Ціль на день",
      "За останні 30 днів",
      "Рахуємо зміну обсягу між збереженнями, а не натискання клавіш. Прогрес цілі — додано мінус видалено; шаблони й відкриття книги не враховуються.",
      "Поки немає збережених змін.",
      "Створити нову главу",
      "Назва шаблону",
      "Зберегти як мій шаблон",
      "З поточної глави",
      "Текст шаблону можна змінити перед створенням. {{title}} заміниться назвою нової глави.",
      "Обери книгу спочатку",
      "Друкований PDF",
      "Нова глава",
      "Сцену збережено",
      "Шаблон збережено",
      "Потрібно зберегти відкритий текст перед експортом.",
      "Усі етапи",
      "Пошук за назвою, POV або синопсисом",
      "Сцена",
      "Стаття / нотатка",
      "Діалог",
      "Оновити",
    ],
    ru: [
      "Мастерская автора",
      "Доска сцен",
      "Дневная статистика",
      "Шаблоны",
      "Новая сцена",
      "Название",
      "Синопсис",
      "Персонаж / POV",
      "Глава",
      "Без привязки",
      "Идея",
      "Черновик",
      "Редактирование",
      "Готово",
      "Сохранить",
      "Отмена",
      "Удалить",
      "Открыть главу",
      "Сцен пока нет. Создай первую карточку.",
      "Не удалось выполнить действие. Введённый текст оставлен.",
      "Объект изменён. Скопируй заметки перед повторным открытием.",
      "Удалить сцену? Текст главы останется.",
      "Слов добавлено",
      "Слов удалено",
      "Чистое изменение",
      "Сохранений",
      "Цель на день",
      "За последние 30 дней",
      "Считаем изменение объёма между сохранениями, а не нажатия клавиш. Прогресс цели — добавлено минус удалено; шаблоны и открытие книги не учитываются.",
      "Сохранённых изменений пока нет.",
      "Создать новую главу",
      "Название шаблона",
      "Сохранить как мой шаблон",
      "Из текущей главы",
      "Текст шаблона можно изменить перед созданием. {{title}} заменится названием новой главы.",
      "Сначала выбери книгу",
      "Печатный PDF",
      "Новая глава",
      "Сцена сохранена",
      "Шаблон сохранён",
      "Сохрани открытый текст перед экспортом.",
      "Все этапы",
      "Поиск по названию, POV или синопсису",
      "Сцена",
      "Статья / заметка",
      "Диалог",
      "Обновить",
    ],
    en: [
      "Author workshop",
      "Scene board",
      "Daily activity",
      "Templates",
      "New scene",
      "Title",
      "Synopsis",
      "Character / POV",
      "Chapter",
      "Unlinked",
      "Idea",
      "Draft",
      "Revision",
      "Done",
      "Save",
      "Cancel",
      "Delete",
      "Open chapter",
      "No scenes yet. Create the first card.",
      "Action failed. Your input has been kept.",
      "This item changed. Copy your notes before reopening it.",
      "Delete this scene? Chapter text will remain.",
      "Words added",
      "Words removed",
      "Net change",
      "Saves",
      "Daily target",
      "Last 30 days",
      "Measures length changes between saves, not keystrokes. Goal progress is added minus removed; templates and opening a book do not count.",
      "No saved changes yet.",
      "Create a new chapter",
      "Template name",
      "Save as my template",
      "Use current chapter",
      "Edit the template before creating a chapter. {{title}} becomes the new chapter title.",
      "Choose a book first",
      "Print PDF",
      "New chapter",
      "Scene saved",
      "Template saved",
      "Save the open text before exporting.",
      "All stages",
      "Search title, POV or synopsis",
      "Scene",
      "Article / note",
      "Dialogue",
      "Refresh",
    ],
  };
  const keys = [
    "workshop",
    "board",
    "activity",
    "templates",
    "new_scene",
    "title",
    "synopsis",
    "pov",
    "chapter",
    "unlinked",
    "idea",
    "draft",
    "revision",
    "done",
    "save",
    "cancel",
    "delete",
    "open",
    "empty",
    "error",
    "conflict",
    "delete_q",
    "added",
    "removed",
    "net",
    "saves",
    "daily_goal",
    "last30",
    "metric_hint",
    "no_activity",
    "create_chapter",
    "template_name",
    "save_template",
    "from_current",
    "template_hint",
    "no_book",
    "pdf",
    "new_chapter",
    "scene_saved",
    "template_saved",
    "save_first",
    "all",
    "search",
    "scene_template",
    "article_template",
    "dialogue_template",
    "refresh",
  ];
  const t = (key) => (words[lang] || words.en)[keys.indexOf(key)] || key;
  const section = $("author");
  section.innerHTML = `<div class="author-heading"><h2 data-author="workshop"></h2><span id="authorBook"></span><button id="authorPdf" data-author="pdf"></button><button id="authorRefresh" data-author="refresh"></button></div>
    <div class="author-tabs"><button data-author-view="board" data-author="board"></button><button data-author-view="activity" data-author="activity"></button><button data-author-view="templates" data-author="templates"></button></div><p id="authorNotice" role="status" aria-live="polite"></p>
    <div id="author-board" class="author-view"><div class="author-filter"><button id="newScene" data-author="new_scene"></button><input id="sceneSearch" type="search"><select id="sceneFilter"></select></div>
    <div class="scene-workspace"><form id="sceneForm"><h3 id="sceneFormHeading"></h3><div class="row"><button type="submit" data-author="save"></button><button type="button" id="sceneCancel" data-author="cancel"></button></div><label><span data-author="title"></span><input id="sceneTitle" required maxlength="200"></label><label><span data-author="synopsis"></span><textarea id="sceneSummary" rows="5" maxlength="10000"></textarea></label><label><span data-author="pov"></span><input id="scenePov" maxlength="200"></label><label><span data-author="chapter"></span><select id="sceneChapter"></select></label><label><span data-author="stage"></span><select id="sceneStage"></select></label></form><div id="sceneBoard"></div></div></div>
    <div id="author-activity" class="author-view hidden"><p data-author="metric_hint"></p><label><span data-author="daily_goal"></span><input id="dailyGoal" type="number" min="0" max="1000000" step="1"><button id="saveDailyGoal" data-author="save"></button></label><div id="dailySummary"></div><progress id="dailyProgress" max="100" value="0"></progress><h3 data-author="last30"></h3><div id="activityHistory"></div></div>
    <div id="author-templates" class="author-view hidden"><div class="template-workspace"><div><select id="templateChoice"></select><p data-author="template_hint"></p><label><span data-author="title"></span><input id="templateChapterTitle" maxlength="100" required></label><button id="createFromTemplate" data-author="create_chapter"></button><hr><label><span data-author="template_name"></span><input id="templateName" maxlength="200"></label><button id="saveAuthorTemplate" data-author="save_template"></button><button id="templateFromCurrent" data-author="from_current"></button></div><textarea id="templateBody" rows="20"></textarea></div></div>`;
  const stages = ["idea", "draft", "revision", "done"];
  // 'stage' has no separate heading in the compact dictionary.
  const extra = {
    uk: {
      scene_details: "Місце, лінія, теги й дата",
      location: "Місце",
      storyline: "Сюжетна лінія",
      tags: "Теги через кому",
      story_date: "Дата події",
      timeline: "Хронологія",
      board_mode: "За етапами",
      all_pov: "Усі POV",
      all_locations: "Усі місця",
      all_lines: "Усі лінії",
      no_date: "Без дати",
      chapter_lengths: "Обсяг глав",
      lengths_hint:
        "Порівнюємо збережений текст. Натисни главу, щоб відкрити її. Незбережені зміни з’являться після збереження й оновлення.",
      total_words: "Усього слів",
      no_matches: "Нічого не знайдено. Зміни фільтри.",
      reset_filters: "Скинути фільтри",
    },
    ru: {
      scene_details: "Место, линия, теги и дата",
      location: "Место",
      storyline: "Сюжетная линия",
      tags: "Теги через запятую",
      story_date: "Дата события",
      timeline: "Хронология",
      board_mode: "По этапам",
      all_pov: "Все POV",
      all_locations: "Все места",
      all_lines: "Все линии",
      no_date: "Без даты",
      chapter_lengths: "Объём глав",
      lengths_hint:
        "Сравниваем сохранённый текст. Нажми главу, чтобы открыть её. Несохранённые изменения появятся после сохранения и обновления.",
      total_words: "Всего слов",
      no_matches: "Ничего не найдено. Измени фильтры.",
      reset_filters: "Сбросить фильтры",
    },
    en: {
      scene_details: "Location, storyline, tags and date",
      location: "Location",
      storyline: "Storyline",
      tags: "Comma-separated tags",
      story_date: "Event date",
      timeline: "Timeline",
      board_mode: "By stage",
      all_pov: "All POVs",
      all_locations: "All locations",
      all_lines: "All storylines",
      no_date: "Undated",
      chapter_lengths: "Chapter lengths",
      lengths_hint:
        "Compares saved text. Click a chapter to open it. Unsaved changes appear after saving and refreshing.",
      total_words: "Total words",
      no_matches: "No matches. Adjust the filters.",
      reset_filters: "Reset filters",
    },
  };
  const tr = (key) =>
    (extra[lang] || extra.en)[key] ||
    (key === "stage"
      ? { uk: "Етап роботи", ru: "Этап работы", en: "Writing stage" }[lang] ||
        "Writing stage"
      : t(key));
  // Keep author metadata separate from the manuscript's plain text.
  $("scenePov").parentElement?.insertAdjacentHTML(
    "afterend",
    `<details id="sceneDetails"><summary data-author="scene_details"></summary><label><span data-author="location"></span><input id="sceneLocation" maxlength="200"></label><label><span data-author="storyline"></span><input id="sceneStoryline" maxlength="200"></label><label><span data-author="tags"></span><input id="sceneTags" maxlength="500"></label><label><span data-author="story_date"></span><input id="sceneDate" type="date" min="0001-01-01" max="9999-12-31"></label></details>`,
  );
  section
    .querySelector(".author-filter")
    ?.insertAdjacentHTML(
      "beforeend",
      `<select id="scenePovFilter"></select><select id="sceneLocationFilter"></select><select id="sceneLineFilter"></select><select id="sceneViewMode"></select><button id="resetSceneFilters" data-author="reset_filters"></button>`,
    );
  section
    .querySelector(".author-tabs")
    ?.insertAdjacentHTML(
      "beforeend",
      `<button data-author-view="lengths" data-author="chapter_lengths"></button>`,
    );
  section.insertAdjacentHTML(
    "beforeend",
    `<div id="author-lengths" class="author-view hidden"><p data-author="lengths_hint"></p><p id="chapterLengthSummary"></p><div id="chapterLengths"></div></div>`,
  );
  let book = null,
    gen = 0,
    request = 0,
    scenes = [],
    docs = [],
    expected = null,
    sceneDirty = false,
    templates = [],
    view = "board",
    templateDirty = false,
    sceneSession = 0,
    sceneSaving = false,
    templateSelection = "-1",
    ready = false;
  const sceneDrafts = new Map(),
    templateDrafts = new Map();
  const valid = () => ready && book === root && gen === projGen;
  const notice = (key) => {
    $("authorNotice").textContent = tr(key);
  };
  const draftKey = () => "skri.scene-form:" + book;
  function sceneValue() {
    return {
      id: expected?.id || 0,
      title: $("sceneTitle").value,
      summary: $("sceneSummary").value,
      pov: $("scenePov").value,
      chapter: $("sceneChapter").value,
      stage: $("sceneStage").value,
      position: expected?.position || 0,
      location: $("sceneLocation").value,
      storyline: $("sceneStoryline").value,
      tags: $("sceneTags").value,
      story_date: $("sceneDate").value,
    };
  }
  function rememberScene() {
    if (!book) return;
    sceneDirty = true;
    const draft = { scene: sceneValue(), expected };
    sceneDrafts.set(book, draft);
    try {
      localStorage.setItem(draftKey(), JSON.stringify(draft));
    } catch {}
  }
  function fillScene(scene = null, base = scene, open = !!scene) {
    $("sceneForm").classList.toggle("hidden", !open);
    section.classList.toggle("scene-editing", open);
    sceneSession++;
    expected = base;
    sceneDirty = false;
    $("sceneTitle").value = scene?.title || "";
    $("sceneSummary").value = scene?.summary || "";
    $("scenePov").value = scene?.pov || "";
    $("sceneLocation").value = scene?.location || "";
    $("sceneStoryline").value = scene?.storyline || "";
    $("sceneTags").value = scene?.tags || "";
    $("sceneDate").value = scene?.story_date || "";
    $("sceneChapter").value = scene?.chapter || "";
    $("sceneStage").value = scene?.stage || "idea";
    $("sceneFormHeading").textContent = scene?.title || tr("new_scene");
  }
  function rememberTemplate() {
    templateDirty = true;
    persistTemplate();
  }
  function persistTemplate() {
    if (book) {
      const draft = {
        selection: templateSelection,
        dirty: templateDirty,
        body: $("templateBody").value,
        title: $("templateChapterTitle").value,
        name: $("templateName").value,
      };
      templateDrafts.set(book, draft);
      try {
        localStorage.setItem(
          "skri.template-form:" + book,
          JSON.stringify(draft),
        );
      } catch {}
    }
  }
  function options(select, values, value) {
    select.replaceChildren();
    for (const [key, label] of values) {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = label;
      select.append(option);
    }
    select.value = value;
  }
  function renderBoard() {
    const project = book,
      generation = gen;
    const board = $("sceneBoard");
    board.replaceChildren();
    const needle = $("sceneSearch").value.trim().toLocaleLowerCase(),
      filter = $("sceneFilter").value;
    const filtered = scenes.filter(
      (s) =>
        (!filter || s.stage === filter) &&
        [
          s.title,
          s.summary,
          s.pov,
          s.location,
          s.storyline,
          s.tags,
          s.story_date,
          docs.find((d) => d.path === s.chapter)?.title,
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(needle) &&
        [
          ["scenePovFilter", "pov"],
          ["sceneLocationFilter", "location"],
          ["sceneLineFilter", "storyline"],
        ].every(
          ([id, key]) => !$(id).value || (s[key] || "").trim() === $(id).value,
        ),
    );
    const timeline = $("sceneViewMode").value === "timeline";
    const ordered = timeline
      ? [...filtered].sort(
          (a, b) =>
            (a.story_date || "9999-99-99").localeCompare(
              b.story_date || "9999-99-99",
            ) ||
            a.position - b.position ||
            a.id - b.id,
        )
      : filtered;
    const groups = timeline
      ? [...new Set(ordered.map((s) => s.story_date || ""))]
      : stages.filter((s) => !filter || s === filter);
    board.classList.toggle("scene-timeline", timeline);
    for (const stage of groups) {
      const column = document.createElement("section");
      column.className = "scene-column";
      const heading = document.createElement("h3");
      heading.textContent = timeline ? stage || tr("no_date") : tr(stage);
      column.append(heading);
      for (const scene of ordered.filter((s) =>
        timeline ? (s.story_date || "") === stage : s.stage === stage,
      )) {
        const card = document.createElement("article");
        card.className = "scene-card";
        const title = document.createElement("h4");
        title.textContent = scene.title;
        const summary = document.createElement("p");
        summary.textContent = scene.summary;
        const detail = document.createElement("small");
        detail.textContent = [
          scene.pov,
          scene.location,
          scene.storyline,
          scene.tags,
          scene.story_date,
          timeline ? tr(scene.stage) : "",
          docs.find((d) => d.path === scene.chapter)?.title || scene.chapter,
        ]
          .filter(Boolean)
          .join(" · ");
        card.append(title, summary, detail);
        const actions = document.createElement("div");
        actions.className = "row";
        const action = (label, run) => {
          const b = document.createElement("button");
          b.textContent = label;
          b.onclick = () => {
            if (project === root && generation === projGen && valid())
              return run();
          };
          actions.append(b);
        };
        action("✎", () => {
          if (sceneDirty && !confirm(tr("cancel") + "?")) return;
          fillScene(scene);
          $("sceneTitle").focus();
        });
        if (!timeline)
          action("↑", () =>
            mutate("author_move_scene", { id: scene.id, direction: -1 }),
          );
        if (!timeline)
          action("↓", () =>
            mutate("author_move_scene", { id: scene.id, direction: 1 }),
          );
        if (scene.chapter)
          action(tr("open"), async () => {
            const before = projGen;
            if (await openDoc(scene.chapter)) {
              if (before === projGen)
                document.querySelector('nav [data-tab="studio"]').click();
            }
          });
        action(tr("delete"), () => {
          if (confirm(tr("delete_q")))
            mutate("author_delete_scene", { expected: scene });
        });
        card.append(actions);
        column.append(card);
      }
      board.append(column);
    }
    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "scene-empty";
      empty.textContent = tr(scenes.length ? "no_matches" : "empty");
      board.replaceChildren(empty);
    }
  }
  function renderSceneFilters() {
    for (const [id, key, label] of [
      ["scenePovFilter", "pov", "all_pov"],
      ["sceneLocationFilter", "location", "all_locations"],
      ["sceneLineFilter", "storyline", "all_lines"],
    ]) {
      const select = $(id),
        selected = select.value;
      const values = [
        ...new Set(scenes.map((s) => (s[key] || "").trim()).filter(Boolean)),
      ].sort((a, b) => a.localeCompare(b));
      options(
        select,
        [["", tr(label)], ...values.map((v) => [v, v])],
        values.includes(selected) ? selected : "",
      );
      select.setAttribute("aria-label", tr(label));
    }
    options(
      $("sceneViewMode"),
      [
        ["board", tr("board_mode")],
        ["timeline", tr("timeline")],
      ],
      $("sceneViewMode").value || "board",
    );
    $("sceneViewMode").setAttribute("aria-label", tr("board"));
  }
  function renderLengths() {
    const project = book,
      generation = gen,
      rows = $("chapterLengths");
    rows.replaceChildren();
    const counts = docs.map((d) => Math.max(0, Number(d.word_count) || 0));
    const max = Math.max(1, ...counts);
    $("chapterLengthSummary").textContent =
      `${tr("total_words")}: ${counts.reduce((a, b) => a + b, 0)}`;
    docs.forEach((doc, i) => {
      const button = document.createElement("button"),
        label = document.createElement("span"),
        bar = document.createElement("progress");
      button.className = "chapter-length";
      label.textContent = `${doc.title} · ${counts[i]}`;
      bar.max = max;
      bar.value = counts[i];
      bar.setAttribute("aria-label", label.textContent);
      button.append(label, bar);
      button.onclick = async () => {
        if (!valid() || project !== root || generation !== projGen) return;
        if (await openDoc(doc.path)) {
          if (project === root && generation === projGen)
            document.querySelector('nav [data-tab="studio"]').click();
        }
      };
      rows.append(button);
    });
  }
  async function mutate(name, args) {
    if (!valid()) return;
    const project = book,
      generation = gen;
    const r = await cmdq(name, { root: project, ...args });
    if (project !== root || generation !== projGen) return;
    if (r.err != null) {
      notice(r.err.includes("CONFLICT") ? "conflict" : "error");
      return;
    }
    await refresh();
  }
  function builtins() {
    const labels = words[lang] || words.en;
    const isEn = lang === "en",
      isRu = lang === "ru";
    return [
      {
        id: -1,
        title: tr("scene_template"),
        body: isEn
          ? "# {{title}}\n\n## Goal\n\n## Conflict\n\n## Turning point\n\n***\n\n"
          : isRu
            ? "# {{title}}\n\n## Цель\n\n## Конфликт\n\n## Поворот\n\n***\n\n"
            : "# {{title}}\n\n## Мета\n\n## Конфлікт\n\n## Поворот\n\n***\n\n",
      },
      {
        id: -2,
        title: tr("article_template"),
        body: isEn
          ? "# {{title}}\n\n## Main idea\n\n## Evidence\n\n## Conclusion\n\n"
          : isRu
            ? "# {{title}}\n\n## Главная мысль\n\n## Доказательства\n\n## Вывод\n\n"
            : "# {{title}}\n\n## Головна думка\n\n## Докази\n\n## Висновок\n\n",
      },
      {
        id: -3,
        title: tr("dialogue_template"),
        body: isEn
          ? "# {{title}}\n\nA: \n\nB: \n\n"
          : isRu
            ? "# {{title}}\n\nПерсонаж А: \n\nПерсонаж Б: \n\n"
            : "# {{title}}\n\nПерсонаж А: \n\nПерсонаж Б: \n\n",
      },
    ];
  }
  function renderTemplates() {
    const choice = $("templateChoice");
    templates = [...builtins(), ...templates.filter((t) => t.id > 0)];
    const items = templates.map((t) => [String(t.id), t.title]);
    if (!items.some(([id]) => id === templateSelection)) {
      templateSelection = templateDirty ? "" : "-1";
      if (templateDirty) items.unshift(["", tr("draft")]);
    }
    options(choice, items, templateSelection);
    if (!templateDirty)
      $("templateBody").value =
        templates.find((t) => String(t.id) === choice.value)?.body || "";
  }
  function renderActivity(data) {
    $("dailyGoal").value = data.goal;
    const day = data.days.find((d) => d.day === data.today) || {
        added: 0,
        removed: 0,
        saves: 0,
      },
      net = day.added - day.removed;
    $("dailySummary").textContent =
      `${data.today} · ${tr("added")}: ${day.added} · ${tr("removed")}: ${day.removed} · ${tr("net")}: ${net} · ${tr("saves")}: ${day.saves}`;
    $("dailyProgress").value =
      data.goal > 0 ? Math.min(100, (Math.max(0, net) * 100) / data.goal) : 0;
    $("dailyProgress").hidden = !data.goal;
    const history = $("activityHistory");
    history.replaceChildren();
    if (!data.days.length) history.textContent = tr("no_activity");
    for (const row of data.days) {
      const line = document.createElement("p");
      line.textContent = `${row.day} · +${row.added} / −${row.removed} · ${tr("net")}: ${row.added - row.removed} · ${row.saves} ${tr("saves")}`;
      history.append(line);
    }
  }
  async function refresh() {
    if (!root) {
      notice("no_book");
      return;
    }
    const token = ++request,
      project = root,
      generation = projGen;
    const changed = book !== project || gen !== generation;
    if (changed) {
      ready = false;
      scenes = [];
      docs = [];
      templates = [];
      $("sceneBoard").replaceChildren();
      $("chapterLengths").replaceChildren();
      $("chapterLengthSummary").textContent = "";
      for (const id of [
        "sceneSearch",
        "sceneFilter",
        "scenePovFilter",
        "sceneLocationFilter",
        "sceneLineFilter",
      ])
        $(id).value = "";
      $("activityHistory").replaceChildren();
      $("dailySummary").textContent = "";
      $("dailyProgress").value = 0;
      $("templateChoice").replaceChildren();
      $("sceneChapter").replaceChildren();
      book = project;
      gen = generation;
      sceneDirty = false;
      templateDirty = false;
      expected = null;
      fillScene();
      $("templateBody").value = "";
      $("templateName").value = "";
      $("templateChapterTitle").value = "";
      templateSelection = "-1";
      $("authorBook").textContent = "";
      $("authorNotice").textContent = "";
    }
    const results = await Promise.all(
      ["author_scenes", "list_docs", "author_templates", "author_activity"].map(
        (name) => cmdq(name, { root: project }),
      ),
    );
    if (token !== request || project !== root || generation !== projGen) return;
    if (results.some((r) => r.err != null)) {
      notice("error");
      return;
    }
    [scenes, docs, templates] = results.slice(0, 3).map((r) => r.ok);
    const restoreDrafts = !ready;
    ready = true;
    const selected = $("sceneChapter").value;
    options(
      $("sceneChapter"),
      [["", tr("unlinked")], ...docs.map((d) => [d.path, d.title])],
      selected,
    );
    if (restoreDrafts) {
      let draft = sceneDrafts.get(book);
      try {
        draft = draft || JSON.parse(localStorage.getItem(draftKey()) || "null");
      } catch {}
      if (
        draft?.scene &&
        ["title", "summary", "pov", "stage", "chapter"].every(
          (key) => typeof draft.scene[key] === "string",
        ) &&
        stages.includes(draft.scene.stage)
      ) {
        fillScene(draft.scene, draft.expected);
        sceneDirty = true;
      }
      let td = templateDrafts.get(book);
      try {
        td =
          td ||
          JSON.parse(
            localStorage.getItem("skri.template-form:" + book) || "null",
          );
      } catch {}
      if (
        td &&
        typeof td.body === "string" &&
        typeof td.title === "string" &&
        typeof td.name === "string"
      ) {
        $("templateBody").value = td.body;
        $("templateChapterTitle").value = td.title;
        $("templateName").value = td.name;
        const available = [...builtins(), ...templates];
        templateSelection = typeof td.selection === "string"
          ? td.selection
          : String(available.find((t) => t.body === td.body)?.id ?? "");
        templateDirty = td.dirty !== false ||
          !available.some((t) => String(t.id) === templateSelection);
      }
    }
    $("authorBook").textContent =
      $("bookName")?.textContent || project.split(/[\\/]/).pop();
    renderSceneFilters();
    renderBoard();
    renderLengths();
    renderTemplates();
    renderActivity(results[3].ok);
  }
  function translate() {
    section
      .querySelectorAll("[data-author]")
      .forEach((el) => (el.textContent = tr(el.dataset.author)));
    $("authorNav").textContent = tr("workshop");
    $("exportPdf").textContent = tr("pdf");
    const stage = $("sceneStage").value || "idea",
      filter = $("sceneFilter").value || "";
    options(
      $("sceneStage"),
      stages.map((s) => [s, tr(s)]),
      stage,
    );
    options(
      $("sceneFilter"),
      [["", tr("all")], ...stages.map((s) => [s, tr(s)])],
      filter,
    );
    $("sceneSearch").placeholder = tr("search");
    $("sceneSearch").setAttribute("aria-label", tr("search"));
    $("templateChoice").setAttribute("aria-label", tr("templates"));
    $("templateBody").setAttribute("aria-label", tr("templates"));
    renderSceneFilters();
    if (book) {
      renderBoard();
      renderLengths();
      renderTemplates();
    }
  }
  const original = $("authorNav").onclick;
  $("authorNav").onclick = () => {
    original();
    refresh();
  };
  $("authorRefresh").onclick = refresh;
  section.querySelectorAll("[data-author-view]").forEach(
    (button) =>
      (button.onclick = () => {
        view = button.dataset.authorView;
        section
          .querySelectorAll(".author-view")
          .forEach((el) =>
            el.classList.toggle("hidden", el.id !== "author-" + view),
          );
        refresh();
      }),
  );
  $("sceneSearch").oninput = renderBoard;
  $("sceneFilter").onchange = renderBoard;
  for (const id of [
    "scenePovFilter",
    "sceneLocationFilter",
    "sceneLineFilter",
    "sceneViewMode",
  ])
    $(id).onchange = renderBoard;
  $("resetSceneFilters").onclick = () => {
    for (const id of [
      "sceneSearch",
      "sceneFilter",
      "scenePovFilter",
      "sceneLocationFilter",
      "sceneLineFilter",
    ])
      $(id).value = "";
    renderBoard();
  };
  for (const id of [
    "sceneTitle",
    "sceneSummary",
    "scenePov",
    "sceneLocation",
    "sceneStoryline",
    "sceneTags",
    "sceneDate",
  ])
    $(id).addEventListener("input", rememberScene);
  for (const id of ["sceneChapter", "sceneStage"])
    $(id).addEventListener("change", rememberScene);
  const clearScene = (open = false) => {
    if (sceneDirty && !confirm(tr("cancel") + "?")) return;
    fillScene(null, null, open);
    if (open) {
      if (
        valid() &&
        currentDoc &&
        (!currentDoc.project_root || sameRoot(currentDoc.project_root, book)) &&
        docs.some((doc) => doc.path === currentDoc.path)
      ) {
        $("sceneChapter").value = currentDoc.path;
      }
      $("sceneTitle").focus();
    }
    sceneDrafts.delete(book);
    try {
      localStorage.removeItem(draftKey());
    } catch {}
  };
  $("newScene").onclick = () => clearScene(true);
  $("sceneCancel").onclick = () => clearScene(false);
  $("sceneForm").onsubmit = async (e) => {
    e.preventDefault();
    if (!valid() || sceneSaving) return;
    sceneSaving = true;
    const project = book,
      generation = gen,
      session = sceneSession,
      scene = sceneValue(),
      base = expected;
    const button = e.submitter;
    if (button) button.disabled = true;
    try {
      const r = await cmdq("author_save_scene", {
        root: project,
        scene,
        expected: base,
      });
      if (project !== root || generation !== projGen) return;
      if (r.err != null) {
        notice(r.err.includes("CONFLICT") ? "conflict" : "error");
        return;
      }
      if (session !== sceneSession) {
        await refresh();
        return;
      }
      if (JSON.stringify(sceneValue()) === JSON.stringify(scene)) {
        fillScene(r.ok, r.ok, false);
        sceneDrafts.delete(book);
        try {
          localStorage.removeItem(draftKey());
        } catch {}
      } else {
        expected = r.ok;
        rememberScene();
      }
      notice("scene_saved");
      await refresh();
    } finally {
      sceneSaving = false;
      if (button) button.disabled = false;
    }
  };
  $("saveDailyGoal").onclick = async () => {
    const goal = Number($("dailyGoal").value);
    if (
      !valid() ||
      !$("dailyGoal").value.trim() ||
      !Number.isInteger(goal) ||
      goal < 0 ||
      goal > 1000000
    )
      return;
    const project = book,
      generation = gen;
    const r = await cmdq("author_activity", { root: project, goal });
    if (project !== root || generation !== projGen) return;
    if (r.err != null) notice("error");
    else renderActivity(r.ok);
  };
  $("templateChoice").onchange = () => {
    if (templateDirty && !confirm(tr("cancel") + "?")) {
      $("templateChoice").value = templateSelection;
      return;
    }
    templateSelection = $("templateChoice").value;
    templateDirty = false;
    renderTemplates();
    persistTemplate();
  };
  for (const id of ["templateBody", "templateChapterTitle", "templateName"])
    $(id).addEventListener("input", rememberTemplate);
  $("templateFromCurrent").onclick = () => {
    if (currentDoc) {
      templateSelection = "";
      $("templateBody").value = editor.value;
      $("templateName").value = currentDoc.title;
      rememberTemplate();
      renderTemplates();
    }
  };
  $("saveAuthorTemplate").onclick = async () => {
    if (!valid() || !$("templateName").value.trim()) return;
    const project = book,
      generation = gen;
    const title = $("templateName").value,
      body = $("templateBody").value,
      selection = templateSelection;
    const r = await cmdq("author_save_template", { root: project, title, body });
    if (project !== root || generation !== projGen) return;
    if (r.err != null) notice("error");
    else {
      notice("template_saved");
      await refresh();
      if (project !== root || generation !== projGen || !valid()) return;
      if (selection !== templateSelection || title !== $("templateName").value ||
          body !== $("templateBody").value || !templates.some((t) => t.id === r.ok)) return;
      templateSelection = String(r.ok);
      templateDirty = false;
      renderTemplates();
      persistTemplate();
    }
  };
  $("createFromTemplate").onclick = async () => {
    if (!valid()) return;
    const project = book,
      generation = gen,
      title = $("templateChapterTitle").value.trim() || tr("new_chapter"),
      body = $("templateBody").value.replaceAll("{{title}}", () => title);
    const button = $("createFromTemplate");
    if (button.disabled) return;
    button.disabled = true;
    try {
      if (!(await leaveDraft()) || project !== root || generation !== projGen) return;
      const r = await cmdq("author_create_from_template", {
        root: project,
        title,
        body,
      });
      if (project !== root || generation !== projGen) return;
      if (r.err != null) {
        notice("error");
        return;
      }
      await loadDocs();
      if (project !== root || generation !== projGen || dirty) return;
      if (await openDoc(r.ok)) {
        document.querySelector('nav [data-tab="studio"]').click();
        editor.focus();
        // Start inside the first empty section, keeping custom prose untouched.
        const first = /^##[ \t]+[^\n]+\n(?=\n)/m.exec(editor.value);
        if (first && editor.value === body.replace(/\r\n/g, "\n")) {
          const caret = first.index + first[0].length;
          editor.setSelectionRange(caret, caret);
          editor.scrollTop = 0;
        }
      }
    } finally {
      button.disabled = false;
    }
  };
  $("exportPdf").onclick = async () => {
    if (!root) return;
    const project = root,
      generation = projGen;
    if (
      (dirty && !(await saveDoc())) ||
      (window.workspaceApi?.beforePathChange &&
        !(await window.workspaceApi.beforePathChange()))
    ) {
      alert(tr("save_first"));
      return;
    }
    if (project !== root || generation !== projGen) return;
    if (dirty) { alert(tr("save_first")); return; }
    const r = await cmdq("open_print_preview", { root: project, language: lang });
    if (r.err != null) alert(tr("error") + "\n" + r.err);
  };
  $("authorPdf").onclick = () => $("exportPdf").click();
  window.authorTools = {
    saveIfFocused: (el) => {
      if (
        ![
          "sceneTitle",
          "sceneSummary",
          "scenePov",
          "sceneChapter",
          "sceneStage",
          "sceneLocation",
          "sceneStoryline",
          "sceneTags",
          "sceneDate",
        ].some((id) => $(id) === el)
      )
        return false;
      $("sceneForm").requestSubmit();
      return true;
    },
    commands: () =>
      root
        ? [
            {
              title: tr("workshop"),
              detail: "",
              run: () => $("authorNav").click(),
            },
            { title: tr("pdf"), detail: "", run: () => $("exportPdf").click() },
          ]
        : [],
  };
  window.addEventListener("writer-language-changed", translate);
  window.addEventListener("writer-document-changed", () => {
    if (book !== root || gen !== projGen) {
      request++;
      if (section.classList.contains("active")) refresh();
    }
  });
  translate();
})();
