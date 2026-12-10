const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function harness() {
  const els = new Map(),
    events = new Map(),
    timers = new Map();
  let now = 0,
    id = 0;
  const $ = (key) => {
    if (!els.has(key))
      els.set(key, {
        value: "",
        textContent: "",
        children: [],
        insertAdjacentHTML() {},
        replaceChildren() {
          this.children = [];
        },
        append(e) {
          this.children.push(e);
        },
      });
    return els.get(key);
  };
  const context = vm.createContext({
    $,
    lang: "uk",
    root: "book",
    projGen: 1,
    Date: { now: () => now },
    document: { createElement: () => ({}) },
    window: { addEventListener: (key, fn) => events.set(key, fn) },
    setInterval: (fn) => {
      timers.set(++id, fn);
      return id;
    },
    clearInterval: (id) => timers.delete(id),
  });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "../ui/writing-sprint.js"), "utf8"),
    context,
  );
  return {
    $,
    context,
    events,
    timers,
    advance(ms) {
      now += ms;
      for (const fn of [...timers.values()]) fn();
    },
  };
}
test("sprint uses a deadline, completes after delayed ticks, and clears its worker", () => {
  const h = harness();
  h.$("sprintMinutes").value = "5";
  h.$("sprintMinutes").onchange();
  h.$("sprintToggle").onclick();
  h.advance(310000);
  assert.equal(h.$("sprintClock").textContent, "00:00");
  assert.match(h.$("sprintStatus").textContent, /Час вийшов/);
  assert.equal(h.timers.size, 0);
});
test("pause excludes paused time, language changes retain countdown, reset stops worker", () => {
  const h = harness();
  h.$("sprintToggle").onclick();
  h.advance(60000);
  h.$("sprintToggle").onclick();
  h.advance(600000);
  assert.equal(h.$("sprintClock").textContent, "24:00");
  h.context.lang = "en";
  h.events.get("writer-language-changed")();
  assert.equal(h.$("sprintToggle").textContent, "Resume");
  h.$("sprintToggle").onclick();
  h.advance(30000);
  assert.equal(h.$("sprintClock").textContent, "23:30");
  h.$("sprintReset").onclick();
  assert.equal(h.timers.size, 0);
  assert.equal(h.$("sprintClock").textContent, "25:00");
});
test("switching books and closing the window stop the sprint without affecting manuscript", () => {
  const h = harness();
  h.$("sprintToggle").onclick();
  h.context.root = "other";
  h.context.projGen = 2;
  h.events.get("writer-document-changed")();
  assert.equal(h.timers.size, 0);
  assert.equal(h.$("sprintClock").textContent, "25:00");
  h.$("sprintToggle").onclick();
  assert.equal(h.timers.size, 1);
  h.events.get("beforeunload")();
  assert.equal(h.timers.size, 0);
});
