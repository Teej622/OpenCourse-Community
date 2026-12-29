# OpenCourse Community · Public beta

[Docker Hub](https://hub.docker.com/r/teej622/opencourse) · [Install or upgrade](#install-with-docker-compose)

[Roadmap](ROADMAP.md) · [Format 1](spec/README.md) · [Signing](docs/signing.md) · [Progress](docs/progress.md) · [Practice and Anki](docs/practice.md) · [Course creator](docs/creator.md)

A local-first web client and course publisher. The web app uses a built-in lesson engine, a course picker, and a separate JSON catalog for each repository. Courses contain data only.

## Install with Docker Compose

Use Docker with Compose v2 on Linux AMD64 or ARM64, or Docker Desktop with Linux containers. No source checkout is required.

**1. Create a new folder** and save this as `compose.yaml` inside it.

```yaml
services:
  opencourse:
    image: teej622/opencourse:latest
    ports:
      - "127.0.0.1:3910:3910"
    environment:
      OC_INSECURE_HTTP: "1"
    volumes:
      - state:/data
    restart: unless-stopped

volumes:
  state:
```

**2. Start OpenCourse** from that folder and read the first administrator token.

```sh
docker compose up -d --wait
docker compose logs opencourse
```

**3. Open [OpenCourse](http://127.0.0.1:3910)** on the same computer. Sign up with your email, username and password, then enter the administrator token from the logs. Keep the token private. If the container restarts before setup, use the newest token.

This example uses HTTP on loopback only. For remote access, remove `OC_INSECURE_HTTP` and [configure HTTPS](https://github.com/Teej622/OpenCourse-Community/blob/main/deploy/README.md#shared-installations). New servers allow signups after setup. To restrict access, choose **Settings → Admin → Turn off signups**.

### Updates and storage

Use `latest` for stable releases, `beta` for prereleases or `0.0.1` to pin the first release. [Back up the database and email key](https://github.com/Teej622/OpenCourse-Community/blob/main/deploy/README.md#backup-and-recovery) before upgrading. Run these commands from the same folder to update the selected tag.

```sh
docker compose pull
docker compose up -d --wait
```

To stop the app, run `docker compose down`. The named volume keeps accounts, progress and the email key. **Adding `-v` deletes that volume.**

## Try it locally

With Node.js 22 or newer, run the following from a checkout.

    node server.mjs

Open http://127.0.0.1:3910. Choose **Courses → Browse** to install **Learning to Learn**. To write your own course, start with **Courses → Create** and load [blank.json](web/blank.json). Give it a new ID and replace the lesson and five placeholder questions. Export your JSON before closing the browser.

| Directory | Contents |
| --- | --- |
| web | Browser app, offline cache and signed courses |
| server | Optional Rust service and API contracts |
| tools | Course conversion, publishing and signing |
| tests and scripts | Unit tests and browser checks |
| deploy | Packaging and backup utilities |
| spec and docs | Course schemas and guides |

[Contribute](CONTRIBUTING.md) · [Report a vulnerability](SECURITY.md) · [MIT license](LICENSE) · [Nunito font license](web/OFL.txt)

## Self-host with sync

Follow the [Docker Compose guide](deploy/README.md) or [run the Rust server](server/README.md). On a fresh server, enter an email, username and password. The next screen asks for the administrator token from startup logs. Later visitors see Sign in and, when enabled, Sign up. Use a dedicated HTTPS origin and separate browser profiles for different people.

- **Settings → Admin** controls signups, members, recovery requests, course access and repository imports. Fresh installations allow registration after setup. Upgrades start closed. Disable signups before exposing a private server.
- **Settings → Account** shows sync status. Sync runs after study, on reconnect and periodically. Close active lessons before choosing Sync now. Export local changes before restoring a server copy. Match course versions on both devices.
- **Settings → Library** lets you upload personal or ZIP courses and install them on another device. Install publisher courses from Browse to retain publisher verification.
- **Settings → Devices** lets you revoke sessions. Offline copies remain in browser storage. The server operator can read synced data. Password changes revoke all sessions. Configure [recovery and backups](deploy/README.md) before inviting members.
- To move device-only work, export progress before signing in. Install the same course from the same source in your new account and import the backup. Keep the original export until you verify the result.

For a disposable two-browser check, build with `cargo build --locked --manifest-path server/Cargo.toml` and run `node scripts/server-smoke.cjs` from this directory with Playwright and Chromium installed. Set CHROME_PATH for an existing browser. This check uses a temporary SQLite database and a generated course.

## Open the device-only app

Use Node.js 22 or newer with no npm dependencies. Run `node server.mjs` from this directory and open [OpenCourse](http://127.0.0.1:3910/). Use the same browser profile, address, and port for your installed courses and progress. Keep the server running for repository access. On a supported browser, choose Install from the browser menu after the first load. The service worker caches the app shell. Course packages live in IndexedDB, and settings and progress live in local storage. Removing site data clears them.

The [official course catalog](https://github.com/Teej622/OpenCourse-Courses) updates independently of Docker and the app. Browsers fetch the signed catalog directly from GitHub without credentials. Installed courses remain available offline. A signed starter snapshot lets a fresh client start when GitHub is unreachable. If a refresh fails, the last accepted catalog remains in place. Add public GitHub or HTTPS catalogs from Courses → Sources, or import a ZIP offline.

## Study

Learn, Practice, Notes, Stats, Courses and Settings are available in both versions. Tests are under Practice. The local version has no accounts.

**Offline library ZIP**. Use Courses or Settings → General to import a ZIP containing repository.json and all referenced course JSON files, at the root or in a single folder. Optional signature.json is ignored. Each ZIP is an unverified collection separate from any signed publisher. Use distinct library names and increase course versions for updates. Only stored or deflated ZIP32 files up to 32 MB compressed and expanded are supported. Exclude hidden files, nested folders and other assets. Import validates the full collection before writing to this browser. Upload to the account library separately if desired.

- On first launch the local app installs the compatible featured course selected by the official catalog. Hosted users choose what to install. For other courses, choose **Courses → Browse → Install**. If the first launch was offline, use **Updates → Check now** before browsing.
- **Courses → Sources** accepts a GitHub owner/repository or an HTTPS folder with repository.json and course files. Other hosts need to allow cross-origin GET requests from the client. Use direct URLs without redirects or embedded credentials. Only sources implementing the catalog format are usable. Disconnecting stops checks and retains installed packages.
- **Courses → Updates** shows new courses, changed versions, notes and the last successful check. The badge counts available changes. Checks run at startup, on reconnect and every 30 minutes while visible. OpenCourse checks catalogs automatically and installs upgrades on request. Finish the current round first. On structural edits, question progress follows stable IDs. Incompatible session history clears. Use one study tab at a time.
- **Stats → Export** saves a private, unencrypted per-course backup. **Import** restores a matching source and course, including active rounds, recent history, XP, settings and the local journal. Timers retain their deadlines. Changed layouts migrate matching progress and clear incompatible rounds. Older backups support partial migration. See [backup limits](docs/progress.md).
- The official catalog uses a pinned Ed25519 verification key. For other repositories, provide the public key obtained independently in **Courses → Sources**. Omitting it accepts an unverified publisher. The app still checks file digests. A signature authenticates a publisher, not the quality of the content.
- **Settings → General → Display settings** controls text size, motion, compact navigation and sidebar visibility. **Shop** customizes the mascot and rewards. The interface uses one visual style. App layout and styles are separate from the course format.
- **Courses → Create** supports new courses, JSON import, form editing, validation, local installation and JSON export. The current draft saves in this browser. Use a text editor for optional diagrams and question variants.

## Publish a collection

For routine official course updates, work only in the [course repository](https://github.com/Teej622/OpenCourse-Courses). Use the latest catalog and signature from its main branch. Preserve release revisions, increase changed package versions and sign with the existing publisher key. There is no need to edit the app checkout or rebuild Docker. See [catalog fields](spec/README.md#featured-courses-and-client-compatibility).

For one course, use [Courses → Create](docs/creator.md) and select Export ZIP or Export repository. For a collection, use the steps below.

1. Export a package from Create. Place it in a directory named for your collection, for example `my-library/`. Use one file named `<course-id>.json` per course. Keep unrelated JSON out of this directory.
2. Run `node tools/publish.mjs my-library "My Library" "What changed in this release"`. The publisher validates every file, computes counts and SHA-256 digests, and creates repository.json. Existing changed files require a higher version.
3. For signed catalogs, [sign the release](docs/signing.md) after publishing and include signature.json. Commit the exact package bytes and repository.json together at the repository root on the default branch. Disable automatic line-ending conversion for JSON if necessary. For another host, serve those files from the same HTTPS directory. Add the source in OpenCourse.
4. Preserve the course ID and stable IDs when reorganizing. Assign a fresh ID to an objective that changes meaning. Increment the three-part version and rerun the publisher. A new source URL is a separate progress namespace.

For a local Course Studio JSON export, use `python3 tools/convert.py course.json staging --description "Course overview" --level Intermediate`. This creates a validated package and catalog in a fresh staging directory. Edit that package for subsequent releases. The converter assigns deterministic IDs where the source lacks them. Keep the original standalone course and backups. Run `node --test tests/*.test.mjs` with Node 22+ for regression tests. With the launcher running and Playwright and Chromium available, `node scripts/smoke.cjs` checks the signed featured course, local export and restore, and offline reload in a disposable browser. Set CHROME_PATH for an external Chrome binary. Run `node scripts/catalog-smoke.cjs` to check live downloads with bundled JSON blocked.

## Format 1

See [format.mjs](web/format.mjs) for the executable validation rules. A package has the following structure. This excerpt shows one question. A complete unit needs at least five distinct questions.

```json
{
  "format": 1,
  "id": "arithmetic",
  "title": "Arithmetic",
  "version": "1.0.0",
  "description": "Practice adding one.",
  "level": "Beginner",
  "icon": "book",
  "accent": "green",
  "buddy": "bird",
  "units": [{
    "id": "addition",
    "name": "Addition",
    "lessons": [{
      "id": "add-one",
      "name": "Add one",
      "title": "Count forward",
      "body": "Move one step forward. Two plus one is three.",
      "refs": "Number line example",
      "questions": [{
        "id": "next-four",
        "q": "What comes after four?",
        "o": ["5", "4", "3", "6"],
        "w": "Five is one step above four."
      }]
    }]
  }]
}
```

- IDs start with a lowercase letter and use lowercase ASCII letters, digits or hyphens. Unit, lesson and question IDs must be unique across a package. Use 1–10 units and 1–5 lessons per unit.
- Answer slot zero is correct. The engine shuffles choices. For numeric items set numeric to true and use a signed decimal string followed by three empty strings. Optional variants contain q, o, w and an optional clue. The item may include a clue and img key.
- Optional images map IDs to inline PNG data URLs. Use sheet- prefixes for reference sheets. Packages are limited to 4 MB. Catalog entries use the publisher's metadata, counts, version, release notes and exact file digest.
- The browser never loads repository code, HTML, styles, plugins or remote image URLs. The package validator checks allowed fields, types, identifiers, sizes, references and text. The client escapes course text. The server restricts file access and keeps credentials on the server. Public HTTPS requests omit credentials. A checksum detects a mismatch with the catalog. It cannot prove publisher identity if the catalog itself is compromised. Trust the source before studying its material. No technical check guarantees safety or factual accuracy.

The portable format has no browser-specific executable dependencies. Future clients can consume the same catalog, question ordering rules and IDs. Nunito is distributed under the SIL Open Font License in OFL.txt.
