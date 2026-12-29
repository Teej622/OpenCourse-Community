// Per-account incremental replication. Serialize writes by locking the account's
// revision row. Changes and the cursor that describes them commit together.
use crate::{auth, AppState};
use axum::{
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode},
    routing::post,
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{AnyPool, Row};
use std::collections::HashSet;
const BAD: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;
const LARGE: StatusCode = StatusCode::PAYLOAD_TOO_LARGE;
const QUOTA: i64 = 64_000_000;
type ResultV<T> = Result<T, StatusCode>;
fn db(_: sqlx::Error) -> StatusCode {
    StatusCode::INTERNAL_SERVER_ERROR
}
pub async fn init(pool: &AnyPool) -> Result<(), sqlx::Error> {
    for ddl in [
       "CREATE TABLE IF NOT EXISTS oc_practice_cursor (user_id TEXT PRIMARY KEY, revision BIGINT NOT NULL)",
       "CREATE TABLE IF NOT EXISTS oc_practice (user_id TEXT NOT NULL, item TEXT NOT NULL, revision BIGINT NOT NULL, modified BIGINT NOT NULL, content TEXT NOT NULL, bytes BIGINT NOT NULL, PRIMARY KEY(user_id,item))",
       "CREATE INDEX IF NOT EXISTS oc_practice_delta ON oc_practice(user_id, revision)"
    ] {sqlx::query(ddl).execute(pool).await?;}
    Ok(())
}
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/practice", post(exchange))
        .layer(DefaultBodyLimit::max(34_000_000))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    base: i64,
    changes: Vec<Change>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Change {
    key: String,
    at: i64,
    value: Value,
}

