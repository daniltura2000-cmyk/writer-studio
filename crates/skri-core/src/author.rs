//! Portable author tools; persistent data lives in the book database.
use crate::{store::ProjectStore, Error, Result};
use rusqlite::params;
use serde::{Deserialize, Serialize};

fn init(store: &ProjectStore) -> Result<()> {
    store.conn().execute_batch("CREATE TABLE IF NOT EXISTS writer_scenes(id INTEGER PRIMARY KEY,title TEXT NOT NULL,summary TEXT NOT NULL,pov TEXT NOT NULL,stage TEXT NOT NULL,chapter TEXT NOT NULL,position INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS writer_activity(day TEXT PRIMARY KEY,added INTEGER NOT NULL DEFAULT 0,removed INTEGER NOT NULL DEFAULT 0,saves INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS writer_templates(id INTEGER PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS writer_preferences(key TEXT PRIMARY KEY,value INTEGER NOT NULL);")?;
    Ok(())
}
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Scene {
    pub id: i64,
    pub title: String,
    pub summary: String,
    pub pov: String,
    pub stage: String,
    pub chapter: String,
    pub position: i64,
}
pub fn scenes(store: &ProjectStore) -> Result<Vec<Scene>> {
    init(store)?;
    let mut stmt=store.conn().prepare("SELECT id,title,summary,pov,stage,chapter,position FROM writer_scenes ORDER BY position,id")?;
    let rows = stmt.query_map([], |r| {
        Ok(Scene {
            id: r.get(0)?,
            title: r.get(1)?,
            summary: r.get(2)?,
            pov: r.get(3)?,
            stage: r.get(4)?,
            chapter: r.get(5)?,
            position: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
}
pub fn save_scene(
    store: &ProjectStore,
    mut scene: Scene,
    expected: Option<Scene>,
) -> Result<Scene> {
    init(store)?;
    if scene.title.trim().is_empty()
        || scene.title.chars().count() > 200
        || scene.summary.chars().count() > 10000
        || scene.pov.chars().count() > 200
        || !["idea", "draft", "revision", "done"].contains(&scene.stage.as_str())
    {
        return Err(Error::Invalid("Invalid scene".into()));
    }
    let tx = store.conn().unchecked_transaction()?;
    if scene.id == 0 {
        scene.position = tx.query_row(
            "SELECT COALESCE(MAX(position),0)+1 FROM writer_scenes",
            [],
            |r| r.get(0),
        )?;
        tx.execute("INSERT INTO writer_scenes(title,summary,pov,stage,chapter,position) VALUES(?1,?2,?3,?4,?5,?6)",params![scene.title,scene.summary,scene.pov,scene.stage,scene.chapter,scene.position])?;
        scene.id = tx.last_insert_rowid();
    } else {
        let current = scenes(store)?.into_iter().find(|s| s.id == scene.id);
        if current.as_ref() != expected.as_ref() || current.is_none() {
            return Err(Error::Invalid("SCENE_CONFLICT".into()));
        }
        tx.execute(
            "UPDATE writer_scenes SET title=?1,summary=?2,pov=?3,stage=?4,chapter=?5 WHERE id=?6",
            params![
                scene.title,
                scene.summary,
                scene.pov,
                scene.stage,
                scene.chapter,
                scene.id
            ],
        )?;
        scene.position = current.unwrap().position;
    }
    tx.commit()?;
    Ok(scene)
}
pub fn move_scene(store: &ProjectStore, id: i64, direction: i32) -> Result<()> {
    if ![-1, 1].contains(&direction) {
        return Err(Error::Invalid("Invalid direction".into()));
    }
    let rows = scenes(store)?;
    let at = rows
        .iter()
        .position(|s| s.id == id)
        .ok_or_else(|| Error::Invalid("Missing scene".into()))?;
    let next = at as i64 + direction as i64;
    if next < 0 || next >= rows.len() as i64 {
        return Ok(());
    }
    let other = &rows[next as usize];
    let tx = store.conn().unchecked_transaction()?;
    tx.execute(
        "UPDATE writer_scenes SET position=?1 WHERE id=?2",
        params![other.position, id],
    )?;
    tx.execute(
        "UPDATE writer_scenes SET position=?1 WHERE id=?2",
        params![rows[at].position, other.id],
    )?;
    tx.commit()?;
    Ok(())
}
pub fn delete_scene(store: &ProjectStore, expected: Scene) -> Result<()> {
    init(store)?;
    let tx = store.conn().unchecked_transaction()?;
    let current = scenes(store)?.into_iter().find(|s| s.id == expected.id);
    if current.as_ref() != Some(&expected) {
        return Err(Error::Invalid("SCENE_CONFLICT".into()));
    }
    tx.execute("DELETE FROM writer_scenes WHERE id=?1", [expected.id])?;
    tx.commit()?;
    Ok(())
}
pub fn remap_paths(store: &ProjectStore, moves: &[(String, String)]) -> Result<()> {
    init(store)?;
    let rows = scenes(store)?;
    let tx = store.conn().unchecked_transaction()?;
    for scene in rows {
        if let Some((_, to)) = moves.iter().find(|(from, _)| from == &scene.chapter) {
            tx.execute(
                "UPDATE writer_scenes SET chapter=?1 WHERE id=?2",
                params![to, scene.id],
            )?;
        }
    }
    tx.commit()?;
    Ok(())
}
#[derive(Serialize, Debug)]
pub struct ActivityDay {
    pub day: String,
    pub added: i64,
    pub removed: i64,
    pub saves: i64,
}
#[derive(Serialize, Debug)]
pub struct Activity {
    pub today: String,
    pub goal: i64,
    pub days: Vec<ActivityDay>,
}
pub fn record_activity(store: &ProjectStore, before: &str, after: &str) -> Result<()> {
    init(store)?;
    if before.replace("\r\n", "\n") == after.replace("\r\n", "\n") {
        return Ok(());
    }
    let delta = after.split_whitespace().count() as i64 - before.split_whitespace().count() as i64;
    store.conn().execute("INSERT INTO writer_activity(day,added,removed,saves) VALUES(date('now','localtime'),?1,?2,1) ON CONFLICT(day) DO UPDATE SET added=added+excluded.added,removed=removed+excluded.removed,saves=saves+1",params![delta.max(0),(-delta).max(0)])?;
    Ok(())
}
pub fn activity(store: &ProjectStore, goal: Option<i64>) -> Result<Activity> {
    init(store)?;
    if let Some(goal) = goal {
        if !(0..=1_000_000).contains(&goal) {
            return Err(Error::Invalid("Invalid goal".into()));
        }
        store.conn().execute("INSERT INTO writer_preferences(key,value) VALUES('daily_goal',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[goal])?;
    }
    let goal = store.conn().query_row(
        "SELECT COALESCE((SELECT value FROM writer_preferences WHERE key='daily_goal'),500)",
        [],
        |r| r.get(0),
    )?;
    let today = store
        .conn()
        .query_row("SELECT date('now','localtime')", [], |r| r.get(0))?;
    let mut stmt=store.conn().prepare("SELECT day,added,removed,saves FROM writer_activity WHERE day>=date('now','localtime','-29 days') ORDER BY day DESC")?;
    let days = stmt
        .query_map([], |r| {
            Ok(ActivityDay {
                day: r.get(0)?,
                added: r.get(1)?,
                removed: r.get(2)?,
                saves: r.get(3)?,
            })
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(Activity { today, goal, days })
}
#[derive(Serialize, Debug)]
pub struct Template {
    pub id: i64,
    pub title: String,
    pub body: String,
}
pub fn templates(store: &ProjectStore) -> Result<Vec<Template>> {
    init(store)?;
    let mut stmt = store
        .conn()
        .prepare("SELECT id,title,body FROM writer_templates ORDER BY title,id")?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Template {
                id: r.get(0)?,
                title: r.get(1)?,
                body: r.get(2)?,
            })
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(rows)
}
pub fn save_template(store: &ProjectStore, title: String, body: String) -> Result<i64> {
    init(store)?;
    if title.trim().is_empty() || title.chars().count() > 200 || body.len() > 1_000_000 {
        return Err(Error::Invalid("Invalid template".into()));
    }
    store.conn().execute(
        "INSERT INTO writer_templates(title,body) VALUES(?1,?2)",
        params![title.trim(), body],
    )?;
    Ok(store.conn().last_insert_rowid())
}
