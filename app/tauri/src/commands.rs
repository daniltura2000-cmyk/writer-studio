use skri_core::models;
use skri_core::narrative;
use skri_core::{
    animation, bible, crosspost, drift, facts, frontmatter, indexer, presets, release, stats,
    timeline, store::ProjectStore,
};

// --- DTO-структури для фронту (core-структури без Serialize не тягнемо) ---

#[derive(serde::Serialize, Clone, Debug)]
pub struct Direction {
    pub id: &'static str,
    pub title: &'static str,
    /// «якою буде кінцева програма»
    pub outcome: &'static str,
    /// опис із presets::builtin_list (мова + сутності), якщо пресет вбудований
    pub preset_info: Option<String>,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct EntityCardDto {
    pub entity_id: i64,
    pub entity_type: String,
    pub canonical: String,
    pub aliases: Vec<String>,
    pub mention_total: usize,
    /// джерело картки: 'manual' (досьє автора) або 'auto' (знайдено в тексті)
    pub source: String,
    pub docs: Vec<DocHits>,
    pub assertions: Vec<AssertionDto>,
    /// QA(FQA-17): тіло bible/*.md — нотатки автора для manual-карток.
    /// Без цього поля форма редагування досьє завжди відкривалась ПУСТОЮ,
    /// і перше ж збереження спорожняло текст досьє. Для auto-карток порожньо.
    pub notes: String,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct DocHits {
    pub path: String,
    pub mentions: i64,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct AssertionDto {
    pub attribute: String,
    pub value: String,
    pub doc: String,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct AlertDto {
    pub id: i64,
    pub kind: String,
    pub entity_id: Option<i64>,
    pub payload: serde_json::Value,
}

#[derive(serde::Serialize)]
pub struct DriftReport {
    pub groups: Vec<drift::DriftGroup>,
    pub alerts: Vec<AlertDto>,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct IndexReport {
    pub docs: usize,
    pub words: usize,
    pub reindexed: usize,
    pub candidates: usize,
    pub mentions: usize,
    pub drift_groups: usize,
    pub entities: usize,
    pub assertions: usize,
    pub conflicts: usize,
    pub merged: usize,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct EpisodeReport {
    pub check: animation::EpisodeCheck,
    pub mute: Vec<animation::MuteBeat>,
    pub rule_hits: Vec<String>,
    /// FQA16: машинно-читабельні попадання правил біблії (коди + params)
    /// для локалізації UI; `rule_hits` лишається для сумісності.
    pub rule_hits_structured: Vec<animation::BibleRuleHit>,
}

type CmdResult<T> = Result<T, String>;

#[derive(serde::Serialize)]
pub struct TranslationSegmentDto {
    id: i64,
    doc_path: String,
    para_idx: i64,
    source_text: String,
    translated_text: String,
    status: String,
    violations: Vec<String>,
}

impl From<skri_core::translate::Segment> for TranslationSegmentDto {
    fn from(s: skri_core::translate::Segment) -> Self {
        Self {id:s.id, doc_path:s.doc_path, para_idx:s.para_idx, source_text:s.source_text,
            translated_text:s.translated_text, status:s.status, violations:s.violations}
    }
}

fn translation_language(lang: &str) -> CmdResult<()> {
    if lang.is_empty() || lang.len() > 32 || !lang.split('-').all(|part|
        !part.is_empty() && part.chars().all(|c| c.is_ascii_alphanumeric())) {
        return Err("некоректний код мови".into());
    }
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn translation_segments(root: String, rel: String, target_lang: String) -> CmdResult<Vec<TranslationSegmentDto>> {
    translation_language(&target_lang)?;
    let store = open(&root)?;
    let rel = rel.replace('\\', "/");
    document_path(&store, &rel)?;
    Ok(skri_core::translate::prepare(&store, &rel, &target_lang)
        .map_err(|e| e.to_string())?.into_iter().map(Into::into).collect())
}

#[derive(serde::Serialize)]
pub struct TranslationMtDto {
    translated: usize,
    skipped: usize,
    violations: usize,
    errors: Vec<String>,
    segments: Vec<TranslationSegmentDto>,
}

// HTTP inference must not block the native event loop. Open SQLite on the
// worker as well: ProjectStore's connection is not shared across threads.
#[tauri::command(rename_all = "snake_case")]
pub async fn translation_mt(root: String, rel: String, source_lang: String, target_lang: String) -> CmdResult<TranslationMtDto> {
    translation_language(&source_lang)?;
    translation_language(&target_lang)?;
    if source_lang.eq_ignore_ascii_case(&target_lang) {return Err("оберіть різні мови".into());}
    tauri::async_runtime::spawn_blocking(move || {
        let store = open(&root)?;
        let rel = rel.replace('\\', "/");
        document_path(&store, &rel)?;
        let report = skri_core::translate::run_mt(&store, &rel, &source_lang, &target_lang)
            .map_err(|e| e.to_string())?;
        let segments = skri_core::translate::prepare(&store, &rel, &target_lang)
            .map_err(|e| e.to_string())?.into_iter().map(Into::into).collect();
        Ok(TranslationMtDto {translated:report.translated, skipped:report.skipped,
            violations:report.violations, errors:report.errors, segments})
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command(rename_all = "snake_case")]
pub fn translation_set(root: String, segment_id: i64, text: String, status: String) -> CmdResult<()> {
    let store = open(&root)?;
    let path: String = store.conn().query_row(
        "SELECT doc_path FROM trans_segments WHERE id=?1", [segment_id], |row| row.get(0))
        .map_err(|_| "сегмент перекладу не знайдено".to_string())?;
    document_path(&store, &path)?;
    skri_core::translate::set_translation(&store, segment_id, &text, &status).map_err(|e| e.to_string())
}

pub(crate) fn open(root: &str) -> CmdResult<ProjectStore> {
    ProjectStore::open(std::path::Path::new(root)).map_err(|e| format!("не вдалося відкрити проєкт: {e}"))
}

/// QA-10 (ізоляція проєктів): rel-шлях мусить залишатися всередині кореня
/// проєкту. Абсолютні шляхи, `..`, порожні/кореневі компоненти — відмова.
/// Це єдина лінія оборони між «відкритою главою старого проєкту» і файлами
/// нового: фронт може забути скинути стан, бекенд — не може.
fn ensure_rel_inside_root(rel: &str) -> CmdResult<()> {
    if rel.trim().is_empty() {
        return Err("порожній шлях файла".into());
    }
    let p = std::path::Path::new(rel);
    if p.is_absolute() {
        return Err(format!("відмова: «{rel}» — абсолютний шлях, а не шлях усередині проєкту"));
    }
    for comp in p.components() {
        match comp {
            std::path::Component::ParentDir => {
                return Err(format!("відмова: «{rel}» виходить за корінь проєкту (..)"));
            }
            std::path::Component::RootDir | std::path::Component::Prefix(_) => {
                return Err(format!("відмова: «{rel}» — шлях поза проєктом"));
            }
            std::path::Component::CurDir => {
                return Err(format!("відмова: «{rel}» — некоректний відносний шлях"));
            }
            std::path::Component::Normal(_) => {}
        }
    }
    Ok(())
}

fn document_path(store: &ProjectStore, rel: &str) -> CmdResult<std::path::PathBuf> {
    ensure_rel_inside_root(rel)?;
    let root = store.root.canonicalize().map_err(|e| e.to_string())?;
    let path = store.root.join(rel).canonicalize()
        .map_err(|e| format!("не вдалося прочитати {rel}: {e}"))?;
    if !path.starts_with(&root) || !path.is_file() {
        return Err("відмова: файл має бути всередині проєкту".into());
    }
    Ok(path)
}

/// Exit is deliberately separate from CloseRequested, so the editor can save
/// or cancel before the native window is destroyed.
#[tauri::command]
pub fn close_window(window: tauri::Window) -> CmdResult<()> {
    window.destroy().map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
pub struct BookDto { pub title: String, pub root: String, pub preset: String }

fn saves_directory() -> CmdResult<std::path::PathBuf> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(exe.parent().ok_or("Не вдалося знайти папку програми")?.join("saves"))
}

fn safe_book_name(title: &str) -> String {
    let name: String = title.chars().take(100).map(|c| {
        if c.is_control() || matches!(c, '/'|'\\'|':'|'*'|'?'|'"'|'<'|'>'|'|') { '-' } else { c }
    }).collect();
    let name = name.trim().trim_matches(['.', ' ']);
    if name.is_empty() { "Book".into() } else if ["CON","PRN","AUX","NUL","COM1","COM2","COM3","COM4","COM5","COM6","COM7","COM8","COM9","LPT1","LPT2","LPT3","LPT4","LPT5","LPT6","LPT7","LPT8","LPT9"].contains(&name.split('.').next().unwrap_or("").to_uppercase().as_str()) {
        format!("_{name}")
    } else { name.to_string() }
}

fn create_book_at(base: &std::path::Path, title: &str, preset: &str, chapter_title: &str) -> CmdResult<BookDto> {
    if presets::builtin(preset).is_none() { return Err("Невідомий напрям книги".into()); }
    std::fs::create_dir_all(base).map_err(|e| format!("Не вдалося створити saves біля програми: {e}"))?;
    let name = safe_book_name(title);
    let mut n = 1;
    let root = loop {
        let path = base.join(if n == 1 { name.clone() } else { format!("{name} ({n})") });
        match std::fs::create_dir(&path) {
            Ok(()) => break path,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => n += 1,
            Err(e) => return Err(e.to_string()),
        }
    };
    let store = ProjectStore::init(&root, preset, "uk").map_err(|e| e.to_string())?;
    let mut settings = store.settings().map_err(|e| e.to_string())?;
    settings["storage"] = "plain-text".into();
    settings["title"] = (if n == 1 { title.trim().to_string() } else { format!("{} ({n})", title.trim()) }).into();
    std::fs::write(root.join(".skri/settings.json"), serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    for dir in ["manuscript", "bible", "notes"] { let _ = std::fs::remove_dir(root.join(dir)); }
    new_doc(root.to_string_lossy().into(), chapter_title.into())?;
    Ok(BookDto { title: settings["title"].as_str().unwrap_or(title).into(), root: root.to_string_lossy().into(), preset: preset.into() })
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_book(title: String, preset: String, chapter_title: String) -> CmdResult<BookDto> {
    create_book_at(&saves_directory()?, &title, &preset, &chapter_title)
}

#[tauri::command]
pub fn list_books() -> CmdResult<Vec<BookDto>> {
    let base = saves_directory()?;
    if !base.exists() { return Ok(Vec::new()); }
    let mut books = Vec::new();
    for entry in std::fs::read_dir(base).map_err(|e| e.to_string())?.flatten() {
        if let Ok(store) = ProjectStore::open(&entry.path()) {
            if let Ok(settings) = store.settings() {
                books.push(BookDto {
                    title: settings["title"].as_str().unwrap_or(&entry.file_name().to_string_lossy()).to_string(),
                    root: entry.path().to_string_lossy().into(),
                    preset: settings["preset"].as_str().unwrap_or("").into(),
                });
            }
        }
    }
    books.sort_by(|a,b| a.title.cmp(&b.title));
    Ok(books)
}

#[tauri::command]
pub async fn pick_book_folder(app: tauri::AppHandle) -> CmdResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    Ok(app.dialog().file().blocking_pick_folder().and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into()))
}

/// Export without overwriting previous exports or indexing them as chapters.
#[tauri::command]
pub fn export_manuscript(root: String, format: String) -> CmdResult<String> {
    let store = open(&root)?;
    let docs = list_docs(root)?;
    if docs.is_empty() { return Err("Немає глав для експорту.".into()); }
    if !matches!(format.as_str(), "txt" | "md" | "epub") { return Err("Невідомий формат.".into()); }
    let dir = store.root.join("exports");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?.as_nanos();
    let path = dir.join(format!("manuscript-{stamp}.{format}"));
    if format == "epub" {
        skri_core::scrub::build(&store, &path, &Default::default()).map_err(|e| e.to_string())?;
    } else {
        let mut bodies = Vec::new();
        for doc in docs {
            document_path(&store, &doc.path)?;
            bodies.push(skri_core::documents::read(&store.root, &doc.path).map_err(|e| e.to_string())?.body);
        }
        std::fs::write(&path, bodies.join(if format == "txt" { "\n\n" } else { "\n\n---\n\n" })).map_err(|e| e.to_string())?;
    }
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn search_manuscript(root: String, query: String) -> CmdResult<Vec<(String, String, String)>> {
    let store = open(&root)?;
    store.reindex().map_err(|e| e.to_string())?;
    if query.trim().is_empty() { return Ok(Vec::new()); }
    // Quote user input so punctuation is literal, not an FTS query program.
    let phrase = format!("\"{}\"", query.trim().replace('"', "\"\""));
    Ok(store.search(&phrase, 50).map_err(|e| e.to_string())?.into_iter()
        .filter(|(path, _, _)| !path.starts_with("bible/") && !path.starts_with("notes/")).collect())
}

#[tauri::command(rename_all = "snake_case")]
pub fn save_doc_checked(root: String, rel: String, body: String, expected_body: String) -> CmdResult<()> {
    let store = open(&root)?;
    let rel = rel.replace('\\', "/");
    let path = document_path(&store, &rel)?;
    let _ = path;
    if skri_core::documents::read(&store.root, &rel).map_err(|e| e.to_string())?.body.replace("\r\n", "\n") != expected_body.replace("\r\n", "\n") {
        return Err("EXTERNAL_CHANGE".into());
    }
    let before=skri_core::documents::read(&store.root,&rel).map_err(|e|e.to_string())?.body;
    write_doc(root, rel, body.clone())?;
    // Statistics must never turn a successful manuscript write into a false failure.
    if let Err(error)=skri_core::author::record_activity(&store,&before,&body){eprintln!("Activity recording failed: {error}");}
    Ok(())
}

/// Повний конвеєр індексування (те саме, що `skri index`).
fn full_pipeline(store: &ProjectStore) -> CmdResult<()> {
    store.reindex().map_err(|e| e.to_string())?;
    // FQA14: sync_bible ПЕРЕД scan_project — manual-сутності мають існувати
    // до скану, інакше згадки досьє губляться на першому прогоні.
    bible::sync_bible(store).map_err(|e| e.to_string())?;
    indexer::scan_project(store).map_err(|e| e.to_string())?;
    bible::merge_auto_into_manual(store).map_err(|e| e.to_string())?;
    narrative::scan_dialogue(store).map_err(|e| e.to_string())?;
    Ok(())
}

/// QA-05: нотатки наявного досьє (тіло bible/*.md після frontmatter).
/// Потрібні, щоб «Прийняти варіант» у name-drift не стирала текст досьє.
fn existing_dossier_notes(store: &ProjectStore, canonical: &str) -> Option<String> {
    let bible_dir = store.root.join("bible");
    let entries = std::fs::read_dir(&bible_dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let raw = match std::fs::read_to_string(&path) {
            Ok(r) => r,
            Err(_) => continue, // нечитабельний файл не має переривати пошук
        };
        let parsed = frontmatter::parse(&raw);
        let name = parsed.meta.get("name").cloned().unwrap_or_default();
        // Rust to_lowercase замість eq_ignore_ascii_case: інакше кириличні
        // імена («МІРА» vs «міра») не збігаються — як і узгоджено в add_dossier.
        if name.to_lowercase() == canonical.to_lowercase() {
            return Some(parsed.body);
        }
    }
    None
}

/// QA-08: чи запущено Ollama локально (порт 11434 за замовчуванням).
/// Без зовнішніх залежностей: достатньо TCP-з'єднання — якщо порт приймає,
/// сервіс живий і локальні моделі готові.
#[derive(serde::Serialize, Clone, Debug)]
pub struct OllamaStatus {
    pub installed: bool,
}

#[tauri::command]
pub fn ollama_status() -> CmdResult<OllamaStatus> {
    use std::net::{SocketAddr, TcpStream};
    use std::time::Duration;
    let addr: SocketAddr = "127.0.0.1:11434"
        .parse()
        .map_err(|e| format!("адреса Ollama: {e}"))?;
    let installed = TcpStream::connect_timeout(&addr, Duration::from_millis(700)).is_ok();
    Ok(OllamaStatus { installed })
}

// --- Команди (invoke-інтерфейс) ---

/// 4 напрямки для онбордінгу: як CLI `print_directions` у main.rs,
/// описи збагачені даними presets::builtin_list().
#[tauri::command]
pub fn list_directions() -> Vec<Direction> {
    let builtins: Vec<(String, String)> = presets::builtin_list()
        .into_iter()
        .collect();
    let find = |id: &str| {
        builtins
            .iter()
            .find(|(n, _)| n == id)
            .map(|(_, d)| d.clone())
    };
    vec![
        Direction {
            id: "novelist-uk",
            title: "Романіст / вебновел",
            outcome: "Manuscript + живий Story Bible + name-drift + канон-конфлікти. Кінцева програма: редактор глав, що сам читає рукопис.",
            preset_info: find("novelist-uk"),
        },
        Direction {
            id: "game-narrative-uk",
            title: "Гейм-наратив",
            outcome: "dialogue/ з text-first нодами, bark-таблиці замість Excel, аудитор змінних, ліміти локалізації. Кінцева програма: студія діалогів із валідатором.",
            preset_info: find("game-narrative-uk"),
        },
        Direction {
            id: "animation-uk",
            title: "Сценарист анімації",
            outcome: "Show Bible з правилами світу, валідатор 20-хв епізоду (cold open + 2 turns + hook), мют-тест сцен. Кінцева програма: рев'юер епізодів.",
            preset_info: find("animation-uk"),
        },
        Direction {
            id: "note-taker-uk",
            title: "Нотатник / Zettelkasten",
            outcome: "Атомарні нотатки + композитор рукопису. Кінцева програма: база знань, що зшивається в тексти.",
            preset_info: find("note-taker-uk"),
        },
    ]
}

/// Кнопковий каталог моделей — те саме джерело, що й CLI `skri model menu`.
#[tauri::command]
pub fn model_catalog() -> CmdResult<serde_json::Value> {
    models::catalog_json()
        .map_err(|e| e.to_string())?
        .parse()
        .map_err(|e| format!("каталог моделей: {e}"))
}

/// Швидка перевірка папки: це проєкт skri? Який пресет/мова?
#[tauri::command]
pub fn project_info(root: String) -> CmdResult<serde_json::Value> {
    let store = open(&root)?;
    let settings = store.settings().map_err(|e| e.to_string())?;
    Ok(settings)
}

/// Реіндексація + скан + біблія: зведення як `skri index`.
#[tauri::command]
pub fn run_index(root: String) -> CmdResult<IndexReport> {
    let store = open(&root)?;
    let stats = store.reindex().map_err(|e| e.to_string())?;
    // FQA14: sync_bible ПЕРЕД scan_project (див. full_pipeline)
    let bib = bible::sync_bible(&store).map_err(|e| e.to_string())?;
    let scan = indexer::scan_project(&store).map_err(|e| e.to_string())?;
    let merged = bible::merge_auto_into_manual(&store).map_err(|e| e.to_string())?;
    Ok(IndexReport {
        docs: stats.docs,
        words: stats.words,
        reindexed: stats.reindexed,
        candidates: scan.candidates,
        mentions: scan.mentions,
        drift_groups: scan.drift_groups,
        entities: bib.entities,
        assertions: bib.assertions,
        conflicts: bib.conflicts,
        merged,
    })
}

/// Картки сутностей Story Bible (після конвеєра індексування).
#[tauri::command]
pub fn run_bible(root: String) -> CmdResult<Vec<EntityCardDto>> {
    let store = open(&root)?;
    full_pipeline(&store)?;
    let cards = bible::cards(&store).map_err(|e| e.to_string())?;
    // джерело кожної картки (manual = досьє автора, auto = знайдено в тексті)
    let mut sources: std::collections::HashMap<i64, String> = std::collections::HashMap::new();
    {
        let mut stmt = store
            .conn()
            .prepare("SELECT id, source FROM entities")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for (id, src) in rows.flatten() {
            sources.insert(id, src);
        }
    }
    Ok(cards
        .into_iter()
        .map(|c| {
            let source = sources
                .get(&c.entity_id)
                .cloned()
                .unwrap_or_else(|| "auto".to_string());
            // QA(FQA-17): manual-картки несуть нотатки автора (тіло bible/*.md),
            // щоб форма редагування ЗАПОВНЮВАЛА текст досьє, а не спорожняла.
            let notes = if source == "manual" {
                existing_dossier_notes(&store, &c.canonical).unwrap_or_default()
            } else {
                String::new()
            };
            EntityCardDto {
                entity_id: c.entity_id,
                entity_type: c.entity_type,
                canonical: c.canonical,
                aliases: c.aliases,
                mention_total: c.mention_total,
                source,
                docs: c
                    .docs
                    .into_iter()
                    .map(|(path, mentions)| DocHits { path, mentions })
                    .collect(),
                assertions: c
                    .assertions
                    .into_iter()
                    .map(|(attribute, value, doc)| AssertionDto { attribute, value, doc })
                    .collect(),
                notes,
            }
        })
        .collect())
}

/// Досьє автора: створити/перезаписати manual-картку Story Bible.
/// Перезапис іде за іменем (canonical_form, без урахування регістру).
/// Після збереження — реіндекс і синк біблії, щоб нова картка одразу
/// була у списку і брала участь у перевірках.
#[tauri::command]
pub fn add_dossier(
    root: String,
    name: String,
    aliases: Vec<String>,
    kind: String,
    notes: String,
) -> CmdResult<()> {
    persist_dossier(root, name, aliases, kind, notes, true)
}

/// Saving the editor form is an explicit replacement, including empty notes.
/// Accepting a name variant still uses add_dossier and preserves existing notes.
#[tauri::command(rename_all = "snake_case")]
pub fn save_dossier(root: String, name: String, aliases: Vec<String>, kind: String, notes: String, original_name: Option<String>) -> CmdResult<()> {
    if let Some(original) = original_name {
        let store = open(&root)?;
        bible::replace_manual_card(&store, &original, &bible::ManualCard {name, aliases, kind, notes}).map_err(|e|e.to_string())?;
        return full_pipeline(&store);
    }
    persist_dossier(root, name, aliases, kind, notes, false)
}

fn persist_dossier(root: String, name: String, aliases: Vec<String>, kind: String, notes: String, preserve_empty: bool) -> CmdResult<()> {
    let store = open(&root)?;
    // Перезапис іде по імені: беремо фактичну канонічну форму з БД
    // (без урахування регістру — lower() у SQLite ASCII-only, тому
    // звіряємо через Rust to_lowercase, щоб працювала й кирилиця).
    let resolved: String = {
        let mut stmt = store
            .conn()
            .prepare("SELECT canonical_form FROM entities")
            .map_err(|e| e.to_string())?;
        let rows: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        let want = name.to_lowercase();
        rows.into_iter()
            .find(|n| n.to_lowercase() == want)
            .unwrap_or_else(|| name.clone()) // імені ще нема — нове досьє
    };
    let exists = {
        // lower() у SQLite ASCII-only, тож для кирилиці звіряєм у Rust
        let mut stmt = store
            .conn()
            .prepare("SELECT canonical_form FROM entities")
            .map_err(|e| e.to_string())?;
        let all: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        let want = resolved.to_lowercase();
        all.iter().any(|n| n.to_lowercase() == want)
    };
    // QA-05: якщо нотатки порожні, а досьє вже існує — НЕ затираємо їх.
    // Так «Прийняти варіант» у name-drift додає псевдонім, не стираючи
    // текст досьє автора. Явно передані нотатки (навіть порожні у формі
    // редагування з непорожнім полем) поводяться як раніше.
    let notes = if preserve_empty && notes.trim().is_empty() && exists {
        existing_dossier_notes(&store, &resolved).unwrap_or_else(|| notes)
    } else {
        notes
    };
    let card = bible::ManualCard {
        name: resolved,
        aliases,
        kind,
        notes,
    };
    bible::add_manual_card(&store.root.to_string_lossy(), &card)
        .map_err(|e| format!("не вдалося зберегти досьє: {e}"))?;
    store.reindex().map_err(|e| e.to_string())?;
    // FQA14: свіжого досьє одразу перераховуємо (sync_bible → scan_project)
    bible::sync_bible(&store).map_err(|e| e.to_string())?;
    indexer::scan_project(&store).map_err(|e| e.to_string())?;
    Ok(())
}

/// Preserve the editor's version separately when the original changed outside
/// the application. The original file is never written by this command.
#[tauri::command]
pub fn save_doc_copy(root: String, title: String, body: String) -> CmdResult<DocBody> {
    let rel = new_doc(root.clone(), title)?;
    write_doc(root.clone(), rel.clone(), body)?;
    read_doc(root, rel)
}

/// Style-перевірки рукопису (повтори, довгі речення, канцелярит тощо).
/// Викликається кнопкою «Перевірити» після основних валідаторів.
#[tauri::command]
pub fn run_style(root: String) -> CmdResult<Vec<AlertDto>> {
    let alerts = skri_core::style::run_style_checks(&root).map_err(|e| e.to_string())?;
    Ok(alerts
        .into_iter()
        .map(|a| AlertDto {
            id: a.id,
            kind: a.kind,
            entity_id: a.entity_id,
            payload: a.payload,
        })
        .collect())
}

/// Drift-групи імен + усі невирішені алерти (drift + канон-конфлікти).
#[tauri::command]
pub fn run_drift(root: String) -> CmdResult<DriftReport> {
    let store = open(&root)?;
    store.reindex().map_err(|e| e.to_string())?;
    // FQA14: sync_bible ПЕРЕД scan_project (див. full_pipeline)
    bible::sync_bible(&store).map_err(|e| e.to_string())?;
    indexer::scan_project(&store).map_err(|e| e.to_string())?;
    let groups = drift::detect(store.conn()).map_err(|e| e.to_string())?;
    let mut alerts = Vec::new();
    let mut stmt = store
        .conn()
        .prepare("SELECT id, kind, entity_id, payload_json FROM alerts WHERE resolved=0 ORDER BY id")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<i64>>(2)?,
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    for row in rows.flatten() {
        let (id, kind, entity_id, payload_json) = row;
        let payload = serde_json::from_str(&payload_json).unwrap_or(serde_json::Value::Null);
        alerts.push(AlertDto { id, kind, entity_id, payload });
    }
    Ok(DriftReport { groups, alerts })
}

/// Матриця set/check/unset змінних діалогу (аудитор).
#[tauri::command]
pub fn var_audit(root: String) -> CmdResult<Vec<narrative::VarAudit>> {
    let store = open(&root)?;
    narrative::scan_dialogue(&store).map_err(|e| e.to_string())?;
    narrative::var_audit(&store).map_err(|e| e.to_string())
}

/// Bark-таблиця (тригер/умови/пріоритет/cooldown/варіанти).
#[tauri::command]
pub fn barks(root: String) -> CmdResult<Vec<narrative::Bark>> {
    let store = open(&root)?;
    narrative::scan_dialogue(&store).map_err(|e| e.to_string())?;
    narrative::barks(&store).map_err(|e| e.to_string())
}

/// Валідатор 20-хв епізоду + мют-тест + правила Show Bible.
/// `rel` — шлях епізоду відносно кореня проєкту (напр. "manuscript/ep01.md").
#[tauri::command]
pub fn episode_validate(root: String, rel: String) -> CmdResult<EpisodeReport> {
    let store = open(&root)?;
    document_path(&store, &rel.replace('\\', "/"))?;
    let body = indexer::read_body(&store, &rel).map_err(|e| e.to_string())?;
    let fmt = animation::EpisodeFormat::default();
    let check = animation::validate_episode(&body, &fmt);
    let mute = animation::mute_test(&body);
    let rule_hits = animation::check_bible_rules(&store, &body).map_err(|e| e.to_string())?;
    let rule_hits_structured =
        animation::check_bible_rules_structured(&store, &body).map_err(|e| e.to_string())?;
    Ok(EpisodeReport { check, mute, rule_hits, rule_hits_structured })
}

/// Зберегти вибір моделі задачі (кнопка в каталозі) → .skri/settings.json.
#[tauri::command]
pub fn set_model(root: String, task: String, model: String, auto: bool) -> CmdResult<()> {
    let store = open(&root)?;
    store.set_model(&task, &model, auto).map_err(|e| e.to_string())
}

// --- Редактор: документи manuscript/ ---

#[derive(serde::Serialize, Clone, Debug)]
pub struct DocDto {
    pub path: String,
    pub title: String,
    pub word_count: i64,
    pub mtime: i64,
}

/// Список глав manuscript/ (зі свіжою реіндексацією — індекс похідний від файлів).
#[tauri::command]
pub fn list_docs(root: String) -> CmdResult<Vec<DocDto>> {
    let store = open(&root)?;
    store.reindex().map_err(|e| e.to_string())?;
    let mut stmt = store
        .conn()
        .prepare(
            "SELECT path, COALESCE(title,''), COALESCE(word_count,0), COALESCE(mtime,0)
             FROM docs WHERE kind='manuscript'",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(DocDto {
                path: r.get(0)?,
                title: {
                    let t: String = r.get(1)?;
                    if t.is_empty() {
                        r.get::<_, String>(0)?
                            .rsplit('/')
                            .next()
                            .unwrap_or("")
                            .trim_end_matches(".md")
                            .to_string()
                    } else {
                        t
                    }
                },
                word_count: r.get(2)?,
                mtime: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let order = skri_core::documents::chapter_order_key;
    let mut docs: Vec<DocDto> = rows.flatten().collect();
    docs.sort_by(|a, b| order(&a.path).cmp(&order(&b.path)));
    Ok(docs)
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct DocBody {
    pub path: String,
    pub title: String,
    /// тіло БЕЗ frontmatter
    pub body: String,
    pub has_frontmatter: bool,
    /// пари ключ=значення з frontmatter (тільки для показу)
    pub meta: Vec<(String, String)>,
    /// абсолютний корінь проєкту, з якого прочитано главу.
    /// QA-10: фронт звіряє його з поточним root перед збереженням —
    /// глава з іншого проєкту не має права перезаписатися.
    pub project_root: String,
}

/// Прочитати главу: тіло без frontmatter + метадані для заголовка.
#[tauri::command]
pub fn read_doc(root: String, rel: String) -> CmdResult<DocBody> {
    let store = open(&root)?;
    let rel = rel.replace('\\', "/");
    document_path(&store, &rel)?;
    let parsed = skri_core::documents::read(&store.root, &rel).map_err(|e| e.to_string())?;
    let title = parsed
        .meta
        .get("title")
        .cloned()
        .unwrap_or_else(|| {
            rel.rsplit('/')
                .next()
                .unwrap_or(&rel)
                .trim_end_matches(".md")
                .to_string()
        });
    Ok(DocBody {
        path: rel,
        title,
        body: parsed.body,
        has_frontmatter: !parsed.meta.is_empty(),
        meta: parsed.meta.into_iter().collect(),
        project_root: store.root.to_string_lossy().to_string(),
    })
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ChapterPlan {
    pub synopsis: String,
    pub stage: String,
    pub goal: u32,
}

#[tauri::command]
pub fn chapter_plan(root: String, rel: String) -> CmdResult<ChapterPlan> {
    let store = open(&root)?;
    let rel = rel.replace('\\', "/");
    document_path(&store, &rel)?;
    let fields = skri_core::documents::sidecar(&store.root, &rel).map_err(|e| e.to_string())?;
    match fields.get("writer_plan") {
        Some(raw) => serde_json::from_str(raw).map_err(|e| e.to_string()),
        None => Ok(ChapterPlan { synopsis: String::new(), stage: "draft".into(), goal: 0 }),
    }
}

/// Optimistic concurrency: never silently replace another window's plan.
#[tauri::command]
pub fn save_chapter_plan(root: String, rel: String, plan: ChapterPlan, expected: ChapterPlan) -> CmdResult<ChapterPlan> {
    if plan.goal > 1_000_000 || plan.synopsis.chars().count() > 10_000
        || !["idea", "draft", "revision", "done"].contains(&plan.stage.as_str()) {
        return Err("Invalid chapter plan".into());
    }
    let rel = rel.replace('\\', "/");
    if chapter_plan(root.clone(), rel.clone())? != expected {
        return Err("PLAN_CONFLICT".into());
    }
    let store = open(&root)?;
    skri_core::documents::update(&store.root, &rel, &[("writer_plan", serde_json::to_string(&plan).map_err(|e| e.to_string())?)])
        .map_err(|e| e.to_string())?;
    Ok(plan)
}

/// Зберегти тіло глави: frontmatter ПЕРЕЗАПИСУЄТЬСЯ БЕЗ ЗМІН (хірургічний
/// сплайсинг — перечитуємо файл на момент збереження і не чіпаємо header-блок).
///
/// QA-10 (ізоляція проєктів): `rel` мусить бути відносним шляхом ВСЕРЕДИНІ
/// поточного кореня — абсолютні шляхи, `..` і корінь диска відмовляються до
/// будь-якого читання, тож глава з іншого проєкту фізично не може
/// перезаписати файл у цьому (або будь-якому чужому) дереві.
#[tauri::command]
pub fn write_doc(root: String, rel: String, body: String) -> CmdResult<()> {
    let store = open(&root)?;
    let rel = rel.replace('\\', "/");
    let path = document_path(&store, &rel)?;
    let raw = std::fs::read_to_string(&path)
        .map_err(|e| format!("не вдалося прочитати {rel}: {e}"))?;
    // QA-01: гарантований перенос рядка після закриваючого `---` перед тілом
    // (тіло без початкового порожнього рядка не зливається з роздільником
    // у `---# ...`, що робило файл непарсуваним).
    let plain = rel.to_lowercase().ends_with(".txt");
    let out = if plain { body.clone() } else { frontmatter::splice_body(&raw, &body) };
    if !plain && !frontmatter::title_preserved(&raw, &out) {
        return Err("Збереження скасовано: пошкоджені службові поля.".into());
    }
    // Keep the previous complete file before replacing it. A failed write or
    // rename leaves the original intact; no truncate-in-place window.
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?.as_nanos();
    let backups = store.root.join(".skri/backups");
    std::fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
    let backup = backups.join(format!("{stamp}-{}.md", path.file_stem().unwrap_or_default().to_string_lossy()));
    std::fs::write(&backup, &raw).map_err(|e| format!("не вдалося зберегти резервну копію: {e}"))?;
    let temp = path.with_extension(format!("{stamp}.saving"));
    let result = (|| -> std::io::Result<()> {
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&temp)?;
        file.write_all(out.as_bytes())?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&temp, &path)
    })();
    if let Err(e) = result {
        let _ = std::fs::remove_file(&temp);
        return Err(format!("не вдалося записати {rel}: {e}"));
    }
    // Захисний інваріант QA-01: перечитуємо записане — frontmatter має
    // парситися як і раніше (title не загублено). Інакше — відкат і
    // людська помилка замість пошкодженого файла.
    let check = std::fs::read_to_string(&path)
        .map_err(|e| format!("не вдалося перечитати {rel}: {e}"))?;
    if !plain && !frontmatter::title_preserved(&raw, &check) {
        let _ = std::fs::write(&path, &raw); // відкат до попереднього стану
        return Err(format!(
            "Збереження скасовано: після запису frontmatter «{rel}» більше не читається (title втрачено). Файл повернуто без змін — перевірте, чи перший рядок тексту глави не зливається з роздільником."
        ));
    }
    // індекс = відображення файлів: оновлюємо docs/FTS одразу після збереження
    store.reindex().map_err(|e| e.to_string())?;
    Ok(())
}

/// Створити нову главу: manuscript/NNN-назва.md з шаблоном frontmatter
/// (title + pub_status: draft). Повертає шлях новоствореного файла.
#[tauri::command]
pub fn new_doc(root: String, title: String) -> CmdResult<String> {
    let store = open(&root)?;
    let plain = store.settings().map_err(|e| e.to_string())?["storage"] == "plain-text";
    let dir = if plain { store.root.clone() } else { store.root.join("manuscript") };
    std::fs::create_dir_all(&dir).map_err(|e| format!("не вдалося створити manuscript/: {e}"))?;
    // наступний номер: максимум ведучих цифр наявних імен файлів
    let mut max_n: usize = 0;
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let digits: String = name.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(n) = digits.parse::<usize>() {
                max_n = max_n.max(n);
            }
        }
    }
    // безпечне ім'я файла: заборонені для Windows символи → дефіс, перенос рядка → пробіл
    let safe: String = title
        .trim()
        .replace(['\r', '\n'], " ")
        .chars()
        .map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { '-' } else { c })
        .collect();
    let safe = safe.trim().trim_matches('-').trim().to_string();
    let ext = if plain { "txt" } else { "md" };
    let fname = if safe.is_empty() {
        format!("{:03}.{ext}", max_n + 1)
    } else {
        format!("{:03}-{}.{ext}", max_n + 1, safe)
    };
    let rel = if plain { fname } else { format!("manuscript/{fname}") };
    let clean_title = title.trim().replace(['\r', '\n'], " ");
    let body = if plain { String::new() } else { format!("---\ntitle: {clean_title}\npub_status: draft\n---\n\n# {clean_title}\n\n") };
    std::fs::write(store.root.join(&rel), body)
        .map_err(|e| format!("не вдалося створити {rel}: {e}"))?;
    if plain { skri_core::documents::update(&store.root, &rel, &[("title", clean_title), ("pub_status", "draft".into())]).map_err(|e| e.to_string())?; }
    store.reindex().map_err(|e| e.to_string())?;
    Ok(rel)
}

// --- Онбордінг: пресети і створення проєкту ---

#[derive(serde::Serialize, Clone, Debug)]
pub struct PresetDto {
    pub id: String,
    pub desc: String,
}

/// Вбудовані пресети (для вибору при створенні проєкту).
#[tauri::command]
pub fn list_presets() -> Vec<PresetDto> {
    presets::builtin_list()
        .into_iter()
        .map(|(id, desc)| PresetDto { id, desc })
        .collect()
}

/// Створити новий проєкт у папці (пресет + мова uk).
#[tauri::command]
pub fn init_project(root: String, preset: String) -> CmdResult<()> {
    ProjectStore::init(std::path::Path::new(&root), &preset, "uk")
        .map(|_| ())
        .map_err(|e| format!("не вдалося створити проєкт: {e}"))
}

// --- Реліз: kanban + прогноз буфера ---

#[derive(serde::Serialize, Clone, Debug)]
pub struct ChapterDto {
    pub doc_path: String,
    pub title: String,
    pub order: i64,
    pub status: String,
    pub pub_date: Option<i64>,
    pub platforms: Vec<String>,
    pub word_count: i64,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct ReleaseColumnDto {
    pub status: String,
    pub chapters: Vec<ChapterDto>,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct ForecastDto {
    pub window: usize,
    pub words_per_day: f64,
    pub samples: usize,
    pub buffer_chapters: usize,
    pub buffer_words: i64,
    pub days_per_chapter: f64,
    pub days_left: Option<f64>,
    pub exhaustion_date: Option<String>,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct ReleaseBoard {
    pub columns: Vec<ReleaseColumnDto>,
    pub forecast: ForecastDto,
}

/// Kanban-колонки + прогноз буфера (release::kanban + release::forecast).
#[tauri::command]
pub fn release_board(root: String) -> CmdResult<ReleaseBoard> {
    let store = open(&root)?;
    let kan = release::kanban(&store).map_err(|e| e.to_string())?;
    let fc = release::forecast(&store, 7).map_err(|e| e.to_string())?;
    Ok(ReleaseBoard {
        columns: kan
            .columns
            .into_iter()
            .map(|(status, chapters)| ReleaseColumnDto {
                status,
                chapters: chapters
                    .into_iter()
                    .map(|c| ChapterDto {
                        doc_path: c.doc_path,
                        title: c.title,
                        order: c.order,
                        status: c.status,
                        pub_date: c.pub_date,
                        platforms: c.platforms,
                        word_count: c.word_count,
                    })
                    .collect(),
            })
            .collect(),
        forecast: ForecastDto {
            window: fc.window,
            words_per_day: fc.words_per_day,
            samples: fc.samples,
            buffer_chapters: fc.buffer_chapters,
            buffer_words: fc.buffer_words,
            days_per_chapter: fc.days_per_chapter,
            days_left: fc.days_left,
            exhaustion_date: fc.exhaustion_date,
        },
    })
}

/// Перехід статусу глави (пише pub_status прямо у frontmatter файлу).
/// FQA-06: rename_all = "snake_case" — Tauri 2 за замовчуванням очікує
/// camelCase аргументи (pubDate), тож JS-ключ `pub_date` мовчно губився
/// (None) і дата «Заплановано» не зберігалася. З snake_case JS і Rust
/// домовляються про однакові імена.
#[tauri::command(rename_all = "snake_case")]
pub fn release_set_status(
    root: String,
    rel: String,
    status: String,
    pub_date: Option<String>,
) -> CmdResult<()> {
    let store = open(&root)?;
    document_path(&store, &rel.replace('\\', "/"))?;
    release::set_status(&store, &rel, &status, pub_date.as_deref(), &[])
        .map_err(|e| e.to_string())
}

// --- Мета алертів: людські назви/пояснення/дії для UI (uk/en/ru) ---
//
// Джерело правди — crates/skri-core/src/alerts_meta.rs (pub fn catalog_json):
// поля kind/severity/title_uk..action_ru. UI НЕ дублює ці тексти в js
// (лише emergency-фолбек, якщо команда недоступна — старий бінарі).

/// Каталог видів алертів людською мовою — для карток на екрані
/// «Знайдені проблеми». Серйозність: problem = треба виправити,
/// tip = порада, на яку варто глянути.
#[tauri::command]
pub fn get_alerts_meta() -> CmdResult<serde_json::Value> {
    Ok(skri_core::alerts_meta::catalog_json())
}

// --- «Перевірити»: конвеєр indexer+bible+drift+валідатори ---

#[derive(serde::Serialize, Clone, Debug)]
pub struct CheckReport {
    pub docs: usize,
    pub words: usize,
    pub candidates: usize,
    pub mentions: usize,
    pub entities: usize,
    /// QA-07 (чесні підсумки): скільки з entities — досьє автора (manual)
    pub entities_manual: usize,
    /// ...а скільки знайдено в тексті автоматично (auto)
    pub entities_auto: usize,
    /// QA-07: «глав» у підсумку = ЛИШЕ manuscript, а не всі md-доки проєкту
    pub manuscript_docs: usize,
    pub assertions: usize,
    pub conflicts: usize,
    pub merged: usize,
    pub drift_groups: usize,
    /// глави без жодного time-маркера (попередження, не алерт)
    pub timeline_missing: Vec<(String, i64)>,
    /// УСІ невирішені алерти з усіх валідаторів (drift, канон, stats, timeline, crosspost, ...)
    pub alerts: Vec<AlertDto>,
}

/// Повний прогін перевірки: реіндекс → скан → біблія → merge → діалоги →
/// drift → stats → timeline → crosspost; повертає зведення і всі алерти.
#[tauri::command]
pub fn run_checks(root: String) -> CmdResult<CheckReport> {
    let store = open(&root)?;
    let st = store.reindex().map_err(|e| e.to_string())?;
    // FQA14: sync_bible ПЕРЕД scan_project (див. full_pipeline)
    let bib = bible::sync_bible(&store).map_err(|e| e.to_string())?;
    let scan = indexer::scan_project(&store).map_err(|e| e.to_string())?;
    let merged = bible::merge_auto_into_manual(&store).map_err(|e| e.to_string())?;
    narrative::scan_dialogue(&store).map_err(|e| e.to_string())?;
    let groups = drift::detect(store.conn()).map_err(|e| e.to_string())?;
    stats::rebuild(&store).map_err(|e| e.to_string())?;
    let tv = timeline::validate(&store).map_err(|e| e.to_string())?;
    let _stale = crosspost::check_stale(&store).map_err(|e| e.to_string())?;
    // QA-02: рушій фактів досьє — без нього кнопка «Перевірити» не бачить
    // конфліктів віку/очей (CLI `skri facts` працював, а UI — ні)
    facts::rebuild(&store).map_err(|e| e.to_string())?;
    skri_core::style::run_style_checks(&root).map_err(|e| e.to_string())?;

    let mut alerts = Vec::new();
    let mut stmt = store
        .conn()
        .prepare("SELECT id, kind, entity_id, payload_json FROM alerts WHERE resolved=0 ORDER BY kind, id")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<i64>>(2)?,
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    for row in rows.flatten() {
        let (id, kind, entity_id, payload_json) = row;
        let payload = serde_json::from_str(&payload_json).unwrap_or(serde_json::Value::Null);
        alerts.push(AlertDto { id, kind, entity_id, payload });
    }
    // QA-07: чесний підсумок — manual/auto окремо, «глави» = лише manuscript
    let (entities_manual, entities_auto) = {
        let mut stmt = store
            .conn()
            .prepare("SELECT source, COUNT(*) FROM entities GROUP BY source")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;
        let mut m = 0usize;
        let mut a = 0usize;
        for (src, n) in rows.flatten() {
            if src == "manual" {
                m += n as usize;
            } else {
                a += n as usize;
            }
        }
        (m, a)
    };
    let manuscript_docs: usize = store
        .conn()
        .query_row(
            "SELECT COUNT(*) FROM docs WHERE kind='manuscript'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map(|n| n as usize)
        .map_err(|e| e.to_string())?;
    Ok(CheckReport {
        docs: st.docs,
        words: st.words,
        candidates: scan.candidates,
        mentions: scan.mentions,
        entities: bib.entities,
        entities_manual,
        entities_auto,
        manuscript_docs,
        assertions: bib.assertions,
        conflicts: bib.conflicts,
        merged,
        drift_groups: groups.len(),
        timeline_missing: tv.missing,
        alerts,
    })
}

// --- Фічі 0.4.0: історія версій, перейменування, порядок глав, зворотні посилання ---

#[derive(serde::Serialize, Clone, Debug)]
pub struct VersionDto {
    /// мітка резервної копії (наносекунди від epoch, числом рядком:
    /// JS-number втрачає точність понад 2^53, тож віддаємо рядком)
    pub stamp: String,
    /// ім'я файла резервної копії в .skri/backups
    pub file: String,
    /// розмір у байтах
    pub size: u64,
}

#[derive(serde::Serialize, Clone, Debug)]
pub struct BacklinkDto {
    /// rel-шлях документа, що містить посилання
    pub from: String,
    /// назва того документа (для показу)
    pub title: String,
    /// текст навколо посилання (пробіли стиснуті; «…» позначає обрізання)
    pub snippet: String,
    /// true, коли кілька документів носять ту саму цільову назву
    pub ambiguous: bool,
}

/// Перелічити всі md/txt-документи рекурсивно (rel-шляхи через '/',
/// відсортовані). Ті самі пропуски, що в reindex: .skri, .git, exports.
fn walk_docs(root: &std::path::Path) -> Vec<String> {
    fn walk(dir: &std::path::Path, root: &std::path::Path, out: &mut Vec<String>) {
        let rd = match std::fs::read_dir(dir) {
            Ok(rd) => rd,
            Err(_) => return,
        };
        for entry in rd.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if path.is_dir() {
                if matches!(name.as_str(), ".skri" | ".git" | "exports") {
                    continue;
                }
                walk(&path, root, out);
            } else if matches!(
                path.extension().and_then(|e| e.to_str()),
                Some("md") | Some("txt")
            ) {
                if let Ok(rel) = path.strip_prefix(root) {
                    out.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    let mut out = Vec::new();
    walk(root, root, &mut out);
    out.sort();
    out
}

/// Відображувана назва документа: title у frontmatter (або name досьє),
/// інакше stem файла — той самий фолбек, що в list_docs/read_doc.
fn doc_display_title(root: &std::path::Path, rel: &str) -> String {
    let stem = rel
        .rsplit('/')
        .next()
        .unwrap_or(rel)
        .trim_end_matches(".md")
        .trim_end_matches(".txt")
        .to_string();
    let parsed = skri_core::documents::read(root, rel);
    parsed
        .ok()
        .and_then(|p| {
            p.meta
                .get("title")
                .cloned()
                .or_else(|| p.meta.get("name").cloned())
        })
        .filter(|t| !t.trim().is_empty())
        .unwrap_or(stem)
}

/// Офсети внутрішнього тексту всіх wiki-посилань [[…]] у тексті:
/// (початок цілі, кінець цілі). пошук іде до першого «]]», як в Obsidian.
fn find_wiki_links(text: &str) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut search_from = 0;
    while let Some(rel) = text[search_from..].find("[[") {
        let open = search_from + rel;
        if let Some(close) = text[open + 2..].find("]]") {
            out.push((open + 2, open + 2 + close));
            search_from = open + 2 + close + 2;
        } else {
            break;
        }
    }
    out
}

/// Безпечний stem файла з назви — та сама санітизація, що в new_doc.
fn safe_stem(title: &str) -> String {
    let s: String = title
        .replace(['\r', '\n'], " ")
        .chars()
        .map(|c| {
            if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '-'
            } else {
                c
            }
        })
        .collect();
    s.trim().trim_matches('-').trim().to_string()
}

/// ("001", "назва") для stem-подібних "001-назва"; інакше ("", stem).
fn split_stem(stem: &str) -> (&str, &str) {
    let digits_len = stem.chars().take_while(|c| c.is_ascii_digit()).count();
    if digits_len == 0 {
        ("", stem)
    } else {
        let rest = &stem[digits_len..];
        let digits = &stem[..digits_len];
        (digits, rest.strip_prefix('-').unwrap_or(rest))
    }
}

/// Замінити ПЕРШИЙ заголовок тіла, що дорівнює old_title (регістр не
/// важливий, з trim), на new_title. Решта рядків — байт-в-байт.
fn update_first_heading(body: &str, old_title: &str, new_title: &str) -> String {
    let old_lower = old_title.trim().to_lowercase();
    if old_lower.is_empty() {
        return body.to_string();
    }
    let lines: Vec<&str> = body.split('\n').collect();
    for (i, line) in lines.iter().enumerate() {
        let bare = line.trim_end_matches('\r');
        let trimmed = bare.trim_start();
        let hashes = trimmed.len() - trimmed.trim_start_matches('#').len();
        if hashes == 0 {
            continue;
        }
        let text = trimmed[hashes..].trim();
        if text.to_lowercase() != old_lower {
            continue;
        }
        let cr = if line.ends_with('\r') { "\r" } else { "" };
        let new_line = format!("{} {new_title}{cr}", "#".repeat(hashes));
        let mut out = String::with_capacity(body.len());
        for (j, l) in lines.iter().enumerate() {
            out.push_str(if j == i { &new_line } else { l });
            if j + 1 < lines.len() {
                out.push('\n');
            }
        }
        return out;
    }
    body.to_string()
}

/// Замінити/додати рядок `title:` у frontmatter; решта header-блоку
/// зберігається байт-в-байт (включно з іншими ключами й переносами).
fn replace_frontmatter_title(raw: &str, title: &str) -> String {
    let parsed = frontmatter::parse(raw);
    if parsed.body_start == 0 {
        // frontmatter немає — створити з одним title
        return format!("---\ntitle: {title}\n---\n\n{raw}");
    }
    let (header, body) = raw.split_at(parsed.body_start);
    let lines: Vec<&str> = header.split('\n').collect();
    let has_title = lines
        .iter()
        .any(|l| l.trim_end_matches('\r').trim().to_lowercase().starts_with("title:"));
    let mut out = String::with_capacity(raw.len() + title.len());
    let mut inserted = false;
    for (i, line) in lines.iter().enumerate() {
        let cr = if line.ends_with('\r') { "\r" } else { "" };
        let is_title_line = line
            .trim_end_matches('\r')
            .trim()
            .to_lowercase()
            .starts_with("title:");
        if !inserted && is_title_line {
            out.push_str(&format!("title: {title}{cr}"));
            inserted = true;
        } else {
            out.push_str(line);
            if !inserted && !has_title && i == 0 {
                out.push('\n');
                out.push_str(&format!("title: {title}{cr}"));
                inserted = true;
            }
        }
        if i + 1 < lines.len() {
            out.push('\n');
        }
    }
    out.push_str(body);
    out
}

/// Перенести ключі метаданих .skri/documents.json (txt-глави тримають
/// метадані за rel-шляхом — перейменування/перестановка мусить рухати запис).
fn rename_documents_keys(
    root: &std::path::Path,
    moves: &[(String, String)],
) -> CmdResult<()> {
    let path = root.join(".skri/documents.json");
    if !path.exists() {
        return Ok(());
    }
    let raw =
        std::fs::read_to_string(&path).map_err(|e| format!("не вдалося прочитати documents.json: {e}"))?;
    let mut all: serde_json::Map<String, serde_json::Value> =
        serde_json::from_str(&raw).map_err(|e| format!("пошкоджений documents.json: {e}"))?;
    let mut changed = false;
    // Stage all values before reinsertion: reordering equal-titled chapters
    // can swap paths, so inserting early would overwrite the next source.
    let staged: Vec<_> = moves.iter().filter_map(|(from, to)|
        all.remove(from.as_str()).map(|value| (to.clone(), value))).collect();
    for (to, value) in staged { all.insert(to, value); changed = true; }
    if changed {
        let temp = path.with_extension("json.saving");
        let pretty = serde_json::to_string_pretty(&all)
            .map_err(|e| format!("пошкоджений documents.json: {e}"))?;
        std::fs::write(&temp, pretty)
            .map_err(|e| format!("не вдалося записати documents.json: {e}"))?;
        std::fs::rename(temp, path).map_err(|e| format!("не вдалося закрити documents.json: {e}"))?;
    }
    Ok(())
}

/// У всіх документах, крім skip_rel, замінити wiki-посилання [[стара
/// назва]] → [[new_title]] (цілі порівнюються після trim і to_lowercase;
/// аліас «[[стара|підпис]]» зберігається). Рядок, що не змінився, не
/// переписується — переноски CRLF лишаються недоторканими.
fn update_wiki_links(
    root: &std::path::Path,
    old_keys: &[String],
    new_title: &str,
    skip_rel: &str,
) -> CmdResult<()> {
    let old_lower: Vec<String> = old_keys.iter().map(|k| k.to_lowercase()).collect();
    let canonical_root = root.canonicalize().map_err(|e| e.to_string())?;
    for rel in walk_docs(root) {
        if rel == skip_rel {
            continue;
        }
        let abs = root.join(&rel);
        if !abs.canonicalize().map(|path| path.starts_with(&canonical_root)).unwrap_or(false) {
            continue; // never rewrite a linked file outside this book
        }
        let raw = match std::fs::read_to_string(&abs) {
            Ok(x) => x,
            Err(_) => continue,
        };
        let links = find_wiki_links(&raw);
        let mut out = String::with_capacity(raw.len());
        let mut last = 0;
        let mut changed = false;
        for (s, e) in links {
            let inner = &raw[s..e];
            let target = inner.split('|').next().unwrap_or(inner).trim();
            if !old_lower.iter().any(|k| *k == target.to_lowercase()) {
                continue;
            }
            out.push_str(&raw[last..s]);
            let new_inner = match inner.split_once('|') {
                Some((_, alias)) => format!("{new_title}|{alias}"),
                None => new_title.to_string(),
            };
            // s/e delimit the content, not the surrounding [[ and ]].
            out.push_str(&new_inner);
            last = e;
            changed = true;
        }
        if changed {
            out.push_str(&raw[last..]);
            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .map_err(|e| e.to_string())?.as_nanos();
            let backups = root.join(".skri/backups");
            std::fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
            let stem = abs.file_stem().unwrap_or_default().to_string_lossy();
            let ext = abs.extension().unwrap_or_default().to_string_lossy();
            std::fs::write(backups.join(format!("{stamp}-{stem}.{ext}")), &raw)
                .map_err(|e| format!("не вдалося зберегти попередній текст {rel}: {e}"))?;
            let temporary = abs.with_extension(format!("{stamp}.saving"));
            std::fs::write(&temporary, &out)
                .map_err(|e| format!("не вдалося оновити посилання у {rel}: {e}"))?;
            std::fs::rename(temporary, &abs)
                .map_err(|e| format!("не вдалося завершити оновлення посилань у {rel}: {e}"))?;
        }
    }
    Ok(())
}

/// Сніпет навколо посилання: до ~80 знаків з кожного боку, пробіли
/// стиснуті в одинарні; «…» позначає обрізаний край.
fn snippet_around(text: &str, s: usize, e: usize) -> String {
    let mut start = s.saturating_sub(80);
    while start < s && !text.is_char_boundary(start) {
        start += 1;
    }
    let mut end = (e + 80).min(text.len());
    while end > e && !text.is_char_boundary(end) {
        end -= 1;
    }
    let mut snip: String = text[start..end].split_whitespace().collect::<Vec<_>>().join(" ");
    if start > 0 {
        snip = format!("… {snip}");
    }
    if end < text.len() {
        snip = format!("{snip} …");
    }
    snip
}

/// Історія версій глави: резервні копії .skri/backups, які write_doc
/// створює як «{stamp}-{stem}.md» перед заміною файла. Найновіші — перші.
/// Копії досьє («dossier-{stamp}-…») навмисне не рахуються: у них
/// префікс не числовий.
#[tauri::command(rename_all = "snake_case")]
pub fn list_versions(root: String, path: String) -> CmdResult<Vec<VersionDto>> {
    let store = open(&root)?;
    let rel = path.replace('\\', "/");
    let doc = document_path(&store, &rel)?;
    let stem = doc
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let suffix = format!("-{stem}.md");
    let mut out = Vec::new();
    if let Ok(rd) = std::fs::read_dir(store.root.join(".skri/backups")) {
        for entry in rd.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let Some(prefix) = name.strip_suffix(&suffix) else { continue };
            if prefix.is_empty() || !prefix.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            out.push(VersionDto {
                stamp: prefix.to_string(),
                file: name,
                size,
            });
        }
    }
    out.sort_by(|a, b| {
        b.stamp
            .parse::<u128>()
            .unwrap_or(0)
            .cmp(&a.stamp.parse::<u128>().unwrap_or(0))
            .then_with(|| a.file.cmp(&b.file))
    });
    Ok(out)
}

/// Відновити версію В КОПІЮ поруч з оригіналом (поточний файл не
/// перезаписується): «{stem} (версія {stamp}).{ext}», колізії — лічильником.
/// Повертає rel-шлях нової копії; копія одразу потрапляє в індекс.
#[tauri::command(rename_all = "snake_case")]
pub fn restore_version(root: String, path: String, file: String) -> CmdResult<String> {
    let store = open(&root)?;
    let rel = path.replace('\\', "/");
    let doc = document_path(&store, &rel)?;
    ensure_rel_inside_root(&file)?;
    let backup = store.root.join(".skri/backups").join(&file);
    if !backup.is_file() {
        return Err(format!("версію «{file}» не знайдено серед резервних копій"));
    }
    let data = std::fs::read(&backup)
        .map_err(|e| format!("не вдалося прочитати резервну копію {file}: {e}"))?;
    let stem = doc
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = doc
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("md")
        .to_string();
    let parent = doc
        .parent()
        .ok_or_else(|| "не вдалося визначити папку глави".to_string())?;
    let label: String = file.chars().take_while(|c| c.is_ascii_digit()).collect();
    let label = if label.is_empty() {
        file.trim_end_matches(".md").to_string()
    } else {
        label
    };
    let mut candidate = parent.join(format!("{stem} (версія {label}).{ext}"));
    let mut n = 2;
    while candidate.exists() {
        candidate = parent.join(format!("{stem} (версія {label}) ({n}).{ext}"));
        n += 1;
    }
    std::fs::write(&candidate, &data)
        .map_err(|e| format!("не вдалося створити копію версії: {e}"))?;
    let root_can = store.root.canonicalize().map_err(|e| e.to_string())?;
    let cand_can = candidate.canonicalize().map_err(|e| e.to_string())?;
    let new_rel = cand_can
        .strip_prefix(&root_can)
        .map_err(|_| "копія версії опинилася поза проєктом".to_string())?
        .to_string_lossy()
        .replace('\\', "/");
    store.reindex().map_err(|e| e.to_string())?;
    Ok(new_rel)
}

/// Перейменувати главу: файл + title у frontmatter (у txt-книзі —
/// метадані .skri/documents.json), перший заголовок тіла «# стара назва»
/// і wiki-посилання [[стара назва]] в інших документах (регістр не
/// важливий, аліаси зберігаються). Нумерацію файла (NNN-) збережено —
/// порядок глав не чіпається; резервна копія старому вмісту пишеться під
/// НОВИМ stem, тож історія версій супроводжує перейменовану главу.
/// Повертає новий rel-шлях.
#[tauri::command(rename_all = "snake_case")]
pub fn rename_doc(root: String, path: String, new_title: String) -> CmdResult<String> {
    let store = open(&root)?;
    let rel = path.replace('\\', "/");
    let doc = document_path(&store, &rel)?;
    let clean = new_title
        .trim()
        .replace(['\r', '\n'], " ")
        .trim()
        .to_string();
    if clean.is_empty() {
        return Err("порожня назва глави".into());
    }
    let safe = safe_stem(&clean);
    if safe.is_empty() {
        return Err("назва складається лише з неприпустимих символів".into());
    }
    let old_stem = doc
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = doc
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("md")
        .to_string();
    let (prefix, _) = split_stem(&old_stem);
    let new_stem = if prefix.is_empty() {
        safe.clone()
    } else {
        format!("{prefix}-{safe}")
    };
    let parent_rel = match rel.rsplit_once('/') {
        Some((p, _)) => p.to_string(),
        None => String::new(),
    };
    let new_rel = if parent_rel.is_empty() {
        format!("{new_stem}.{ext}")
    } else {
        format!("{parent_rel}/{new_stem}.{ext}")
    };
    if new_rel != rel && store.root.join(&new_rel).exists() {
        return Err(format!("глава «{new_rel}» уже існує"));
    }
    let old_title = doc_display_title(&store.root, &rel);
    let raw = std::fs::read_to_string(&doc)
        .map_err(|e| format!("не вдалося прочитати {rel}: {e}"))?;
    let plain = ext.eq_ignore_ascii_case("txt");
    let mut old_keys = vec![old_title.clone(), old_stem.clone()];
    let (_, old_rest) = split_stem(&old_stem);
    if !old_rest.is_empty() && old_rest != old_stem.as_str() {
        old_keys.push(old_rest.to_string());
    }
    if plain {
        std::fs::rename(&doc, store.root.join(&new_rel))
            .map_err(|e| format!("не вдалося перейменувати файл: {e}"))?;
        rename_documents_keys(&store.root, &[(rel.clone(), new_rel.clone())])?;
        skri_core::documents::update(&store.root, &new_rel, &[("title", clean.clone())])
            .map_err(|e| format!("не вдалося оновити title метаданих: {e}"))?;
    } else {
        let mut new_raw = replace_frontmatter_title(&raw, &clean);
        let parsed2 = frontmatter::parse(&new_raw);
        if parsed2.meta.get("title").map(|t| t.as_str()) != Some(clean.as_str()) {
            return Err("не вдалося оновити title у frontmatter".into());
        }
        let head = &new_raw[..parsed2.body_start];
        let tail = update_first_heading(&new_raw[parsed2.body_start..], &old_title, &clean);
        new_raw = format!("{head}{tail}");
        // історія версій супроводжує перейменування: копія старого
        // вмісту ховається під ім'ям НОВОГО stem (write_doc так само)
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_nanos();
        let backups = store.root.join(".skri/backups");
        std::fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
        let _ = std::fs::write(
            backups.join(format!("{stamp}-{new_stem}.md")),
            &raw,
        );
        let temp = doc.with_extension(format!("{stamp}.saving"));
        std::fs::write(&temp, &new_raw)
            .map_err(|e| format!("не вдалося записати {new_rel}: {e}"))?;
        std::fs::rename(&temp, store.root.join(&new_rel))
            .map_err(|e| format!("не вдалося перейменувати файл: {e}"))?;
        if new_rel != rel {
            let _ = std::fs::remove_file(&doc);
        }
    }
    skri_core::translate::remap_paths(&store, &[(rel.clone(), new_rel.clone())]).map_err(|e| e.to_string())?;
    skri_core::author::remap_paths(&store, &[(rel.clone(), new_rel.clone())]).map_err(|e| e.to_string())?;
    update_wiki_links(&store.root, &old_keys, &clean, &new_rel)?;
    store.reindex().map_err(|e| e.to_string())?;
    Ok(new_rel)
}

/// Закріпити новий порядок глав: 번호вані префікси файла (NNN-)
/// переписуються згідно з переданим порядком (ширина — як в new_doc,
/// щонайменше 3). Список мусить містити ВСІ md/txt-файли папки глав
/// (без дублікатів) — інакше відмова. Імена й вміст слікують за файлами;
/// метадані txt-книги (documents.json) переїжджають разом з ключами.
/// Повертає resulting rel-шляхи у новому порядку.
#[tauri::command(rename_all = "snake_case")]
pub fn reorder_docs(root: String, paths: Vec<String>) -> CmdResult<Vec<String>> {
    let store = open(&root)?;
    if paths.is_empty() {
        return Err("порожній порядок глав".into());
    }
    let mut rels: Vec<String> = Vec::new();
    for p in &paths {
        let r = p.replace('\\', "/");
        if rels.contains(&r) {
            return Err(format!("дублікат у списку глав: «{r}»"));
        }
        document_path(&store, &r)?;
        rels.push(r);
    }
    let parent = store
        .root
        .join(&rels[0])
        .parent()
        .map(|p| p.to_path_buf())
        .ok_or_else(|| "не вдалося визначити папку глав")?;
    for r in &rels {
        if store.root.join(r).parent() != Some(parent.as_path()) {
            return Err("усі глави мають бути в одній папці".into());
        }
    }
    let mut all: Vec<String> = Vec::new();
    for entry in std::fs::read_dir(&parent).map_err(|e| e.to_string())?.flatten() {
        let p = entry.path();
        if p.is_file()
            && matches!(p.extension().and_then(|e| e.to_str()), Some("md") | Some("txt"))
        {
            let r = p
                .strip_prefix(&store.root)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            all.push(r);
        }
    }
    all.sort();
    let mut given = rels.clone();
    given.sort();
    if given != all {
        return Err("порядок має перечислити всі глави папки (без дублікатів і пропусків)".into());
    }
    let parent_rel = parent
        .strip_prefix(&store.root)
        .map_err(|e| e.to_string())?
        .to_string_lossy()
        .replace('\\', "/");
    let width = rels.len().to_string().len().max(3);
    // два кроки (оригінал → тимчасове ім'я → фінальне) страхують від
    // колізій, коли цільова назва зайнята іншим файлом того ж кроку
    let mut plan: Vec<(std::path::PathBuf, std::path::PathBuf, std::path::PathBuf, String)> =
        Vec::new();
    for (i, r) in rels.iter().enumerate() {
        let old_abs = store.root.join(r);
        let stem = old_abs
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let ext = old_abs
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("md");
        let (_, name) = split_stem(&stem);
        let new_stem = if name.trim().is_empty() {
            format!("{:0>width$}", i + 1, width = width)
        } else {
            format!("{:0>width$}-{name}", i + 1, width = width)
        };
        let new_rel = if parent_rel.is_empty() {
            format!("{new_stem}.{ext}")
        } else {
            format!("{parent_rel}/{new_stem}.{ext}")
        };
        let new_abs = store.root.join(&new_rel);
        let tmp_abs = parent.join(format!(".tmp-reorder-{i}.{ext}"));
        if tmp_abs.exists() {
            return Err(format!("тимчасове ім'я «{}» уже зайняте", tmp_abs.display()));
        }
        plan.push((old_abs, tmp_abs, new_abs, new_rel));
    }
    for (old_abs, tmp_abs, _, _) in &plan {
        std::fs::rename(old_abs, tmp_abs)
            .map_err(|e| format!("не вдалося почати перестановку: {e}"))?;
    }
    for (_, tmp_abs, new_abs, _) in &plan {
        std::fs::rename(tmp_abs, new_abs)
            .map_err(|e| format!("не вдалося завершити перестановку: {e}"))?;
    }
    let moves: Vec<(String, String)> = rels
        .iter()
        .cloned()
        .zip(plan.iter().map(|(_, _, _, nr)| nr.clone()))
        .collect();
    rename_documents_keys(&store.root, &moves)?;
    skri_core::translate::remap_paths(&store, &moves).map_err(|e| e.to_string())?;
    skri_core::author::remap_paths(&store, &moves).map_err(|e| e.to_string())?;
    store.reindex().map_err(|e| e.to_string())?;
    Ok(plan.into_iter().map(|(_, _, _, nr)| nr).collect())
}

/// Зворотні посилання на главу/досьє: wiki-посилання [[…]] з усіх інших
/// документів проєкту. Ціль розпізнається за відображуваною назвою
/// документа (title frontmatter / name досьє), порівняння — після trim і
/// to_lowercase (кирилиця працює); [[ціль|підпис]] рахується за ціллю.
/// self-посилання не рахуються. ambiguous=true, коли кілька документів
/// носять ту саму назву (посилання неоднозначне).
#[tauri::command(rename_all = "snake_case")]
pub fn backlinks(root: String, path: String) -> CmdResult<Vec<BacklinkDto>> {
    let store = open(&root)?;
    let rel = path.replace('\\', "/");
    document_path(&store, &rel)?;
    let target = doc_display_title(&store.root, &rel).to_lowercase();
    let all = walk_docs(&store.root);
    // назва → скільки документів її носять (для неоднозначності)
    let mut name_counts: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();
    for r in &all {
        let key = doc_display_title(&store.root, r).to_lowercase();
        *name_counts.entry(key).or_default() += 1;
    }
    let ambiguous = name_counts.get(&target).copied().unwrap_or(1) > 1;
    let mut out = Vec::new();
    for r in &all {
        if *r == rel {
            continue; // self-посилання не є зворотним
        }
        let abs = store.root.join(r);
        let raw = match std::fs::read_to_string(&abs) {
            Ok(x) => x,
            Err(_) => continue,
        };
        let title = doc_display_title(&store.root, r);
        for (s, e) in find_wiki_links(&raw) {
            let inner = &raw[s..e];
            let link_target = inner.split('|').next().unwrap_or(inner).trim();
            if link_target.to_lowercase() != target {
                continue;
            }
            out.push(BacklinkDto {
                from: r.clone(),
                title: title.clone(),
                snippet: snippet_around(&raw, s, e),
                ambiguous,
            });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    #[test]
    fn chapter_plan_is_portable_preserves_prose_and_follows_rename() {
        let base = tmp_root("chapter-plan");
        let book = create_book_at(std::path::Path::new(&base), "Plan", "novelist-uk", "First").unwrap();
        let rel = list_docs(book.root.clone()).unwrap()[0].path.clone();
        let before = std::fs::read(std::path::Path::new(&book.root).join(&rel)).unwrap();
        let initial = chapter_plan(book.root.clone(), rel.clone()).unwrap();
        let plan = ChapterPlan {synopsis:"Міра знаходить лист".into(),stage:"revision".into(),goal:2000};
        save_chapter_plan(book.root.clone(), rel.clone(), plan.clone(), initial.clone()).unwrap();
        assert_eq!(std::fs::read(std::path::Path::new(&book.root).join(&rel)).unwrap(), before);
        assert!(save_chapter_plan(book.root.clone(), rel.clone(), initial.clone(), initial).unwrap_err().contains("PLAN_CONFLICT"));
        let renamed = rename_doc(book.root.clone(), rel, "Renamed".into()).unwrap();
        assert_eq!(chapter_plan(book.root.clone(), renamed.clone()).unwrap(), plan);
        let next = new_doc(book.root.clone(), "Second".into()).unwrap();
        let reordered = reorder_docs(book.root.clone(), vec![next,renamed]).unwrap();
        assert_eq!(chapter_plan(book.root.clone(), reordered[1].clone()).unwrap(), plan);
    }

    #[test]
    fn chapter_plan_validates_paths_limits_and_supports_markdown() {
        let root = tmp_root("chapter-plan-md");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let rel = "manuscript/one.md".to_string();
        let raw = "---\r\ntitle: One\r\n---\r\n# Початок\r\nТекст";
        std::fs::write(store.root.join(&rel),raw).unwrap();
        let initial = chapter_plan(root.clone(),rel.clone()).unwrap();
        let mut plan = initial.clone(); plan.goal = 300;
        save_chapter_plan(root.clone(),rel.clone(),plan.clone(),initial).unwrap();
        assert_eq!(chapter_plan(root.clone(),rel.clone()).unwrap(),plan);
        assert_eq!(std::fs::read_to_string(store.root.join(&rel)).unwrap(),raw);
        for invalid in [ChapterPlan{goal:1_000_001,..plan.clone()},ChapterPlan{stage:"oops".into(),..plan.clone()},ChapterPlan{synopsis:"x".repeat(10001),..plan.clone()}] {
            assert!(save_chapter_plan(root.clone(),rel.clone(),invalid,plan.clone()).is_err());
        }
        assert!(chapter_plan(root.clone(),"../outside.txt".into()).is_err());
        assert_eq!(chapter_plan(root,rel).unwrap(),plan);
    }

    #[test]
    fn wiki_link_rename_preserves_delimiters_aliases_crlf_and_previous_text() {
        let root = tmp_root("wiki-link-exact");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let rel = "manuscript/02.md";
        let raw = "---\r\ntitle: Other\r\n---\r\n\r\nЗміна [[стара|лейбл]] та [[Стара]]; [[Інша]].\r\n";
        std::fs::write(store.root.join(rel), raw).unwrap();
        update_wiki_links(&store.root, &["Стара".into()], "Нова", "manuscript/01.md").unwrap();
        assert_eq!(std::fs::read_to_string(store.root.join(rel)).unwrap(),
            "---\r\ntitle: Other\r\n---\r\n\r\nЗміна [[Нова|лейбл]] та [[Нова]]; [[Інша]].\r\n");
        let backups = std::fs::read_dir(store.root.join(".skri/backups")).unwrap();
        assert!(backups.flatten().any(|entry| std::fs::read_to_string(entry.path()).ok().as_deref() == Some(raw)));
    }

    #[test]
    fn equal_titled_chapter_reorder_keeps_metadata_and_translations_with_the_text() {
        let base = tmp_root("translation-reorder-cycle");
        let book = create_book_at(std::path::Path::new(&base), "Cycle", "novelist-uk", "Same").unwrap();
        let a = list_docs(book.root.clone()).unwrap()[0].path.clone();
        let b = new_doc(book.root.clone(), "Same".into()).unwrap();
        write_doc(book.root.clone(), a.clone(), "Перша".into()).unwrap();
        write_doc(book.root.clone(), b.clone(), "Друга".into()).unwrap();
        let store = open(&book.root).unwrap();
        skri_core::documents::update(&store.root, &a, &[("marker", "A".into())]).unwrap();
        skri_core::documents::update(&store.root, &b, &[("marker", "B".into())]).unwrap();
        let a_seg = translation_segments(book.root.clone(), a.clone(), "en".into()).unwrap()[0].id;
        let b_seg = translation_segments(book.root.clone(), b.clone(), "en".into()).unwrap()[0].id;
        translation_set(book.root.clone(), a_seg, "First".into(), "approved".into()).unwrap();
        translation_set(book.root.clone(), b_seg, "Second".into(), "human".into()).unwrap();
        let paths = reorder_docs(book.root.clone(), vec![b.clone(), a.clone()]).unwrap();
        assert_eq!(paths, vec![a, b]); // exact path cycle
        let first = skri_core::documents::read(&store.root, &paths[0]).unwrap();
        let second = skri_core::documents::read(&store.root, &paths[1]).unwrap();
        assert_eq!((&first.body, first.meta["marker"].as_str()), (&"Друга".to_string(), "B"));
        assert_eq!((&second.body, second.meta["marker"].as_str()), (&"Перша".to_string(), "A"));
        let first_tr = translation_segments(book.root.clone(), paths[0].clone(), "en".into()).unwrap();
        let second_tr = translation_segments(book.root.clone(), paths[1].clone(), "en".into()).unwrap();
        assert_eq!((first_tr[0].id, first_tr[0].translated_text.as_str()), (b_seg, "Second"));
        assert_eq!((second_tr[0].id, second_tr[0].translated_text.as_str()), (a_seg, "First"));
        let renamed = rename_doc(book.root.clone(), paths[0].clone(), "Нова назва".into()).unwrap();
        let renamed_tr = translation_segments(book.root, renamed, "en".into()).unwrap();
        assert_eq!(renamed_tr[0].id, b_seg);
        assert_eq!(renamed_tr[0].translated_text, "Second");
    }

    #[test]
    fn translation_commands_round_trip_plain_chapters_and_validate_input() {
        let base = tmp_root("translation-api");
        let book = create_book_at(std::path::Path::new(&base), "Переклад", "novelist-uk", "Глава 1").unwrap();
        let rel = list_docs(book.root.clone()).unwrap()[0].path.clone();
        write_doc(book.root.clone(), rel.clone(), "Міра\r\n\r\nДруга частина 👩‍💻".into()).unwrap();
        let segs = translation_segments(book.root.clone(), rel.clone(), "en".into()).unwrap();
        assert_eq!(segs.len(), 2);
        translation_set(book.root.clone(), segs[0].id, "Mira".into(), "approved".into()).unwrap();
        let saved = translation_segments(book.root.clone(), rel.clone(), "en".into()).unwrap();
        assert_eq!(saved[0].translated_text, "Mira");
        assert_eq!(saved[0].status, "approved");
        assert!(translation_set(book.root.clone(), segs[0].id, "Bad".into(), "invalid".into()).is_err());
        assert!(translation_set(book.root.clone(), i64::MAX, "Bad".into(), "human".into()).is_err());
        assert!(translation_segments(book.root.clone(), "../outside.txt".into(), "en".into()).is_err());
        assert!(translation_segments(book.root.clone(), rel, "en\nInjected".into()).is_err());
        assert_eq!(std::fs::read_to_string(std::path::Path::new(&book.root).join(&saved[0].doc_path)).unwrap(),
            "Міра\r\n\r\nДруга частина 👩‍💻");
    }

    #[test]
    fn dossier_rename_keeps_identity_and_explicit_alias_edits() {
        let root = tmp_root("release-dossier-rename");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        save_dossier(root.clone(), "Міра".into(), vec!["Старий псевдонім".into()], "character".into(), "Їй 25 років.".into(), None).unwrap();
        let before = run_bible(root.clone()).unwrap().into_iter().find(|c|c.canonical=="Міра").unwrap();
        save_dossier(root.clone(), "Арія".into(), vec!["Арі".into()], "character".into(), "Нові нотатки.".into(), Some("Міра".into())).unwrap();
        let cards = run_bible(root.clone()).unwrap();
        let renamed = cards.iter().find(|c|c.canonical=="Арія").unwrap();
        assert_eq!(renamed.entity_id, before.entity_id);
        assert!(renamed.aliases.contains(&"Міра".into()));
        assert!(!renamed.aliases.contains(&"Старий псевдонім".into()));
        assert!(!cards.iter().any(|c|c.canonical=="Міра"));
        save_dossier(root.clone(), "Інша".into(), vec![], "character".into(), "Зберегти.".into(), None).unwrap();
        assert!(save_dossier(root.clone(), "Інша".into(), vec![], "character".into(), "Не записувати.".into(), Some("Арія".into())).is_err());
        assert!(existing_dossier_notes(&store,"Арія").unwrap().contains("Нові нотатки."));
        assert!(std::fs::read_dir(store.root.join(".skri/backups")).unwrap().count()>0);
    }

    #[test]
    fn release_commands_refuse_paths_outside_the_book() {
        let root = tmp_root("release-path-guards");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let outside = store.root.parent().unwrap().join(format!("outside-release-{}.md",std::process::id()));
        std::fs::write(&outside,"Не змінювати").unwrap();
        let rel = format!("../{}",outside.file_name().unwrap().to_string_lossy());
        assert!(release_set_status(root.clone(),rel.clone(),"published".into(),None).is_err());
        assert!(episode_validate(root,rel).is_err());
        assert_eq!(std::fs::read_to_string(&outside).unwrap(),"Не змінювати");
        std::fs::remove_file(outside).unwrap();
    }
    #[test]
    fn dossier_form_can_clear_notes_without_breaking_variant_preservation() {
        let root = tmp_root("dossier-clear");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        save_dossier(root.clone(), "Міра".into(), vec![], "character".into(), "Важливі нотатки.".into(), None).unwrap();
        add_dossier(root.clone(), "Міра".into(), vec!["Мірочка".into()], "character".into(), "".into()).unwrap();
        assert!(run_bible(root.clone()).unwrap().into_iter().find(|c| c.canonical=="Міра").unwrap().notes.contains("Важливі нотатки."));
        save_dossier(root.clone(), "Міра".into(), vec!["Мірочка".into()], "character".into(), "".into(), Some("Міра".into())).unwrap();
        let card = run_bible(root).unwrap().into_iter().find(|c| c.canonical=="Міра").unwrap();
        assert!(card.notes.trim().is_empty());
        assert!(card.aliases.contains(&"Мірочка".into()));
    }

    #[test]
    fn conflict_copy_preserves_external_text_and_all_editor_characters() {
        let base = std::path::PathBuf::from(tmp_root("conflict-copy"));
        let book = create_book_at(&base, "Копії", "novelist-uk", "Глава 1").unwrap();
        let original = list_docs(book.root.clone()).unwrap()[0].path.clone();
        let file = std::path::Path::new(&book.root).join(&original);
        std::fs::write(&file, "Зовнішні правки.").unwrap();
        let editor = "\n\nМій текст 👩‍💻\n---\nНе службові поля.\n";
        assert_eq!(save_doc_checked(book.root.clone(), original.clone(), editor.into(), "".into()).unwrap_err(), "EXTERNAL_CHANGE");
        let copy = save_doc_copy(book.root.clone(), "Глава 1 (копія)".into(), editor.into()).unwrap();
        assert_ne!(copy.path, original);
        assert!(copy.path.ends_with(".txt"));
        assert_eq!(copy.body, editor);
        assert_eq!(std::fs::read_to_string(file).unwrap(), "Зовнішні правки.");
        assert_eq!(list_docs(book.root).unwrap().len(), 2);
    }
    #[test]
    fn portable_books_use_named_folders_and_plain_txt_chapters() {
        let base = std::path::PathBuf::from(tmp_root("portable-books"));
        let first = create_book_at(&base, "Моя книга", "novelist-uk", "Глава 1").unwrap();
        let root = std::path::PathBuf::from(&first.root);
        assert_eq!(root, base.join("Моя книга"));
        let docs = list_docs(first.root.clone()).unwrap();
        assert_eq!(docs[0].path, "001-Глава 1.txt");
        assert_eq!(docs[0].title, "Глава 1");
        let text = "\n---\ntitle: Це частина тексту\n---\nМіра має 25 років. Дуже дуже тихо. 👩‍💻\n";
        save_doc_checked(first.root.clone(), docs[0].path.clone(), text.into(), "".into()).unwrap();
        assert_eq!(std::fs::read_to_string(root.join(&docs[0].path)).unwrap(), text);
        assert_eq!(read_doc(first.root.clone(), docs[0].path.clone()).unwrap().body, text);
        release_set_status(first.root.clone(), docs[0].path.clone(), "scheduled".into(), Some("2026-12-20".into())).unwrap();
        assert_eq!(std::fs::read_to_string(root.join(&docs[0].path)).unwrap(), text, "publication metadata must never enter the .txt");
        assert_eq!(read_doc(first.root.clone(), docs[0].path.clone()).unwrap().meta.into_iter().find(|(k,_)| k=="pub_date").unwrap().1, "2026-12-20");
        assert_eq!(search_manuscript(first.root.clone(), "Міра".into()).unwrap().len(), 1);
        assert_eq!(release_board(first.root.clone()).unwrap().columns.into_iter().find(|c|c.status=="scheduled").unwrap().chapters.len(), 1);
        assert!(!run_checks(first.root.clone()).unwrap().alerts.is_empty());
        assert_eq!(new_doc(first.root.clone(), "Глава 2".into()).unwrap(), "002-Глава 2.txt");
        assert!(export_manuscript(first.root.clone(), "epub".into()).is_ok());
        let txt = export_manuscript(first.root.clone(), "txt".into()).unwrap();
        assert!(std::fs::read_to_string(txt).unwrap().starts_with(text));
        assert_eq!(list_docs(first.root.clone()).unwrap().len(), 2, "exports must never become chapters");
        let second = create_book_at(&base, "Моя книга", "webnovelist-uk", "Глава 1").unwrap();
        assert_eq!(std::path::PathBuf::from(second.root), base.join("Моя книга (2)"));
        assert_eq!(std::fs::read_to_string(root.join(&docs[0].path)).unwrap(), text);
        assert_eq!(safe_book_name("../../CON"), "-..-CON");
        assert_eq!(safe_book_name("CON"), "_CON");
    }
    #[test]
    fn checked_save_keeps_backup_and_rejects_external_edit() {
        let root = tmp_root("checked-save");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let rel = new_doc(root.clone(), "Міра".into()).unwrap();
        let original = std::fs::read_to_string(store.root.join(&rel)).unwrap();
        let before = read_doc(root.clone(), rel.clone()).unwrap();
        save_doc_checked(root.clone(), rel.clone(), "\n\nМіра 👩‍💻\n".into(), before.body).unwrap();
        assert_eq!(read_doc(root.clone(), rel.clone()).unwrap().body, "\n\nМіра 👩‍💻\n");
        let backup = std::fs::read_dir(store.root.join(".skri/backups")).unwrap().next().unwrap().unwrap().path();
        assert_eq!(std::fs::read_to_string(backup).unwrap(), original);
        std::fs::write(store.root.join(&rel), "Зовнішня правка").unwrap();
        assert_eq!(save_doc_checked(root.clone(), rel.clone(), "overwrite".into(), "Міра".into()).unwrap_err(), "EXTERNAL_CHANGE");
        assert_eq!(std::fs::read_to_string(store.root.join(&rel)).unwrap(), "Зовнішня правка");
        assert!(read_doc(root.clone(), "../outside.md".into()).is_err());
        assert!(init_project(root, "animation-uk".into()).is_err());
        assert_eq!(store.settings().unwrap()["preset"], "novelist-uk");
    }

    #[test]
    fn search_and_exports_use_latest_saved_text_without_service_fields() {
        let root = tmp_root("export-search");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let rel = new_doc(root.clone(), "Сцена".into()).unwrap();
        write_doc(root.clone(), rel.clone(), "Міра шукає море.".into()).unwrap();
        // No sleeps: two writes in the same filesystem timestamp second.
        write_doc(root.clone(), rel, "Міра знаходить гори.".into()).unwrap();
        assert!(search_manuscript(root.clone(), "море".into()).unwrap().is_empty());
        assert_eq!(search_manuscript(root.clone(), "гори".into()).unwrap().len(), 1);
        assert!(search_manuscript(root.clone(), "\" OR *".into()).is_ok());
        let md = export_manuscript(root.clone(), "md".into()).unwrap();
        assert_eq!(std::fs::read_to_string(md).unwrap(), "Міра знаходить гори.");
        let epub = export_manuscript(root.clone(), "epub".into()).unwrap();
        assert!(std::fs::read(epub).unwrap().starts_with(b"PK"));
        assert_eq!(list_docs(root).unwrap().len(), 1);
        drop(store);
    }
    use super::*;

    fn tmp_root(tag: &str) -> String {
        let dir = std::env::temp_dir().join(format!("skri-tauri-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.to_string_lossy().to_string()
    }

    /// write_doc зберігає тіло і НЕ чіпає frontmatter (байт-в-байт).
    #[test]
    fn write_doc_preserves_frontmatter() {
        let root = tmp_root("write");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        let raw = "---\ntitle: Розділ 1\npub_status: draft\n---\n\nСтарий текст.";
        std::fs::create_dir_all(std::path::Path::new(&root).join("manuscript")).unwrap();
        std::fs::write(std::path::Path::new(&root).join("manuscript/01.md"), raw).unwrap();

        write_doc(root.clone(), "manuscript/01.md".into(), "\nНовий текст глави.\n".into()).unwrap();

        let after = std::fs::read_to_string(std::path::Path::new(&root).join("manuscript/01.md")).unwrap();
        assert!(after.starts_with("---\ntitle: Розділ 1\npub_status: draft\n---\n"), "frontmatter змінено: {after:?}");
        assert!(after.contains("Новий текст глави."));
        assert!(!after.contains("Старий текст."));

        // read_doc віддає тіло без frontmatter і метадані
        let d = read_doc(root, "manuscript/01.md".into()).unwrap();
        assert_eq!(d.title, "Розділ 1");
        assert!(d.body.contains("Новий текст глави."));
        assert!(!d.body.contains("pub_status"));
        assert!(d.has_frontmatter);
    }

    /// list_docs бачить глави manuscript/ після реіндексації.
    #[test]
    fn list_docs_finds_manuscript() {
        let root = tmp_root("list");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        std::fs::create_dir_all(std::path::Path::new(&root).join("manuscript")).unwrap();
        std::fs::write(
            std::path::Path::new(&root).join("manuscript/01.md"),
            "---\ntitle: Глава один\n---\n\nСлово слово слово.",
        )
        .unwrap();
        let docs = list_docs(root).unwrap();
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].path, "manuscript/01.md");
        assert_eq!(docs[0].title, "Глава один");
        assert_eq!(docs[0].word_count, 3);
    }

    #[test]
    fn chapter_lists_and_exports_order_mixed_width_numbers() {
        let root = tmp_root("chapter-order");
        let path = std::path::Path::new(&root);
        let store = ProjectStore::init(path, "novelist-uk", "uk").unwrap();
        let chapters = [
            ("manuscript/2.md", "Другий"),
            ("manuscript/003.md", "Третій"),
            ("manuscript/999.md", "Перед тисячею"),
            ("manuscript/1000.md", "Тисячний"),
            ("manuscript/appendix.md", "Додаток"),
        ];
        std::fs::create_dir_all(path.join("manuscript")).unwrap();
        for (rel, body) in chapters {
            std::fs::write(path.join(rel), body).unwrap();
        }
        let expected: Vec<_> = chapters.iter().map(|(rel, _)| *rel).collect();
        let docs = list_docs(root.clone()).unwrap();
        assert_eq!(
            docs.iter().map(|doc| doc.path.as_str()).collect::<Vec<_>>(),
            expected
        );
        let print = serde_json::to_value(
            crate::author_commands::print_content(root.clone()).unwrap(),
        )
        .unwrap();
        let print_paths: Vec<_> = print["chapters"]
            .as_array()
            .unwrap()
            .iter()
            .map(|doc| doc["path"].as_str().unwrap())
            .collect();
        assert_eq!(print_paths, expected);
        let epub_path = path.join("comparison.epub");
        let report = skri_core::scrub::build(&store, &epub_path, &Default::default()).unwrap();
        assert_eq!(report.chapters, expected);
        let bodies: Vec<_> = chapters.iter().map(|(_, body)| *body).collect();
        for (format, separator) in [("txt", "\n\n"), ("md", "\n\n---\n\n")] {
            let exported = export_manuscript(root.clone(), format.into()).unwrap();
            assert_eq!(std::fs::read_to_string(exported).unwrap(), bodies.join(separator));
        }
    }

    /// new_doc: нумерація NNN, шаблон frontmatter, реіндекс бачить нову главу.
    #[test]
    fn new_doc_numbers_and_templates() {
        let root = tmp_root("newdoc");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        std::fs::create_dir_all(std::path::Path::new(&root).join("manuscript")).unwrap();
        std::fs::write(std::path::Path::new(&root).join("manuscript/01-старт.md"), "текст").unwrap();

        let rel1 = new_doc(root.clone(), "Таємничий ліс".into()).unwrap();
        assert_eq!(rel1, "manuscript/002-Таємничий ліс.md");
        let raw = std::fs::read_to_string(std::path::Path::new(&root).join(&rel1)).unwrap();
        assert!(raw.starts_with("---\ntitle: Таємничий ліс\npub_status: draft\n---\n"));
        assert!(raw.contains("# Таємничий ліс"));

        // заборонені для Windows символи санітизуються; наступний номер 003
        let rel2 = new_doc(root.clone(), "a/b:c?d".into()).unwrap();
        assert_eq!(rel2, "manuscript/003-a-b-c-d.md");

        // реіндекс (list_docs) бачить обидві нові глави
        let docs = list_docs(root.clone()).unwrap();
        let paths: Vec<&str> = docs.iter().map(|d| d.path.as_str()).collect();
        assert!(paths.contains(&rel1.as_str()));
        assert!(paths.contains(&rel2.as_str()));
    }

    /// add_dossier: досьє автора створює manual-картку, run_bible показує
    /// її з source='manual'; повторний виклик з тим самим іменем перезаписує.
    #[test]
    fn add_dossier_creates_and_overwrites_manual_card() {
        let root = tmp_root("dossier");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");

        add_dossier(
            root.clone(),
            "Міра".into(),
            vec!["Міра Велан".into(), "Мірочка".into()],
            "character".into(),
            "стежити: шрам на лівій долоні, говорить короткими реченнями".into(),
        )
        .unwrap();

        let cards = run_bible(root.clone()).unwrap();
        let mine: Vec<&EntityCardDto> = cards.iter().filter(|c| c.canonical == "Міра").collect();
        assert_eq!(mine.len(), 1, "має бути рівно одна картка: {cards:?}");
        assert_eq!(mine[0].source, "manual", "джерело — досьє автора");
        assert_eq!(mine[0].entity_type, "character");
        assert!(mine[0].aliases.contains(&"Мірочка".to_string()));

        // перезапис по імені: той самий id; sync_aliases робить union —
        // нові псевдоніми додаються, старі не втрачаються
        let before_id = mine[0].entity_id;
        add_dossier(
            root.clone(),
            "міра".into(), // регістр не важливий
            vec!["Міра".into()],
            "character".into(),
            "нові нотатки".into(),
        )
        .unwrap();
        let cards2 = run_bible(root.clone()).unwrap();
        let mine2: Vec<&EntityCardDto> = cards2.iter().filter(|c| c.canonical == "Міра").collect();
        assert_eq!(mine2.len(), 1, "перезапис не має плодити дублікати");
        assert_eq!(mine2[0].entity_id, before_id, "перезапис по імені, без нового id");
        assert!(mine2[0].aliases.contains(&"Міра".to_string()), "новий псевдонім додано");
        assert!(mine2[0].aliases.contains(&"Мірочка".to_string()), "старі не втрачено (union)");
    }

    /// run_style: smoke — на порожньому/валідному проєкті повертає список без помилок.
    #[test]
    fn run_style_smoke() {
        let root = tmp_root("style");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        std::fs::create_dir_all(std::path::Path::new(&root).join("manuscript")).unwrap();
        std::fs::write(
            std::path::Path::new(&root).join("manuscript/01.md"),
            "---\ntitle: Глава один\n---\n\nДуже дуже довгий текст для перевірки стилю.",
        )
        .unwrap();
        let alerts = run_style(root).unwrap();
        // головне — команда працює і віддає валідний список (може бути порожнім)
        let _ = alerts.len();
    }

    /// QA-10 (ізоляція проєктів): write_doc відмовляє шлях поза коренем (`..`,
    /// абсолютний) і главу, якої немає в ДРУГОМУ проєкті — після «зміни root»
    /// стара глава не має права перезаписати файл у новому дереві.
    #[test]
    fn write_doc_rejects_escape_and_foreign_root() {
        let root1 = tmp_root("iso1");
        let root2 = tmp_root("iso2");
        for r in [&root1, &root2] {
            let _store =
                ProjectStore::init(std::path::Path::new(r), "novelist-uk", "uk").expect("init");
            std::fs::create_dir_all(std::path::Path::new(r).join("manuscript")).unwrap();
        }
        std::fs::write(
            std::path::Path::new(&root1).join("manuscript/01.md"),
            "---\ntitle: Глава 1\n---\n\nТекст першого проєкту.",
        )
        .unwrap();

        // у СВОЄМУ корені — працює
        write_doc(root1.clone(), "manuscript/01.md".into(), "\nОновлений текст.\n".into()).unwrap();

        // після зміни root: та сама rel у ДРУГОМУ проєкті — відмова (файлу немає,
        // а головне — нічого не створено і не пошкоджено)
        let err = write_doc(root2.clone(), "manuscript/01.md".into(), "\nзапис з чужого проєкту\n".into())
            .expect_err("write_doc у чужому корені без файла має відмовити");
        assert!(err.contains("не вдалося прочитати"), "несподівана помилка: {err}");
        assert!(!std::path::Path::new(&root2).join("manuscript/01.md").exists(),
            "write_doc не має СТВОРЮВАТИ файл у чужому проєкті");

        // вихід за корінь через .. — відмова навіть коли ціль існує
        let outside = std::env::temp_dir().join(format!("skri-tauri-outside-{}", std::process::id()));
        std::fs::write(&outside, "не чіпати").unwrap();
        let err = write_doc(
            root1.clone(),
            format!("../{}", outside.file_name().unwrap().to_string_lossy()),
            "\nзлом\n".into(),
        )
        .expect_err(".. має відмовлятися");
        assert!(err.contains("відмова"), "несподівана помилка: {err}");
        assert_eq!(
            std::fs::read_to_string(&outside).unwrap(),
            "не чіпати",
            "файл поза проєктом не змінено"
        );
        let _ = std::fs::remove_file(&outside);

        // абсолютний шлях — відмова
        let abs = std::path::Path::new(&root1).join("manuscript/01.md");
        let err = write_doc(root1.clone(), abs.to_string_lossy().to_string(), "x".into())
            .expect_err("абсолютний шлях має відмовлятися");
        assert!(err.contains("відмова"), "несподівана помилка: {err}");
    }

    /// QA-01/QA-10: read_doc віддає project_root, а word_count у list_docs
    /// рахує ЛИШЕ тіло (frontmatter не потрапляє в лічильник).
    #[test]
    fn read_doc_project_root_and_body_wordcount() {
        let root = tmp_root("wc");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        std::fs::create_dir_all(std::path::Path::new(&root).join("manuscript")).unwrap();
        // frontmatter містить 8 «слів», тіло — рівно 3
        std::fs::write(
            std::path::Path::new(&root).join("manuscript/01.md"),
            "---\ntitle: Раз Два Три Чотири П'ять Шість Сім Вісім\n---\n\nСлово слово слово.",
        )
        .unwrap();
        let d = read_doc(root.clone(), "manuscript/01.md".into()).unwrap();
        assert_eq!(
            d.project_root, root,
            "project_root має вказувати на корінь цього проєкту"
        );
        let docs = list_docs(root).unwrap();
        assert_eq!(docs[0].word_count, 3, "word_count = лише тіло, без frontmatter");
    }

    /// QA-05: «Прийняти варіант» (add_dossier з порожніми нотатками на
    /// наявному досьє) додає псевдонім і НЕ стирає нотатки автора.
    #[test]
    fn add_dossier_empty_notes_preserves_existing() {
        let root = tmp_root("notes-keep");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        add_dossier(
            root.clone(),
            "Міра".into(),
            vec!["Міра Велан".into()],
            "character".into(),
            "шрам на лівій долоні".into(),
        )
        .unwrap();
        // кнопка «Прийняти варіант»: ім'я = канонічне, нотатки порожні
        add_dossier(
            root.clone(),
            "Міра".into(),
            vec!["Мірочка".into()],
            "character".into(),
            "".into(),
        )
        .unwrap();
        // нотатки збереглися у файлі досьє (бібліотека читає тіло як notes)
        let bible_dir = std::path::Path::new(&root).join("bible");
        let mut raw = String::new();
        for e in std::fs::read_dir(&bible_dir).unwrap().flatten() {
            let p = e.path();
            if let Ok(r) = std::fs::read_to_string(&p) {
                if r.starts_with("---") && r.contains("name: Міра") {
                    raw = r;
                    break;
                }
            }
        }
        assert!(raw.contains("шрам на лівій долоні"), "нотатки збереглися: {raw:?}");
        assert!(raw.contains("Мірочка"), "новий псевдонім записано: {raw:?}");
        // union псевдонімів — у БД (sync_bible/sync_aliases): у картці біблії
        // і старі, і нові варіанти
        let cards = run_bible(root.clone()).unwrap();
        let mine: Vec<&EntityCardDto> = cards.iter().filter(|c| c.canonical == "Міра").collect();
        assert_eq!(mine.len(), 1);
        assert!(mine[0].aliases.contains(&"Мірочка".to_string()), "новий псевдонім у картці");
        assert!(mine[0].aliases.contains(&"Міра Велан".to_string()), "старі не втрачено (union)");
    }

    /// QA(FQA-17): run_bible віддає нотатки manual-досьє у DTO — форма
    /// редагування має ЗАПОВНЮВАТИ їх. Раніше notas не передавався ззовні
    /// і openDossierForm завжди відкривав поле порожнім: редагування картки
    /// + збереження стирали текст досьє. Auto-картки несуть порожні нотатки.
    #[test]
    fn run_bible_exposes_manual_dossier_notes() {
        let root = tmp_root("notes-expose");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").expect("init");
        add_dossier(
            root.clone(),
            "Міра".into(),
            vec!["Міра Велан".into()],
            "character".into(),
            "шрам на лівій долоні".into(),
        )
        .unwrap();
        let cards = run_bible(root.clone()).unwrap();
        let mine: Vec<&EntityCardDto> = cards.iter().filter(|c| c.canonical == "Міра").collect();
        assert_eq!(mine.len(), 1, "картка досьє має з'явитись у run_bible");
        assert_eq!(mine[0].source, "manual");
        assert!(
            mine[0].notes.contains("шрам на лівій долоні"),
            "нотатки досьє мусять бути в DTO для передзаповнення форми: {:?}",
            mine[0].notes
        );
        // пошук нотатки чутливий до регістру кириличного імені
        let notes_ci = existing_dossier_notes(&store, "МІРА");
        // окрема булева змінна: notes_ci.map(...) пересуває Option<String>,
        // а формат-рядок assert! його ще боргує
        let ci_found = notes_ci
            .as_deref()
            .map(|n| n.contains("шрам на лівій долоні"))
            .unwrap_or(false);
        assert!(ci_found, "інший регістр кирилиці теж має знаходити досьє: {notes_ci:?}");
        // auto-сутності не мають «приватних» нотаток
        for c in cards.iter().filter(|c| c.source != "manual") {
            assert!(c.notes.is_empty(), "auto-картка без нотаток: {:?}", c.canonical);
        }
    }

    // --- Фічі 0.4.0: версії, перейменування, порядок, зворотні посилання ---

    /// Історія версій: list_versions бачить резервні копії write_doc
    /// (найновіші перші, з розмірами), restore_version створює КОПІЮ —
    /// оригінал недоторканий, повторне відновлення не перезаписує копію.
    #[test]
    fn version_history_lists_backups_and_restores_into_a_copy() {
        let root = tmp_root("versions");
        let store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let rel = new_doc(root.clone(), "Перша".into()).unwrap();
        assert_eq!(rel, "manuscript/001-Перша.md");
        write_doc(root.clone(), rel.clone(), "\n\nСтара редакція.\n".into()).unwrap();
        write_doc(root.clone(), rel.clone(), "\n\nНова редакція.\n".into()).unwrap();
        let versions = list_versions(root.clone(), rel.clone()).unwrap();
        assert_eq!(versions.len(), 2, "дві заміни → дві резервні копії: {versions:?}");
        let stamps: Vec<u128> = versions.iter().map(|v| v.stamp.parse().unwrap()).collect();
        assert!(stamps.windows(2).all(|w| w[0] >= w[1]), "найновіші перші");
        assert!(versions.iter().all(|v| v.size > 0 && v.file.ends_with(".md")));
        // бекапи: найновіший несе ПЕРЕДостанній вміст, найдавніший — шаблон
        let prev = versions.first().unwrap().file.clone();
        let oldest = versions.last().unwrap().file.clone();
        assert_ne!(prev, oldest);
        let copy = restore_version(root.clone(), rel.clone(), prev.clone()).unwrap();
        assert_ne!(copy, rel);
        assert!(copy.ends_with(".md"));
        let copy_doc = read_doc(root.clone(), copy.clone()).unwrap();
        assert!(copy_doc.body.contains("Стара редакція."), "копія несе попередній вміст");
        // оригінал недоторканий
        assert!(read_doc(root.clone(), rel.clone()).unwrap().body.contains("Нова редакція."));
        // повторне відновлення — інша копія, перша не перезаписана
        let copy2 = restore_version(root.clone(), rel.clone(), prev.clone()).unwrap();
        assert_ne!(copy, copy2);
        assert!(read_doc(root.clone(), copy.clone()).unwrap().body.contains("Стара редакція."));
        // найдавніша версія = шаблон new_doc
        let copy3 = restore_version(root.clone(), rel.clone(), oldest.clone()).unwrap();
        assert!(read_doc(root.clone(), copy3).unwrap().body.contains("# Перша"), "шаблон відновлено");
        // невідома версія / вихід за корінь — відмова
        assert!(restore_version(root.clone(), rel.clone(), "неіснуюче.md".into()).is_err());
        assert!(restore_version(root.clone(), rel.clone(), "../ok.md".into()).is_err());
        // індек бачить і оригінал, і копії
        let docs = list_docs(root.clone()).unwrap();
        assert_eq!(docs.len(), 4, "оригінал + три копії: {docs:?}");
        drop(store);
    }

    /// Перейменування (md-книга): файл, title у frontmatter, заголовок
    /// тіла, wiki-посилання в інших главах (регістр не важливий, аліас
    /// зберігається), історія версій супроводжує главу після перейменування.
    #[test]
    fn rename_doc_moves_file_title_heading_links_and_history() {
        let root = tmp_root("rename");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let a = new_doc(root.clone(), "Стара назва".into()).unwrap();
        let b = new_doc(root.clone(), "Друга".into()).unwrap();
        write_doc(root.clone(), a.clone(), "\n\n# Стара назва\n\nТіло глави про море.\n".into()).unwrap();
        write_doc(
            root.clone(),
            b.clone(),
            "\n\nДивись [[Стара назва]] та [[стара назва|моє посилання]].\n".into(),
        )
        .unwrap();
        let new_rel = rename_doc(root.clone(), a.clone(), "Нова назва".into()).unwrap();
        assert_eq!(new_rel, "manuscript/001-Нова назва.md", "нумерація збережена");
        assert!(!std::path::Path::new(&root).join(&a).exists(), "старий файл зник");
        let d = read_doc(root.clone(), new_rel.clone()).unwrap();
        assert_eq!(d.title, "Нова назва");
        assert!(d.body.contains("# Нова назва"), "заголовок тіла оновлено: {:?}", d.body);
        assert!(!d.body.contains("# Стара назва"));
        assert!(d.body.contains("Тіло глави про море."), "вміст збережено");
        // інші поля frontmatter недоторкані
        let raw = std::fs::read_to_string(std::path::Path::new(&root).join(&new_rel)).unwrap();
        assert!(raw.contains("pub_status: draft"), "метадані збережено: {raw:?}");
        // посилання в іншій главі оновлені, аліас лишено, регістр збігся
        let db = read_doc(root.clone(), b.clone()).unwrap();
        assert!(db.body.contains("[[Нова назва]]"), "{:?}", db.body);
        assert!(db.body.contains("[[Нова назва|моє посилання]]"), "аліас збережено: {:?}", db.body);
        assert!(!db.body.contains("Стара назва"), "старих цілей не лишилось: {:?}", db.body);
        // індекс бачить новий шлях
        let docs = list_docs(root.clone()).unwrap();
        assert!(docs.iter().any(|x| x.path == new_rel && x.title == "Нова назва"));
        // історія версій супроводжує перейменовану главу
        let versions = list_versions(root.clone(), new_rel.clone()).unwrap();
        assert!(!versions.is_empty(), "резервна копія під новим stem існує");
        let copy = restore_version(root.clone(), new_rel.clone(), versions[0].file.clone()).unwrap();
        assert!(read_doc(root.clone(), copy).unwrap().body.contains("# Стара назва"),
            "відновлена версія несе вміст ДО перейменування");
        // перейменування в ту саму назву — no-op; порожня — відмова
        assert_eq!(rename_doc(root.clone(), new_rel.clone(), "Нова назва".into()).unwrap(), new_rel);
        assert!(rename_doc(root.clone(), new_rel.clone(), "   ".into()).is_err());
    }

    /// Перейменування + перестановка в txt-книзі (plain-text): метадані
    /// .skri/documents.json переїжджають разом з файлами, read_doc/list_docs
    /// бачать нові назви й порядок.
    #[test]
    fn plain_txt_book_rename_and_reorder_move_metadata() {
        let base = std::path::PathBuf::from(tmp_root("plain-rename"));
        let book = create_book_at(&base, "Книга", "novelist-uk", "Перша").unwrap();
        let root = book.root.clone();
        let a = list_docs(root.clone()).unwrap()[0].path.clone();
        assert_eq!(a, "001-Перша.txt");
        let b = new_doc(root.clone(), "Друга".into()).unwrap();
        assert_eq!(b, "002-Друга.txt");
        // перейменування txt-глави
        let renamed = rename_doc(root.clone(), a.clone(), "Остання".into()).unwrap();
        assert_eq!(renamed, "001-Остання.txt");
        assert_eq!(read_doc(root.clone(), renamed.clone()).unwrap().title, "Остання");
        let docs = list_docs(root.clone()).unwrap();
        assert_eq!(docs[0].title, "Остання", "індекс оновлено");
        // перестановка: Друга — перша
        let result = reorder_docs(root.clone(), vec![b.clone(), renamed.clone()]).unwrap();
        assert_eq!(result, vec!["001-Друга.txt".to_string(), "002-Остання.txt".to_string()]);
        assert!(std::path::Path::new(&root).join("001-Друга.txt").is_file());
        assert!(std::path::Path::new(&root).join("002-Остання.txt").is_file());
        // метадані слікують за файлами
        assert_eq!(read_doc(root.clone(), "001-Друга.txt".into()).unwrap().title, "Друга");
        assert_eq!(read_doc(root.clone(), "002-Остання.txt".into()).unwrap().title, "Остання");
        // відмова: дублікат, проpus, інша папка
        assert!(reorder_docs(root.clone(), vec!["001-Друга.txt".into(), "001-Друга.txt".into()]).is_err());
        assert!(reorder_docs(root.clone(), vec!["001-Друга.txt".into()]).is_err());
        assert!(reorder_docs(root, Vec::<String>::new()).is_err());
    }

    /// Зворотні посилання: [[ціль]] розпізнається після trim/to_lowercase
    /// (кирилиця), [[ціль|підпис]] рахується за ціллю, self-посилання
    /// не рахуються, дубльована назва → ambiguous, ціль-досьє теж працює.
    #[test]
    fn backlinks_resolve_targets_case_insensitively_and_flag_ambiguity() {
        let root = tmp_root("backlinks");
        let _store = ProjectStore::init(std::path::Path::new(&root), "novelist-uk", "uk").unwrap();
        let town = new_doc(root.clone(), "Місто".into()).unwrap();
        let road = new_doc(root.clone(), "Дорога".into()).unwrap();
        let other_town = new_doc(root.clone(), "Місто".into()).unwrap(); // та сама назва → ambiguous
        write_doc(root.clone(), town.clone(), "\n\nТихе місто, а [[Дорога]] попереду.\n".into()).unwrap();
        write_doc(
            root.clone(),
            road.clone(),
            "\n\nДорога веде до [[Місто]], також [[місто|рідне]] і [[Дорога|себе]].\n".into(),
        )
        .unwrap();
        write_doc(root.clone(), other_town.clone(), "\n\nЩе [[МІСТО]] десь там.\n".into()).unwrap();
        add_dossier(root.clone(), "Маяк".into(), vec![], "об'єкт".into(), "старий маяк".into()).unwrap();
        write_doc(root.clone(), road.clone(),
            "\n\nДорога веде до [[Місто]], [[місто|рідне]], [[Дорога|себе]] і [[Маяк]].\n".into()).unwrap();
        // зворотні до «Місто»: з road (два посилання) і other_town, але не з town
        let bl = backlinks(root.clone(), town.clone()).unwrap();
        assert!(bl.iter().all(|b| b.from != town), "self-посилання не рахується");
        assert_eq!(bl.iter().filter(|b| b.from == road).count(), 2, "і [[Місто]], і [[місто|рідне]]: {bl:?}");
        assert!(bl.iter().any(|b| b.from == other_town), "[[МІСТО]] у великих літерах теж ціль");
        assert!(bl.iter().all(|b| b.ambiguous), "два документи з назвою «Місто» → неоднозначно");
        assert!(bl.iter().all(|b| b.title.to_lowercase() == "дорога" || b.title.to_lowercase() == "місто"));
        let road_link = bl.iter().find(|b| b.from == road).unwrap();
        assert!(road_link.snippet.contains("Дорога"), "сніпет несе текст навколо: {:?}", road_link.snippet);
        // зворотні до «Дорога»: з town і road (self [[Дорога|себе]] пропущене)
        let rb = backlinks(root.clone(), road.clone()).unwrap();
        assert!(rb.iter().all(|b| b.from != road), "self-посилання [[Дорога|себе]] пропущено");
        assert!(rb.iter().any(|b| b.from == town), "town посилається на [[Дорога]]");
        assert!(rb.iter().all(|b| !b.ambiguous), "«Дорога» — унікальна назва");
        // ціль-досьє: bible/*.md з name у frontmatter
        let dossier = std::fs::read_dir(std::path::Path::new(&root).join("bible"))
            .unwrap()
            .flatten()
            .map(|e| e.path())
            .find(|p| p.extension().and_then(|e| e.to_str()) == Some("md"))
            .map(|p| {
                p.strip_prefix(std::path::Path::new(&root))
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/")
            })
            .expect("досьє «Маяк» створене");
        let db = backlinks(root.clone(), dossier.clone()).unwrap();
        assert_eq!(db.len(), 1, "level road посилаеться на досьє: {db:?}");
        assert_eq!(db[0].from, road);
        assert_eq!(db[0].title, "Дорога");
        assert!(!db[0].ambiguous, "«Маяк» — унікальна назва");
    }

    /// Хелпери: split_stem/vікі-пошук/заголовок — точкові властивості,
    /// на яких тримаються rename/reorder.
    #[test]
    fn helper_properties_for_split_stem_links_and_heading() {
        assert_eq!(split_stem("001-Назва"), ("001", "Назва"));
        assert_eq!(split_stem("Назва"), ("", "Назва"));
        assert_eq!(split_stem("12назва"), ("12", "назва"));
        let text = "a [[Ціль]] b [[інша|підпис]] c [[не закрита";
        let links = find_wiki_links(text);
        assert_eq!(links.len(), 2, "незакрита [[ не рахується: {links:?}");
        let inner = &text[links[0].0..links[0].1];
        assert_eq!(inner, "Ціль");
        let body = update_first_heading("# Стара\r\nтіло", "стара", "Нова");
        assert_eq!(body, "# Нова\r\nтіло", "CRLF і рівний заголовок зберігаються");
        let body2 = update_first_heading("## Інша\r\n## Стара", "Стара", "Нова");
        assert_eq!(body2, "## Інша\r\n## Нова", "зміняється ЛИШЕ збіг, рівень # збережено");
    }
}
