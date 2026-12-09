use skri_core::{
    author::{self, Scene},
    tests_common::tmp_project,
};
fn scene(title: &str, chapter: &str) -> Scene {
    Scene {
        id: 0,
        title: title.into(),
        summary: "Міра знаходить лист".into(),
        pov: "Міра".into(),
        stage: "idea".into(),
        chapter: chapter.into(),
        position: 0,
    }
}
#[test]
fn scene_lifecycle_preserves_order_conflicts_and_cyclic_links() {
    let (_, store) = tmp_project("author-scenes");
    let a = author::save_scene(&store, scene("A", "001.txt"), None).unwrap();
    let b = author::save_scene(&store, scene("B", "002.txt"), None).unwrap();
    author::move_scene(&store, b.id, -1).unwrap();
    assert_eq!(
        author::scenes(&store)
            .unwrap()
            .iter()
            .map(|s| s.title.as_str())
            .collect::<Vec<_>>(),
        vec!["B", "A"]
    );
    author::remap_paths(
        &store,
        &[
            ("001.txt".into(), "002.txt".into()),
            ("002.txt".into(), "001.txt".into()),
        ],
    )
    .unwrap();
    let rows = author::scenes(&store).unwrap();
    assert_eq!(rows[0].chapter, "001.txt");
    assert_eq!(rows[1].chapter, "002.txt");
    let current = rows[1].clone();
    let mut edited = current.clone();
    edited.stage = "done".into();
    let saved = author::save_scene(&store, edited, Some(current)).unwrap();
    assert!(author::save_scene(&store, a.clone(), Some(a)).is_err());
    assert!(author::delete_scene(&store, rows[1].clone()).is_err());
    author::delete_scene(&store, saved).unwrap();
    assert_eq!(author::scenes(&store).unwrap().len(), 1);
    assert!(author::save_scene(&store, scene(" ", ""), None).is_err());
}
#[test]
fn activity_measures_saved_length_changes_without_counting_reopens_or_identical_saves() {
    let (_, store) = tmp_project("author-activity");
    assert!(author::activity(&store, None).unwrap().days.is_empty());
    author::record_activity(&store, "One\r\nTwo", "One\nTwo").unwrap();
    assert!(author::activity(&store, None).unwrap().days.is_empty());
    author::record_activity(&store, "One", "One two three").unwrap();
    author::record_activity(&store, "One two three", "One two three").unwrap();
    author::record_activity(&store, "One two three", "One two").unwrap();
    let stats = author::activity(&store, Some(1000)).unwrap();
    assert_eq!(stats.goal, 1000);
    assert_eq!(
        (
            stats.days[0].added,
            stats.days[0].removed,
            stats.days[0].saves
        ),
        (2, 1, 2)
    );
    assert!(author::activity(&store, Some(-1)).is_err());
    assert_eq!(author::activity(&store, None).unwrap().days[0].added, 2);
}
#[test]
fn custom_templates_are_portable_and_not_activity() {
    let (root, store) = tmp_project("author-templates");
    let id = author::save_template(&store, "Сцена".into(), "# {{title}}\nМіра".into()).unwrap();
    drop(store);
    let reopened = skri_core::ProjectStore::open(&root).unwrap();
    let templates = author::templates(&reopened).unwrap();
    assert_eq!(templates[0].id, id);
    assert_eq!(templates[0].body, "# {{title}}\nМіра");
    assert!(author::activity(&reopened, None).unwrap().days.is_empty());
    assert!(author::save_template(&reopened, "".into(), "Body".into()).is_err());
}
