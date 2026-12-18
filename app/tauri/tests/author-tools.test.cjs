const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function harness() {
  const elements = new Map(),
    handlers = new Map(),
    storage = new Map(),
    calls = [];
  class Element {
    constructor() {
      this.value = "";
      this.textContent = "";
      this.children = [];
      this.dataset = {};
      this.attrs = {};
      this.handlers = {};
      this.disabled = false;
      const classes = new Set(["active"]);
      this.classList = {
        contains: (key) => classes.has(key),
        toggle(key, value) {
          if (value === undefined) value = !classes.has(key);
          if (value) classes.add(key);
          else classes.delete(key);
        },
      };
    }
    append(...e) {
      this.children.push(...e);
    }
    replaceChildren(...children) {
      this.children = children;
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
    addEventListener(k, fn) {
      this.handlers[k] = fn;
    }
    querySelectorAll() {
      return [];
    }
    querySelector() {
      return null;
    }
    insertAdjacentHTML() {}
    focus() {}
    click() {
      return this.onclick?.();
    }
    requestSubmit() {
      return this.onsubmit?.({ preventDefault() {} });
    }
  }
  const $ = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  $("authorNav").onclick = () => {};
  const initial = {
    author_scenes: [],
    list_docs: [{ path: "001.txt", title: "One" }],
    author_templates: [],
    author_activity: {
      today: "2026-12-09",
      goal: 10,
      days: [{ day: "2026-12-09", added: 7, removed: 2, saves: 3 }],
    },
  };
  const context = vm.createContext({
    $,
    lang: "uk",
    root: "book",
    projGen: 1,
    sameRoot: (a, b) => a === b,
    currentDoc: { path: "001.txt", title: "One" },
    editor: $("editor"),
    dirty: false,
    document: {
      createElement: () => new Element(),
      querySelector: () => new Element(),
    },
    window: { addEventListener: (k, fn) => handlers.set(k, fn) },
    localStorage: {
      getItem: (k) => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
    confirm: () => true,
    alert: () => {},
    cmdq: async (name, args) => {
      calls.push([name, args]);
      return { ok: initial[name] };
    },
    leaveDraft: async () => true,
    loadDocs: async () => {},
    openDoc: async () => true,
    saveDoc: async () => true,
  });
  vm.runInContext(
    fs.readFileSync(
      process.env.WRITER_AUTHOR_TEST_SOURCE ||
        path.join(__dirname, "../ui/author-tools.js"),
      "utf8",
    ),
    context,
  );
  return { $, context, handlers, storage, calls, initial };
}
const tick = () => new Promise(setImmediate);
const scene = (id, title, fields = {}) => ({
  id,
  title,
  summary: "",
  pov: "",
  stage: "idea",
  chapter: "001.txt",
  position: id,
  location: "",
  storyline: "",
  tags: "",
  story_date: "",
  ...fields,
});
async function open(h) {
  h.$("authorNav").click();
  await tick();
}
test("new scene starts with the active chapter only when it belongs to this book", async () => {
  const h = harness();
  await open(h);
  h.$("newScene").click();
  assert.equal(h.$("sceneChapter").value, "001.txt");
  h.context.currentDoc = { path: "001.txt", project_root: "other" };
  h.$("newScene").click();
  assert.equal(h.$("sceneChapter").value, "");
  h.context.currentDoc = { path: "missing.txt", project_root: "book" };
  h.$("newScene").click();
  assert.equal(h.$("sceneChapter").value, "");
});
test("empty scene board has one readable empty state instead of a squeezed extra column", async () => {
  const h = harness();
  await open(h);
  assert.equal(h.$("sceneBoard").children.length, 1);
  assert.equal(h.$("sceneBoard").children[0].className, "scene-empty");
  assert.match(h.$("sceneBoard").children[0].textContent, /Немає сцен/);
});
test("scene editor is opt-in and cancelling a dirty form cannot silently hide its draft", async () => {
  const h = harness();
  await open(h);
  assert.equal(h.$("sceneForm").classList.contains("hidden"), true);
  h.$("newScene").click();
  assert.equal(h.$("sceneForm").classList.contains("hidden"), false);
  h.$("sceneTitle").value = "Keep my idea";
  h.$("sceneTitle").handlers.input();
  h.context.confirm = () => false;
  h.$("sceneCancel").click();
  assert.equal(h.$("sceneForm").classList.contains("hidden"), false);
  assert.equal(h.$("sceneTitle").value, "Keep my idea");
  assert.ok(h.storage.has("skri.scene-form:book"));
  h.context.confirm = () => true;
  h.$("sceneCancel").click();
  assert.equal(h.$("sceneForm").classList.contains("hidden"), true);
  assert.equal(h.storage.has("skri.scene-form:book"), false);
});
test("saved scene closes the editor, while a failed save keeps the form and notes visible", async () => {
  const h = harness();
  await open(h);
  h.$("newScene").click();
  h.$("sceneTitle").value = "A scene";
  h.$("sceneTitle").handlers.input();
  h.context.cmdq = async (name) =>
    name === "author_save_scene"
      ? { err: "Disk error" }
      : { ok: h.initial[name] };
  await h.$("sceneForm").requestSubmit();
  assert.equal(h.$("sceneForm").classList.contains("hidden"), false);
  assert.equal(h.$("sceneTitle").value, "A scene");
  h.context.cmdq = async (name, args) =>
    name === "author_save_scene"
      ? { ok: { ...args.scene, id: 5, position: 1 } }
      : { ok: h.initial[name] };
  await h.$("sceneForm").requestSubmit();
  assert.equal(h.$("sceneForm").classList.contains("hidden"), true);
});
test("scene filters combine POV, place, storyline and Unicode tag search", async () => {
  const h = harness();
  h.initial.author_scenes = [
    scene(1, "Порт", {
      pov: "Міра",
      location: "Порт",
      storyline: "Лист",
      tags: "таємниця",
    }),
    scene(2, "Ліс", {
      pov: "Олег",
      location: "Ліс",
      storyline: "Лист",
      tags: "таємниця",
    }),
  ];
  await open(h);
  h.$("scenePovFilter").value = "Міра";
  h.$("sceneLocationFilter").value = "Порт";
  h.$("sceneLineFilter").value = "Лист";
  h.$("sceneSearch").value = "ТАЄМНИЦЯ";
  h.$("sceneSearch").oninput();
  assert.equal(h.$("sceneBoard").children[0].children.length, 2);
  assert.equal(
    h.$("sceneBoard").children[0].children[1].children[0].textContent,
    "Порт",
  );
  h.$("sceneSearch").value = "missing";
  h.$("sceneSearch").oninput();
  assert.match(h.$("sceneBoard").children.at(-1).textContent, /Нічого/);
  h.$("resetSceneFilters").click();
  assert.equal(h.$("scenePovFilter").value, "");
  assert.equal(h.$("sceneBoard").children[0].children.length, 3);
});
test("timeline sorts dates, keeps stable same-day order and puts undated last without move actions", async () => {
  const h = harness();
  h.initial.author_scenes = [
    scene(1, "Later", { story_date: "2026-12-09" }),
    scene(2, "Undated"),
    scene(3, "Earlier", { story_date: "2024-02-29" }),
    scene(4, "Same day", { story_date: "2024-02-29" }),
  ];
  await open(h);
  h.$("sceneViewMode").value = "timeline";
  h.$("sceneViewMode").onchange();
  const groups = h.$("sceneBoard").children;
  assert.deepEqual(
    groups.map((c) => c.children[0].textContent),
    ["2024-02-29", "2026-12-09", "Без дати"],
  );
  assert.equal(groups[0].children[1].children[0].textContent, "Earlier");
  assert.equal(groups[0].children[2].children[0].textContent, "Same day");
  assert.ok(
    !groups[0].children[1].children
      .at(-1)
      .children.some((b) => b.textContent === "↑"),
  );
});
test("new scene metadata is retained in draft and Ctrl+S sends it to the backend", async () => {
  const h = harness();
  await open(h);
  h.$("sceneLocation").value = "Порт";
  h.$("sceneLocation").handlers.input();
  h.$("sceneDate").value = "2024-02-29";
  h.$("sceneDate").handlers.input();
  assert.equal(
    JSON.parse(h.storage.get("skri.scene-form:book")).scene.location,
    "Порт",
  );
  h.context.cmdq = async (name, args) => {
    h.calls.push([name, args]);
    return { err: "SCENE_CONFLICT" };
  };
  assert.equal(
    h.context.window.authorTools.saveIfFocused(h.$("sceneLocation")),
    true,
  );
  await tick();
  assert.equal(h.calls.at(-1)[1].scene.story_date, "2024-02-29");
  assert.equal(h.$("sceneLocation").value, "Порт");
});
test("chapter comparison uses saved counts and old-book buttons cannot navigate after switching", async () => {
  const h = harness();
  h.initial.list_docs = [
    { path: "001.txt", title: "One", word_count: 10 },
    { path: "002.txt", title: "Two", word_count: 40 },
  ];
  await open(h);
  const rows = h.$("chapterLengths").children;
  assert.equal(rows[0].children[1].value, 10);
  assert.equal(rows[0].children[1].max, 40);
  assert.match(h.$("chapterLengthSummary").textContent, /50/);
  let opened = 0;
  h.context.openDoc = async () => {
    opened++;
    return true;
  };
  await rows[0].click();
  assert.equal(opened, 1);
  h.context.root = "other";
  h.context.projGen = 2;
  await rows[1].click();
  assert.equal(opened, 1);
});
test("daily target progress uses net saved volume, not gross additions", async () => {
  const h = harness();
  await open(h);
  assert.equal(h.$("dailyProgress").value, 50);
  assert.match(h.$("dailySummary").textContent, /7.*2.*5/);
});
test("late workshop loads cannot show another book scenes or statistics", async () => {
  const h = harness();
  let pending = [];
  h.context.cmdq = () => new Promise((resolve) => pending.push(resolve));
  h.$("authorNav").click();
  h.context.root = "other";
  h.context.projGen = 2;
  pending.forEach((resolve, index) =>
    resolve({ ok: Object.values(h.initial)[index] }),
  );
  await tick();
  assert.equal(h.$("sceneBoard").children.length, 0);
});
test("typing during scene creation is preserved and the next save updates the same scene", async () => {
  const h = harness();
  await open(h);
  h.$("sceneTitle").value = "First";
  h.$("sceneStage").value = "idea";
  h.$("sceneChapter").value = "";
  h.$("sceneTitle").handlers.input();
  let finish;
  h.context.cmdq = (name, args) =>
    name === "author_save_scene"
      ? new Promise(
          (resolve) =>
            (finish = () =>
              resolve({ ok: { ...args.scene, id: 8, position: 1 } })),
        )
      : Promise.resolve({ ok: h.initial[name] });
  const saving = h.$("sceneForm").onsubmit({ preventDefault() {} });
  h.$("sceneSummary").value = "New notes";
  h.$("sceneSummary").handlers.input();
  finish();
  await saving;
  assert.equal(h.$("sceneSummary").value, "New notes");
  let submitted;
  h.context.cmdq = async (name, args) => {
    if (name === "author_save_scene") {
      submitted = args;
      return { err: "SCENE_CONFLICT" };
    }
    return { ok: h.initial[name] };
  };
  await h.$("sceneForm").onsubmit({ preventDefault() {} });
  assert.equal(submitted.scene.id, 8);
  assert.equal(submitted.expected.id, 8);
  assert.equal(h.$("sceneSummary").value, "New notes");
});
test("template creation substitutes the new title and uses a fresh chapter command", async () => {
  const h = harness();
  await open(h);
  h.$("templateBody").value = "# {{title}}\nBody";
  h.$("templateChapterTitle").value = "New title";
  let create;
  h.context.cmdq = async (name, args) => {
    create = { name, args };
    return { ok: "002.txt" };
  };
  await h.$("createFromTemplate").click();
  assert.equal(create.name, "author_create_from_template");
  assert.equal(create.args.title, "New title");
  assert.equal(create.args.body, "# New title\nBody");
  assert.equal(create.args.root, "book");
});
test("scene draft and template edits persist independently of chapter navigation", async () => {
  const h = harness();
  await open(h);
  h.$("sceneTitle").value = "Unsaved scene";
  h.$("sceneStage").value = "idea";
  h.$("sceneTitle").handlers.input();
  h.$("templateBody").value = "My template";
  h.$("templateChapterTitle").value = "Chapter";
  h.$("templateName").value = "Custom";
  h.$("templateBody").handlers.input();
  assert.match(h.storage.get("skri.scene-form:book"), /Unsaved scene/);
  assert.match(h.storage.get("skri.template-form:book"), /My template/);
  h.handlers.get("writer-document-changed")();
  assert.equal(h.$("sceneTitle").value, "Unsaved scene");
});
test("cancelled template switching keeps the chosen name aligned with the visible draft", async () => {
  const h = harness();
  await open(h);
  h.$("templateBody").value = "Keep this draft";
  h.$("templateBody").handlers.input();
  h.context.confirm = () => false;
  h.$("templateChoice").value = "-2";
  h.$("templateChoice").onchange();
  assert.equal(h.$("templateChoice").value, "-1");
  assert.equal(h.$("templateBody").value, "Keep this draft");
});
test("Ctrl+S in a scene field saves that scene rather than the manuscript", async () => {
  const h = harness();
  await open(h);
  h.$("sceneTitle").value = "Hotkey";
  h.$("sceneChapter").value = "";
  h.$("sceneStage").value = "idea";
  let saved;
  h.context.cmdq = async (name, args) => {
    if (name === "author_save_scene") {
      saved = args;
      return { err: "write failure" };
    }
    return { ok: h.initial[name] };
  };
  assert.equal(
    h.context.window.authorTools.saveIfFocused(h.$("sceneTitle")),
    true,
  );
  await tick();
  assert.equal(saved.scene.title, "Hotkey");
  assert.equal(saved.root, "book");
  assert.equal(
    h.context.window.authorTools.saveIfFocused(h.context.editor),
    false,
  );
});
test("late card actions and form saves cannot target a different book while it loads", async () => {
  const h = harness();
  h.initial.author_scenes = [
    {
      id: 1,
      title: "Old card",
      summary: "",
      pov: "",
      stage: "idea",
      chapter: "",
      position: 1,
    },
  ];
  await open(h);
  const column = h.$("sceneBoard").children[0],
    card = column.children[1],
    actions = card.children[3],
    oldDelete = actions.children[3];
  const mutations = [];
  h.context.cmdq = (name, args) => {
    if (name === "author_delete_scene" || name === "author_save_scene")
      mutations.push([name, args]);
    return new Promise(() => {});
  };
  h.context.root = "other";
  h.context.projGen = 2;
  h.handlers.get("writer-document-changed")();
  oldDelete.click();
  h.$("sceneTitle").value = "Early new form";
  h.$("sceneStage").value = "idea";
  h.$("sceneForm").onsubmit({ preventDefault() {} });
  assert.equal(mutations.length, 0);
  assert.equal(h.$("sceneBoard").children.length, 0);
});

test("draft survives a double opening of the scene board after restart", async () => {
  const h = harness();
  h.storage.set("skri.scene-form:book", JSON.stringify({
    scene: scene(0, "Повернення", {summary:"Лист із майбутнього",chapter:"001.txt",stage:"draft"}),
    expected: null,
  }));
  h.$("authorNav").click();
  h.$("authorNav").click();
  await tick();
  assert.equal(h.$("sceneTitle").value, "Повернення");
  assert.equal(h.$("sceneSummary").value, "Лист із майбутнього");
  assert.equal(h.$("sceneChapter").value, "001.txt");
});

test("changing books clears the previous template name and proposed chapter title", async () => {
  const h = harness();
  await open(h);
  h.$("templateName").value = "Приватна лінія";
  h.$("templateChapterTitle").value = "Зустріч";
  h.$("templateName").handlers.input();
  h.context.root = "second";
  h.context.projGen++;
  await open(h);
  assert.equal(h.$("templateName").value, "");
  assert.equal(h.$("templateChapterTitle").value, "");
});

test("template titles containing dollar tokens are literal and rapid clicks create once", async () => {
  const h = harness();
  await open(h);
  h.$("templateChapterTitle").value = "Акт $&";
  h.$("templateBody").value = "# {{title}}";
  await Promise.all([h.$("createFromTemplate").click(), h.$("createFromTemplate").click()]);
  const writes = h.calls.filter(([name]) => name === "author_create_from_template");
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1].body, "# Акт $&");
});