pub fn valid_rating(s: &Value) -> bool {
    let Some(fields) = s.as_object() else {
        return false;
    };
    if !["due", "at", "minutes", "count"]
        .iter()
        .all(|k| s[k].as_u64().is_some_and(|n| n <= 9_007_199_254_740_991))
    {
        return false;
    }
    let Some(f) = s.get("fsrs") else {
        return fields.len() == 4;
    };
    fields.len() == 5
        && f.as_object().is_some_and(|m| m.len() == 5)
        && f["stability"]
            .as_f64()
            .is_some_and(|n| n > 0. && n <= 36500.)
        && f["difficulty"]
            .as_f64()
            .is_some_and(|n| (1.0..=10.0).contains(&n))
        && f["state"].as_u64().is_some_and(|n| (1..=3).contains(&n))
        && f["steps"].as_u64().is_some_and(|n| n <= 2)
        && f["lapses"]
            .as_u64()
            .is_some_and(|n| n <= 9_007_199_254_740_991)
}
fn identifier(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 100
        && id.as_bytes()[0].is_ascii_lowercase()
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}
fn scope(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}
fn only(v: &Value, allowed: &[&str]) -> bool {
    v.as_object()
        .is_some_and(|m| m.keys().all(|k| allowed.contains(&k.as_str())))
}
fn media_key(id: &str) -> bool {
    id.len() <= 6 && id.parse::<u32>().is_ok_and(|n| n.to_string() == id)
}
fn valid_deck(d: &Value, id: &str) -> bool {
    if d.is_null() {
        return true;
    } // Delete markers prevent resurrection from offline devices.
    if !only(d, &["name", "id", "course", "target", "cards", "media"])
        || d["id"] != id
        || !d["name"]
            .as_str()
            .is_some_and(|n| !n.is_empty() && n.len() <= 1024)
        || !d["course"]
            .as_str()
            .is_some_and(|s| s.is_empty() || scope(s))
        || !d["target"]
            .as_str()
            .is_some_and(|s| s.is_empty() || identifier(s))
    {
        return false;
    }
    if let Some(m) = d.get("media") {
        let Some(items) = m.as_object() else {
            return false;
        };
        for (key, value) in items {
            if !media_key(key) {
                return false;
            }
            let Some((header, body)) = value.as_str().and_then(|v| v.split_once(',')) else {
                return false;
            };
            if !matches!(
                header,
                "data:image/png;base64"
                    | "data:image/jpeg;base64"
                    | "data:audio/wav;base64"
                    | "data:audio/mpeg;base64"
                    | "data:audio/ogg;base64"
            ) || body.len() > 2_800_000
                || !body
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b))
            {
                return false;
            }
        }
    }
    let Some(cards) = d["cards"].as_array() else {
        return false;
    };
    let mut seen = HashSet::new();
    (1..=10000).contains(&cards.len())
        && cards.iter().all(|card| {
            only(card, &["id", "front", "back", "frontMedia", "backMedia"])
                && card["id"]
                    .as_str()
                    .is_some_and(|i| identifier(i) && seen.insert(i))
                && ["front", "back"]
                    .iter()
                    .all(|side| card[side].as_str().is_some_and(|s| s.len() <= 50000))
                && ["frontMedia", "backMedia"].iter().all(|side| {
                    card.get(side).is_none_or(|refs| {
                        refs.as_array().is_some_and(|a| {
                            a.len() <= 8
                                && a.iter().all(|v| {
                                    v.as_str()
                                        .is_some_and(|i| media_key(i) && d["media"][i].is_string())
                                })
                        })
                    })
                })
        })
}
fn valid(c: &Change) -> bool {
    if !(0..=9_007_199_254_740_991).contains(&c.at) {
        return false;
    }
    let v = &c.value;
    if let Some(id) = c.key.strip_prefix("deck:") {
        return identifier(id) && valid_deck(v, id);
    }
    if c.at != v["at"].as_i64().unwrap_or(-1) {
        return false;
    }
    if let Some(id) = c.key.strip_prefix("rating:personal/") {
        return identifier(id) && valid_rating(v);
    }
    if let Some(id) = c.key.strip_prefix("review:") {
        return uuid::Uuid::parse_str(id).is_ok()
            && v["id"] == id
            && only(v, &["id", "key", "at", "grade", "newCard"])
            && v["key"]
                .as_str()
                .and_then(|k| k.split_once('/'))
                .is_some_and(|(source, card)| {
                    (source == "personal" || scope(source)) && identifier(card)
                })
            && v["grade"].as_u64().is_some_and(|n| n <= 3)
            && v["newCard"].is_boolean();
    }
    false
}
async fn exchange(
    State(state): State<AppState>,
    h: HeaderMap,
    Json(body): Json<Request>,
) -> ResultV<Json<Value>> {
    let user = auth(&state, &h).await?;
    sync(&state.pool, &user.id, body).await.map(Json)
}
async fn sync(pool: &AnyPool, user: &str, body: Request) -> ResultV<Value> {
    let mut seen = HashSet::new();
    if body.base < 0
        || body.changes.len() > 512
        || !body.changes.iter().all(|c| seen.insert(&c.key) && valid(c))
    {
        return Err(BAD);
    }
    let mut tx = pool.begin().await.map_err(db)?;
    if !body.changes.is_empty() {
        // UPSERT acquires a write lock even for an existing row on SQLite and Postgres.
        sqlx::query(
            "INSERT INTO oc_practice_cursor(user_id,revision) VALUES($1,0)
                     ON CONFLICT(user_id) DO UPDATE SET revision=oc_practice_cursor.revision",
        )
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    }
    let rev: i64 = sqlx::query_scalar("SELECT revision FROM oc_practice_cursor WHERE user_id=$1")
        .bind(user)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        .unwrap_or(0);
    if body.base > rev {
        return Err(StatusCode::CONFLICT);
    }
    let mut changed = false;
    let mut changes = vec![];
    for c in body.changes {
        let content = c.value.to_string();
        if content.len() > 32_000_000 {
            return Err(LARGE);
        }
        if let Some(row) = sqlx::query(
            "SELECT modified,content,revision FROM oc_practice WHERE user_id=$1 AND item=$2",
        )
        .bind(user)
        .bind(&c.key)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?
        {
            let old = row.get::<String, _>(1);
            if c.key.starts_with("review:") && old != content {
                return Err(StatusCode::CONFLICT);
            }
            if (row.get::<i64, _>(0), &old) >= (c.at, &content) {
                // Even when the caller already knows this revision, return the
                // canonical record if a delayed local write lost the tie-break.
                if row.get::<i64, _>(2) <= body.base
                    && (row.get::<i64, _>(0) != c.at || old != content)
                {
                    let value: Value = serde_json::from_str(&old).map_err(|_| BAD)?;
                    changes.push(json!({"key":c.key,"at":row.get::<i64,_>(0),"value":value}));
                }
                continue;
            }
        }
        sqlx::query("INSERT INTO oc_practice (user_id,item,revision,modified,content,bytes) VALUES($1,$2,$3,$4,$5,$6)
                     ON CONFLICT(user_id,item) DO UPDATE SET revision=excluded.revision,
                     modified=excluded.modified,content=excluded.content,bytes=excluded.bytes")
    .bind(user).bind(&c.key).bind(rev+1).bind(c.at).bind(&content).bind((content.len()+c.key.len()+80) as i64).execute(&mut *tx).await.map_err(db)?;
        changed = true;
    }
    let revision = rev + i64::from(changed);
    if changed {
        let bytes: i64 = sqlx::query_scalar(
            "SELECT CAST(SUM(bytes) AS BIGINT) FROM oc_practice WHERE user_id=$1",
        )
        .bind(user)
        .fetch_one(&mut *tx)
        .await
        .map_err(db)?;
        if bytes > QUOTA {
            return Err(LARGE);
        }
        sqlx::query("UPDATE oc_practice_cursor SET revision=$2 WHERE user_id=$1")
            .bind(user)
            .bind(revision)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
    }
    if body.base < revision {
        for row in sqlx::query("SELECT item,modified,content FROM oc_practice WHERE user_id=$1 AND revision>$2 AND revision<=$3")
            .bind(user).bind(body.base).bind(revision).fetch_all(&mut *tx).await.map_err(db)?
        {
    let value:Value=serde_json::from_str(&row.get::<String,_>(2)).map_err(|_|BAD)?;
    changes.push(json!({"key":row.get::<String,_>(0),"at":row.get::<i64,_>(1),"value":value}));
  }
    }
    tx.commit().await.map_err(db)?;
    Ok(json!({"revision":revision,"changes":changes}))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn change(key: &str, at: i64, value: Value) -> Change {
        Change {
            key: key.into(),
            at,
            value,
        }
    }
    fn rating(at: i64) -> Change {
        change(
            "rating:personal/card",
            at,
            json!({"due":at+60000,"at":at,"minutes":1,"count":1,
           "fsrs":{"difficulty":3.8,"state":1,"steps":1,"lapses":0,"stability":0.1}}),
        )
    }
    fn deck(at: i64) -> Change {
        change(
            "deck:mydeck",
            at,
            json!({"id":"mydeck","name":"Hiragana","course":"","target":"",
           "media":{"0":"data:image/png;base64,YQ=="},"cards":[{"id":"card","front":"あ","back":"a","frontMedia":["0"]}]}),
        )
    }
    #[test]
    fn rejects_invalid_media_and_schedule() {
        let mut d = deck(1);
        assert!(valid(&d));
        d.value["media"]["0"] = json!("https://untrusted.example/");
        assert!(!valid(&d));
        let mut r = rating(2);
        assert!(valid(&r));
        r.value["fsrs"]["difficulty"] = json!(100);
        assert!(!valid(&r));
    }
    #[tokio::test]
    async fn offline_ratings_deletion_retries_and_account_isolation() {
        sqlx::any::install_default_drivers();
        let pool = sqlx::any::AnyPoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        init(&pool).await.unwrap();
        let push = |base, changes| sync(&pool, "learner", Request { base, changes });
        let id = uuid::Uuid::new_v4().to_string();
        let event = |grade| {
            change(
                &format!("review:{id}"),
                10,
                json!({"id":id,"grade":grade,"newCard":true,"key":"personal/card","at":10}),
            )
        };
        let first = push(0, vec![deck(5), rating(10), event(2)]).await.unwrap();
        assert_eq!(first["revision"], 1);
        assert_eq!(first["changes"].as_array().unwrap().len(), 3);
        assert_eq!(
            push(0, vec![deck(5), rating(10), event(2)]).await.unwrap()["revision"],
            1
        );
        let update = push(1, vec![change("deck:mydeck", 20, Value::Null), rating(20)])
            .await
            .unwrap();
        assert_eq!(update["revision"], 2);
        let stale = push(1, vec![deck(15), rating(15)]).await.unwrap();
        assert_eq!(stale["revision"], 2);
        assert!(stale["changes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r["key"] == "deck:mydeck" && r["value"].is_null()));
        assert_eq!(
            push(2, vec![rating(15)]).await.unwrap()["changes"][0]["at"],
            20
        );
        assert_eq!(
            push(2, vec![rating(25), event(1)]).await.unwrap_err(),
            StatusCode::CONFLICT
        );
        assert_eq!(push(2, vec![]).await.unwrap()["changes"], json!([]));
        let other = sync(
            &pool,
            "other",
            Request {
                base: 0,
                changes: vec![],
            },
        )
        .await
        .unwrap();
        assert_eq!(other["revision"], 0);
    }
}
