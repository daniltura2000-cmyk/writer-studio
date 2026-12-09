(() => {
  const $ = (id) => document.getElementById(id),
    invoke = window.__TAURI__.core.invoke;
  const main = $("manuscript");
  let loaded = false;
  function paper() {
    const size = $("paper").value;
    $("paperRules").textContent = `@page{size:${size}}`;
    main.style.maxWidth = size === "A5" ? "148mm" : "210mm";
  }
  $("paper").onchange = paper;
  paper();
  $("author").oninput = () => {
    const coverAuthor = $("coverAuthor");
    if (coverAuthor) coverAuthor.textContent = $("author").value;
  };
  function el(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }
  invoke("print_content", { root: window.__PRINT_ROOT__ })
    .then((data) => {
      document.title = data.title;
      const cover = document.createElement("section");
      cover.className = "cover";
      cover.append(el("h1", data.title));
      const author = el("p", $("author").value);
      author.id = "coverAuthor";
      cover.append(author);
      main.append(cover);
      const contents = document.createElement("section");
      contents.className = "contents";
      contents.append(el("h2", "Зміст"));
      const list = document.createElement("ol");
      contents.append(list);
      main.append(contents);
      data.chapters.forEach((chapter, index) => {
        const section = document.createElement("section");
        section.className = "chapter";
        section.id = "chapter-" + index;
        section.append(el("h1", chapter.title));
        const item = document.createElement("li"),
          link = el("a", chapter.title);
        link.href = "#" + section.id;
        item.append(link);
        list.append(item);
        let first = true;
        for (const block of chapter.body
          .replace(/\r\n/g, "\n")
          .split(/\n\s*\n/)) {
          if (!block.trim()) continue;
          const heading = /^(#{1,3})\s+([^\n]+)$/.exec(block);
          if (
            first &&
            heading &&
            heading[1] === "#" &&
            heading[2].trim() === chapter.title.trim()
          ) {
            first = false;
            continue;
          }
          first = false;
          if (heading)
            section.append(
              el("h" + Math.min(3, heading[1].length + 1), heading[2]),
            );
          else {
            const p = el("p", block);
            if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(block))
              p.className = "scene-break";
            section.append(p);
          }
        }
        main.append(section);
      });
      loaded = true;
      $("savePdf").disabled = false;
      $("printState").textContent =
        "Знімок збережених глав. PDF буде в папці exports усередині книги.";
    })
    .catch((error) => {
      $("printState").textContent = "Не вдалося підготувати книгу: " + error;
    });
  $("savePdf").onclick = async () => {
    if (!loaded) return;
    $("savePdf").disabled = true;
    $("paper").disabled = true;
    $("author").disabled = true;
    try {
      await document.fonts.ready;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const path = await invoke("print_pdf", {
        root: window.__PRINT_ROOT__,
        paper: $("paper").value,
      });
      $("printState").textContent = "PDF збережено: " + path;
    } catch (error) {
      $("printState").textContent = "Не вдалося зберегти PDF: " + error;
    } finally {
      $("savePdf").disabled = false;
      $("paper").disabled = false;
      $("author").disabled = false;
    }
  };
})();