test("article starts in the first blank section instead of after the conclusion", async () => {
  const h = harness();
  await open(h);
  const article = "# Тема\n\n## Головна думка\n\n## Докази\n\n## Висновок\n\n";
  h.$("templateBody").value = article;
  h.context.openDoc = async () => { h.context.editor.value = article; return true; };
  let caret;
  h.context.editor.setSelectionRange = (a,b) => { caret = [a,b]; };
  await h.$("createFromTemplate").click();
  const start = article.indexOf("\n\n## Докази") + 1;
  assert.deepEqual(caret, [start,start]);
  assert.equal(h.context.editor.value, article);
});

test("an edited article keeps its template and text after restart", async () => {
  const h = harness();
  await open(h);
  h.$("templateChoice").value = "-2";
  h.$("templateChoice").onchange();
  h.$("templateBody").value += "Теза";
  h.$("templateBody").handlers.input();
  const restarted = harness();
  const key = "skri.template-form:book";
  restarted.storage.set(key, h.storage.get(key));
  await open(restarted);
  assert.equal(restarted.$("templateChoice").value, "-2");
  assert.equal(restarted.$("templateBody").value, h.$("templateBody").value);
});

test("old drafts match by body and missing templates have an honest draft label", async () => {
  const h = harness();
  await open(h);
  h.$("templateChoice").value = "-2";
  h.$("templateChoice").onchange();
  for (const [body, expected] of [[h.$("templateBody").value, "-2"], ["Мій текст", ""]]) {
    const r = harness();
    r.storage.set("skri.template-form:book", JSON.stringify({body, name: "", title: ""}));
    await open(r);
    assert.equal(r.$("templateChoice").value, expected);
    assert.equal(r.$("templateBody").value, body);
    if (!expected) assert.equal(r.$("templateChoice").children[0].textContent, "Чернетка");
  }
});

