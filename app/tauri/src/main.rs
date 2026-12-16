#![cfg_attr(not(test), windows_subsystem = "windows")]

mod commands;
mod author_commands;
use tauri::{Emitter, Manager};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // WebView2 consumes Ctrl+F/P before DOM keydown. Disable browser
            // accelerators so our find/palette shortcuts reach the editor;
            // movement, selection, copy/paste and undo remain native.
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                window.with_webview(|webview| {
                    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
                    use windows_core::Interface;
                    let configure = || -> windows_core::Result<()> {
                        // SAFETY: with_webview runs on the WebView2 UI thread;
                        // controller/settings handles are live for this call.
                        unsafe {
                            let settings = webview.controller().CoreWebView2()?.Settings()?;
                            settings.cast::<ICoreWebView2Settings3>()?
                                .SetAreBrowserAcceleratorKeysEnabled(false)
                        }
                    };
                    if let Err(error) = configure() {
                        eprintln!("Could not configure editor shortcuts: {error}");
                    }
                })?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" { return; }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("editor-close-requested", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            author_commands::author_scenes,
            author_commands::open_exports_folder,
            author_commands::author_save_scene,
            author_commands::author_move_scene,
            author_commands::author_delete_scene,
            author_commands::author_activity,
            author_commands::author_templates,
            author_commands::author_save_template,
            author_commands::author_create_from_template,
            author_commands::open_print_preview,
            author_commands::print_content,
            author_commands::print_pdf,
            commands::list_directions,
            commands::model_catalog,
            commands::project_info,
            commands::run_index,
            commands::run_bible,
            commands::run_drift,
            commands::var_audit,
            commands::barks,
            commands::episode_validate,
            commands::set_model,
            commands::list_docs,
            commands::read_doc,
            commands::chapter_plan,
            commands::save_chapter_plan,
            commands::write_doc,
            commands::save_doc_checked,
            commands::close_window,
            commands::export_manuscript,
            commands::search_manuscript,
            commands::create_book,
            commands::list_books,
            commands::pick_book_folder,
            commands::list_presets,
            commands::init_project,
            commands::release_board,
            commands::release_set_status,
            commands::run_checks,
            commands::get_alerts_meta,
            commands::new_doc,
            commands::add_dossier,
            commands::save_dossier,
            commands::save_doc_copy,
            commands::run_style,
            commands::ollama_status,
            commands::list_versions,
            commands::restore_version,
            commands::rename_doc,
            commands::reorder_docs,
            commands::backlinks,
            commands::translation_segments,
            commands::translation_mt,
            commands::translation_set,
        ])
        .run(tauri::generate_context!())
        .expect("помилка запуску Writer Studio");
}
