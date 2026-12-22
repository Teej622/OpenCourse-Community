# Run OpenCourse

## Local trial

From the checkout with Docker and Compose v2 installed, use a fresh, private terminal.

```sh
export OC_INSECURE_HTTP=1
docker compose up --build -d --wait
curl -fsS http://127.0.0.1:3910/health
docker compose logs opencourse
```

Open http://127.0.0.1:3910 and use that token for first administrator setup. Keep it secret. Use HTTP mode only on your own loopback interface. The service runs as UID/GID 10001 with a read-only root, writable temporary storage and a persistent SQLite volume at /data. Keep the project name stable across upgrades. The volume survives `docker compose down`. Adding `-v` deletes it. Do not mount a live SQLite file on network storage or run multiple replicas against it.

The server prints a random setup token while the database has no users. Restarting before setup generates a new token. Restrict log access. Supplying OC_SETUP_TOKEN overrides generation and suppresses printing. Anyone with Docker access can read container environment variables. For production, replace the environment entries with OC_SETUP_TOKEN_FILE, DATABASE_URL_FILE in your deployment manifest and mount corresponding read-only secret files readable by UID 10001. Private courses, tokens and Git history are excluded from the Docker build.

## Shared installations

Leave OC_INSECURE_HTTP unset (or 0) and use a dedicated HTTPS origin. Keep port 3910 bound to loopback. For example, point DNS at the host, allow inbound 80 and 443, and run Caddy on the host with this Caddyfile.

```
learn.example.org {
    reverse_proxy 127.0.0.1:3910
}
```

Replace the domain. Preserve Host and Origin, disable intermediary caching for API responses and test login, revocation and sync behind the proxy. Complete first setup before granting other people network access. Use encrypted disks and encrypted, access-controlled backups. The server operator can read synchronized data.

To use PostgreSQL set DATABASE_URL to a dedicated empty database, for example `postgres://oc:ENCODED_PASSWORD@db.example.org/opencourse?sslmode=verify-full`. Provision a trusted certificate and give the application role rights to create its own schema objects. Use one application instance. Keep staging credentials and databases separate.

## Signup and password reset

Fresh installations allow signups after setup. Use Settings → Admin → Turn off signups before sharing a private server. Upgrades start with registration disabled. Members can add a recovery email in Settings → General using their current password.

Set OC_PUBLIC_URL to your exact HTTPS origin, OC_SMTP_HOST to a trusted SMTP hostname and OC_SMTP_FROM to the sender address. Use OC_SMTP_USER and OC_SMTP_PASSWORD for authenticated SMTP. The server uses implicit TLS on port 465 with certificate verification. Prefer OC_SMTP_PASSWORD_FILE with a read-only secret mount. Restart after changing settings. Test delivery to an account you control.

Forgot password submits a request by username. Choose Settings → Admin → Reset requested to approve or deny. Manage → Send reset email initiates a reset directly. Links work once for 20 minutes. Changing a password signs out every device. The only admin needs their credentials or a signed-in session to approve requests. The setup token cannot recover an existing account.

## Backup and recovery

**Preserve the email key separately.** Compose stores it at /data/email.key. Copy it to an encrypted secret store separately from snapshots. A native SQLite install uses the database basename with suffix .email.key. For native PostgreSQL set OC_KEY_PATH to a persistent protected file location or set OC_EMAIL_KEY_FILE to a file with 64 random hexadecimal characters. Restoring a database requires its original key. Never publish it.

    umask 077
    docker compose exec -T opencourse cat /data/email.key > email.key

The recovery example assumes the matching email.key has been retrieved to this protected directory.


For SQLite, use the included Python 3 helper. It snapshots a running database, checks integrity and foreign keys, and refuses to overwrite a file. Capture unsynced device data separately. Run from the checkout and keep the same environment as above.

```sh
umask 077
backup="snapshot-$(date -u +%Y%m%dT%H%M%SZ).db"
docker compose exec -T opencourse python3 /app/backup.py backup /data/opencourse.db "/data/$backup"
docker compose cp "opencourse:/data/$backup" "./$backup"
docker compose exec -T opencourse rm "/data/$backup"
```

Copy the verified file off-host. Test a trusted backup on a new project with a fresh volume and the same image. Leave the original volume untouched. The import streams through a temporary file on the new volume.