test("confirmed template switch replaces the previously edited draft on restart", async () => {
  const h = harness();
  await open(h);
  h.$("templateBody").value = "Old";
  h.$("templateBody").handlers.input();
  h.$("templateChoice").value = "-3";
  h.$("templateChoice").onchange();
  const r = harness();
  const key = "skri.template-form:book";
  r.storage.set(key, h.storage.get(key));
  await open(r);
  assert.equal(r.$("templateChoice").value, "-3");
  assert.equal(r.$("templateBody").value, h.$("templateBody").value);
});

test("saving a custom template restores its selection by id", async () => {
  const h = harness();
  await open(h);
  h.context.editor.value = "Draft";
  h.$("templateFromCurrent").click();
  assert.equal(h.$("templateChoice").value, "");
  h.initial.author_save_template = 17;
  h.initial.author_templates = [{id: 17, title: "One", body: "Draft"}];
  await h.$("saveAuthorTemplate").click();
  const r = harness();
  r.initial.author_templates = h.initial.author_templates;
  const key = "skri.template-form:book";
  r.storage.set(key, h.storage.get(key));
  await open(r);
  assert.equal(r.$("templateChoice").value, "17");
  assert.equal(r.$("templateBody").value, "Draft");
});

test("a delayed save cannot select an old template over newer edits", async () => {
  const h = harness();
  await open(h);
  h.$("templateName").value = "First";
  h.initial.author_save_template = 23;
  h.initial.author_templates = [{id: 23, title: "First", body: "Old"}];
  const saving = h.$("saveAuthorTemplate").click();
  h.$("templateBody").value = "Second";
  h.$("templateBody").handlers.input();
  await saving;
  assert.equal(h.$("templateChoice").value, "-1");
  assert.equal(h.$("templateBody").value, "Second");
});
