const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function harness(pending = false) {
  const elements = new Map(),
    calls = [];
  class El {
    constructor(tag = "") {
      this.tag = tag;
      this.value = "";
      this.textContent = "";
      this.children = [];
      this.style = {};
      this.disabled = false;
    }
    append(...items) {
      this.children.push(...items);
    }
  }
  const get = (id) => {
    if (elements.has(id)) return elements.get(id);
    const find = (el) =>
      el.id === id ? el : el.children.map(find).find(Boolean);
    return [...elements.values()].map(find).find(Boolean) || null;
  };
  for (const id of [
    "manuscript",
    "paper",
    "paperRules",
    "author",
    "savePdf",
    "printState",
  ])
    elements.set(id, new El());
  get("paper").value = "A5";
  let finish;
  const content = {
    title: "Українська книга",
    chapters: [
      {
        title: "Початок",
        body: "# Початок\n\nКирилиця ґ ї є.\n\n<script>alert(1)</script>\n\n## Інша частина",
      },
    ],
  };
  const document = {
    getElementById: get,
    createElement: (tag) => new El(tag),
    fonts: { ready: Promise.resolve() },
  };
  const invoke = async (name, args) => {
    calls.push([name, args]);
    if (name === "print_content")
      return pending
        ? new Promise((resolve) => (finish = () => resolve(content)))
        : content;
    return "exports/book.pdf";
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../ui/print.js"), "utf8"),
    {
      document,
      window: { __TAURI__: { core: { invoke } }, __PRINT_ROOT__: "book" },
      requestAnimationFrame: (fn) => fn(),
    },
  );
  return { get, calls, document, finish: () => finish() };
}
const tick = () => new Promise(setImmediate);
test("print preview preserves Unicode and literal markup while avoiding a duplicate chapter title", async () => {
  const h = harness();
  await tick();
  const main = h.get("manuscript"),
    chapter = main.children[2];
  assert.equal(h.document.title, "Українська книга");
  assert.equal(
    chapter.children.filter((e) => e.textContent === "Початок").length,
    1,
  );
  assert.ok(
    chapter.children.some(
      (e) => e.tag === "p" && e.textContent === "<script>alert(1)</script>",
    ),
  );
  await h.get("savePdf").onclick();
  assert.equal(h.calls[1][0], "print_pdf");
  assert.equal(h.calls[1][1].root, "book");
  assert.equal(h.get("savePdf").disabled, false);
});
test("author input typed during manuscript loading appears on the eventual title page", async () => {
  const h = harness(true);
  h.get("author").value = "Міра";
  assert.doesNotThrow(() => h.get("author").oninput());
  h.finish();
  await tick();
  assert.equal(h.get("coverAuthor").textContent, "Міра");
});
