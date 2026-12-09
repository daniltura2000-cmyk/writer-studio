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
      this.classList = { contains: () => true, toggle() {} };
    }
    append(...e) {
      this.children.push(...e);
    }
    replaceChildren() {
      this.children = [];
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
async function open(h) {
  h.$("authorNav").click();
  await tick();
}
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
