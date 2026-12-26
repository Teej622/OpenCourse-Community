# Practice

Choose a course in Courses, then open Practice. Start a mixed review, select a module or chapter, or press the ready count beside one deck. Due cards come first. Reveal the answer before choosing a rating. The button shows the next interval. Question drills and mock exams remain separate.

| Rating | First review | After reaching one day |
| --- | --- | --- |
| Again | 1 minute | 1 minute |
| Hard | 6 minutes | Previous interval × 1.2 |
| Good | 1 day | Previous interval × 2.5 |
| Easy | 4 days | Previous interval × 3.5 |

Intervals of at least one day round up to whole days, capped at 3,650 days. A day is 24 hours. Each session uses the cards ready at the start. Return to Practice for newly due cards. This is a simple interval scheduler and does not implement FSRS.

## Personal decks

Use New deck or Import Anki. Choose Standalone for a deck visible across courses, or attach it to a course, module or chapter. Preview the first pair and card count for each deck. Reimporting the identical file detects already imported decks.

- Use UTF-8 TSV or TXT with one front and back per line separated by a tab. Lines starting with # are ignored.
- Anki packages (.apkg) are read locally. The reader uses the first two note fields, treats the second card as reversed and handles simple cloze deletions in the first field. Custom note types can give incorrect pairs. Check the preview. Media, HTML formatting, templates and prior schedules are omitted.
- Limits include 32 MB for the file and expanded Anki database, 10,000 cards and a 20 second worker timeout.

Personal decks and their ratings live in this browser profile's IndexedDB, separated by account. Keep the source files. Clearing site data deletes personal decks. Course backups and self-hosted sync include publisher card schedules only. Concurrent ratings on a publisher card use the latest device timestamp.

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
