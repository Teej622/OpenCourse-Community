# Practice

Choose a course in Courses, then open Practice. Start a mixed review, select a module or chapter, or press the ready count beside one deck. Due cards come first. Reveal the answer before choosing a rating. The button shows the next interval. Question drills and mock exams remain separate.

## Scheduling

OpenCourse uses FSRS 6 through ts-fsrs with a 90% retention target. Again records a lapse. Hard, Good and Easy record a successful recall. Intervals adapt to the card's history and elapsed time. Existing cards retain their due date until the next review, when the prior interval seeds the new scheduler.

Daily limits start at 20 new cards and 200 total ratings. Adjust them on each device. Both reset at local midnight. The streak counts consecutive study days, including yesterday if you have yet to study today. Retention is the percentage of repeated reviews graded Hard, Good or Easy over 30 local calendar days. First views are excluded.

## Personal decks

Use New deck or Import Anki. Choose Standalone for a deck visible across courses, or attach it to a course, module or chapter. Preview the first pair and card count for each deck. Reimporting the identical file detects already imported decks.

- Use UTF-8 TSV or TXT with one front and back per line separated by a tab. Lines starting with # are ignored.
- The local Anki reader handles legacy and compressed .apkg files, including named fields, conditional sections, reversed cards and cloze deletions. It can display PNG and JPEG images and play MP3, WAV and Ogg Opus or Vorbis audio. Media is limited to 2 MB per file, 12 MB total and eight attachments per side. Check the preview for unsupported cards and missing media. Custom templates can produce different results. Imported scripts, styles and previous schedules are ignored.
- Limits include 32 MB for the file and expanded Anki database, 10,000 cards and a 20 second worker timeout.

## Where data lives

Local mode stores personal decks, media, ratings and review events in browser storage. Clearing site data removes local data. Keep the source files. On self-hosted servers these records also sync to your account, including changes made offline once connected. Server administrators can access this data. The server limits synced decks to 32 MB each and practice data to 64 MB per account. Check the Practice status before clearing storage.

For conflicting deck edits or ratings, the newest timestamp wins per record. Keep device clocks accurate. Review events have separate IDs. A per-course progress export includes publisher schedules but excludes personal decks and the separate practice history.

## Publishing decks

In the editor add decks under a course, module or chapter. Format 1 retains the JSON keys `units` for modules and `lessons` for chapters. Include this property on any of those objects.

```json
"decks": [
  {
    "id": "hiragana",
    "name": "Hiragana",
    "cards": [
      {"id": "kana-a", "front": "あ", "back": "a"},
      {"id": "kana-i", "front": "い", "back": "i"}
    ]
  }
]
```

Publish the updated course and its new digest through the normal repository or ZIP workflow. Preserve IDs between updates. Repeating a card ID with identical text shares one schedule inside a course. A chapter without decks at its own or either parent level automatically uses its quiz questions.

## Development

Rebuild the bundled worker dependencies with `cd tools/anki && npm ci --ignore-scripts && bash build.sh`. Run `node scripts/practice-smoke.cjs` against the running local app with Playwright, Chromium, Python 3.11+ and zstd available.

Rebuild the scheduler with `cd tools/fsrs && npm ci --ignore-scripts && bash build.sh`. Browser checks also include `scripts/scheduler-smoke.cjs` and `scripts/creator-smoke.cjs`.
