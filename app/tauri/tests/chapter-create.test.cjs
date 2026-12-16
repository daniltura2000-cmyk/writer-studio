const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../ui/app.js"), "utf8");
const tick = () => new Promise(setImmediate);
function harness() {
  const elements = new Map(),
    calls = [],
    opened = [],
    alerts = [];
  const $ = (id) => {
    if (!elements.has(id))
      elements.set(id, {
        value: "",
        disabled: false,
        focuses: 0,
        focus() {
          this.focuses++;
        },
      });
    return elements.get(id);
  };
  $("newDocTitle").value = "На платформе";
  const ctx = vm.createContext({
    $,
    root: "book",
    projGen: 1,
    docRequest: 1,
    editorRevision: 0,
    dirty: false,
    currentDoc: { path: "001.txt" },
    editor: $("editor"),
    leaveDraft: async () => true,
    showSetup() {},
    alert: (text) => alerts.push(text),
    t: (key) => key,
    loadDocs: async () => {},
    cmdq: async (name, args) => {
      calls.push([name, args]);
      return name === "list_docs"
        ? { ok: [{ path: "001.txt" }] }
        : { ok: "002.txt" };
    },
    openDoc: async (rel) => {
      opened.push(rel);
      ctx.currentDoc = { path: rel };
      ctx.docRequest++;
      return ctx.currentDoc;
    },
  });
  const start = source.indexOf("let creatingDoc = false;");
  vm.runInContext(
    source.slice(start, source.indexOf("// шапка метаданих", start)),
    ctx,
  );
  return { $, ctx, calls, opened, alerts };
}
test("new chapter uses its original book, clears only saved title and focuses writing", async () => {
  const h = harness();
  assert.equal(await h.ctx.createChapter(), true);
  assert.equal(h.$("newDocTitle").value, "");
  assert.equal(h.$("editor").focuses, 1);
  assert.equal(h.calls[1][1].root, "book");
  assert.equal(h.calls[1][1].title, "На платформе");
  assert.deepEqual(h.opened, ["002.txt"]);
  assert.equal(h.$("btnNewDoc").disabled, false);
});
test("repeat creation while waiting cannot create duplicate chapters", async () => {
  const h = harness();
  let finish,
    mutations = 0;
  h.ctx.cmdq = async (name) =>
    name === "list_docs"
      ? { ok: [] }
      : (mutations++, await new Promise((resolve) => (finish = resolve)));
  const first = h.ctx.createChapter();
  assert.equal(await h.ctx.createChapter(), false);
  await tick();
  assert.equal(mutations, 1);
  assert.equal(h.$("btnNewDoc").disabled, true);
  finish({ ok: "002.txt" });
  assert.equal(await first, true);
  assert.equal(h.$("btnNewDoc").disabled, false);
});
test("failed creation preserves requested name for retry", async () => {
  const h = harness();
  h.ctx.cmdq = async (name) =>
    name === "list_docs" ? { ok: [] } : { err: "Disk full" };
  assert.equal(await h.ctx.createChapter(), false);
  assert.equal(h.$("newDocTitle").value, "На платформе");
  assert.equal(h.$("editor").focuses, 0);
  assert.equal(h.$("btnNewDoc").disabled, false);
  assert.equal(h.alerts.length, 1);
});
test("switching books during chapter listing prevents a write into the next book", async () => {
  const h = harness();
  let finish,
    mutations = 0;
  h.ctx.cmdq = (name) =>
    name === "list_docs"
      ? new Promise((resolve) => (finish = resolve))
      : (mutations++, Promise.resolve({ ok: "002.txt" }));
  const pending = h.ctx.createChapter();
  await tick();
  h.ctx.root = "other";
  h.ctx.projGen++;
  finish({ ok: [] });
  assert.equal(await pending, false);
  assert.equal(mutations, 0);
  assert.deepEqual(h.opened, []);
});
test("new title and manuscript typing during a write are never cleared or replaced", async () => {
  for (const mode of ["title", "manuscript"]) {
    const h = harness();
    let finish;
    h.ctx.cmdq = (name) =>
      name === "list_docs"
        ? Promise.resolve({ ok: [] })
        : new Promise((resolve) => (finish = resolve));
    const pending = h.ctx.createChapter();
    await tick();
    if (mode === "title") h.$("newDocTitle").value = "Следующая глава";
    else {
      h.ctx.editor.value = "Новый текст";
      h.ctx.dirty = true;
      h.ctx.editorRevision++;
    }
    finish({ ok: "002.txt" });
    assert.equal(await pending, true);
    assert.deepEqual(h.opened, []);
    assert.equal(h.$("editor").focuses, 0);
    if (mode === "title")
      assert.equal(h.$("newDocTitle").value, "Следующая глава");
    else {
      assert.equal(h.ctx.editor.value, "Новый текст");
      assert.equal(h.ctx.dirty, true);
    }
  }
});
test("creating a book focuses its first chapter after it opens", async () => {
  const h = harness();
  h.ctx.sameRoot = (a, b) => a === b;
  let writingScreen = false;
  h.ctx.document = {
    querySelector: () => ({
      click() {
        writingScreen = true;
      },
    }),
  };
  h.ctx.localStorage = { getItem: () => null };
  h.$("bookTitle").value = "Последний рейс";
  h.ctx.openProject = async (project) => {
    h.ctx.root = project;
    return true;
  };
  h.ctx.cmd = async (name) =>
    name === "create_book"
      ? { root: "new-book", title: "Последний рейс" }
      : [{ path: "001.txt" }];
  const start = source.indexOf('$("createBookForm").onsubmit = async');
  const end = source.indexOf("\n};", start) + 4;
  vm.runInContext(source.slice(start, end), h.ctx);
  await h.$("createBookForm").onsubmit({ preventDefault() {} });
  assert.equal(h.$("editor").focuses, 1);
  assert.equal(writingScreen, true);
  assert.equal(h.$("bookTitle").value, "");
  assert.deepEqual(h.opened, ["001.txt"]);
});

test("typing the next title during list refresh keeps focus in the field", async () => {
  const h = harness();
  let finish;
  h.ctx.loadDocs = () => new Promise(resolve => { finish = resolve; });
  const pending = h.ctx.createChapter();
  await tick();
  h.$("newDocTitle").value = "Друга частина";
  finish();
  await pending;
  assert.equal(h.$("newDocTitle").value, "Друга частина");
  assert.deepEqual(h.opened, []);
  assert.equal(h.$("editor").focuses, 0);
});
