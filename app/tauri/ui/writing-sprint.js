/* One opt-in countdown per book. Deadlines survive delayed WebView ticks. */
(() => {
  const text = {
    uk: [
      "Спринт письма",
      "Почати",
      "Пауза",
      "Продовжити",
      "Скинути",
      "Час вийшов. Зроби перерву!",
      "хв",
      "Під час сну ПК час теж спливає. Закриття застосунку скидає таймер.",
    ],
    ru: [
      "Спринт письма",
      "Начать",
      "Пауза",
      "Продолжить",
      "Сбросить",
      "Время вышло. Сделай перерыв!",
      "мин",
      "Во время сна ПК время тоже идёт. Закрытие приложения сбрасывает таймер.",
    ],
    en: [
      "Writing sprint",
      "Start",
      "Pause",
      "Resume",
      "Reset",
      "Time is up. Take a break!",
      "min",
      "Time also passes while the PC sleeps. Closing the app resets the timer.",
    ],
  };
  $("editorHead").insertAdjacentHTML(
    "afterend",
    `<div class="writing-sprint"><label for="sprintMinutes" id="sprintLabel"></label><select id="sprintMinutes"></select><output id="sprintClock" aria-live="off"></output><button id="sprintToggle"></button><button id="sprintReset"></button><small id="sprintStatus" role="status" aria-live="polite"></small></div>`,
  );
  let project = root,
    generation = projGen,
    remaining = 25 * 60 * 1000,
    deadline = 0,
    interval = null,
    finished = false;
  const t = () => text[lang] || text.en;
  const valid = () => !!root && project === root && generation === projGen;
  function stop() {
    if (interval !== null) clearInterval(interval);
    interval = null;
  }
  function draw() {
    const seconds = Math.ceil(remaining / 1000);
    $("sprintClock").textContent =
      `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    $("sprintLabel").textContent = t()[0];
    $("sprintToggle").textContent = deadline
      ? t()[2]
      : remaining < Number($("sprintMinutes").value) * 60000 && !finished
        ? t()[3]
        : t()[1];
    $("sprintReset").textContent = t()[4];
    $("sprintToggle").disabled = !valid();
    $("sprintMinutes").disabled = !!deadline;
    $("sprintStatus").textContent = finished ? t()[5] : "";
    $("sprintLabel").title = t()[7];
  }
  function reset() {
    stop();
    deadline = 0;
    finished = false;
    remaining = (Number($("sprintMinutes").value) || 25) * 60000;
    draw();
  }
  function tick() {
    if (!valid()) {
      project = root;
      generation = projGen;
      reset();
      return;
    }
    remaining = Math.max(0, deadline - Date.now());
    if (!remaining) {
      deadline = 0;
      finished = true;
      stop();
    }
    draw();
  }
  $("sprintToggle").onclick = () => {
    if (!valid()) return;
    if (deadline) {
      tick();
      deadline = 0;
      stop();
    } else {
      if (!remaining)
        remaining = (Number($("sprintMinutes").value) || 25) * 60000;
      finished = false;
      deadline = Date.now() + remaining;
      interval = setInterval(tick, 250);
    }
    draw();
  };
  $("sprintReset").onclick = reset;
  $("sprintMinutes").onchange = reset;
  function translate() {
    const selected = $("sprintMinutes").value || "25";
    $("sprintMinutes").replaceChildren();
    for (const minutes of [5, 15, 25, 45]) {
      const option = document.createElement("option");
      option.value = String(minutes);
      option.textContent = `${minutes} ${t()[6]}`;
      $("sprintMinutes").append(option);
    }
    $("sprintMinutes").value = selected;
    draw();
  }
  window.addEventListener("writer-language-changed", translate);
  window.addEventListener("writer-document-changed", () => {
    if (project !== root || generation !== projGen) {
      project = root;
      generation = projGen;
      reset();
    }
  });
  window.addEventListener("beforeunload", stop);
  translate();
})();
