/* Writer Studio — інструментальна панель (M2.5/M3 UI):
   1) side-by-side переклад глави (draft→mt→human→approved),
   2) каталог моделей (кнопкова карта задач; перша модель рекомендована,
      локальна; хмара ніколи не авто; ручне перевизначення),
   3) bark-таблиця з дубль-детекцією,
   4) vars-матриця (мертві прапорці / сироти),
   5) episode-дашборд (cold open, ≥2 повороти, hook, мют-тест, red flags).
   Самостійний IIFE-модуль (як chapters.js/workspace.js): спирається на
   глобаліни app.js ($, cmd, cmdq, lang, root, currentDoc, editor) і будує
   всю розмітку САМ — у index.html потрібні лише <link> на toolpanel.css
   і <script> на toolpanel.js (скрипт після workspace.js).
   Рядки — у власному словнику TR (uk/ru/en), як у workspace.js.
   Контракт нових Rust-команд (translate ще немає в commands.rs):
     translation_segments(root, rel, target_lang) -> Vec<Segment>
       {id, doc_path, para_idx, source_text, translated_text, status, violations}
     translation_mt(root, rel, source_lang, target_lang) ->
       {translated, violations, errors, segments}   (run_mt + свіжі segments)
     translation_set(root, segment_id, text, status) -> ()
   Решта — наявні: model_catalog, set_model, barks, var_audit, episode_validate. */
