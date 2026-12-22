use super::*;
use lettre::{
    transport::smtp::authentication::Credentials, AsyncSmtpTransport, AsyncTransport, Message,
    Tokio1Executor,
};
use ring::{
    aead::*,
    rand::{SecureRandom, SystemRandom},
};
use std::io::Write;
use std::time::Duration;

const BAD: Code = Code::BAD_REQUEST;
const FAIL: Code = Code::INTERNAL_SERVER_ERROR;
pub fn load_key(url: &str) -> Result<LessSafeKey, Box<dyn std::error::Error>> {
    let encoded = if let Some(k) = secret("OC_EMAIL_KEY") {
        k
    } else {
        let path = if let Some(path) = env::var_os("OC_KEY_PATH") {
            PathBuf::from(path)
        } else if url.starts_with("sqlite:") {
            PathBuf::from(
                url.trim_start_matches("sqlite:")
                    .trim_start_matches("//")
                    .split('?')
                    .next()
                    .unwrap(),
            )
            .with_extension("email.key")
        } else {
            return Err("Set OC_EMAIL_KEY or OC_KEY_PATH for PostgreSQL".into());
        };
        if !path.exists() {
            let mut opts = std::fs::OpenOptions::new();
            opts.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                opts.mode(0o600);
            }
            let mut file = opts.open(&path)?;
            let mut k = [0u8; 32];
            SystemRandom::new().fill(&mut k).map_err(|_| "random key")?;
            file.write_all(hex(&k).as_bytes())?;
            file.sync_all()?;
        }
        std::fs::read_to_string(path)?.trim().to_string()
    };
    let key = unhex(&encoded).map_err(|_| "Invalid email key")?;
    Ok(LessSafeKey::new(
        UnboundKey::new(&AES_256_GCM, &key).map_err(|_| "Expected a 32-byte hex email key")?,
    ))
}
fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}
fn unhex(s: &str) -> ResultCode<Vec<u8>> {
    if !s.is_ascii() || s.len() % 2 != 0 {
        return Err(FAIL);
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(|_| FAIL))
        .collect()
}
pub fn encrypt(key: &LessSafeKey, id: &str, email: &str) -> ResultCode<String> {
    if email.len() > 254 || email.parse::<lettre::Address>().is_err() {
        return Err(BAD);
    }
    let mut nonce = [0; 12];
    SystemRandom::new().fill(&mut nonce).map_err(|_| FAIL)?;
    let mut buf = email.as_bytes().to_vec();
    key.seal_in_place_append_tag(
        Nonce::assume_unique_for_key(nonce),
        Aad::from(id.as_bytes()),
        &mut buf,
    )
    .map_err(|_| FAIL)?;
    Ok(hex(&nonce) + &hex(&buf))
}
fn decrypt(key: &LessSafeKey, id: &str, data: &str) -> ResultCode<String> {
    let mut b = unhex(data)?;
    if b.len() < 28 {
        return Err(FAIL);
    }
    let (n, c) = b.split_at_mut(12);
    let p = key
        .open_in_place(
            Nonce::try_assume_unique_for_key(n).map_err(|_| FAIL)?,
            Aad::from(id.as_bytes()),
            c,
        )
        .map_err(|_| FAIL)?;
    String::from_utf8(p.to_vec()).map_err(|_| FAIL)
}
pub async fn init(pool: &AnyPool) -> Result<(), sqlx::Error> {
    for q in [
 "CREATE TABLE IF NOT EXISTS oc_policy(id BIGINT PRIMARY KEY,signup BIGINT NOT NULL)",
 "INSERT INTO oc_policy VALUES(1,CASE WHEN EXISTS(SELECT 1 FROM oc_users) THEN 0 ELSE 1 END) ON CONFLICT(id) DO NOTHING",
 "CREATE TABLE IF NOT EXISTS oc_profile(user_id TEXT PRIMARY KEY REFERENCES oc_users(id),email TEXT NOT NULL DEFAULT '',repos BIGINT NOT NULL DEFAULT 1,requested BIGINT NOT NULL DEFAULT 0,token TEXT,expires BIGINT NOT NULL DEFAULT 0)",
 "INSERT INTO oc_profile(user_id) SELECT id FROM oc_users WHERE true ON CONFLICT(user_id) DO NOTHING",
 "CREATE TABLE IF NOT EXISTS oc_restricted(user_id TEXT NOT NULL REFERENCES oc_users(id),scope TEXT NOT NULL,title TEXT NOT NULL,PRIMARY KEY(user_id,scope))"
 ]{sqlx::query(q).execute(pool).await?;}
    Ok(())
}
pub async fn enabled(p: &AnyPool) -> ResultCode<bool> {
    Ok(
        sqlx::query_scalar::<_, i64>("SELECT signup FROM oc_policy WHERE id=1")
            .fetch_one(p)
            .await
            .map_err(db)?
            == 1,
    )
}
async fn signup(State(s): State<AppState>, Json(l): Json<Login>) -> ResultCode<Response> {
    throttle(&s).await?;
    if !enabled(&s.pool).await? {
        return Err(Code::FORBIDDEN);
    }
    let user = create(&s, &l, false, true).await?;
    session(&s, user, l.device, None).await
}
#[derive(Deserialize)]
struct Policy {
    signup: bool,
}
async fn policy(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(body): Json<Policy>,
) -> ResultCode<Code> {
    admin(&s, &h).await?;
    sqlx::query("UPDATE oc_policy SET signup=$1 WHERE id=1")
        .bind(body.signup as i64)
        .execute(&s.pool)
        .await
        .map_err(db)?;
    Ok(Code::NO_CONTENT)
}
async fn profile(State(s): State<AppState>, h: HeaderMap) -> ResultCode<Json<Value>> {
    let u = auth(&s, &h).await?;
    let r = sqlx::query("SELECT email,repos FROM oc_profile WHERE user_id=$1")
        .bind(&u.id)
        .fetch_one(&s.pool)
        .await
        .map_err(db)?;
    let email: String = r.get(0);
    let blocked: Vec<String> =
        sqlx::query_scalar("SELECT scope FROM oc_restricted WHERE user_id=$1")
            .bind(&u.id)
            .fetch_all(&s.pool)
            .await
            .map_err(db)?;
    Ok(Json(
        json!({"email":if email.is_empty(){String::new()}else{decrypt(&s.cfg.key,&u.id,&email)?},"repos":r.get::<i64,_>(1)==1,"blocked":blocked}),
    ))
}
#[derive(Deserialize)]
struct Update {
    password: String,
    email: String,
}
async fn update(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(b): Json<Update>,
) -> ResultCode<Code> {
    let u = auth(&s, &h).await?;
    throttle(&s).await?;
    let digest: String = sqlx::query_scalar("SELECT digest FROM oc_users WHERE id=$1")
        .bind(&u.id)
        .fetch_one(&s.pool)
        .await
        .map_err(db)?;
    password(b.password, Some(digest.clone())).await?;
    let email = encrypt(&s.cfg.key, &u.id, b.email.trim())?;
    let n=sqlx::query("UPDATE oc_profile SET email=$1,token=NULL,requested=0 WHERE user_id=$2 AND EXISTS(SELECT 1 FROM oc_users WHERE id=$3 AND digest=$4)").bind(email).bind(&u.id).bind(&u.id).bind(digest).execute(&s.pool).await.map_err(db)?;
    if n.rows_affected() != 1 {
        return Err(Code::CONFLICT);
    }
    Ok(Code::NO_CONTENT)
}
#[derive(Deserialize)]
struct Forgot {
    username: String,
}
async fn forgot(State(s): State<AppState>, Json(b): Json<Forgot>) -> ResultCode<Code> {
    throttle(&s).await?;
    sqlx::query("UPDATE oc_profile SET requested=1 WHERE user_id IN (SELECT id FROM oc_users WHERE username=$1 AND disabled=0) AND email<>''").bind(b.username.to_ascii_lowercase()).execute(&s.pool).await.map_err(db)?;
    Ok(Code::NO_CONTENT)
}
#[derive(Deserialize)]
struct Decision {
    action: String,
}
async fn send(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<Decision>,
) -> ResultCode<Code> {
    admin(&s, &h).await?;
    if b.action == "deny" {
        sqlx::query("UPDATE oc_profile SET requested=0,token=NULL WHERE user_id=$1")
            .bind(id)
            .execute(&s.pool)
            .await
            .map_err(db)?;
        return Ok(Code::NO_CONTENT);
    }
    if !matches!(b.action.as_str(), "approve" | "send") {
        return Err(BAD);
    }
    throttle(&s).await?;
    let r=sqlx::query("SELECT email,requested FROM oc_profile JOIN oc_users ON id=user_id WHERE id=$1 AND disabled=0").bind(&id).fetch_optional(&s.pool).await.map_err(db)?.ok_or(Code::NOT_FOUND)?;
    if b.action == "approve" && r.get::<i64, _>(1) != 1 {
        return Err(Code::CONFLICT);
    }
    let enc: String = r.get(0);
    let email = decrypt(&s.cfg.key, &id, &enc)?;
    let unavailable = Code::SERVICE_UNAVAILABLE;
    let host = secret("OC_SMTP_HOST").ok_or(unavailable)?;
    let origin = secret("OC_PUBLIC_URL").ok_or(unavailable)?;
    let url = reqwest::Url::parse(&origin).map_err(|_| unavailable)?;
    if url.scheme() != "https" || url.origin().ascii_serialization() != origin.trim_end_matches('/')
    {
        return Err(unavailable);
    }
    let token = format!("{}{}", uid(), uid());
    let message=Message::builder().from(secret("OC_SMTP_FROM").ok_or(unavailable)?.parse().map_err(|_|unavailable)?)
 .to(email.parse().map_err(|_|BAD)?).subject("Reset your OpenCourse password")
 .body(format!("Choose a new password within 20 minutes at {}/#reset={}\n\nIf you did not request this, ignore this email.",url.origin().ascii_serialization(),token)).map_err(|_|FAIL)?;
    let mut transport = AsyncSmtpTransport::<Tokio1Executor>::relay(&host)
        .map_err(|_| unavailable)?
        .port(465)
        .timeout(Some(Duration::from_secs(15)));
    if let Some(name) = secret("OC_SMTP_USER") {
        transport = transport.credentials(Credentials::new(
            name,
            secret("OC_SMTP_PASSWORD").ok_or(unavailable)?,
        ))
    }
    let n = sqlx::query("UPDATE oc_profile SET token=$1,expires=$2 WHERE user_id=$3 AND email=$4")
        .bind(hash(&token))
        .bind(now() + 1200)
        .bind(&id)
        .bind(enc)
        .execute(&s.pool)
        .await
        .map_err(db)?;
    if n.rows_affected() != 1 {
        return Err(Code::CONFLICT);
    }
    let success = transport.build().send(message).await.is_ok();
    let q = if success {
        "UPDATE oc_profile SET requested=0 WHERE user_id=$1 AND token=$2"
    } else {
        "UPDATE oc_profile SET token=NULL WHERE user_id=$1 AND token=$2"
    };
    sqlx::query(q)
        .bind(id)
        .bind(hash(&token))
        .execute(&s.pool)
        .await
        .map_err(db)?;
    if !success {
        return Err(Code::BAD_GATEWAY);
    }
    Ok(Code::NO_CONTENT)
}
#[derive(Deserialize)]
struct Reset {
    token: String,
    password: String,
}
async fn reset(State(s): State<AppState>, Json(b): Json<Reset>) -> ResultCode<Code> {
    throttle(&s).await?;
    if !(12..=256).contains(&b.password.len()) || b.token.len() != 72 {
        return Err(BAD);
    }
    let digest = password(b.password, None).await?;
    let mut t = s.pool.begin().await.map_err(db)?;
    let id:String=sqlx::query_scalar("UPDATE oc_profile SET token=NULL,requested=0 WHERE token=$1 AND expires>$2 AND user_id IN (SELECT id FROM oc_users WHERE disabled=0) RETURNING user_id").bind(hash(&b.token)).bind(now()).fetch_optional(&mut *t).await.map_err(db)?.ok_or(BAD)?;
    sqlx::query("UPDATE oc_users SET digest=$1 WHERE id=$2")
        .bind(digest)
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
pub async fn allowed(s: &AppState, id: &str, key: &str) -> ResultCode<()> {
    let n: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM oc_restricted WHERE user_id=$1 AND scope=$2")
            .bind(id)
            .bind(key)
            .fetch_one(&s.pool)
            .await
            .map_err(db)?;
    if n > 0 {
        return Err(Code::FORBIDDEN);
    }
    Ok(())
}
async fn courses(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> ResultCode<Json<Value>> {
    admin(&s, &h).await?;
    let mut list = std::collections::BTreeMap::new();
    for (q, status) in [
        (
            "SELECT scope,course_id FROM oc_sync WHERE user_id=$1",
            "Synced",
        ),
        (
            "SELECT scope,title FROM oc_packages WHERE user_id=$1",
            "Library",
        ),
        (
            "SELECT scope,title FROM oc_restricted WHERE user_id=$1",
            "Blocked",
        ),
    ] {
        for r in sqlx::query(q)
            .bind(&id)
            .fetch_all(&s.pool)
            .await
            .map_err(db)?
        {
            let key: String = r.get(0);
            list.insert(
                key.clone(),
                json!({"key":key,"title":r.get::<String,_>(1),"status":status}),
            );
        }
    }
    Ok(Json(json!(list.into_values().collect::<Vec<_>>())))
}
async fn manage(
    State(s): State<AppState>,
    h: HeaderMap,
    Path((id, key)): Path<(String, String)>,
    Json(b): Json<Decision>,
) -> ResultCode<Code> {
    let a = admin(&s, &h).await?;
    let mut t = s.pool.begin().await.map_err(db)?;
    match b.action.as_str() {
        "assign" => {
            let n=sqlx::query("INSERT INTO oc_packages(user_id,scope,title,ver,content) SELECT $1,scope,title,ver,content FROM oc_packages WHERE user_id=$2 AND scope=$3 ON CONFLICT(user_id,scope) DO NOTHING").bind(&id).bind(&a.id).bind(&key).execute(&mut *t).await.map_err(db)?;
            if n.rows_affected() == 0 {
                return Err(Code::CONFLICT);
            }
        }
        "remove" => {
            sqlx::query("DELETE FROM oc_packages WHERE user_id=$1 AND scope=$2")
                .bind(&id)
                .bind(&key)
                .execute(&mut *t)
                .await
                .map_err(db)?;
        }
        "block" => {
            let title: String=sqlx::query_scalar("SELECT title FROM oc_packages WHERE user_id=$1 AND scope=$2 UNION ALL SELECT course_id FROM oc_sync WHERE user_id=$3 AND scope=$4 LIMIT 1").bind(&id).bind(&key).bind(&id).bind(&key).fetch_optional(&mut *t).await.map_err(db)?.ok_or(Code::NOT_FOUND)?;
            sqlx::query("INSERT INTO oc_restricted VALUES($1,$2,$3) ON CONFLICT DO NOTHING")
                .bind(&id)
                .bind(&key)
                .bind(title)
                .execute(&mut *t)
                .await
                .map_err(db)?;
        }
        "allow" => {
            sqlx::query("DELETE FROM oc_restricted WHERE user_id=$1 AND scope=$2")
                .bind(&id)
                .bind(&key)
                .execute(&mut *t)
                .await
                .map_err(db)?;
        }
        _ => return Err(BAD),
    }
    t.commit().await.map_err(db)?;
    Ok(Code::NO_CONTENT)
}
#[derive(Deserialize)]
struct Access {
    repos: bool,
}
async fn access(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(b): Json<Access>,
) -> ResultCode<Code> {
    admin(&s, &h).await?;
    let n=sqlx::query("UPDATE oc_profile SET repos=$1 WHERE user_id=$2 AND user_id IN (SELECT id FROM oc_users WHERE admin=0)").bind(b.repos as i64).bind(id).execute(&s.pool).await.map_err(db)?;
    if n.rows_affected() == 0 {
        return Err(Code::NOT_FOUND);
    }
    Ok(Code::NO_CONTENT)
}
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/signup", post(signup))
        .route("/profile", get(profile).patch(update))
        .route("/password", post(change_password))
        .route("/forgot", post(forgot))
        .route("/reset", post(reset))
        .route("/admin/policy", patch(policy))
        .route("/admin/users/{id}/reset", post(send))
        .route("/admin/users/{id}/access", patch(access))
        .route("/admin/users/{id}/courses", get(courses))
        .route("/admin/users/{id}/courses/{key}", post(manage))
}

pub async fn verify_key(p: &AnyPool, key: &LessSafeKey) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(r) = sqlx::query("SELECT user_id,email FROM oc_profile WHERE email<>'' LIMIT 1")
        .fetch_optional(p)
        .await?
    {
        decrypt(key, r.get(0), r.get(1))
            .map_err(|_| "Cannot decrypt email addresses. Restore the original email key.")?;
    }
    Ok(())
}
pub async fn can_import(s: &AppState, id: &str) -> ResultCode<bool> {
    Ok(
        sqlx::query_scalar::<_, i64>("SELECT repos FROM oc_profile WHERE user_id=$1")
            .bind(id)
            .fetch_one(&s.pool)
            .await
            .map_err(db)?
            == 1,
    )
}

#[derive(Deserialize)]
struct PasswordChange {
    current: String,
    password: String,
}
async fn change_password(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(b): Json<PasswordChange>,
) -> ResultCode<Code> {
    let u = auth(&s, &h).await?;
    throttle(&s).await?;
    if !(12..=256).contains(&b.password.len()) {
        return Err(BAD);
    }
    let old: String = sqlx::query_scalar("SELECT digest FROM oc_users WHERE id=$1")
        .bind(&u.id)
        .fetch_one(&s.pool)
        .await
        .map_err(db)?;
    password(b.current, Some(old.clone())).await?;
    let new = password(b.password, None).await?;
    let mut tx = s.pool.begin().await.map_err(db)?;
    sqlx::query("UPDATE oc_profile SET token=NULL,requested=0 WHERE user_id=$1")
        .bind(&u.id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    let n = sqlx::query("UPDATE oc_users SET digest=$1 WHERE id=$2 AND digest=$3 AND disabled=0")
        .bind(new)
        .bind(&u.id)
        .bind(old)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    if n.rows_affected() != 1 {
        return Err(Code::CONFLICT);
    }
    sqlx::query("DELETE FROM oc_devices WHERE user_id=$1")
        .bind(&u.id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(Code::NO_CONTENT)
}
