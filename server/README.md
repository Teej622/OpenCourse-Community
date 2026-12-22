# OpenCourse self-hosted server

For a trusted household or small team. The browser runs the same local course engine offline. Signing in adds a private server library and progress sync. No GitHub account is needed to run the server. See the [deployment guide](../deploy/README.md) for Compose, TLS, backups, rollback and native packages.

## Run from source

Install stable Rust with Cargo and a C compiler. From the repository root, on a development machine with no other users sharing the browser profile, run

```sh
cd server
umask 077
OC_INSECURE_HTTP=1 cargo run --locked
```

Open http://127.0.0.1:3910 and create the administrator with the printed token. The first successful account insert consumes the setup opportunity. Concurrent attempts cannot create another administrator. Keep the password in a password manager. See [recovery and key storage](../deploy/README.md#signup-and-password-reset). The setup token cannot recover an existing account. Remove the token from the server environment after setup when running directly.

| Variable | Behavior |
| --- | --- |
| OC_BIND | Defaults to 127.0.0.1:3910. Use a dedicated HTTPS origin with a trusted reverse proxy. |
| OC_STATIC_DIR | Defaults to ../web when started from server/. Supply the directory containing shell.mjs and its files. Keep the static tree read-only. |
| DATABASE_URL | Defaults to sqlite://opencourse.db?mode=rwc in the working directory. PostgreSQL requires a dedicated database and a role allowed to create tables and indexes. |
| OC_SETUP_TOKEN | At least 16 bytes if set. Generate 32 random bytes and encode them as hex. When omitted, an empty database generates and logs a fresh token on startup. |
| OC_INSECURE_HTTP | Only set to 1 for loopback development. Secure cookies are the default. |

For each secret including DATABASE_URL, a corresponding variable ending in `_FILE` takes precedence. Use owner-readable files, separate the database from public assets and back up before upgrading. One server process per database is supported. SQLite uses a single connection and PostgreSQL uses up to eight. Tables are created if missing at startup. There are no destructive migrations.

## Protocol

See [OpenAPI](openapi.json) and [sync operations](sync.openapi.json). Run clients on the same origin with cookies. Set `X-OpenCourse: 1` on mutations and send `X-OpenCourse-User` with the expected account UUID after signing in. A mismatched UUID yields HTTP 401. Clients should check status codes before parsing JSON. Successful mutations without content return 204. HTTP 409 represents a conflict and 429 means retry later.

Each login creates a new revocable device session lasting 30 days. Revoking a device blocks subsequent authenticated requests. Disabling a member invalidates all their sessions and retains their records. The administrator can list and disable members. Administrators can list course identifiers, assign their own uploads, remove copies, block sync and control repository imports. Progress snapshots and other users’ package contents stay scoped to their owners. Blocking hides a course on the next policy refresh. Restrictions cover new imports and new external sync scopes. They cannot control a standalone client or remotely erase downloaded data.

Personal and offline collection uploads use local or zip:<name> markers, up to 5,000,000 bytes per request. The key is the lowercase SHA-256 hex digest of UTF-8 source marker, # and course ID concatenated. Uploads replace the prior copy for that key. Deleting a server copy preserves progress and installed copies. Verify publisher courses at their signed source. The server stores personal JSON and checks the envelope. Clients must validate the full course before use.

Email addresses use AES-256-GCM with random nonces and account ID as associated data. Keep the key separate from database backups. Use encrypted disks for progress, browser storage and uploaded courses. Passwords use Argon2id. Email addresses are user-provided and are not verified at registration.

## Security boundaries

- **Untrusted callers.** New installations allow registration after initial setup. Upgrades start with registration closed. Usernames are case-insensitive ASCII, 3 to 48 characters. Passwords are 12 to 256 UTF-8 bytes and stored as salted Argon2 hashes. Session tokens are random, stored as digests, and delivered via HttpOnly, SameSite Strict cookies. A global limit allows 24 setup, login or member creation attempts per minute with two concurrent password operations. An attacker could exhaust this allowance. Restrict ingress and add per-source limits at the proxy. There are no per-user disk quotas.
- **Browser threats.** The service rejects cross-site mutations, requires a custom header, serves only allowlisted shell assets and restricts script execution to this origin. Do not host untrusted files there or add permissive CORS headers. Repository authors still control their content. Review new publishers and protect signing keys.
- **Device loss.** Logging out and device revocation cannot erase browser data remotely. Offline copies may remain on disk and are accessible to anyone with that browser profile. Use separate OS accounts or browser profiles for different people. Clear site data only after backing up unsynced work.
- **Operator trust.** The host, database and backups can expose progress and course contents. Protect them with access controls and encrypted storage. The SQLite restore helper invalidates sessions. For any other restore, clear oc_devices on the isolated restored copy before exposing it. Never use real credentials in a test restore.
- **Future encryption and recovery.** A malicious host can modify served JavaScript. End-to-end protection would need an independently trusted client, per-device keys, enrollment verification and a user-held recovery secret. Decide how to handle lost keys and rotate them on revocation before offering encrypted sync.
- **Classroom sharing.** There is no teacher access or shared library. Sharing would require explicit grants, tenant boundaries, revocation, audit and retention rules. Previously downloaded material cannot be recalled. Do not use self-reported study events for graded assessments.

## Verification

Run these commands from this directory. Python 3 uses only the standard library. The API test starts a temporary server twice and checks login, access boundaries, revocation, private course storage, idempotent sync and persistence.

```sh
cargo test --locked
cargo build --locked
python3 tests/api.py
```

SQLite is disposable by default. To test PostgreSQL set OC_TEST_DATABASE_URL to a new, empty, disposable test database and rerun the Python test. It creates an administrator and leaves records behind. Never point it at a production database. The normal DATABASE_URL is ignored by the test.
