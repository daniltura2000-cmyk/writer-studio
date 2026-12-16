/* A calmer shell. Move existing controls, preserving their protected actions. */
(() => {
  function init() {
    const copy = {
      ru: {
        sidebar: "Боковая панель",
        appearance: "Вид текста",
        font: "Шрифт",
        size: "Размер",
        width: "Ширина строки",
        narrow: "Узкая",
        normal: "Обычная",
        wide: "Широкая",
        chapter: "Глава",
        findBook: "Поиск по книге",
        reset: "Вернуть стандартные",
        write: "Писать",
        plan: "План",
        help: "Помощь",
        models: "Модели",
        settings: "Настройки",
        theme: "Сменить тему",
        rename: "Переименовать главу",
        openExports: "Открыть папку",
        exportsError: "Не удалось открыть папку экспорта.",
        export: "Экспорт",
        tools: "Ещё",
        sprint: "Спринт",
        manuscript: "Материалы книги",
        create: "Создать главу",
        title: "Новая глава…",
        search: "Найти главу…",
        editing: "Редакторские инструменты",
        empty: "Начни с первой строки",
        emptyHint: "Создай главу — остальное можно решить по ходу.",
        library: "Место для твоих историй",
        libraryHint:
          "Продолжи книгу или начни новую. Всё сохраняется на твоём компьютере.",
        newBook: "Новая история",
        bookHint: "Только название — и можно писать.",
        save: "Сохранить",
        shortcuts: "Команды и быстрые действия",
        refresh: "Обновить список глав",
      },
      uk: {
        sidebar: "Бічна панель",
        appearance: "Вигляд тексту",
        font: "Шрифт",
        size: "Розмір",
        width: "Ширина рядка",
        narrow: "Вузька",
        normal: "Звичайна",
        wide: "Широка",
        chapter: "Глава",
        findBook: "Пошук у книзі",
        reset: "Повернути стандартні",
        write: "Писати",
        plan: "План",
        help: "Допомога",
        models: "Моделі",
        settings: "Налаштування",
        theme: "Змінити тему",
        rename: "Перейменувати главу",
        openExports: "Відкрити папку",
        exportsError: "Не вдалося відкрити папку експорту.",
        export: "Експорт",
        tools: "Ще",
        sprint: "Спринт",
        manuscript: "Матеріали книги",
        create: "Створити главу",
        title: "Нова глава…",
        search: "Знайти главу…",
        editing: "Редакторські інструменти",
        empty: "Почни з першого рядка",
        emptyHint: "Створи главу — решту можна вирішити дорогою.",
        library: "Місце для твоїх історій",
        libraryHint:
          "Продовж книгу або почни нову. Усе зберігається на твоєму комп’ютері.",
        newBook: "Нова історія",
        bookHint: "Лише назва — і можна писати.",
        save: "Зберегти",
        shortcuts: "Команди та швидкі дії",
        refresh: "Оновити список глав",
      },
      en: {
        sidebar: "Sidebar",
        appearance: "Text appearance",
        font: "Font",
        size: "Size",
        width: "Line width",
        narrow: "Narrow",
        normal: "Regular",
        wide: "Wide",
        chapter: "Chapter",
        findBook: "Search book",
        reset: "Restore defaults",
        write: "Write",
        plan: "Plan",
        help: "Help",
        models: "Models",
        settings: "Settings",
        theme: "Switch theme",
        rename: "Rename chapter",
        openExports: "Open folder",
        exportsError: "Could not open the exports folder.",
        export: "Export",
        tools: "More",
        sprint: "Sprint",
        manuscript: "Book materials",
        create: "Create chapter",
        title: "New chapter…",
        search: "Find a chapter…",
        editing: "Writing tools",
        empty: "Start with the first line",
        emptyHint: "Create a chapter. You can work out the rest as you go.",
        library: "A place for your stories",
        libraryHint:
          "Continue a book or start a new one. Everything stays on your computer.",
        newBook: "A new story",
        bookHint: "Just a title, and you can start writing.",
        save: "Save",
        shortcuts: "Commands and quick actions",
        refresh: "Refresh chapters",
      },
    };
    const tr = (key) => (copy[lang] || copy.en)[key];
    const paths = {
      feather: "M3 21 16 8M6 18l1-7 8-8a4.25 4.25 0 0 1 6 6l-4 4h-4l2 2-3 3Z",
      panel: "M3 5h18v14H3zM10 5v14",
      books: "M4 4h4v16H4zM10 4v16M13 5l4-1 4 15-4 1z",
      timer: "M9 2h6M12 6v-4M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 10v4l3 1",
      write: "M4 20h4L20 8l-4-4L4 16v4ZM14 6l4 4M4 4h6M4 8h4",
      plan: "M4 4h6v6H4zM14 4h6v10h-6zM4 14h6v6H4zM14 18h6",
      help: "M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 18h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
      models: "M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10",
      search: "M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
      settings: "M4 7h16M4 17h16M8 4v6M16 14v6",
      export: "M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5",
    };
    function icon(key) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("class", "design-icon");
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", paths[key]);
      svg.append(p);
      return svg;
    }
    function label(element, key, symbol) {
      element.replaceChildren();
      element.setAttribute("aria-label", tr(key));
      element.title = tr(key);
      if (symbol) element.append(icon(symbol));
      const span = document.createElement("span");
      span.textContent = tr(key);
      element.append(span);
    }
    const menus = [];
    function menu(id, parent, key, symbol) {
      const details = document.createElement("details");
      details.id = id;
      details.className = "design-menu";
      const summary = document.createElement("summary");
      const content = document.createElement("div");
      content.className = "design-menu-content";
      details.append(summary, content);
      parent.append(details);
      details.addEventListener("toggle", () => {
        if (details.open)
          for (const other of menus) if (other !== details) other.open = false;
      });
      content.addEventListener(
        "click",
        (event) => {
          if (event.target.closest("button") && id !== "typeMenu") {
            details.open = false;
            summary.focus();
          }
        },
        true,
      );
      menus.push(details);
      return { details, summary, content, key, symbol };
    }
    document.querySelector(".brand .logo").replaceChildren(icon("feather"));
    const head = document.querySelector(".head-tools");
    const exportMenu = menu("designExport", head, "export", "export");
    for (const id of ["exportPdf", "exportEpub", "exportTxt", "exportMd"])
      exportMenu.content.append($(id));
    const settings = menu("designSettings", head, "settings", "settings");
    const themeLabel = () => {
      $("themeBtn").textContent = tr("theme");
      $("themeBtn").setAttribute("aria-label", tr("theme"));
    };
    $("themeBtn").addEventListener("click", themeLabel);
    settings.content.append(
      $("langSel").closest("label"),
      $("themeBtn"),
      $("commandPalette"),
      $("btnCheck"),
    );
    const oldExport = document.querySelector(
      "#stab-chapters details:has(#exportResult)",
    );
    const notice = document.createElement("aside");
    notice.id = "designNotice";
    notice.className = "hidden";
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-live", "polite");
    const dismiss = document.createElement("button");
    dismiss.textContent = "×";
    dismiss.setAttribute("aria-label", t("history_close"));
    dismiss.onclick = () => notice.classList.add("hidden");
    const openExports = document.createElement("button");
    openExports.id = "openExportFolder";
    const exportActions = document.createElement("div");
    exportActions.className = "design-notice-actions";
    dismiss.className = "design-notice-close";
    exportActions.append(openExports, dismiss);
    notice.append($("exportResult"), exportActions);
    let exportContext = null;
    openExports.onclick = async () => {
      const context = exportContext;
      if (
        !context ||
        context.project !== root ||
        context.generation !== projGen
      )
        return;
      openExports.disabled = true;
      try {
        const result = await cmdq("open_exports_folder", {
          root: context.project,
        });
        if (
          result.err != null &&
          context.project === root &&
          context.generation === projGen
        )
          alert(tr("exportsError") + "\n" + result.err);
      } finally {
        openExports.disabled = false;
      }
    };
    document.body.append(notice);
    const exportObserver = new MutationObserver(() => {
      const visible = !!$("exportResult").textContent;
      exportContext = visible ? { project: root, generation: projGen } : null;
      notice.classList.toggle("hidden", !visible);
    });
    exportObserver.observe($("exportResult"), {
      childList: true,
      subtree: true,
      characterData: true,
    });
    window.addEventListener("beforeunload", () => exportObserver.disconnect());
    if (oldExport) oldExport.remove();

    const more = menu("designEditorMenu", $("editorHead"), "tools");
    for (const id of [
      "openChapterFind",
      "btnChapterTools",
      "btnSplit",
      "btnHistory",
      "btnToolpanel",
    ])
      if ($(id)) more.content.append($(id));
    const sprint = menu("designSprint", $("editorHead"), "sprint", "timer");
    sprint.content.append(document.querySelector(".writing-sprint"));
    $("editorHead").append($("focusMode"), more.details);
    // The chapter heading follows the same text column as the manuscript.
    const heading = document.createElement("div");
    heading.id = "chapterHeading";
    const number = document.createElement("span");
    number.id = "chapterNumber";
    heading.append(number, $("docMeta"), $("docTitle"));
    $("editorCol").prepend(heading);
    const panel = document.createElement("button");
    panel.id = "toggleSide";
    panel.setAttribute("aria-controls", "side");
    function setPanel(visible) {
      $("studio").classList.toggle("side-closed", !visible);
      panel.setAttribute("aria-expanded", String(visible));
    }
    panel.onclick = () => setPanel($("studio").classList.contains("side-closed"));
    setPanel(true);
    $("editorHead").prepend(panel, $("docTabs"));
    const type = menu("typeMenu", $("editorHead"), "appearance");
    $("editorHead").insertBefore(type.details, $("focusMode"));
    const defaults = { font: "Georgia", size: "20", width: "normal" };
    const choices = {
      font: ["Georgia", "Cambria", "Segoe UI", "Consolas"],
      size: ["16", "18", "20", "22", "24", "26", "28"],
      width: ["narrow", "normal", "wide"],
    };
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem("skri.typography")) || {}; } catch {}
    const controls = {};
    function applyType() {
      const css = $("editorPane").style;
      css.setProperty("--author-font", '"' + controls.font.value + '"');
      css.setProperty("--author-size", controls.size.value + "px");
      css.setProperty("--measure", { narrow: "560px", normal: "680px", wide: "840px" }[controls.width.value]);
      const settings = Object.fromEntries(Object.entries(controls).map(([k, el]) => [k, el.value]));
      try { localStorage.setItem("skri.typography", JSON.stringify(settings)); } catch {}
    }
    for (const [key, options] of Object.entries(choices)) {
      const field = document.createElement("label");
      const control = document.createElement("select");
      controls[key] = control;
      for (const value of options) control.add(new Option(value, value));
      control.value = options.includes(prefs[key]) ? prefs[key] : defaults[key];
      control.onchange = applyType;
      field.append(document.createElement("span"), control);
      type.content.append(field);
    }
    const reset = document.createElement("button");
    reset.onclick = () => {
      for (const [key, value] of Object.entries(defaults)) controls[key].value = value;
      applyType();
    };
    type.content.append(reset);
    applyType();
    function titleAction() {
      heading.hidden = !currentDoc;
      const docs = [...$("docList").querySelectorAll(".doc")];
      const position = docs.findIndex((el) => el.dataset.path === currentDoc?.path);
      number.textContent = position < 0 ? "" : tr("chapter") + " " + String(position + 1).padStart(2, "0");
      $("docTitle").disabled = !currentDoc;
      $("docTitle").title = tr("rename");
      $("docTitle").setAttribute(
        "aria-label",
        tr("rename") + (currentDoc ? ": " + currentDoc.title : ""),
      );
    }
    $("docTitle").onclick = () => {
      if (!currentDoc) return;
      if (document.body.classList.contains("focus-mode"))
        $("focusMode").click();
      document.querySelector('.stab[data-stab="chapters"]').click();
      setPanel(true);
      window.chaptersApi?.renameCurrent?.();
    };
    window.addEventListener("writer-document-changed", titleAction);
    const titleObserver = new MutationObserver(titleAction);
    titleObserver.observe($("docList"), { childList: true });
    titleObserver.observe($("docTitle"), {
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.addEventListener("beforeunload", () => titleObserver.disconnect());
    const miniClock = document.createElement("span");
    miniClock.className = "design-mini-clock";
    function updateClock() {
      miniClock.textContent = $("sprintClock").textContent;
    }
    const clockObserver = new MutationObserver(updateClock);
    clockObserver.observe($("sprintClock"), {
      childList: true,
      subtree: true,
      characterData: true,
    });
    window.addEventListener("beforeunload", () => clockObserver.disconnect());

    const nav = document.querySelector("body > nav");
    const navButtons = ["studio", "author", "start", "models"].map((key) =>
      nav.querySelector(`[data-tab="${key}"]`),
    );
    navButtons.forEach((button) => nav.append(button));
    document.querySelector(".brand").after(nav);
    const book = document.createElement("div");
    book.id = "currentBook";
    book.append(icon("books"), $("bookName"));
    const switcher = document.createElement("div");
    switcher.className = "design-materials";
    const sideLabel = document.createElement("label");
    sideLabel.htmlFor = "designSideSelect";
    const select = document.createElement("select");
    select.id = "designSideSelect";
    switcher.append(sideLabel, select);
    $("side").prepend(book, switcher);
    select.onchange = () =>
      document.querySelector(`.stab[data-stab="${select.value}"]`)?.click();
    const sideButtons = [...document.querySelectorAll(".side-tabs .stab")];
    const chapterRow = $("newDocTitle").parentElement;
    chapterRow.classList.add("design-chapter-create");
    $("newDocTitle").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        $("btnNewDoc").click();
      }
    });
    const bookMore = menu("designBookMenu", switcher, "tools");
    bookMore.content.append($("btnReloadDocs"));
    const emptyCreate = document.createElement("button");
    emptyCreate.className = "primary";
    emptyCreate.id = "designEmptyCreate";
    emptyCreate.onclick = () => $("btnNewDoc").click();
    $("editorEmpty").append(emptyCreate);
    const bookHint = document.createElement("p");
    bookHint.className = "design-book-hint";
    document.querySelector(".new-book-form h3").after(bookHint);

    const lookup = document.createElement("details");
    lookup.id = "bookLookup";
    lookup.className = "tools";
    lookup.append(document.createElement("summary"));
    $("searchForm").before(lookup);
    lookup.append($("searchForm"), $("searchResults"));
    lookup.ontoggle = () => { if (lookup.open) $("searchQuery").focus(); };
    function translate() {
      label(panel, "sidebar", "panel");
      label(type.summary, "appearance");
      type.summary.firstElementChild.textContent = "Aa";
      for (const [key, control] of Object.entries(controls))
        control.parentElement.firstElementChild.textContent = tr(key);
      for (const option of controls.width.options) option.textContent = tr(option.value);
      reset.textContent = tr("reset");
      lookup.firstElementChild.textContent = tr("findBook");
      $("searchQuery").setAttribute("aria-label", tr("findBook"));
      themeLabel();
      titleAction();
      openExports.textContent = tr("openExports");
      dismiss.setAttribute("aria-label", t("history_close"));
      const navKeys = ["write", "plan", "help", "models"];
      navButtons.forEach((button, i) => label(button, navKeys[i], navKeys[i]));
      label($("quickOpen"), "search", "search");
      $("quickOpen").setAttribute("aria-label", `${tr("search")} Ctrl+O`);
      for (const item of [settings, exportMenu, more, sprint, bookMore])
        label(item.summary, item.key, item.symbol);
      sprint.summary.append(miniClock);
      updateClock();
      const selected = select.value || "chapters";
      select.replaceChildren();
      sideButtons.forEach((button) => {
        const option = document.createElement("option");
        option.value = button.dataset.stab;
        option.textContent =
          button.dataset.stab === "alerts" ? t("t_alerts") : button.textContent;
        select.append(option);
      });
      select.value = selected;
      sideLabel.textContent = tr("manuscript");
      $("btnNewDoc").textContent = "+";
      $("btnNewDoc").title = tr("create");
      $("btnNewDoc").setAttribute("aria-label", tr("create"));
      $("newDocTitle").placeholder = tr("title");
      $("newDocTitle").setAttribute("aria-label", tr("title"));
      $("btnToolpanel").textContent = tr("editing");
      $("btnReloadDocs").textContent = tr("refresh");
      $("commandPalette").textContent = tr("shortcuts");
      $("btnSave").textContent = tr("save");
      emptyCreate.textContent = tr("create");
      document.querySelector("#editorEmpty .t1").textContent = tr("empty");
      document.querySelector("#editorEmpty .t2").textContent = tr("emptyHint");
      document.querySelector(".library-heading h2").textContent = tr("library");
      document.querySelector(".library-card > .sub").textContent =
        tr("libraryHint");
      document.querySelector(".new-book-form h3").textContent = tr("newBook");
      bookHint.textContent = tr("bookHint");
    }
    document.addEventListener("click", (event) => {
      for (const details of menus)
        if (details.open && !details.contains(event.target))
          details.open = false;
      const tab = event.target.closest(".stab");
      if (tab) {
        select.value = tab.dataset.stab;
        setPanel(true);
      }
      const authorView = event.target.closest("[data-author-view]");
      if (authorView)
        document
          .querySelectorAll("[data-author-view]")
          .forEach((button) =>
            button.setAttribute("aria-pressed", String(button === authorView)),
          );
    });
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        const open = menus.find((details) => details.open);
        if (open) {
          event.preventDefault();
          event.stopImmediatePropagation();
          open.open = false;
          open.querySelector("summary").focus();
        }
      },
      true,
    );
    document
      .querySelectorAll("[data-author-view]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.authorView === "board"),
        ),
      );
    window.addEventListener("writer-language-changed", translate);
    translate();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
