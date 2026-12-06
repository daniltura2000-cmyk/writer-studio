#![cfg_attr(not(test), windows_subsystem = "windows")]

mod commands;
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
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("editor-close-requested", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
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
        ])
        .run(tauri::generate_context!())
        .expect("помилка запуску Writer Studio");
}