```sh
(
  set -e
  unset DATABASE_URL
  export COMPOSE_PROJECT_NAME="restore$(date +%s)" OC_PORT=13911
  docker compose run --rm --no-deps -T --entrypoint sh opencourse -ec 'umask 077; cat > /data/email.key' < email.key
  docker compose run --rm --no-deps -T --entrypoint sh opencourse -ec '
    umask 077
    cat >/data/import.db
    python3 /app/backup.py restore /data/import.db /data/opencourse.db
    rm /data/import.db
  ' < "$backup"
  docker compose up -d --no-build --wait
  curl -fsS http://127.0.0.1:13911/health
  echo "$COMPOSE_PROJECT_NAME"
)
```

Record the printed project name. Verify accounts and progress on the isolated instance before cutover. The SQLite restore command removes all sessions. Review access grants, which reflect the snapshot date. For native SQLite run `python3 backup.py backup opencourse.db snapshot.db` then `python3 backup.py restore snapshot.db recovered.db` offline, and point DATABASE_URL at the recovered file. For PostgreSQL use matching client tools with credentials supplied via a protected pgpass file.

```sh
pg_dump -Fc -d opencourse -f snapshot.dump
createdb oc_recovery
pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -d oc_recovery snapshot.dump
psql -v ON_ERROR_STOP=1 -d oc_recovery -c 'DELETE FROM oc_devices; UPDATE oc_profile SET token=NULL, requested=0'
```

Run as the application owner with the correct PGHOST, PGPORT and PGUSER. Have the DBA create the recovery database if necessary. Test with a separate instance pointed at oc_recovery.

## Portable server

The GitHub Actions run provides archives for Linux x64 and ARM64, Windows x64 and macOS ARM64. Extract into a private directory and start there. Keep the database in a writable location outside public/. On Unix systems use the following and read the initial token from startup logs.

```sh
OC_STATIC_DIR=./public OC_INSECURE_HTTP=1 ./opencourse
```

For a local trial in PowerShell use the following.

```powershell
$env:OC_SETUP_TOKEN = [guid]::NewGuid().ToString('N')
$env:OC_SETUP_TOKEN
$env:OC_STATIC_DIR = "./public"
$env:OC_INSECURE_HTTP = "1"
.\opencourse.exe
```

Default bind is 127.0.0.1:3910. Override OC_BIND as needed. Native SQLite defaults to opencourse.db in the working directory. For upgrades stop the process, back up, extract a new bundle in a separate directory and set DATABASE_URL to the existing database. On Linux build locally for older libc versions using `cargo build --release --locked --manifest-path server/Cargo.toml` followed by `node deploy/package.mjs dist server/target/release/opencourse`.

For community packaging on Unraid or TrueNAS use a local persistent dataset owned by 10001 mapped to /data and a loopback reverse proxy. On Proxmox use Compose inside a Linux VM. Keep backups outside the VM. These are deployment suggestions, not tested appliance packages.

## Docker Hub releases

The [release workflow](../.github/workflows/release.yml) publishes to [teej622/opencourse](https://hub.docker.com/r/teej622/opencourse) after database and container checks pass. Native packages build separately. The maintainer must configure DOCKERHUB_TOKEN for the teej622 account as an Actions secret with read and write access. Use the dockerhub environment or a repository secret. Only reviewed release tags in OpenCourse-Community should have access to it.

| Published GitHub release | Docker tags for Linux amd64 and arm64 |
| --- | --- |
| v0.0.1 | 0.0.1, latest and initial beta |
| v0.0.2 | 0.0.2 and latest |
| v0.0.3-beta.1 marked prerelease | 0.0.3-beta.1 and beta |
| v0.0.3-rc.1 marked prerelease | 0.0.3-rc.1 and beta |

Create releases in version order. Use a new tag for a stable release after testing prereleases. Manual dispatch of release.yml only builds and tests. To recover the latest stable image while its artifacts are available, dispatch recover.yml with the original release run ID. It checks the release commit, test results and image labels. If publication fails, correct credentials and rerun failed jobs while the image artifacts are available. Avoid replaying older releases because moving tags can roll back.

From a checkout with compose.yaml, choose the image explicitly. Use a separate port, volume and Compose project for beta testing. For a local trial on loopback only, set OC_INSECURE_HTTP=1.

    export OC_IMAGE=teej622/opencourse:0.0.1
    docker compose pull
    docker compose up -d --no-build --wait
    docker compose logs opencourse

Publishing does not restart existing installations. Back up the database and key before updating. Use a pinned version or digest for repeatable deployments. To roll back, restore a matching database and key in an isolated deployment and confirm login before switching traffic.
