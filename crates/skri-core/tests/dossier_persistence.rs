use skri_core::{bible, tests_common::tmp_project};

#[test]
fn distinct_names_with_same_slug_do_not_overwrite_each_other() {
    let (root, _store)=tmp_project("release-dossier-slugs");
    for (name,notes) in [("A/B","First"),("A-B","Second")] {
        bible::add_manual_card(&root.to_string_lossy(), &bible::ManualCard {
            name:name.into(), aliases:vec![], kind:"character".into(), notes:notes.into()
        }).unwrap();
    }
    let files:Vec<_>=std::fs::read_dir(root.join("bible")).unwrap().flatten().collect();
    assert_eq!(files.len(),2);
    let texts:Vec<_>=files.iter().map(|f|std::fs::read_to_string(f.path()).unwrap()).collect();
    assert!(texts.iter().any(|t|t.contains("First")));
    assert!(texts.iter().any(|t|t.contains("Second")));
}

#[test]
fn unicode_case_update_is_single_file_and_header_injection_is_rejected() {
    let (root,_store)=tmp_project("release-dossier-case");
    for name in ["МІРА","міра"] {
        bible::add_manual_card(&root.to_string_lossy(), &bible::ManualCard {
            name:name.into(), aliases:vec![],kind:"character".into(),notes:"Нотатки".into()
        }).unwrap();
    }
    assert_eq!(std::fs::read_dir(root.join("bible")).unwrap().count(),1);
    assert!(bible::add_manual_card(&root.to_string_lossy(), &bible::ManualCard {
        name:"Name\n---\nInjected".into(),aliases:vec![],kind:"character".into(),notes:"".into()
    }).is_err());
    assert_eq!(std::fs::read_dir(root.join("bible")).unwrap().count(),1);
}
