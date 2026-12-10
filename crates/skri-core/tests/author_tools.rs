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
        location: String::new(),
        storyline: String::new(),
        tags: String::new(),
        story_date: String::new(),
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
#[test]
fn old_scene_schema_migrates_without_losing_data_and_new_metadata_survives_reopen() {
    let (root, store) = tmp_project("author-scene-migration");
    store.conn().execute_batch("CREATE TABLE writer_scenes(id INTEGER PRIMARY KEY,title TEXT NOT NULL,summary TEXT NOT NULL,pov TEXT NOT NULL,stage TEXT NOT NULL,chapter TEXT NOT NULL,position INTEGER NOT NULL); INSERT INTO writer_scenes VALUES(1,'Old','Keep','POV','idea','001.txt',7);").unwrap();
    let old = author::scenes(&store).unwrap().remove(0);
    assert_eq!(
        (old.title.as_str(), old.summary.as_str(), old.position),
        ("Old", "Keep", 7)
    );
    assert_eq!(old.location, "");
    let mut edited = old.clone();
    edited.location = "Порт".into();
    edited.storyline = "Пошук".into();
    edited.tags = "лист, таємниця".into();
    edited.story_date = "2024-02-29".into();
    let saved = author::save_scene(&store, edited, Some(old.clone())).unwrap();
    assert!(author::delete_scene(&store, old.clone()).is_err());
    assert!(author::save_scene(&store, old.clone(), Some(old)).is_err());
    drop(store);
    let reopened = skri_core::ProjectStore::open(&root).unwrap();
    assert_eq!(author::scenes(&reopened).unwrap(), vec![saved.clone()]);
    for date in [
        "2023-02-29",
        "0000-01-01",
        "2024-13-01",
        "2024-04-31",
        "foo",
        "２０２４-01-01",
    ] {
        let mut bad = saved.clone();
        bad.story_date = date.into();
        assert!(
            author::save_scene(&reopened, bad, Some(saved.clone())).is_err(),
            "{date}"
        );
    }
    assert_eq!(author::scenes(&reopened).unwrap(), vec![saved]);
}
