// Each write compares the revision inside SQL. No lock or clock is shared between replicas.
use crate::{auth, AppState};
use axum::{
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode},
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{AnyPool, Row};
use std::collections::{BTreeMap, HashSet};

const LIMIT: usize = 4_000_000;
const BAD: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;
const STALE: StatusCode = StatusCode::CONFLICT;
type ResultV<T> = Result<T, StatusCode>;
pub async fn init(pool: &AnyPool) -> Result<(), sqlx::Error> {
    sqlx::query("CREATE TABLE IF NOT EXISTS oc_sync (user_id TEXT NOT NULL, scope TEXT NOT NULL, revision BIGINT NOT NULL, reset_floor BIGINT NOT NULL, course_id TEXT NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY(user_id,scope))").execute(pool).await?;
    Ok(())
}
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/sync", get(list).post(exchange))
        .layer(DefaultBodyLimit::max(LIMIT + 1024))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Body {
    scope: String,
    base: i64,
    snapshot: Option<Value>,
    #[serde(default)]
    reset: bool,
}
fn db(_: sqlx::Error) -> StatusCode {
    StatusCode::INTERNAL_SERVER_ERROR
}
async fn list(State(state): State<AppState>, h: HeaderMap) -> ResultV<Json<Value>> {
    let user = auth(&state, &h).await?;
    let rows=sqlx::query("SELECT scope, revision, course_id, reset_floor FROM oc_sync WHERE user_id=$1 ORDER BY scope")
 .bind(&user.id).fetch_all(&state.pool).await.map_err(db)?;
    Ok(Json(Value::Array(rows.into_iter().map(|r|json!({"scope":r.get::<String,_>(0),"revision":r.get::<i64,_>(1),"courseId":r.get::<String,_>(2),"resetFloor":r.get::<i64,_>(3)})).collect())))
}
async fn exchange(
    State(state): State<AppState>,
    h: HeaderMap,
    Json(body): Json<Body>,
) -> ResultV<Json<Value>> {
    if h.get("x-opencourse").and_then(|s| s.to_str().ok()) != Some("1") {
        return Err(StatusCode::FORBIDDEN);
    }
    let user = auth(&state, &h).await?;
    crate::accounts::allowed(&state, &user.id, &body.scope).await?;
    // A restricted member can continue existing courses, create personal courses,
    // and sync administrator assignments or the built-in catalog.
    if let Some(snapshot) = &body.snapshot {
        if !crate::accounts::can_import(&state, &user.id).await? {
            let id = snapshot["courseId"].as_str().ok_or(BAD)?;
            if ![
                "local",
                "https://raw.githubusercontent.com/Teej622/OpenCourse-Community/main/web",
            ]
            .iter()
            .any(|url| crate::hash(&format!("{url}#{id}")) == body.scope)
            {
                let known=sqlx::query("SELECT scope FROM oc_sync WHERE user_id=$1 AND scope=$2 UNION ALL SELECT scope FROM oc_packages WHERE user_id=$3 AND scope=$4").bind(&user.id).bind(&body.scope).bind(&user.id).bind(&body.scope).fetch_optional(&state.pool).await.map_err(db)?;
                if known.is_none() {
                    return Err(StatusCode::FORBIDDEN);
                }
            }
        }
    }
    sync(&state.pool, &user.id, &body).await.map(Json)
}
fn slug(x: &Value) -> bool {
    x.as_str().is_some_and(|s| {
        s.len() <= 63
            && s.starts_with(|c: char| c.is_ascii_lowercase())
            && s.bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
    })
}
fn version(v: &Value) -> ResultV<[u32; 3]> {
    let nums = v
        .as_str()
        .ok_or(BAD)?
        .split('.')
        .map(|p| p.parse::<u32>().map_err(|_| BAD))
        .collect::<Result<Vec<_>, _>>()?;
    nums.try_into().map_err(|_| BAD)
}
fn arr(v: &Value, max: usize) -> ResultV<&Vec<Value>> {
    v.as_array().filter(|a| a.len() <= max).ok_or(BAD)
}
fn validate(s: &Value) -> ResultV<()> {
    if !slug(&s["courseId"]) || s["wifi"]["v"] != 1 || !s["settings"].is_object() {
        return Err(BAD);
    }
    version(&s["version"])?;
    let j = &s["journal"];
    uuid::Uuid::parse_str(j["epoch"].as_str().ok_or(BAD)?).map_err(|_| BAD)?;
    let mut ids = HashSet::new();
    for event in arr(&j["events"], 1024)? {
        let id = event["id"].as_str().ok_or(BAD)?;
        if uuid::Uuid::parse_str(id).is_err()
            || !ids.insert(id)
            || !slug(&event["target"])
            || event["at"].as_u64().is_none()
        {
            return Err(BAD);
        }
    }
    let mut labels = HashSet::new();
    let mut count = 0;
    for unit in arr(&s["layout"], 10)? {
        if !slug(&unit[0]) || !labels.insert(&unit[0]) {
            return Err(BAD);
        }
        for lesson in arr(&unit[1], 5)? {
            if !slug(&lesson[0]) || !labels.insert(&lesson[0]) {
                return Err(BAD);
            }
            for q in arr(&lesson[1], 60)? {
                if !slug(q) || !labels.insert(q) {
                    return Err(BAD);
                }
                count += 1;
            }
        }
    }
    if count == 0 || count > 1000 {
        return Err(BAD);
    }
    for (k, v) in s["wifi"]["stats"].as_object().ok_or(BAD)? {
        if k.parse::<usize>().map_err(|_| BAD)? >= count || !v.is_object() {
            return Err(BAD);
        }
    }
    if let Some(states) = s["wifi"].get("srs") {
        for (id, state) in states.as_object().ok_or(BAD)? {
            if !slug(&json!(id)) || state.as_object().ok_or(BAD)?.len() != 4 {
                return Err(BAD);
            }
            for k in ["due", "at", "minutes", "count"] {
                if state[k].as_u64().ok_or(BAD)? > 9_007_199_254_740_991 {
                    return Err(BAD);
                }
            }
        }
    }
    arr(&s["wifi"]["runs"], 30)?;
    for k in ["game", "readDone", "gates", "readBy"] {
        if !s["wifi"][k].is_null() && !s["wifi"][k].is_object() {
            return Err(BAD);
        }
    }
    if s["wifi"]["game"].is_object() {
        for k in ["owned", "badges", "paid"] {
            let v = &s["wifi"]["game"][k];
            if !v.is_null() && !v.is_object() {
                return Err(BAD);
            }
        }
    }
    Ok(())
}
fn max_fields(a: &mut Value, b: &Value, keys: &[&str]) {
    for &k in keys {
        if b[k].as_u64() > a[k].as_u64() || b[k].as_bool() > a[k].as_bool() {
            a[k] = b[k].clone()
        }
    }
}
fn merge_map(a: &mut Value, b: &Value, key: &str) {
    if let Some(items) = b[key].as_object() {
        for (k, v) in items {
            if v.as_u64() > a[key][k].as_u64() || v.as_bool() > a[key][k].as_bool() {
                a[key][k] = v.clone()
            }
        }
    }
}
fn merge(current: &Value, incoming: &Value) -> ResultV<Value> {
    // Equal layouts guarantee identical positional indexes. Never reinterpret history
    // across reordered layouts. The browser migrates a matching revision by ID.
    if current["layout"] != incoming["layout"] || current["version"] != incoming["version"] {
        return Err(STALE);
    }
    let mut out = current.clone();
    let a = &mut out["wifi"];
    let b = &incoming["wifi"];
    if let Some(cards) = b["srs"].as_object() {
        if a["srs"].is_null() {
            a["srs"] = json!({});
        }
        if !a["srs"].is_object() {
            return Err(BAD);
        }
        for (id, card) in cards {
            let old = &a["srs"][id];
            if (card["at"].as_u64(), card["due"].as_u64())
                > (old["at"].as_u64(), old["due"].as_u64())
            {
                a["srs"][id] = card.clone();
            }
        }
    }
    max_fields(
        a,
        b,
        &[
            "best",
            "turn",
            "activeMs",
            "readMs",
            "finalDone",
            "mockDone",
        ],
    );
    for key in ["gates", "readBy", "readDone"] {
        merge_map(a, b, key)
    }
    if b["game"].is_object() {
        if a["game"].is_null() {
            a["game"] = b["game"].clone()
        } else {
            for key in ["badges", "owned", "paid"] {
                merge_map(&mut a["game"], &b["game"], key)
            }
            // Conservative under compaction. Sum would pay duplicate offline attempts twice.
            max_fields(&mut a["game"], &b["game"], &["bonus"]);
        }
    }
    for (k, next) in b["stats"].as_object().ok_or(BAD)? {
        let prev = &a["stats"][k];
        let mut stat = if prev.is_null() || next["last"].as_u64() > prev["last"].as_u64() {
            next.clone()
        } else {
            prev.clone()
        };
        for side in [prev, next] {
            max_fields(&mut stat, side, &["earned", "miss", "attempts", "reviewed"])
        }
        a["stats"][k] = stat
    }
    let mut runs = arr(&a["runs"], 30)?.clone();
    for r in arr(&b["runs"], 30)? {
        if !runs.contains(r) {
            runs.push(r.clone())
        }
    }
    runs.sort_by_key(|r| std::cmp::Reverse(r["date"].as_u64()));
    runs.truncate(30);
    a["runs"] = Value::Array(runs);
    // A concurrent active round remains on the originating device until submission.
    if !b["run"].is_null() && b["run"] != a["run"] {
        return Err(STALE);
    }
    let mut events = BTreeMap::new();
    for s in [current, incoming] {
        for e in arr(&s["journal"]["events"], 1024)? {
            let id = e["id"].as_str().ok_or(BAD)?;
            if let Some(old) = events.insert(id, e) {
                if old != e {
                    return Err(STALE);
                }
            }
        }
    }
    let mut tail: Vec<_> = events.into_values().cloned().collect();
    tail.sort_by_key(|x| x["at"].as_u64());
    let drop = tail.len().saturating_sub(1024);
    tail.drain(..drop);
    let j = &mut out["journal"];
    max_fields(j, &incoming["journal"], &["compacted"]);
    j["compacted"] = json!(j["compacted"].as_u64().unwrap_or_default().max(drop as u64));
    j["events"] = Value::Array(tail);
    Ok(out)
}
async fn sync(pool: &AnyPool, user: &str, b: &Body) -> ResultV<Value> {
    if b.scope.len() != 64
        || !b
            .scope
            .bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        || b.base < 0
        || b.reset && b.snapshot.is_none()
    {
        return Err(BAD);
    }
    if let Some(s) = &b.snapshot {
        validate(s)?
    }
    for _ in 0..5 {
        let row = sqlx::query(
            "SELECT revision,reset_floor,snapshot FROM oc_sync WHERE user_id=$1 AND scope=$2",
        )
        .bind(user)
        .bind(&b.scope)
        .fetch_optional(pool)
        .await
        .map_err(db)?;
        let (rev, floor, current) = match row {
            None => (0, 0, Value::Null),
            Some(r) => (
                r.get::<i64, _>(0),
                r.get::<i64, _>(1),
                serde_json::from_str::<Value>(&r.get::<String, _>(2))
                    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
            ),
        };
        let result = |revision: i64, reset_floor: i64, s: &Value, merged: bool| json!({"revision":revision,"resetFloor":reset_floor,"snapshot":s,"merged":merged});
        let Some(s) = &b.snapshot else {
            return Ok(result(rev, floor, &current, false));
        };
        if s == &current {
            return Ok(result(rev, floor, s, false));
        }
        if b.base > rev || b.base < floor || b.reset && b.base != rev {
            return Err(STALE);
        }
        if rev > 0 {
            if s["courseId"] != current["courseId"]
                || version(&s["version"])? < version(&current["version"])?
            {
                return Err(STALE);
            }
            let different = s["journal"]["epoch"] != current["journal"]["epoch"];
            if b.reset && !different || !b.reset && different && b.base != 0 {
                return Err(STALE);
            }
        }
        if rev > 0 && !b.reset && b.base == rev {
            // Even a writer at the latest revision cannot rewrite an existing event.
            let prior: BTreeMap<_, _> = arr(&current["journal"]["events"], 1024)?
                .iter()
                .map(|e| (e["id"].as_str().unwrap_or_default(), e))
                .collect();
            for e in arr(&s["journal"]["events"], 1024)? {
                if prior
                    .get(e["id"].as_str().ok_or(BAD)?)
                    .is_some_and(|old| *old != e)
                {
                    return Err(STALE);
                }
            }
        }
        let merged = b.base != rev;
        let next = if merged {
            merge(&current, s)?
        } else {
            s.clone()
        };
        if next == current {
            return Ok(result(rev, floor, &current, merged));
        }
        let data = next.to_string();
        if data.len() > LIMIT {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
        let boundary = if b.reset { rev + 1 } else { floor };
        let changed=sqlx::query("INSERT INTO oc_sync(user_id,scope,revision,reset_floor,course_id,snapshot) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,scope) DO UPDATE SET revision=excluded.revision,reset_floor=excluded.reset_floor,snapshot=excluded.snapshot WHERE oc_sync.revision=$7")
   .bind(user).bind(&b.scope).bind(rev+1).bind(boundary).bind(next["courseId"].as_str().ok_or(BAD)?).bind(data).bind(rev).execute(pool).await.map_err(db)?;
        if changed.rows_affected() == 1 {
            return Ok(result(rev + 1, boundary, &next, merged));
        }
    }
    Err(STALE)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn sample(i: usize) -> Value {
        let epoch = uuid::Uuid::new_v4().to_string();
        json!({"courseId":"abc","version":"1.0.0","settings":{"sound":true,"quiet":false},"layout":[["a",[["b",["q1","q2"]]]]],
   "wifi":{"v":1,"best":1,"run":null,"runs":[],"stats":{i.to_string():{"done":true,"earned":true,"last":10}},"game":{"bonus":10}},
   "journal":{"epoch":epoch,"compacted":0,"events":[{"id":uuid::Uuid::new_v4().to_string(),"type":"answer","target":"q1","at":1234}]}})
    }
    #[test]
    fn newest_rating_wins_per_card() {
        let mut a = sample(0);
        a["wifi"]["srs"] = json!({"card":{"minutes":1,"at":10,"due":60010,"count":1}});
        let mut b = a.clone();
        b["wifi"]["srs"]["card"]["at"] = json!(11);
        validate(&b).unwrap();
        for (x, y) in [(&a, &b), (&b, &a)] {
            assert_eq!(merge(x, y).unwrap()["wifi"]["srs"], b["wifi"]["srs"]);
        }
        b["wifi"]["srs"]["card"]["at"] = json!(-1);
        assert!(validate(&b).is_err());
    }
    #[tokio::test]
    async fn disconnected_devices_retry_reset_and_user_isolation() {
        sqlx::any::install_default_drivers();
        let db = sqlx::any::AnyPoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        init(&db).await.unwrap();
        let mut req = Body {
            base: 0,
            scope: "a".repeat(64),
            snapshot: Some(sample(0)),
            reset: false,
        };
        let a = sync(&db, "alice", &req).await.unwrap();
        assert_eq!(a["revision"], 1);
        assert_eq!(sync(&db, "alice", &req).await.unwrap(), a);
        req.base = 1;
        req.snapshot.as_mut().unwrap()["journal"]["events"][0]["target"] = json!("q2");
        assert_eq!(sync(&db, "alice", &req).await.unwrap_err(), STALE);
        req.base = 0;
        req.snapshot = None;
        assert!(sync(&db, "bob", &req).await.unwrap()["snapshot"].is_null());
        req.snapshot = Some(sample(1));
        let b = sync(&db, "alice", &req).await.unwrap();
        assert_eq!(b["revision"], 2);
        assert_eq!(b["snapshot"]["wifi"]["stats"].as_object().unwrap().len(), 2);
        assert_eq!(b["snapshot"]["wifi"]["game"]["bonus"], 10);
        assert_eq!(sync(&db, "alice", &req).await.unwrap()["revision"], 2);
        req.reset = true;
        req.snapshot = Some(sample(0));
        assert_eq!(sync(&db, "alice", &req).await.unwrap_err(), STALE);
        req.base = 2;
        let r = sync(&db, "alice", &req).await.unwrap();
        assert_eq!(r["resetFloor"], 3);
        req.reset = false;
        req.base = 2;
        req.snapshot = Some(b["snapshot"].clone());
        assert_eq!(sync(&db, "alice", &req).await.unwrap_err(), STALE);
    }
    #[test]
    fn compacted_merge_remains_idempotent() {
        let mut first = sample(0);
        let mut second = sample(1);
        let events = (0..1100)
            .map(|i| {
                json!({
                    "id":uuid::Uuid::new_v4().to_string(), "at":i, "target":"q1"
                })
            })
            .collect::<Vec<_>>();
        first["journal"]["events"] = json!(&events[..1000]);
        second["journal"]["events"] = json!(&events[900..]);
        let merged = merge(&first, &second).unwrap();
        assert_eq!(merged["journal"]["compacted"], 76);
        assert_eq!(merged["journal"]["events"][0]["at"], 76);
        assert_eq!(merged["journal"]["events"].as_array().unwrap().len(), 1024);
        assert_eq!(merge(&merged, &second).unwrap(), merged);
        assert_eq!(merge(&merged, &first).unwrap(), merged);
    }
    #[test]
    fn reject_conflicting_events_and_layouts() {
        let a = sample(0);
        let mut b = a.clone();
        b["journal"]["events"][0]["target"] = json!("q2");
        assert_eq!(merge(&a, &b).unwrap_err(), STALE);
        b = sample(1);
        b["layout"][0][0] = json!("other");
        assert_eq!(merge(&a, &b).unwrap_err(), STALE);
    }
}
