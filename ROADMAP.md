# OpenCourse roadmap

## Available in the beta

- Local study, offline restart, progress backup and ZIP libraries.
- Course authoring, signed catalogs and updates.
- Optional self-hosting with SQLite or PostgreSQL, account management and offline sync.

## Phase 3 · Community beta

Try a fresh install, replace the example lesson, share the resulting course and test it on another device. Report where you got stuck. Use synthetic examples and never attach student records.

Next steps are independent installation feedback, accessibility checks, a project website, reviewed sample courses and optional community discovery. Public listing will require publisher consent and a moderation process.

## Later

Explore optional paid hosting for managed sync while preserving free local and self-hosted use. Consider desktop and mobile clients after the data format and sync contract have been tested by outside contributors.

## Practice and deck design · planned

Use **Course → Module → Chapter** as the learning path. Map the existing units to modules and lessons to chapters so authors keep their stable IDs. Let a course contain multiple decks with optional module and chapter links. Reuse one card across decks without creating multiple due dates for a learner.

For example, Beginner Japanese could offer Hiragana, Katakana, Kanji and Basic sentences decks. A chapter on greetings can reference both sentences and the relevant kana. Practice opens a due queue across decks, with filters for course, module, chapter and deck. Keep mock tests separate.

- Add versioned deck metadata, stable card identifiers and repository or ZIP delivery with checksums.
- Schedule reviews from Again, Hard, Good and Easy ratings. Store review events separately from publisher content and reconcile offline reviews across devices.
- Support plain text imports first, then Anki .apkg files. Validate archive sizes, sanitize card content and never execute card templates or scripts. Preview unsupported content and duplicates before importing.
- Test course updates, mixed decks, offline reviews, time zones, duplicate events and progress backups before enabling scheduling by default.
