# Progress format 1

Choose **Stats → Export** to save one course. The unencrypted JSON contains activity and answers. Keep backups private. Use **Stats → Import** from the same repository and course on another device. Confirm only when ready to replace local progress. Stop studying on other tabs before importing.

A full export preserves earned XP, badges, equipped items, reading and focus time, practice statistics, the most recent 30 rounds, the active round including answer order and timer deadline, per-course sound and focus preferences, and the retained event journal. A running exam continues to count down while the file is away. The app shell's layout preferences, course packages, editor drafts, repository pins, credentials and device identifier settings are separate. Older backups require a matching course identifier.

## Storage and compatibility

The outer fields are `format` (opencourse-progress-1), `scope` (SHA-256 of the normalized source URL, a # and the course ID) and `data`. The source string for a local draft is local. Scope prevents accidental cross-source restores. It is not authentication. Import validates structure, allowed fields, IDs, bounds, answer permutations and supported round types before the confirmation step.

Data contains courseId, version, layout, settings, journal and wifi. The historical wifi field holds the engine snapshot for every subject. Layout maps positional statistics to stable unit, lesson and question IDs. A changed layout remaps question scores, paid bonuses and reading progress by ID. It clears active rounds and history, invalidates final-test flags and retains unit gates only when the question set matches. Preserve IDs only for equivalent content.

## Sync boundary

The browser stores a per-source snapshot and event tail together under save: followed by scope. No account or sync requests are involved. Journal fields are epoch, compacted and events. Reset creates a new epoch. Event fields include id (random UUID), device (browser-local UUID), at (Unix milliseconds), type and target. Answer events reference stable question IDs and carry result (original answer slot or null for unanswered), flagged, assisted and base XP. The numeric result is a correctness slot. Finish events record additional combo XP. Lesson events record reading completion and shop events record item selections.

The snapshot is authoritative. This is a bounded change journal, not an append-only archive or a complete event replay protocol. Keep the last 1,024 events and include the compacted count. Repeating an identical retained event ID is a no-op. A conflicting payload for the same ID is rejected. Retry with the exact original event, never a newly minted ID. On a compaction gap a future receiver must request a snapshot. It must deduplicate on scope, epoch and event ID, reconcile per-question rewards before totaling XP and explicitly resolve concurrent reset or restore. Event timestamps alone cannot order devices. Phase 2 must define server cursors, acknowledgements and multi-device conflict resolution. Use one study tab until then.
