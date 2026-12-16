/* Writer Studio — інструменти над главами поза редактором: вкладки відкритих
   глав, перейменування і порядок глав, історія версій, зворотні посилання та
   клікабельні [[посилання]] у тексті.
   Завантажується ПІСЛЯ app.js і спирається на його глобаліни: $, cmd, cmdq, t,
   openDoc, loadDocs, updateCounts, rememberDraft, currentDoc, dirty, editor,
   root, projGen (окремий модуль, як workspace.js). */
(() => {
  const bar = $("docTabs");
  const histBtn = $("btnHistory");
  const histPanel = $("historyPanel");
  const histList = $("historyList");
  const blBox = $("backlinksBox");
  const linksBar = $("docLinks");

  let openTabs = [];        // шляхи відкритих глав (у порядку відкриття)
  let tabsRoot = null;      // проєкт, якому належать поточні вкладки
  let histRequest = 0;      // захист від запізненої відповіді історії
  let blRequest = 0;        // те саме для зворотних посилань
  let linksTimer = null;    // відстрочка перерахунку [[посилань]]
  const titles = new Map(); // path → назва (кеш із list_docs / read_doc)
  let docOrder = [];        // свіжий порядок глав із list_docs

  /* --- кеш назв і порядку: кожен list_docs/read_doc оновлює map --- */
  let orderRequest = 0;
  const plainCmdq = cmdq;
  cmdq = async (name, args) => {
    const project = root, generation = projGen;
    const request = name === "list_docs" ? ++orderRequest : null;
    const r = await plainCmdq(name, args);
    if (project !== root || generation !== projGen || (args?.root && args.root !== root)) return r;
    if (request !== null && request !== orderRequest) return r;
    if (name === "list_docs" && r.err == null && Array.isArray(r.ok)) {
      docOrder = r.ok.map((d) => d.path);
      for (const d of r.ok) if (d && d.title != null) titles.set(d.path, d.title);
    }
    if (name === "read_doc" && r.err == null && r.ok && r.ok.path && r.ok.title != null) {
      titles.set(r.ok.path, r.ok.title);
    }
    return r;
  };

  const baseName = (p) => String(p).split(/[\\/]/).pop().replace(/\.(txt|md)$/i, "");
  const titleOf = (p) => titles.get(p) || baseName(p);

  // stamp із list_versions — рядок наносекунд від epoch (числом JS його не бере)
  function formatStamp(stamp) {
    if (stamp == null) return "";
    const n = Number(stamp);
    if (Number.isFinite(n) && n > 0) {
      const ms = n > 1e14 ? n / 1e6 : n; // ns → ms; менші вже ms
      const d = new Date(ms);
      if (!isNaN(d.getTime())) return d.toLocaleString();
    }
    return String(stamp);
  }
  function humanSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(1) + " MB";
  }

  /* ================= 1. ВКЛАДКИ ВІДКРИТИХ ГЛАВ ================= */
  function renderTabs() {
    bar.replaceChildren();
    bar.classList.toggle("hidden", openTabs.length === 0);
    for (const path of openTabs) {
      const active = !!currentDoc && currentDoc.path === path;
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "doctab" + (active ? " active" : "");
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(active));
      tab.title = titleOf(path);
      const label = document.createElement("span");
      label.className = "doctab-label";
      label.textContent = titleOf(path);
      const close = document.createElement("span");
      close.className = "doctab-close";
      close.textContent = "×";
      close.title = t("close_tab");
      close.onclick = (e) => { e.stopPropagation(); return closeTab(path); };
      tab.append(label, close);
      tab.onclick = () => switchTab(path);
      bar.append(tab);
    }
  }

  async function switchTab(path) {
    if (currentDoc && currentDoc.path === path) { renderTabs(); return; }
    if (dirty && !(await saveDoc())) return;
    await openDoc(path, true);
    renderTabs();
  }

  async function closeTab(path) {
    if (dirty && currentDoc?.path === path && !(await saveDoc())) return;
    const i = openTabs.indexOf(path);
    if (i < 0) return;
    openTabs.splice(i, 1);
    if (!currentDoc || currentDoc.path !== path) { renderTabs(); return; }
    const next = openTabs[i] || openTabs[i - 1];
    if (next) await switchTab(next);
    else {
      // останню вкладку закрито — редактор повертається до порожнього стану
      docRequest++;
      currentDoc = null;
      editor.value = "";
      $("docTitle").textContent = "";
      $("docMeta").textContent = "";
      $("saveState").textContent = "";
      $("btnSaveCopy").classList.add("hidden");
      histPanel.classList.add("hidden");
      $("editorEmpty").classList.remove("hidden");
      updateCounts();
      window.dispatchEvent(new Event("writer-document-changed"));
    }
    renderTabs();
  }

  /* ================= 2. ПЕРЕЙМЕНУВАННЯ ТА ПОРЯДОК ================= */
  $("docList").addEventListener("click", (event) => {
    const target = event.target;
    if (!target || !target.closest) return;
    const ren = target.closest("[data-rename]");
    if (ren) return startRename(ren.closest(".docrow"), ren.dataset.rename);
    const mv = target.closest("[data-move-path]");
    if (mv && !mv.disabled) return moveDoc(mv.dataset.movePath, Number(mv.dataset.moveDir));
  });

  function startRename(row, path) {
    if (!row || !path || row.classList.contains("renaming")) return;
    row.classList.add("renaming");
    const docBtn = row.querySelector(".doc");
    const form = document.createElement("span");
    form.className = "docrename-form";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 100;
    input.value = titleOf(path);
    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "compact";
    okBtn.textContent = "✓";
    okBtn.title = t("rename_ok");
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "compact ghost";
    cancelBtn.textContent = "✕";
    cancelBtn.title = t("rename_cancel");
    const finish = (apply) => {
      const newTitle = apply ? input.value.trim() : "";
      form.remove();
      if (docBtn) docBtn.classList.remove("hidden");
      row.classList.remove("renaming");
      if (!newTitle || newTitle === titleOf(path)) return;
      return commitRename(path, newTitle);
    };
    okBtn.onclick = () => finish(true);
    cancelBtn.onclick = () => finish(false);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); finish(true); }
      else if (e.key === "Escape") { e.preventDefault(); finish(false); }
    });
    form.append(input, okBtn, cancelBtn);
    if (docBtn) docBtn.classList.add("hidden");
    row.append(form);
    input.focus();
    input.select?.();
  }

  // rename_doc і reorder_docs можуть ЗМІНИТИ шлях (новий слаг / префікс NNN-),
  // тож переприв'язуємо все, що запам'ятало старий path
  function applyPathRenames(renames) {
    const drafts = [], labels = [];
    for (const [oldPath, newPath] of renames) {
      if (oldPath === newPath) continue;
      labels.push([newPath, titles.get(oldPath)]);
      const key = "skri.draft:" + root + "|" + oldPath;
      const draft = localStorage.getItem(key);
      if (draft != null) drafts.push(["skri.draft:" + root + "|" + newPath, draft]);
      localStorage.removeItem(key);
      titles.delete(oldPath);
    }
    for (const [path, title] of labels) if (title != null) titles.set(path, title);
    for (const [key, value] of drafts) localStorage.setItem(key, value);
    openTabs = openTabs.map(path => renames.get(path) || path);
    docOrder = docOrder.map(path => renames.get(path) || path);
    if (currentDoc) {
      currentDoc.path = renames.get(currentDoc.path) || currentDoc.path;
      localStorage.setItem("skri.lastdoc:" + root, currentDoc.path);
    }
    window.workspaceApi?.remapPaths?.(renames);
    window.chapterTools?.remapPaths?.(renames);
    renderTabs();
  }

  async function commitRename(path, newTitle) {
    const project = root;
    if (dirty && !(await saveDoc())) return;
    if (window.workspaceApi?.beforePathChange && !(await window.workspaceApi.beforePathChange())) return;
    if (project !== root) return;
    try {
      const newPath = await cmd("rename_doc", { root: project, path, new_title: newTitle });
      if (project !== root) return;
      titles.delete(path);
      titles.set(newPath, newTitle);
      applyPathRenames(new Map([[path, newPath]]));
      if (currentDoc && currentDoc.path === newPath) {
        currentDoc.title = newTitle;
        $("docTitle").textContent = newTitle;
      }
      await loadDocs();
      loadBacklinks();
      renderDocLinks();
    } catch { /* помилку вже показав cmd() */ }
  }

  async function moveDoc(path, dir) {
    const project = root;
    if (dirty && !(await saveDoc())) return;
    if (window.workspaceApi?.beforePathChange && !(await window.workspaceApi.beforePathChange())) return;
    if (project !== root) return;
    const i = docOrder.indexOf(path);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= docOrder.length) return;
    const paths = docOrder.slice();
    [paths[i], paths[j]] = [paths[j], paths[i]];
    try {
      // reorder_docs переписує номерні префікси — result[k] є новим шляхом paths[k]
      const result = await cmd("reorder_docs", { root: project, paths });
      if (project !== root) return;
      const renames = new Map();
      const list = Array.isArray(result) ? result : paths;
      paths.forEach((old, k) => { if (list[k] && list[k] !== old) renames.set(old, list[k]); });
      applyPathRenames(renames);
      docOrder = list.slice();
      await loadDocs();
      loadBacklinks();
      renderDocLinks();
    } catch { /* помилку вже показав cmd() */ }
  }

  /* ================= 3. ІСТОРІЯ ВЕРСІЙ ================= */
  histBtn.onclick = () => {
    if (histPanel.classList.contains("hidden")) return openHistory();
    histPanel.classList.add("hidden");
  };
  $("historyClose").onclick = () => histPanel.classList.add("hidden");

  async function openHistory() {
    if (!currentDoc) return;
    histPanel.classList.remove("hidden");
    const request = ++histRequest;
    const path = currentDoc.path;
    histList.replaceChildren();
    const loading = document.createElement("p");
    loading.className = "pane-sub";
    loading.textContent = t("versions_loading");
    histList.append(loading);
    const r = await cmdq("list_versions", { path });
    if (request !== histRequest || !currentDoc || currentDoc.path !== path) return;
    histList.replaceChildren();
    if (r.err != null) {
      const note = document.createElement("p");
      note.className = "note err";
      note.textContent = t("versions_error");
      histList.append(note);
      return;
    }
    const versions = Array.isArray(r.ok) ? r.ok : [];
    if (!versions.length) {
      const note = document.createElement("p");
      note.className = "pane-sub";
      note.textContent = t("no_versions");
      histList.append(note);
      return;
    }
    versions.slice(0, 50).forEach((v, index) => {
      const row = document.createElement("div");
      row.className = "verrow";
      const when = document.createElement("span");
      when.className = "ver-time";
      when.textContent = formatStamp(v.stamp);
      const size = document.createElement("span");
      size.className = "ver-size";
      size.textContent = humanSize(v.size);
      const preview = document.createElement("span");
      preview.className = "ver-preview";
      preview.textContent = "…";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "compact";
      btn.textContent = t("restore_copy_version");
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const copyPath = await cmd("restore_version", { path, file: v.file });
          await loadDocs();
          await openDoc(copyPath); // копія стає активною главою (і вкладкою)
        } catch { /* помилку вже показав cmd() */ }
        finally { btn.disabled = false; }
      };
      row.append(when, size, preview, btn);
      histList.append(row);
      // прев'ю-фрагмент беремо з вмісту резервної копії (read_doc читає будь-який
      // файл усередині проєкту, включно з .skri/backups)
      if (index < 10) {
        cmdq("read_doc", { rel: ".skri/backups/" + v.file }).then((pr) => {
          if (request !== histRequest || pr.err != null || !pr.ok) return;
          const snippet = String(pr.ok.body || "").replace(/\s+/g, " ").trim();
          preview.textContent = snippet.length > 140 ? snippet.slice(0, 137) + "…" : (snippet || "…");
        });
      }
    });
  }

  /* ================= 4. БЕКЛІНКИ ТА [[ПОСИЛАННЯ]] ================= */
  async function loadBacklinks() {
    if (!currentDoc) { blBox.replaceChildren(); return; }
    const request = ++blRequest;
    const path = currentDoc.path;
    const r = await cmdq("backlinks", { path });
    if (request !== blRequest || !currentDoc || currentDoc.path !== path) return;
    blBox.replaceChildren();
    if (r.err != null) return; // тихо: секція просто лишається порожньою
    const rows = Array.isArray(r.ok) ? r.ok : [];
    if (!rows.length) {
      const note = document.createElement("p");
      note.className = "pane-sub";
      note.textContent = t("backlinks_none");
      blBox.append(note);
      return;
    }
    for (const b of rows) {
      const row = document.createElement("div");
      row.className = "backlink";
      const from = document.createElement("button");
      from.type = "button";
      from.className = "backlink-from";
      from.textContent = b.title || b.from || "";
      from.onclick = () => switchTab(b.from);
      row.append(from);
      if (b.ambiguous) {
        const badge = document.createElement("span");
        badge.className = "amb-badge";
        badge.textContent = t("ambiguous_badge");
        row.append(badge);
      }
      const snip = document.createElement("span");
      snip.className = "backlink-snippet";
      const snippet = String(b.snippet || "");
      snip.textContent = snippet.length > 160 ? snippet.slice(0, 157) + "…" : snippet;
      row.append(snip);
      blBox.append(row);
    }
  }

  function parseWikiLinks(text) {
    const out = [];
    const re = /\[\[([^\[\]]+?)\]\]/g;
    let m;
    while ((m = re.exec(String(text || "")))) {
      const target = m[1].split("|")[0].trim();
      if (target && !out.includes(target)) out.push(target);
    }
    return out;
  }

  function resolveLink(target) {
    const norm = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();
    const needle = norm(target);
    const hits = docOrder.filter((p) => norm(titleOf(p)) === needle || norm(baseName(p)) === needle);
    if (!hits.length) return null;
    return { path: hits[0], ambiguous: hits.length > 1 }; // неоднозначне — беремо першу
  }

  function renderDocLinks() {
    linksBar.replaceChildren();
    const targets = currentDoc ? parseWikiLinks(editor.value) : [];
    linksBar.classList.toggle("hidden", targets.length === 0);
    if (!targets.length) return;
    const label = document.createElement("span");
    label.className = "doc-links-label";
    label.textContent = t("links_label");
    linksBar.append(label);
    for (const target of targets) {
      const hit = resolveLink(target);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "linkchip" + (hit ? "" : " missing");
      chip.textContent = "[[" + target + "]]";
      if (hit) {
        chip.title = hit.ambiguous ? t("ambiguous_badge") : titleOf(hit.path);
        chip.onclick = () => switchTab(hit.path);
      } else {
        chip.title = t("link_missing");
        chip.disabled = true;
      }
      linksBar.append(chip);
    }
  }

  /* ================= ЗВ'ЯЗУВАННЯ З ПОДІЯМИ ================= */
  function onDocChanged() {
    if (tabsRoot !== root) openTabs = []; // проєкт змінився — старі вкладки зникають
    tabsRoot = root;
    if (currentDoc) {
      if (currentDoc.title != null) titles.set(currentDoc.path, currentDoc.title);
      if (!openTabs.includes(currentDoc.path)) openTabs.push(currentDoc.path);
    }
    renderTabs();
    loadBacklinks();
    renderDocLinks();
    if (!histPanel.classList.contains("hidden") && currentDoc) openHistory();
  }
  window.addEventListener("writer-document-changed", onDocChanged);
  window.addEventListener("writer-language-changed", () => {
    renderTabs();
    renderDocLinks();
    loadBacklinks();
    if (!histPanel.classList.contains("hidden")) openHistory();
  });
  editor.addEventListener("input", () => {
    clearTimeout(linksTimer);
    linksTimer = setTimeout(renderDocLinks, 300);
  });

  /* ================= API для збереженого робочого місця (workspace.js) =====
     listTabs/setTabs — знімок і відновлення вкладок без повторного
     відкриття глав (відкриває активну глава після відновлення). */
  window.chaptersApi = {
    renameCurrent: () => {
      if (!currentDoc) return false;
      const row = [...$("docList").querySelectorAll(".docrow")].find(row => row.querySelector(".doc")?.dataset.path === currentDoc.path);
      if (!row) return false;
      startRename(row, currentDoc.path);
      return true;
    },
    listTabs: () => openTabs.slice(),
    setTabs: (paths) => {
      openTabs = (Array.isArray(paths) ? paths : []).filter((p) => typeof p === "string");
      renderTabs();
    },
  };
})();
