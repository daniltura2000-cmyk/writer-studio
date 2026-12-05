# Writer Studio desktop

Tauri 2 + статические HTML/CSS/JS. `cargo run -p skri-tauri` для разработки, `cargo build --release -p skri-tauri` для переносного исполняемого файла.

Новая книга создаётся в `current_exe().parent()/saves/<название>`. Команда `create_book` выделяет уникальную папку, сохраняет `storage: plain-text` и создаёт первую главу. `new_doc` использует `.txt` в корне такой книги; старые проекты сохраняют формат `manuscript/*.md`. Названия и статусы TXT вынесены в `.skri/documents.json` (`skri_core::documents`).

`save_doc_checked` проверяет прочитанную версию перед записью. `write_doc` сохраняет резервную копию и заменяет файл через временный. Черновик сохраняется в localStorage немедленно, запись главы запускается после паузы. `CloseRequested` перехватывается, решение о сохранении принимает редактор, `close_window` завершает окно после этого решения.

`list_books` показывает книги соседней папки saves. `pick_book_folder` использует официальный Tauri dialog plugin через Rust-команду. Разрешения фронтенда ограничены подпиской/отпиской на события закрытия.

`export_manuscript` создаёт TXT/Markdown/EPUB в `exports/` книги, исключённой из сканирования рукописи. `search_manuscript` экранирует поисковую фразу для FTS.

Функции интерфейса и ограничения перечислены в корневом README. Проверки с mock backend не заменяют нативный перетест.