(() => {
  const TR = {
    uk: {
      tp_title: "Інструменти", tp_close: "Закрити панель",
      tp_tab_translate: "Переклад", tp_tab_models: "Моделі", tp_tab_barks: "Репліки",
      tp_tab_vars: "Змінні", tp_tab_episode: "Епізод",
      // переклад
      tp_need_doc: "Спершу відкрий главу ліворуч — перекладаємо текст глави.",
      tp_src_lang: "З мови", tp_dst_lang: "На мову",
      tp_mt_generate: "Перекласти порожні сегменти",
      tp_mt_skipped: "Наявних перекладів збережено: {n}",
      tp_mt_running: "Перекладаю…",
      tp_mt_report: "Перекладено сегментів: {n} · порушень глосарію: {v}",
      tp_mt_errors: "Помилок: {n}",
      tp_trans_empty: "Сегментів немає — збережи текст глави (порожні рядки розділяють абзаци).",
      tp_trans_err: "Не вдалося прочитати сегменти перекладу.",
      tp_seg: "Сегмент {n}",
      tp_status_draft: "Чернетка", tp_status_mt: "Машинний", tp_status_human: "Людина", tp_status_approved: "Схвалено",
      tp_accept: "Прийняти як переклад людини", tp_approve: "Схвалити",
      tp_violations: "порушення глосарію: {v}",
      // моделі
      tp_models_sub: "Перша модель у списку — рекомендована і працює локально. Хмара ніколи не обирається автоматично; решта — ручне перевизначення.",
      tp_pick: "Оберіть задачу",
      tp_rec: "Рекомендовано", tp_local: "Локально", tp_cloud: "Хмара (свій ключ)",
      tp_never_auto: "ніколи не авто",
      tp_saved: "Вибір збережено в проєкті",
      // bark
      tp_barks_sub: "Короткі репліки персонажів: тригер запускає випадковий варіант. Бейдж показує дублі.",
      tp_th_trigger: "тригер", tp_th_conditions: "умови", tp_th_priority: "пріоритет",
      tp_th_cooldown: "пауза", tp_th_variants: "варіанти",
      tp_dup_trigger: "дубль тригера ×{n}", tp_dup_variant: "дубль варіанту",
      tp_none: "немає", tp_sec: "с",
      // vars
      tp_vars_sub: "Матриця прапорців діалогів: де встановлюється, де перевіряється, де скидається.",
      tp_th_var: "змінна", tp_th_set: "встановлюється", tp_th_check: "перевіряється",
      tp_th_unset: "скидається", tp_th_status: "стан",
      tp_orphan: "перевіряється, але ніде не встановлюється",
      tp_dead: "мертвий прапорець: встановлюється, але ніде не використовується",
      tp_ok: "✔ усе гаразд",
      // episode
      tp_ep_ph: "manuscript/ep01.md", tp_run: "Перевірити", tp_need_ep: "Вкажи файл епізоду.",
      tp_passed: "Структура епізоду в порядку", tp_issues: "Є зауваження",
      tp_cold_open: "Cold open", tp_turns: "Повороти сюжету", tp_hook: "Гачок у кінці",
      tp_yes: "є", tp_no: "немає", tp_turns_rule: "потрібно ≥ 2",
      tp_mute: "Мют-тест: сцена читається без звуку?",
      tp_th_scene: "сцена", tp_th_action: "дії", tp_th_dialogue: "діалоги",
      tp_th_ratio: "частка дій", tp_th_verdict: "висновок",
      tp_red_flag: "red flag",
    },
    ru: {
      tp_title: "Инструменты", tp_close: "Закрыть панель",
      tp_tab_translate: "Перевод", tp_tab_models: "Модели", tp_tab_barks: "Реплики",
      tp_tab_vars: "Переменные", tp_tab_episode: "Эпизод",
      tp_need_doc: "Сначала открой главу слева — переводим текст главы.",
      tp_src_lang: "С языка", tp_dst_lang: "На язык",
      tp_mt_generate: "Перевести пустые сегменты",
      tp_mt_skipped: "Существующих переводов сохранено: {n}",
      tp_mt_running: "Перевожу…",
      tp_mt_report: "Переведено сегментов: {n} · нарушений глоссария: {v}",
      tp_mt_errors: "Ошибок: {n}",
      tp_trans_empty: "Сегментов нет — сохрани текст главы (пустые строки разделяют абзацы).",
      tp_trans_err: "Не удалось прочитать сегменты перевода.",
      tp_seg: "Сегмент {n}",
      tp_status_draft: "Черновик", tp_status_mt: "Машинный", tp_status_human: "Человек", tp_status_approved: "Утверждено",
      tp_accept: "Принять как перевод человека", tp_approve: "Утвердить",
      tp_violations: "нарушения глоссария: {v}",
      tp_models_sub: "Первая модель в списке — рекомендованная и работает локально. Облако никогда не выбирается автоматически; остальное — ручное переопределение.",
      tp_pick: "Выберите задачу",
      tp_rec: "Рекомендовано", tp_local: "Локально", tp_cloud: "Облако (свой ключ)",
      tp_never_auto: "никогда не авто",
      tp_saved: "Выбор сохранён в проекте",
      tp_barks_sub: "Короткие реплики персонажей: триггер запускает случайный вариант. Бейдж показывает дубли.",
      tp_th_trigger: "триггер", tp_th_conditions: "условия", tp_th_priority: "приоритет",
      tp_th_cooldown: "пауза", tp_th_variants: "варианты",
      tp_dup_trigger: "дубль триггера ×{n}", tp_dup_variant: "дубль варианта",
      tp_none: "нет", tp_sec: "с",
      tp_vars_sub: "Матрица флагов диалогов: где устанавливается, где проверяется, где сбрасывается.",
      tp_th_var: "переменная", tp_th_set: "устанавливается", tp_th_check: "проверяется",
      tp_th_unset: "сбрасывается", tp_th_status: "состояние",
      tp_orphan: "проверяется, но нигде не устанавливается",
      tp_dead: "мёртвый флаг: устанавливается, но нигде не используется",
      tp_ok: "✔ всё в порядке",
      tp_ep_ph: "manuscript/ep01.md", tp_run: "Проверить", tp_need_ep: "Укажи файл эпизода.",
      tp_passed: "Структура эпизода в порядке", tp_issues: "Есть замечания",
      tp_cold_open: "Cold open", tp_turns: "Повороты сюжета", tp_hook: "Крючок в конце",
      tp_yes: "есть", tp_no: "нет", tp_turns_rule: "нужно ≥ 2",
      tp_mute: "Мют-тест: сцена читается без звука?",
      tp_th_scene: "сцена", tp_th_action: "действия", tp_th_dialogue: "диалоги",
      tp_th_ratio: "доля действий", tp_th_verdict: "вывод",
      tp_red_flag: "red flag",
    },
    en: {
      tp_title: "Tools", tp_close: "Close panel",
      tp_tab_translate: "Translation", tp_tab_models: "Models", tp_tab_barks: "Barks",
      tp_tab_vars: "Variables", tp_tab_episode: "Episode",
      tp_need_doc: "Open a chapter on the left first — we translate the chapter text.",
      tp_src_lang: "From", tp_dst_lang: "To",
      tp_mt_generate: "Translate empty segments",
      tp_mt_skipped: "Existing translations preserved: {n}",
      tp_mt_running: "Translating…",
      tp_mt_report: "Segments translated: {n} · glossary violations: {v}",
      tp_mt_errors: "Errors: {n}",
      tp_trans_empty: "No segments — save the chapter text first (blank lines separate paragraphs).",
      tp_trans_err: "Could not read translation segments.",
      tp_seg: "Segment {n}",
      tp_status_draft: "Draft", tp_status_mt: "Machine", tp_status_human: "Human", tp_status_approved: "Approved",
      tp_accept: "Accept as human translation", tp_approve: "Approve",
      tp_violations: "glossary violations: {v}",
      tp_models_sub: "The first model in the list is recommended and runs locally. Cloud is never chosen automatically; the rest is a manual override.",
      tp_pick: "Pick a job",
      tp_rec: "Recommended", tp_local: "Local", tp_cloud: "Cloud (your key)",
      tp_never_auto: "never auto",
      tp_saved: "Choice saved in the project",
      tp_barks_sub: "Short character lines: a trigger plays a random variant. A badge marks duplicates.",
      tp_th_trigger: "trigger", tp_th_conditions: "conditions", tp_th_priority: "priority",
      tp_th_cooldown: "cooldown", tp_th_variants: "variants",
      tp_dup_trigger: "duplicate trigger ×{n}", tp_dup_variant: "duplicate variant",
      tp_none: "none", tp_sec: "s",
      tp_vars_sub: "Dialogue flags matrix: where each flag is set, checked and unset.",
      tp_th_var: "variable", tp_th_set: "is set", tp_th_check: "is checked",
      tp_th_unset: "is unset", tp_th_status: "status",
      tp_orphan: "checked but never set",
      tp_dead: "dead flag: set but never used",
      tp_ok: "✔ all good",
      tp_ep_ph: "manuscript/ep01.md", tp_run: "Check", tp_need_ep: "Enter the episode file.",
      tp_passed: "Episode structure looks good", tp_issues: "There are notes",
      tp_cold_open: "Cold open", tp_turns: "Story turns", tp_hook: "End hook",
      tp_yes: "yes", tp_no: "no", tp_turns_rule: "need ≥ 2",
      tp_mute: "Mute test: does the scene read without sound?",
      tp_th_scene: "scene", tp_th_action: "action", tp_th_dialogue: "dialogue",
      tp_th_ratio: "action ratio", tp_th_verdict: "verdict",
      tp_red_flag: "red flag",
    },
  };
  const tr = (key, params) => {
    let s = (TR[lang] && TR[lang][key]) ?? TR.uk[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll("{" + k + "}", String(v));
    return s;
  };

  const LANGS = ["uk", "en", "ru", "de", "pl", "fr", "es"];
  const STATUSES = ["draft", "mt", "human", "approved"];
  const statusKey = { draft: "tp_status_draft", mt: "tp_status_mt", human: "tp_status_human", approved: "tp_status_approved" };

  /* --- стан панелей --- */
  let panel = null, toggleBtn = null, tabbar = null;
  let activeTab = "translate";
  const cache = { catalog: null, barks: null, vars: null, episode: null };
  const modelSel = { task: null, byTask: new Map() }; // byTask: taskId → optionId (ручне перевизначення)
  const trans = {
    segs: [], report: null, request: 0,
    source: "uk",
    target: (() => { try { return localStorage.getItem("skri.tr.target") || "en"; } catch { return "en"; } })(),
  };
  let epPath = "";

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* ================= каркас панелі ================= */
  function build() {
    toggleBtn = el("button", "compact tp-toggle", "🧰");
    toggleBtn.id = "btnToolpanel";
    toggleBtn.title = tr("tp_title");
    toggleBtn.onclick = () => {
      if (panel.classList.contains("hidden")) openPanel();
      else panel.classList.add("hidden");
    };
    const head = $("editorHead");
    if (head) head.appendChild(toggleBtn);

    panel = el("div", "tp hidden");
    panel.id = "toolpanel";
    const headRow = el("div", "tp-head");
    headRow.appendChild(el("span", "tp-title", tr("tp_title")));
    tabbar = el("div", "tp-tabs");
    for (const name of ["translate", "models", "barks", "vars", "episode"]) {
      const b = el("button", "tp-tab", tr("tp_tab_" + name));
      b.dataset.tpTab = name;
      b.onclick = () => showTab(name);
      tabbar.appendChild(b);
    }
    headRow.appendChild(tabbar);
    const closeBtn = el("button", "compact ghost tp-close", "✕");
    closeBtn.title = tr("tp_close");
    closeBtn.onclick = () => panel.classList.add("hidden");
    headRow.appendChild(closeBtn);
    panel.appendChild(headRow);

    for (const name of ["translate", "models", "barks", "vars", "episode"]) {
      const pane = el("div", "tp-pane" + (name === activeTab ? " active" : ""));
      pane.id = "tpPane-" + name;
      pane.dataset.tpPane = name;
      panel.appendChild(pane);
    }

    const paneHost = $("editorPane");
    const anchor = $("statusbar");
    if (paneHost && anchor && paneHost.insertBefore) paneHost.insertBefore(panel, anchor);
    else if (paneHost) paneHost.appendChild(panel);
    else document.body.appendChild(panel);

    buildTranslatePane();
    buildEpisodeInput();
  }

  function openPanel() {
    panel.classList.remove("hidden");
    showTab(activeTab);
  }

  function showTab(name) {
    activeTab = name;
    for (const b of tabbar.children) {
      const on = b.dataset.tpTab === name;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    }
    for (const p of panel.querySelectorAll(".tp-pane")) {
      p.classList.toggle("active", p.dataset.tpPane === name);
    }
    if (name === "translate") loadTranslate();
    if (name === "models" && !cache.catalog) loadModels();
    if (name === "barks" && !cache.barks) loadBarks();
    if (name === "vars" && !cache.vars) loadVars();
  }

  /* ================= 1. SIDE-BY-SIDE ПЕРЕКЛАД ================= */
  function buildTranslatePane() {
    const pane = $("tpPane-translate");
    const bar = el("div", "tp-toolbar");
    const srcLbl = el("label", "tp-lang");
    srcLbl.appendChild(el("span", null, tr("tp_src_lang")));
    const src = document.createElement("select");
    src.id = "tpSrcLang";
    for (const l of LANGS) {
      const o = document.createElement("option");
      o.value = l; o.textContent = l;
      if (l === trans.source) o.selected = true;
      src.appendChild(o);
    }
    src.onchange = () => { trans.source = src.value; };
    srcLbl.appendChild(src);
    const dstLbl = el("label", "tp-lang");
    dstLbl.appendChild(el("span", null, tr("tp_dst_lang")));
    const dst = document.createElement("select");
    dst.id = "tpDstLang";
    for (const l of LANGS) {
      const o = document.createElement("option");
      o.value = l; o.textContent = l;
      if (l === trans.target) o.selected = true;
      dst.appendChild(o);
    }
    dst.onchange = () => {
      trans.target = dst.value;
      try { localStorage.setItem("skri.tr.target", trans.target); } catch { /* приватний режим */ }
      loadTranslate();
    };
    dstLbl.appendChild(dst);
    const gen = el("button", "compact primary tp-mt-btn", tr("tp_mt_generate"));
    gen.onclick = () => runMt();
    bar.append(srcLbl, dstLbl, gen);
    pane.appendChild(bar);
    pane.appendChild(el("p", "pane-sub tp-tr-note", ""));
    const list = el("div", "tp-segs");
    list.id = "tpSegs";
    pane.appendChild(list);
  }

  function transNote(text, cls) {
    const n = $("tpPane-translate").querySelector(".tp-tr-note");
    if (!n) return;
    n.textContent = text || "";
    n.className = "pane-sub tp-tr-note" + (cls ? " " + cls : "");
  }

  async function loadTranslate() {
    const list = $("tpSegs");
    if (!list) return;
    if (!currentDoc || !currentDoc.path) {
      trans.segs = [];
      renderTranslate();
      transNote(tr("tp_need_doc"));
      return;
    }
    const rel = currentDoc.path, project = root, target = trans.target;
    const req = ++trans.request;
    trans.segs = []; renderTranslate();
    transNote("");
    const r = await cmdq("translation_segments", { root: project, rel, target_lang: target });
    if (req !== trans.request || root !== project || !currentDoc || currentDoc.path !== rel) return;
    if (r.err != null) { trans.segs = []; renderTranslate(); transNote(tr("tp_trans_err"), "err"); return; }
    trans.segs = Array.isArray(r.ok) ? r.ok : [];
    trans.report = null;
    renderTranslate();
    transNote("");
  }

  async function runMt() {
    if (!currentDoc || !currentDoc.path) { transNote(tr("tp_need_doc")); return; }
    const rel = currentDoc.path, project = root, source = trans.source, target = trans.target;
    const req = ++trans.request;
    const btn = $("tpPane-translate").querySelector(".tp-mt-btn");
    let locked = [];
    if (btn) { btn.disabled = true; btn.textContent = tr("tp_mt_running"); }
    try {
      if (dirty && !(await saveDoc())) return;
      const valid = () => req === trans.request && root === project && currentDoc?.path === rel;
      if (!valid()) return;
      // Preserve manual text still in the segment editors before inference.
      for (const row of $("tpSegs").children) {
        const seg = trans.segs.find(s => String(s.id) === row.dataset.segId);
        const ta = row.querySelector(".tp-seg-text");
        if (seg && ta && ta.value !== seg.translated_text) {
          if (!(await setSegment(seg, ta.value, "draft", row)) || !valid()) return;
        }
      }
      locked = ["textarea", "select", "button"].flatMap(tag => [...$("tpSegs").querySelectorAll(tag)]);
      locked.forEach(control => {control.disabled = true;});
      const r = await cmdq("translation_mt", { root: project, rel, source_lang: source, target_lang: target });
      if (!valid()) return;
      if (r.err != null) { transNote(String(r.err), "err"); return; }
      const rep = r.ok || {};
      trans.segs = Array.isArray(rep.segments) ? rep.segments : trans.segs;
      trans.report = rep;
      renderTranslate();
      let note = tr("tp_mt_report", { n: rep.translated ?? 0, v: rep.violations ?? 0 });
      if (rep.skipped) note += " · " + tr("tp_mt_skipped", {n:rep.skipped});
      if (rep.errors && rep.errors.length) note += " · " + tr("tp_mt_errors", { n: rep.errors.length }) + ": " + rep.errors.slice(0, 3).join("; ");
      transNote(note);
    } finally {
      locked.forEach(control => {control.disabled = false;});
      const b2 = $("tpPane-translate").querySelector(".tp-mt-btn");
      if (b2) { b2.disabled = false; b2.textContent = tr("tp_mt_generate"); }
    }
  }

  function renderTranslate() {
    const list = $("tpSegs");
    list.replaceChildren();
    if (!trans.segs.length) {
      list.appendChild(el("p", "pane-sub", tr("tp_trans_empty")));
      return;
    }
    trans.segs.forEach((seg, i) => {
      const row = el("div", "tp-seg");
      row.dataset.segId = String(seg.id);
      row.appendChild(el("div", "tp-seg-head", tr("tp_seg", { n: i + 1 })));
      const grid = el("div", "tp-seg-grid");
      grid.appendChild(el("div", "tp-seg-src", seg.source_text || ""));
      const dst = el("div", "tp-seg-dst");
      const ta = document.createElement("textarea");
      ta.className = "tp-seg-text";
      ta.value = seg.translated_text || "";
      ta.rows = 3;
      dst.appendChild(ta);
      const meta = el("div", "tp-seg-meta");
      const badge = el("span", "tp-status st-" + (seg.status || "draft"), tr(statusKey[seg.status] || "tp_status_draft"));
      meta.appendChild(badge);
      if (seg.violations && seg.violations.length) {
        meta.appendChild(el("span", "tp-viol", tr("tp_violations", { v: seg.violations.join(", ") })));
      }
      const sel = document.createElement("select");
      sel.className = "tp-status-sel";
      for (const s of STATUSES) {
        const o = document.createElement("option");
        o.value = s; o.textContent = tr(statusKey[s]);
        if (s === seg.status) o.selected = true;
        sel.appendChild(o);
      }
      meta.appendChild(sel);
      const accept = el("button", "compact tp-accept", tr("tp_accept"));
      accept.onclick = () => setSegment(seg, ta.value, "human", row);
      const approve = el("button", "compact tp-approve", tr("tp_approve"));
      approve.onclick = () => setSegment(seg, ta.value, "approved", row);
      sel.onchange = () => setSegment(seg, ta.value, sel.value, row);
      meta.append(accept, approve);
      dst.appendChild(meta);
      grid.appendChild(dst);
      row.appendChild(grid);
      list.appendChild(row);
    });
  }

  async function setSegment(seg, text, status, row) {
    if (row.dataset.saving) return false;
    const project = root, path = currentDoc?.path, target = trans.target;
    row.dataset.saving = "true";
    const controls = [...row.querySelectorAll("button"), ...row.querySelectorAll("select"), ...row.querySelectorAll("textarea")];
    controls.forEach(el => {el.disabled = true;});
    try {
      await cmd("translation_set", { root: project, segment_id: seg.id, text, status });
      if (project !== root || path !== currentDoc?.path || target !== trans.target || !trans.segs.includes(seg)) return false;
      seg.status = status; seg.translated_text = text;
      const badge = row.querySelector(".tp-status");
      badge.className = "tp-status st-" + status; badge.textContent = tr(statusKey[status]);
      row.querySelector(".tp-status-sel").value = status;
      return true;
    } catch {
      row.querySelector(".tp-status-sel").value = seg.status;
      return false; // cmd showed the error; keep every textarea intact.
    } finally {
      delete row.dataset.saving;
      controls.forEach(el => {el.disabled = false;});
    }
  }

  /* ================= 2. КАТАЛОГ МОДЕЛЕЙ ================= */
  async function loadModels() {
    const r = await cmdq("model_catalog");
    if (r.err != null) return;
    cache.catalog = Array.isArray(r.ok) ? r.ok : [];
    if (!modelSel.task && cache.catalog.length) modelSel.task = cache.catalog[0].id;
    renderModels();
  }

  function renderModels() {
    const pane = $("tpPane-models");
    pane.replaceChildren();
    pane.appendChild(el("p", "pane-sub", tr("tp_models_sub")));
    if (!cache.catalog || !cache.catalog.length) {
      pane.appendChild(el("p", "pane-sub", tr("tp_pick")));
      return;
    }
    const taskbar = el("div", "tp-taskbar");
    for (const task of cache.catalog) {
      const b = el("button", "compact tp-task" + (task.id === modelSel.task ? " active" : ""), task.label || task.id);
      b.dataset.tpTask = task.id;
      b.title = task.hint || "";
      b.onclick = () => { modelSel.task = task.id; renderModels(); };
      taskbar.appendChild(b);
    }
    pane.appendChild(taskbar);
    const task = cache.catalog.find((x) => x.id === modelSel.task) || cache.catalog[0];
    const opts = el("div", "tp-opts");
    (task.options || []).forEach((o, idx) => {
      const isRec = idx === 0;                       // options[0] = рекомендація (auto)
      const auto = isRec;                            // хмара (local:false) ніколи не авто
      const checked = modelSel.byTask.get(task.id) ? modelSel.byTask.get(task.id) === o.id : isRec;
      const row = el("label", "tp-opt" + (o.local ? "" : " tp-cloud"));
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "tp-model";
      radio.checked = checked;
      radio.onchange = () => chooseModel(task, o, idx);
      row.appendChild(radio);
      const badges = el("span", "tp-badges");
      if (isRec) badges.appendChild(el("span", "tp-badge b-rec", tr("tp_rec")));
      badges.appendChild(el("span", "tp-badge " + (o.local ? "b-local" : "b-cloud"), o.local ? tr("tp_local") : tr("tp_cloud")));
      if (!o.local) badges.appendChild(el("span", "tp-badge b-never", tr("tp_never_auto")));
      row.appendChild(badges);
      row.appendChild(el("span", "tp-opt-label", o.label || o.id));
      if (o.note) row.appendChild(el("span", "tp-opt-note", o.note));
      opts.appendChild(row);
    });
    pane.appendChild(opts);
    pane.appendChild(el("p", "note tp-saved", ""));
  }

  async function chooseModel(task, o, idx) {
    modelSel.byTask.set(task.id, o.id);
    if (!root) return;
    const r = await cmdq("set_model", { task: task.id, model: o.id, auto: idx === 0 });
    const note = $("tpPane-models").querySelector(".tp-saved");
    if (note && r.err == null) note.textContent = "✓ " + tr("tp_saved");
  }

  /* ================= 3. BARK-ТАБЛИЦЯ З ДУБЛЯМИ ================= */
  async function loadBarks() {
    const r = await cmdq("barks");
    if (r.err != null) return;
    cache.barks = Array.isArray(r.ok) ? r.ok : [];
    renderBarks();
  }

  // дубль-детекція: той самий тригер у кількох рядках або однаковий варіант у різних рядках
  function barkDuplicates(rows) {
    const byTrigger = new Map();
    const byVariant = new Map(); // варіант → множина тригерів
    rows.forEach((b) => {
      byTrigger.set(b.trigger, (byTrigger.get(b.trigger) || 0) + 1);
      for (const v of b.variants || []) {
        if (!byVariant.has(v)) byVariant.set(v, new Set());
        byVariant.get(v).add(b.trigger);
      }
    });
    return rows.map((b) => {
      const badges = [];
      const n = byTrigger.get(b.trigger) || 1;
      if (n > 1) badges.push(tr("tp_dup_trigger", { n }));
      for (const v of b.variants || []) {
        if (byVariant.get(v).size > 1) { badges.push(tr("tp_dup_variant")); break; }
      }
      return badges;
    });
  }

  function renderBarks() {
    const pane = $("tpPane-barks");
    pane.replaceChildren();
    pane.appendChild(el("p", "pane-sub", tr("tp_barks_sub")));
    const rows = cache.barks || [];
    if (!rows.length) { pane.appendChild(el("p", "pane-sub", tr("tp_none"))); return; }
    const badges = barkDuplicates(rows);
    const table = document.createElement("table");
    table.className = "tp-table";
    const head = document.createElement("tr");
    for (const k of ["tp_th_trigger", "tp_th_conditions", "tp_th_priority", "tp_th_cooldown", "tp_th_variants"]) {
      head.appendChild(document.createElement("th")).textContent = tr(k);
    }
    table.appendChild(head);
    rows.forEach((b, i) => {
      const row = document.createElement("tr");
      if (badges[i].length) row.classList.add("tp-dup");
      const tcell = document.createElement("td");
      tcell.textContent = b.trigger;
      if (badges[i].length) {
        const badge = el("span", "tp-badge b-dup", badges[i].join(" · "));
        tcell.appendChild(document.createTextNode(" "));
        tcell.appendChild(badge);
      }
      row.appendChild(tcell);
      row.appendChild(document.createElement("td")).textContent = b.conditions || tr("tp_none");
      row.appendChild(document.createElement("td")).textContent = String(b.priority ?? "");
      row.appendChild(document.createElement("td")).textContent = (b.cooldown ?? 0) + " " + tr("tp_sec");
      row.appendChild(document.createElement("td")).textContent = (b.variants || []).join(" / ") || tr("tp_none");
      table.appendChild(row);
    });
    pane.appendChild(table);
  }

  /* ================= 4. VARS-МАТРИЦЯ ================= */
  async function loadVars() {
    const r = await cmdq("var_audit");
    if (r.err != null) return;
    cache.vars = Array.isArray(r.ok) ? r.ok : [];
    renderVars();
  }

  function renderVars() {
    const pane = $("tpPane-vars");
    pane.replaceChildren();
    pane.appendChild(el("p", "pane-sub", tr("tp_vars_sub")));
    const rows = cache.vars || [];
    if (!rows.length) { pane.appendChild(el("p", "pane-sub", tr("tp_none"))); return; }
    const table = document.createElement("table");
    table.className = "tp-table";
    const head = document.createElement("tr");
    for (const k of ["tp_th_var", "tp_th_set", "tp_th_check", "tp_th_unset", "tp_th_status"]) {
      head.appendChild(document.createElement("th")).textContent = tr(k);
    }
    table.appendChild(head);
    rows.forEach((v) => {
      const row = document.createElement("tr");
      if (v.orphan_check || v.dead_flag) row.classList.add("tp-warn");
      row.appendChild(document.createElement("td")).textContent = v.var_name;
      row.appendChild(document.createElement("td")).textContent = (v.sets || []).join(", ") || "—";
      row.appendChild(document.createElement("td")).textContent = (v.checks || []).join(", ") || "—";
      row.appendChild(document.createElement("td")).textContent = (v.unsets || []).join(", ") || "—";
      const status = document.createElement("td");
      if (v.orphan_check) { status.className = "warn"; status.textContent = tr("tp_orphan"); }
      else if (v.dead_flag) { status.className = "warn"; status.textContent = tr("tp_dead"); }
      else status.textContent = tr("tp_ok");
      row.appendChild(status);
      table.appendChild(row);
    });
    pane.appendChild(table);
  }

  /* ================= 5. EPISODE-ДАШБОРД ================= */
  function buildEpisodeInput() {
    const pane = $("tpPane-episode");
    const bar = el("div", "tp-toolbar");
    const input = document.createElement("input");
    input.type = "text";
    input.id = "tpEpPath";
    input.placeholder = tr("tp_ep_ph");
    input.value = epPath;
    input.oninput = () => { epPath = input.value.trim(); };
    const run = el("button", "compact primary tp-ep-run", tr("tp_run"));
    run.onclick = () => runEpisode();
    bar.append(input, run);
    pane.appendChild(bar);
    pane.appendChild(el("div", "tp-ep-out"));
  }

  async function runEpisode() {
    const rel = epPath || ($("tpEpPath") && $("tpEpPath").value.trim()) || "";
    if (!rel) {
      const note = $("tpPane-episode").querySelector(".note");
      if (note) note.textContent = tr("tp_need_ep");
      return;
    }
    const r = await cmdq("episode_validate", { rel });
    if (r.err != null) return;
    cache.episode = { rel, r: r.ok || {} };
    renderEpisode();
  }

  function renderEpisode() {
    const out = $("tpPane-episode").querySelector(".tp-ep-out");
    out.replaceChildren();
    if (!cache.episode) return;
    const { rel, r } = cache.episode;
    const c = r.check || {};
    out.appendChild(el("b", null, rel));
    const verdict = el("div", "tp-ep-verdict " + (c.passed ? "ok" : "warn"),
      c.passed ? "✅ " + tr("tp_passed") : "⚠ " + tr("tp_issues"));
    out.appendChild(verdict);
    // ключові маркери структури
    const marks = el("div", "tp-ep-marks");
    const coldOpen = el("span", "tp-mark " + (c.cold_open ? "ok" : "bad"),
      tr("tp_cold_open") + ": " + (c.cold_open ? "✔ " + tr("tp_yes") : "✗ " + tr("tp_no")));
    const turns = el("span", "tp-mark " + ((c.turns ?? 0) >= 2 ? "ok" : "bad"),
      tr("tp_turns") + ": " + (c.turns ?? 0) + " (" + tr("tp_turns_rule") + ")");
    const hook = el("span", "tp-mark " + (c.hook ? "ok" : "bad"),
      tr("tp_hook") + ": " + (c.hook ? "✔ " + tr("tp_yes") : "✗ " + tr("tp_no")));
    marks.append(coldOpen, turns, hook);
    out.appendChild(marks);
    // red flags: структуровані issues (коди + params)
    const issues = c.issues_structured && c.issues_structured.length ? c.issues_structured : null;
    if (issues) {
      for (const i of issues) {
        const line = el("div", "tp-ep-issue warn", "• " + (i.message || i.code || ""));
        line.dataset.code = i.code || "";
        out.appendChild(line);
      }
    } else if (c.issues && c.issues.length) {
      for (const msg of c.issues) out.appendChild(el("div", "tp-ep-issue warn", "• " + msg));
    }
    if (r.rule_hits && r.rule_hits.length) {
      for (const msg of r.rule_hits) out.appendChild(el("div", "tp-ep-issue warn", "• " + msg));
    }
    // мют-тест
    if (r.mute && r.mute.length) {
      out.appendChild(el("p", "pane-sub", tr("tp_mute")));
      const table = document.createElement("table");
      table.className = "tp-table";
      const head = document.createElement("tr");
      for (const k of ["tp_th_scene", "tp_th_action", "tp_th_dialogue", "tp_th_ratio", "tp_th_verdict"]) {
        head.appendChild(document.createElement("th")).textContent = tr(k);
      }
      table.appendChild(head);
      for (const m of r.mute) {
        const row = document.createElement("tr");
        if (m.code === "mute_violation") row.classList.add("tp-warn");
        row.appendChild(document.createElement("td")).textContent = m.scene;
        row.appendChild(document.createElement("td")).textContent = String(m.action_lines ?? "");
        row.appendChild(document.createElement("td")).textContent = String(m.dialogue_lines ?? "");
        row.appendChild(document.createElement("td")).textContent = String(m.visual_ratio ?? "");
        const vcell = document.createElement("td");
        vcell.textContent = m.verdict || m.code || "";
        if (m.code === "mute_violation") vcell.appendChild(el("span", "tp-badge b-red", tr("tp_red_flag")));
        row.appendChild(vcell);
        table.appendChild(row);
      }
      out.appendChild(table);
    }
  }

  /* ================= зв'язування з подіями ================= */
  function reRenderActive() {
    if (!panel || panel.classList.contains("hidden")) return;
    if (activeTab === "translate") {
      const drafts = new Map([...$("tpSegs").children].map(row =>
        [row.dataset.segId, row.querySelector(".tp-seg-text")?.value]));
      renderTranslate();
      for (const row of $("tpSegs").children) {
        const draft = drafts.get(row.dataset.segId), ta = row.querySelector(".tp-seg-text");
        if (ta && draft !== undefined) ta.value = draft;
      }
    }
    if (activeTab === "models" && cache.catalog) renderModels();
    if (activeTab === "barks" && cache.barks) renderBarks();
    if (activeTab === "vars" && cache.vars) renderVars();
    if (activeTab === "episode" && cache.episode) renderEpisode();
  }

  window.addEventListener("writer-document-changed", () => {
    trans.request++;
    trans.segs = []; trans.report = null;
    if (!panel || panel.classList.contains("hidden")) return;
    if (activeTab === "translate") loadTranslate();
  });
  window.addEventListener("writer-language-changed", reRenderActive);

  /* --- самостійна ініціалізація --- */
  function init() {
    if (panel) return;
    if (!$("editorHead") || !$("editorPane")) return; // DOM ще не готовий
    build();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
