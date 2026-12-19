const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function harness(pending = false, language, chapterBody) {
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
    "openPdfFolder",
  ])
    elements.set(id, new El());
  get("paper").value = "A5";
  get("openPdfFolder").hidden = true;
  let finish;
  const content = {
    title: "Українська книга",
    chapters: [
      {
        title: "Початок",
        body: chapterBody ?? "# Початок\n\nКирилиця ґ ї є.\n\n<script>alert(1)</script>\n\n## Інша частина",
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
      window: {
        __TAURI__: { core: { invoke } },
        __PRINT_ROOT__: "book",
        __PRINT_LANGUAGE__: language,
      },
      requestAnimationFrame: (fn) => fn(),
    },
  );
  return { get, calls, document, finish: () => finish() };
}
const tick = () => new Promise(setImmediate);
test("PDF recognizes heading lines followed immediately by prose", async () => {
  const h = harness(false, "uk", "# Початок\r\nПерша фраза.\r\n\r\n## Підрозділ\r\nДруга фраза.");
  await tick();
  const chapter = h.get("manuscript").children[2];
  assert.deepEqual(chapter.children.map(({ tag, textContent }) => [tag, textContent]), [
    ["h1", "Початок"],
    ["p", "Перша фраза."],
    ["h3", "Підрозділ"],
    ["p", "Друга фраза."],
  ]);
});

test("PDF controls, status and contents follow the selected UI language", async () => {
  for (const [language, save, contents] of [
    ["ru", "Сохранить PDF", "Содержание"],
    ["en", "Save PDF", "Contents"],
    ["unknown", "Зберегти PDF", "Зміст"],
  ]) {
    const h = harness(false, language);
    await tick();
    assert.equal(h.get("savePdf").textContent, save);
    assert.equal(
      h.get("manuscript").children[1].children[0].textContent,
      contents,
    );
    await h.get("savePdf").onclick();
    assert.equal(h.get("openPdfFolder").hidden, false);
    await h.get("openPdfFolder").onclick();
    assert.equal(h.calls.at(-1)[0], "open_exports_folder");
    assert.match(h.get("printState").textContent, /exports\/book.pdf/);
  }
});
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
