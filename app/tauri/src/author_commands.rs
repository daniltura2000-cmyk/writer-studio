use crate::commands::{list_docs, new_doc, open, read_doc, write_doc};
use skri_core::author::{self, Scene};
type R<T> = Result<T, String>;
#[tauri::command]
pub fn author_scenes(root: String) -> R<Vec<Scene>> {
    author::scenes(&open(&root)?).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_save_scene(root: String, scene: Scene, expected: Option<Scene>) -> R<Scene> {
    if !scene.chapter.is_empty()
        && !list_docs(root.clone())?
            .iter()
            .any(|d| d.path == scene.chapter)
    {
        return Err("Missing chapter".into());
    }
    author::save_scene(&open(&root)?, scene, expected).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_move_scene(root: String, id: i64, direction: i32) -> R<()> {
    author::move_scene(&open(&root)?, id, direction).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_delete_scene(root: String, expected: Scene) -> R<()> {
    author::delete_scene(&open(&root)?, expected).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_activity(root: String, goal: Option<i64>) -> R<author::Activity> {
    author::activity(&open(&root)?, goal).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_templates(root: String) -> R<Vec<author::Template>> {
    author::templates(&open(&root)?).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_save_template(root: String, title: String, body: String) -> R<i64> {
    author::save_template(&open(&root)?, title, body).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn author_create_from_template(root: String, title: String, body: String) -> R<String> {
    if body.len() > 1_000_000 {
        return Err("Template too large".into());
    }
    let rel = new_doc(root.clone(), title)?;
    write_doc(root, rel.clone(), body)?;
    Ok(rel)
}
#[derive(serde::Serialize)]
pub struct PrintContent {
    title: String,
    chapters: Vec<crate::commands::DocBody>,
}
#[tauri::command]
pub fn print_content(root: String) -> R<PrintContent> {
    let store = open(&root)?;
    let docs = list_docs(root.clone())?;
    if docs.is_empty() {
        return Err("No chapters".into());
    }
    let title = store
        .settings()
        .map_err(|e| e.to_string())?
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Manuscript")
        .to_string();
    let chapters = docs
        .into_iter()
        .map(|doc| read_doc(root.clone(), doc.path))
        .collect::<R<Vec<_>>>()?;
    Ok(PrintContent { title, chapters })
}
#[tauri::command]
pub async fn open_print_preview(app: tauri::AppHandle, root: String) -> R<()> {
    open(&root)?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    tauri::WebviewWindowBuilder::new(
        &app,
        format!("print-{stamp}"),
        tauri::WebviewUrl::App("print.html".into()),
    )
    .title("Writer Studio — PDF")
    .inner_size(900., 850.)
    .initialization_script(format!(
        "window.__PRINT_ROOT__={};",
        serde_json::to_string(&root).map_err(|e| e.to_string())?
    ))
    .build()
    .map_err(|e| e.to_string())?;
    Ok(())
}
#[tauri::command]
pub async fn print_pdf(window: tauri::WebviewWindow, root: String, paper: String) -> R<String> {
    if !window.label().starts_with("print-") || !["A5", "A4"].contains(&paper.as_str()) {
        return Err("Invalid print request".into());
    }
    let store = open(&root)?;
    let dir = store.root.join("exports");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    if !dir
        .canonicalize()
        .map_err(|e| e.to_string())?
        .starts_with(store.root.canonicalize().map_err(|e| e.to_string())?)
    {
        return Err("Export directory outside book".into());
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let path = dir.join(format!("manuscript-{stamp}.pdf"));
    let output = path.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        let destination = output.clone();
        let (tx, rx) = std::sync::mpsc::channel::<R<()>>();
        window
            .with_webview(move |view| {
                use webview2_com::{
                    Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7},
                    PrintToPdfCompletedHandler,
                };
                use windows_core::{Interface, PCWSTR};
                let result = (|| -> windows_core::Result<()> {
                    unsafe {
                        let settings = view
                            .environment()
                            .cast::<ICoreWebView2Environment6>()?
                            .CreatePrintSettings()?;
                        settings.SetPageWidth(if paper == "A5" { 5.82677 } else { 8.26772 })?;
                        settings.SetPageHeight(if paper == "A5" { 8.26772 } else { 11.6929 })?;
                        settings.SetMarginTop(0.)?;
                        settings.SetMarginBottom(0.)?;
                        settings.SetMarginLeft(0.)?;
                        settings.SetMarginRight(0.)?;
                        settings.SetShouldPrintBackgrounds(false)?;
                        settings.SetShouldPrintHeaderAndFooter(false)?;
                        let done = tx.clone();
                        let handler =
                            PrintToPdfCompletedHandler::create(Box::new(move |result, success| {
                                let status = result.map_err(|e| e.to_string()).and_then(|_| {
                                    if success {
                                        Ok(())
                                    } else {
                                        Err("PDF printing failed".into())
                                    }
                                });
                                let _ = done.send(status);
                                Ok(())
                            }));
                        let wide: Vec<u16> = destination.encode_utf16().chain(Some(0)).collect();
                        view.controller()
                            .CoreWebView2()?
                            .cast::<ICoreWebView2_7>()?
                            .PrintToPdf(PCWSTR(wide.as_ptr()), &settings, &handler)?;
                        Ok(())
                    }
                })();
                if let Err(error) = result {
                    let _ = tx.send(Err(error.to_string()));
                }
            })
            .map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || {
            rx.recv_timeout(std::time::Duration::from_secs(45))
                .map_err(|e| e.to_string())?
        })
        .await
        .map_err(|e| e.to_string())??;
        let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
        if !bytes.starts_with(b"%PDF-") {
            return Err("Invalid PDF output".into());
        }
        Ok(output)
    }
    #[cfg(not(windows))]
    {
        let _ = (paper, output);
        Err("PDF printing currently requires Windows WebView2".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn template_creates_new_chapter_and_does_not_inflate_daily_activity() {
        let (path, _) = skri_core::tests_common::tmp_project("author-command");
        let root = path.to_string_lossy().to_string();
        let a =
            author_create_from_template(root.clone(), "Перша".into(), "Original".into()).unwrap();
        let b = author_create_from_template(root.clone(), "Перша".into(), "Template body".into())
            .unwrap();
        assert_ne!(a, b);
        assert_eq!(read_doc(root.clone(), a).unwrap().body, "Original");
        assert!(author_activity(root.clone(), None).unwrap().days.is_empty());
        crate::commands::save_doc_checked(
            root.clone(),
            b.clone(),
            "Template body plus two".into(),
            "Template body".into(),
        )
        .unwrap();
        assert_eq!(
            author_activity(root.clone(), None).unwrap().days[0].added,
            2
        );
        let scene = Scene {
            id: 0,
            title: "Scene".into(),
            summary: "".into(),
            pov: "".into(),
            stage: "idea".into(),
            chapter: "../foreign.txt".into(),
            position: 0,
            location: String::new(),
            storyline: String::new(),
            tags: String::new(),
            story_date: String::new(),
        };
        assert!(author_save_scene(root.clone(), scene, None).is_err());
        let print = print_content(root).unwrap();
        assert_eq!(print.chapters.len(), 2);
        assert!(!print.chapters[1].body.contains("writer_plan"));
    }
}
