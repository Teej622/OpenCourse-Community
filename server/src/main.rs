use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{DefaultBodyLimit, Path, Request, State},
    http::{header, HeaderMap, StatusCode as Code},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, patch, post},
    Json, Router,
};
use rand_core::OsRng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{any::AnyPoolOptions, AnyPool, Row};
use std::{
    env,
    path::PathBuf,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;
mod accounts;
mod practice;
mod sync;
type ResultCode<T> = Result<T, Code>;
const TTL: i64 = 30 * 86400;
fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
}
fn uid() -> String {
    Uuid::new_v4().to_string()
}
fn hash(v: &str) -> String {
    format!("{:x}", Sha256::digest(v.as_bytes()))
}
fn db(_: sqlx::Error) -> Code {
    Code::INTERNAL_SERVER_ERROR
}
fn secret(k: &str) -> Option<String> {
    let x = match env::var(format!("{k}_FILE")) {
        Ok(p) => std::fs::read_to_string(p).expect("read secret file"),
        Err(_) => env::var(k).unwrap_or_default(),
    };
    let x = x.trim();
    (!x.is_empty()).then(|| x.to_owned())
}
#[derive(Clone)]
pub struct AppState {
    pub pool: AnyPool,
    cfg: Arc<Config>,
}
struct Config {
    key: ring::aead::LessSafeKey,
    setup: Option<String>,
    secure: bool,
    dir: PathBuf,
    files: Vec<String>,
    attempts: tokio::sync::Mutex<Vec<i64>>,
}
#[derive(Serialize)]
pub struct User {
    pub id: String,
    username: String,
    admin: bool,
    pub device_id: String,
}
pub async fn auth(s: &AppState, h: &HeaderMap) -> ResultCode<User> {
    let cookie = h
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let token = cookie
        .split(';')
        .find_map(|v| v.trim().strip_prefix("oc_session="))
        .ok_or(Code::UNAUTHORIZED)?;
    let r = sqlx::query(
        "SELECT u.id,username,admin,d.id AS device_id
      FROM oc_users u JOIN oc_devices d ON d.user_id=u.id
      WHERE d.digest=$1 AND d.expires>$2 AND disabled=0",
    )
    .bind(hash(token))
    .bind(now())
    .fetch_optional(&s.pool)
    .await
    .map_err(db)?
    .ok_or(Code::UNAUTHORIZED)?;
    let id: String = r.get("id");
    if h.get("x-opencourse-user")
        .is_some_and(|v| v.as_bytes() != id.as_bytes())
    {
        return Err(Code::UNAUTHORIZED);
    }
    Ok(User {
        id,
        username: r.get("username"),
        admin: r.get::<i64, _>("admin") == 1,
        device_id: r.get("device_id"),
    })
}
async fn admin(s: &AppState, h: &HeaderMap) -> ResultCode<User> {
    let u = auth(s, h).await?;
    if u.admin {
        Ok(u)
    } else {
        Err(Code::FORBIDDEN)
    }
}
async fn status(State(s): State<AppState>) -> ResultCode<Json<Value>> {
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM oc_users")
        .fetch_one(&s.pool)
        .await
        .map_err(db)?;
    Ok(Json(
        json!({"signup":accounts::enabled(&s.pool).await?,"initialized":n>0,"setup_available":n==0&&s.cfg.setup.is_some()}),
    ))
}
async fn health(State(s): State<AppState>) -> ResultCode<&'static str> {
    sqlx::query("SELECT 1").execute(&s.pool).await.map_err(db)?;
    Ok("ok")
}
#[derive(Deserialize)]
struct Login {
    email: Option<String>,
    username: String,
    password: String,
    device: Option<String>,
    setup_token: Option<String>,
}
impl Login {
    fn name(&self) -> ResultCode<String> {
        let n = self.username.to_ascii_lowercase();
        if !(3..=48).contains(&n.len())
            || !n
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
            || !(12..=256).contains(&self.password.len())
        {
            return Err(Code::BAD_REQUEST);
        }
        Ok(n)
    }
}
async fn password(plain: String, encoded: Option<String>) -> ResultCode<String> {
    // Bound memory even if a client disconnects while Argon2 is running.
    static SLOTS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);
    let slot = SLOTS.try_acquire().map_err(|_| Code::TOO_MANY_REQUESTS)?;
    tokio::task::spawn_blocking(move || {
        let _slot = slot;
        let a = Argon2::default();
        if let Some(p) = encoded {
            let parsed = PasswordHash::new(&p).map_err(|_| Code::INTERNAL_SERVER_ERROR)?;
            a.verify_password(plain.as_bytes(), &parsed)
                .map_err(|_| Code::UNAUTHORIZED)?;
            return Ok(p);
        }
        a.hash_password(plain.as_bytes(), &SaltString::generate(&mut OsRng))
            .map(|p| p.to_string())
            .map_err(|_| Code::INTERNAL_SERVER_ERROR)
    })
    .await
    .map_err(|_| Code::INTERNAL_SERVER_ERROR)?
}
async fn throttle(s: &AppState) -> ResultCode<()> {
    let mut v = s.cfg.attempts.lock().await;
    v.retain(|t| *t > now() - 60);
    if v.len() >= 24 {
        return Err(Code::TOO_MANY_REQUESTS);
    }
    v.push(now());
    Ok(())
}
async fn create(s: &AppState, l: &Login, is_admin: bool, public: bool) -> ResultCode<User> {
    let username = l.name()?;
    let digest = password(l.password.clone(), None).await?;
    let id = uid();
    let email = accounts::encrypt(
        &s.cfg.key,
        &id,
        l.email.as_deref().ok_or(Code::BAD_REQUEST)?.trim(),
    )?;
    let mut t = s.pool.begin().await.map_err(db)?;
    if public {
        let n = sqlx::query("UPDATE oc_policy SET signup=signup WHERE id=1 AND signup=1")
            .execute(&mut *t)
            .await
            .map_err(db)?;
        if n.rows_affected() != 1 {
            return Err(Code::FORBIDDEN);
        }
    }
    if !is_admin {
        let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM oc_users WHERE admin=1")
            .fetch_one(&mut *t)
            .await
            .map_err(db)?;
        if n != 1 {
            return Err(Code::FORBIDDEN);
        }
    }
    let sql = if is_admin {
        "INSERT INTO oc_users(id,username,digest,admin) VALUES($1,$2,$3,1)"
    } else {
        "INSERT INTO oc_users(id,username,digest,admin) VALUES($1,$2,$3,0)"
    };
    sqlx::query(sql)
        .bind(&id)
        .bind(&username)
        .bind(digest)
        .execute(&mut *t)
        .await
        .map_err(|e| {
            if e.as_database_error()
                .is_some_and(|e| e.is_unique_violation())
            {
                Code::CONFLICT
            } else {
                db(e)
            }
        })?;
    sqlx::query("INSERT INTO oc_profile(user_id,email) VALUES($1,$2)")
        .bind(&id)
        .bind(email)
        .execute(&mut *t)
        .await
        .map_err(db)?;
    t.commit().await.map_err(db)?;
    Ok(User {
        id,
        username,
        admin: is_admin,
        device_id: uid(),
    })
}
fn cookie(s: &AppState, t: &str, age: i64) -> String {
    format!(
        "oc_session={t}; HttpOnly; SameSite=Strict; Path=/; Max-Age={age}{}",
        if s.cfg.secure { "; Secure" } else { "" }
    )
}
async fn session(
    s: &AppState,
    u: User,
    device: Option<String>,
    verified: Option<String>,
) -> ResultCode<Response> {
    let token = format!("{}{}", uid(), uid());
    let name: String = device
        .unwrap_or_else(|| "Browser".into())
        .chars()
        .filter(|c| !c.is_control())
        .take(80)
        .collect();
    let time = now();
    sqlx::query("DELETE FROM oc_devices WHERE expires<=$1")
        .bind(time)
        .execute(&s.pool)
        .await
        .map_err(db)?;
    let mut tx = s.pool.begin().await.map_err(db)?;
    // Serialize session issuance with password changes and account disabling.
    let result = sqlx::query(
        "UPDATE oc_users SET disabled=disabled WHERE id=$1 AND disabled=0 AND ($2='' OR digest=$3)",
    )
    .bind(&u.id)
    .bind(verified.as_deref().unwrap_or(""))
    .bind(verified.as_deref().unwrap_or(""))
    .execute(&mut *tx)
    .await
    .map_err(db)?;
    if result.rows_affected() != 1 {
        return Err(Code::UNAUTHORIZED);
    }
    sqlx::query(
        "INSERT INTO oc_devices(id,user_id,digest,name,created,expires) VALUES($1,$2,$3,$4,$5,$6)",
    )
    .bind(&u.device_id)
    .bind(&u.id)
    .bind(hash(&token))
    .bind(name)
    .bind(time)
    .bind(time + TTL)
    .execute(&mut *tx)
    .await
    .map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(([(header::SET_COOKIE, cookie(s, &token, TTL))], Json(u)).into_response())
}
async fn setup(State(s): State<AppState>, Json(l): Json<Login>) -> ResultCode<Response> {
    throttle(&s).await?;
    if s.cfg.setup.is_none() || l.setup_token.as_deref().map(hash) != s.cfg.setup {
        return Err(Code::FORBIDDEN);
    }
    let user = create(&s, &l, true, false).await?;
    session(&s, user, l.device, None).await
}
async fn login(State(s): State<AppState>, Json(l): Json<Login>) -> ResultCode<Response> {
    throttle(&s).await?;
    let username = l.name()?;
    let row = sqlx::query("SELECT id,digest,admin FROM oc_users WHERE username=$1 AND disabled=0")
        .bind(&username)
        .fetch_optional(&s.pool)
        .await
        .map_err(db)?;
    let verified = password(l.password, row.as_ref().map(|r| r.get("digest"))).await?;
    let r = row.ok_or(Code::UNAUTHORIZED)?;
    session(
        &s,
        User {
            id: r.get("id"),
            admin: r.get::<i64, _>("admin") == 1,
            username,
            device_id: uid(),
        },
        l.device,
        Some(verified),
    )
    .await
}
async fn me(State(s): State<AppState>, h: HeaderMap) -> ResultCode<Json<User>> {
    Ok(Json(auth(&s, &h).await?))
}
async fn revoke(s: &AppState, u: &User, id: String) -> ResultCode<Code> {
    sqlx::query("DELETE FROM oc_devices WHERE id=$1 AND user_id=$2")
        .bind(id)
        .bind(&u.id)
        .execute(&s.pool)
        .await
        .map_err(db)?;
    Ok(Code::NO_CONTENT)
}
async fn logout(State(s): State<AppState>, h: HeaderMap) -> ResultCode<Response> {
    let u = auth(&s, &h).await?;
    revoke(&s, &u, u.device_id.clone()).await?;
    Ok((Code::NO_CONTENT, [(header::SET_COOKIE, cookie(&s, "", 0))]).into_response())
}
async fn remove(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ResultCode<Code> {
    revoke(&s, &auth(&s, &h).await?, id).await
}
async fn devices(State(s): State<AppState>, h: HeaderMap) -> ResultCode<Json<Vec<Value>>> {
    let u = auth(&s, &h).await?;
    let rows = sqlx::query("SELECT id,name,created,expires FROM oc_devices WHERE user_id=$1 AND expires>$2 ORDER BY created DESC").bind(u.id).bind(now()).fetch_all(&s.pool).await.map_err(db)?;
    Ok(Json(
        rows.iter()
            .map(|r| {
                json!({
                      "id":r.get::<String,_>("id"),
                      "name":r.get::<String,_>("name"),
                      "created":r.get::<i64,_>("created"),
                      "expires":r.get::<i64,_>("expires")
                })
            })
            .collect(),
    ))
}
async fn users(State(s): State<AppState>, h: HeaderMap) -> ResultCode<Json<Vec<Value>>> {
    admin(&s, &h).await?;
    let rows = sqlx::query("SELECT id,username,admin,disabled,repos,requested,CAST(CASE WHEN email='' THEN 0 ELSE 1 END AS BIGINT) AS has_mail FROM oc_users JOIN oc_profile ON id=user_id ORDER BY username")
        .fetch_all(&s.pool)
        .await
        .map_err(db)?;
    Ok(Json(
        rows.iter()
            .map(|r| {
                json!({
                      "id":r.get::<String,_>("id"),
                      "username":r.get::<String,_>("username"),
                      "admin":r.get::<i64,_>("admin")==1,
                      "repos":r.get::<i64,_>("repos")==1,"requested":r.get::<i64,_>("requested")==1,"has_email":r.get::<i64,_>("has_mail")==1,"disabled":r.get::<i64,_>("disabled")==1
                })
            })
            .collect(),
    ))
}
async fn add(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(l): Json<Login>,
) -> ResultCode<Json<Value>> {
    admin(&s, &h).await?;
    throttle(&s).await?;
    let u = create(&s, &l, false, false).await?;
    Ok(Json(
        json!({"id":u.id,"username":u.username,"admin":false,"disabled":false}),
    ))
}
#[derive(Deserialize)]
struct Change {
    disabled: bool,
}
async fn change(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(c): Json<Change>,
) -> ResultCode<Code> {
    admin(&s, &h).await?;
    let mut t = s.pool.begin().await.map_err(db)?;
    let n = sqlx::query("UPDATE oc_users SET disabled=$1 WHERE id=$2 AND admin=0")
        .bind(c.disabled as i64)
        .bind(&id)
        .execute(&mut *t)
        .await
        .map_err(db)?;
    if n.rows_affected() == 0 {
        return Err(Code::NOT_FOUND);
    }
    sqlx::query("UPDATE oc_profile SET token=NULL,requested=0 WHERE user_id=$1")
        .bind(&id)
        .execute(&mut *t)
        .await
        .map_err(db)?;
    sqlx::query("DELETE FROM oc_devices WHERE user_id=$1")
        .bind(id)
        .execute(&mut *t)
        .await
        .map_err(db)?;
    t.commit().await.map_err(db)?;
    Ok(Code::NO_CONTENT)
}
async fn library(State(s): State<AppState>, h: HeaderMap) -> ResultCode<Json<Vec<Value>>> {
    let u = auth(&s, &h).await?;
    let rows =
        sqlx::query("SELECT scope,title,ver FROM oc_packages p WHERE user_id=$1 AND NOT EXISTS(SELECT 1 FROM oc_restricted b WHERE b.user_id=p.user_id AND b.scope=p.scope) ORDER BY title")
            .bind(u.id)
            .fetch_all(&s.pool)
            .await
            .map_err(db)?;
    Ok(Json(
        rows.iter()
            .map(|r| {
                json!({
                      "key":r.get::<String,_>("scope"),
                      "title":r.get::<String,_>("title"),
                      "version":r.get::<String,_>("ver")
                })
            })
            .collect(),
    ))
}
async fn upload(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(key): Path<String>,
    Json(item): Json<Value>,
) -> ResultCode<Code> {
    let u = auth(&s, &h).await?;
    accounts::allowed(&s, &u.id, &key).await?;
    let text = |v: &Value| {
        v.as_str()
            .filter(|x| !x.is_empty() && x.len() < 1024)
            .map(str::to_owned)
            .ok_or(Code::BAD_REQUEST)
    };
    let c = &item["c"];
    let title = text(&c["title"])?;
    let ver = text(&c["version"])?;
    let zip = text(&item["url"])?.starts_with("zip:");
    if zip && !accounts::can_import(&s, &u.id).await? {
        return Err(Code::FORBIDDEN);
    }
    let valid_source = if zip {
        let sum = text(&item["sha256"])?;
        sum.len() == 64 && sum.bytes().all(|c| c.is_ascii_hexdigit())
    } else {
        item["url"] == "local" && item["sha256"] == "local"
    };
    if !valid_source
        || c["format"] != 1
        || !c["units"].is_array()
        || item["key"] != key
        || key != hash(&format!("{}#{}", text(&item["url"])?, text(&c["id"])?))
    {
        return Err(Code::BAD_REQUEST);
    }
    let data = item.to_string();
    if data.len() > 5_000_000 {
        return Err(Code::PAYLOAD_TOO_LARGE);
    }
    sqlx::query(
        "INSERT INTO oc_packages(user_id,scope,title,ver,content) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(user_id,scope) DO UPDATE
      SET title=excluded.title,ver=excluded.ver,content=excluded.content",
    )
    .bind(u.id)
    .bind(key)
    .bind(title)
    .bind(ver)
    .bind(data)
    .execute(&s.pool)
    .await
    .map_err(db)?;
    Ok(Code::NO_CONTENT)
}
async fn package(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(key): Path<String>,
) -> ResultCode<Response> {
    let u = auth(&s, &h).await?;
    accounts::allowed(&s, &u.id, &key).await?;
    let raw: String =
        sqlx::query_scalar("SELECT content FROM oc_packages WHERE user_id=$1 AND scope=$2")
            .bind(u.id)
            .bind(key)
            .fetch_optional(&s.pool)
            .await
            .map_err(db)?
            .ok_or(Code::NOT_FOUND)?;
    Ok(([(header::CONTENT_TYPE, "application/json")], raw).into_response())
}
async fn delete_package(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(key): Path<String>,
) -> ResultCode<Code> {
    let u = auth(&s, &h).await?;
    accounts::allowed(&s, &u.id, &key).await?;
    sqlx::query("DELETE FROM oc_packages WHERE user_id=$1 AND scope=$2")
        .bind(u.id)
        .bind(key)
        .execute(&s.pool)
        .await
        .map_err(db)?;
    Ok(Code::NO_CONTENT)
}
async fn assets(State(s): State<AppState>, uri: axum::http::Uri) -> ResultCode<Response> {
    let f = uri.path().trim_start_matches('/');
    let f = if f.is_empty() { "index.html" } else { f };
    if !s.cfg.files.iter().any(|x| x == f) {
        return Err(Code::NOT_FOUND);
    }
    let ty = match f.rsplit('.').next().unwrap_or("") {
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "html" => "text/html",
        "json" => "application/json",
        "png" => "image/png",
        "ttf" => "font/ttf",
        "webmanifest" => "application/manifest+json",
        _ => return Err(Code::NOT_FOUND),
    };
    let bytes = tokio::fs::read(s.cfg.dir.join(f))
        .await
        .map_err(|_| Code::NOT_FOUND)?;
    let bytes = if f == "index.html" {
        String::from_utf8(bytes)
            .map_err(|_| Code::INTERNAL_SERVER_ERROR)?
            .replace("<html lang=", "<html data-hosted lang=")
            .into_bytes()
    } else {
        bytes
    };
    Ok(([(header::CONTENT_TYPE, ty)], bytes).into_response())
}
async fn secure(req: Request, next: Next) -> Response {
    let method = req.method().as_str();
    if !matches!(method, "GET" | "HEAD")
        && (req
            .headers()
            .get("x-opencourse")
            .and_then(|v| v.to_str().ok())
            != Some("1")
            || req
                .headers()
                .get("sec-fetch-site")
                .is_some_and(|v| v == "cross-site"))
    {
        return Code::FORBIDDEN.into_response();
    }
    let mut r = next.run(req).await;
    for (key, v) in [
        ("cache-control", "no-store"),
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        ("cross-origin-resource-policy", "same-origin"),
        (
            "content-security-policy",
            concat!(
                "default-src 'none'; ",
                "script-src 'self'; ",
                "style-src 'self' 'unsafe-inline'; ",
                "img-src 'self' data:; ",
                "media-src data:; ",
                "font-src 'self' data:; ",
                "frame-src 'self'; ",
                "frame-ancestors 'self'; ",
                "worker-src 'self'; ",
                "connect-src 'self' https:; ",
                "base-uri 'none'; ",
                "object-src 'none'; ",
                "form-action 'none'; ",
                "manifest-src 'self'"
            ),
        ),
    ] {
        r.headers_mut().insert(key, v.parse().unwrap());
    }
    r
}
async fn init(pool: &AnyPool) -> Result<(), sqlx::Error> {
    for ddl in [
 "CREATE TABLE IF NOT EXISTS oc_users(
        id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,
        digest TEXT NOT NULL,
        admin BIGINT NOT NULL,disabled BIGINT NOT NULL DEFAULT 0)",
 "CREATE UNIQUE INDEX IF NOT EXISTS oc_one_admin ON oc_users(admin) WHERE admin=1",
 "CREATE TABLE IF NOT EXISTS oc_devices(
        id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES oc_users(id),
        digest TEXT UNIQUE NOT NULL,name TEXT NOT NULL,created BIGINT NOT NULL,expires BIGINT NOT NULL)",
 "CREATE INDEX IF NOT EXISTS oc_user_devices ON oc_devices(user_id)",
 "CREATE TABLE IF NOT EXISTS oc_packages(
        user_id TEXT NOT NULL REFERENCES oc_users(id),scope TEXT NOT NULL,title TEXT NOT NULL,
        ver TEXT NOT NULL,content TEXT NOT NULL,PRIMARY KEY(user_id,scope))"
 ]{sqlx::query(ddl).execute(pool).await?;}
    accounts::init(pool).await?;
    practice::init(pool).await?;
    sync::init(pool).await
}
fn app(s: AppState) -> Router {
    let api = Router::new()
        .merge(accounts::router())
        .route("/status", get(status))
        .route("/setup", post(setup))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/me", get(me))
        .route("/devices", get(devices))
        .route("/devices/{id}", delete(remove))
        .route("/admin/users", get(users).post(add))
        .route("/admin/users/{id}", patch(change))
        .layer(DefaultBodyLimit::max(8192))
        .route("/library", get(library))
        .route(
            "/library/{scope}",
            get(package)
                .put(upload)
                .delete(delete_package)
                .layer(DefaultBodyLimit::max(5_000_000)),
        )
        .merge(practice::router())
        .merge(sync::router());
    Router::new()
        .nest("/api/v1", api)
        .route("/health", get(health))
        .fallback(get(assets))
        .layer(middleware::from_fn(secure))
        .with_state(s)
}
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    sqlx::any::install_default_drivers();
    let url =
        secret("DATABASE_URL").unwrap_or_else(|| "sqlite://opencourse.db?mode=rwc".to_string());
    let pool = AnyPoolOptions::new()
        .max_connections(if url.starts_with("sqlite:") { 1 } else { 8 })
        .connect(&url)
        .await?;
    init(&pool).await?;
    let dir = PathBuf::from(env::var("OC_STATIC_DIR").unwrap_or_else(|_| "../web".into()));
    let shell = std::fs::read_to_string(dir.join("shell.mjs"))?;
    let files = shell
        .split('\'')
        .nth(1)
        .ok_or("invalid shell manifest")?
        .split_whitespace()
        .map(str::to_owned)
        .collect();
    let empty = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM oc_users")
        .fetch_one(&pool)
        .await?
        == 0;
    let key = accounts::load_key(&url)?;
    accounts::verify_key(&pool, &key).await?;
    let setup = if empty {
        secret("OC_SETUP_TOKEN").or_else(|| {
            let token = format!("{}{}", uid(), uid());
            eprintln!("OpenCourse initial administrator token: {token}");
            Some(token)
        })
    } else {
        None
    };
    if setup.as_ref().is_some_and(|s| s.len() < 16) {
        return Err("OC_SETUP_TOKEN needs at least 16 bytes".into());
    }
    let cfg = Config {
        key,
        dir,
        files,
        setup: setup.as_deref().map(hash),
        attempts: Default::default(),
        secure: env::var("OC_INSECURE_HTTP").as_deref() != Ok("1"),
    };
    let bind = env::var("OC_BIND").unwrap_or_else(|_| "127.0.0.1:3910".into());
    let listener = tokio::net::TcpListener::bind(bind).await?;
    println!("OpenCourse listening at {}", listener.local_addr()?);
    axum::serve(
        listener,
        app(AppState {
            pool,
            cfg: Arc::new(cfg),
        }),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await?;
    Ok(())
}
