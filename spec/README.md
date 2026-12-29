# OpenCourse data format 1

This contract governs course distribution. Progress records, editor drafts and publisher keys stay outside the package. Format 1 consumers require JSON Schema Draft 2020-12 semantics plus the rules below. The reference validator is [format.mjs](../web/format.mjs). Reject a failed document in its entirety and retain the last working installation.

## Files and boundaries

| Filename | UTF-8 byte limit | Structural contract |
|---|---:|---|
| repository.json | 250,000 | [Catalog schema](repository.schema.json) |
| COURSE-ID.json | 4,000,000 | [Course schema](course.schema.json) |

Use plain JSON objects. Emit unique property names, no comments, no byte-order mark and no unknown fields. Do not send null for optional fields. Text is untrusted plain Unicode, counted in Unicode code points. Allow line feeds and tabs. Exclude other ASCII controls below U+0020, unpaired surrogate code units, bidi overrides and isolates, markup and whitespace-only strings. Render text with escaping. Never interpret scripts, HTML or resource URLs in these fields.

A catalog lists up to 100 packages. Fetch the package from the same base directory using its ID and the .json extension. Verify the SHA-256 over the exact bytes before parsing. Verify publisher signatures according to the configured source policy. Compare all eight metadata fields and both calculated statistics against the catalog entry. Each catalog ID is unique. The catalog and signature filenames reserve repository and signature as course IDs. IDs follow the lowercase ASCII pattern in the schema. The name constructor is reserved in every ID namespace.

## Stable identity and releases

Identify a course by its normalized repository URL and course ID. Two publishers can use the same ID without sharing progress. Within each course, unit, lesson and question IDs share one unique namespace. Keep these IDs when changing order or editing the wording of an unchanged objective. Assign a new ID when the objective changes. Diagram IDs use their own namespace.

The format field controls wire compatibility. Reject unknown formats. The version field controls releases within the same course identity. Compare major, minor and patch as a tuple of integers. No pre-release or build suffixes are accepted. Any byte change requires an increased version and a new catalog digest. Publish packages, catalog and any detached signature together.

## Assessment semantics

- Each unit has at least five base questions across its lessons. A course has at most 1,000 base questions. Preserve array order for the learning path.
- For a choice item, the first slot is correct. All four strings must differ after trimming. Shuffle for presentation and retain the original answer index for grading.
- A numeric item has one decimal string that converts to a finite binary64 value followed by three empty strings. Include units, assumptions and rounding instructions in the prompt. Provide an exact expected result.
- Optional variants inherit the base item's identity, numeric flag and image. Each carries a full prompt, answers and explanation. A trimmed prompt paired with the same image ID or no image must be unique across all base items and variants.
- Every image reference resolves locally. Embed a static PNG data URL using standard base64. Each dimension must be 1–3,000 pixels. Across the image map the sum of width times height must not exceed 32 million pixels. Validate the PNG envelope before display and use a trusted image decoder. The structural checks do not verify every PNG checksum or compressed pixel.

## Workload estimate

Let U, L, C and N count units, lessons, choice items and numeric items. Exclude variants. The catalog questions count is C + N. Calculate minutes with a single final ceiling.

```text
ceil((360 U + 90 L + 40 C + 100 N) / 60 + 1.2 min(C + N, 20))
```

This budgets a unit test per unit and one final. Additional labs, retries and breaks are separate. A course with one lesson in one unit and five numeric items has five questions and an estimate of 22 minutes.

Run `node tests/contract.test.mjs` from the repository root to exercise compatibility and rejection cases. Schema checks alone cannot enforce cross-record identities, computed metadata, image validity or transport byte limits.

## Lesson formatting and offline clips

The v0.0.3 beta renders a limited Markdown subset in chapter bodies. A line containing `![Description](asset-id)` references a local PNG in images or a clip in the optional videos map. IDs are unique across both maps. Each of up to eight clips is a base64 MP4 or WebM data URL of at most 3,600,000 characters. The 4 MB package limit still applies. The reader checks container signatures and delegates playback to the browser. Earlier readers reject packages with the videos field. No remote embedding or raw HTML is supported.

## Featured courses and client compatibility

Readers starting at 0.0.3-beta.2 accept two optional catalog fields. The top-level `featured` string must be a course ID in the same catalog. Only the default signed source can select a course for automatic installation on first launch in local mode. Changing this selection leaves existing libraries untouched.

An entry's `minClient` specifies its earliest compatible reader. Use a three-part version with an optional `-beta.N` or `-rc.N` suffix. Order is numeric, with beta before rc before stable. A missing minimum means no additional version requirement. Incompatible entries stay visible. Installed compatible versions remain available until the client is upgraded. ZIP imports remain atomic and require compatibility with all entries. Readers released before beta.2 can reject catalogs containing these fields.

From the app checkout, with the course repository in a sibling directory named library, publish with the following options as appropriate.

```sh
node tools/publish.mjs ../library OpenCourse "Updated practice" --featured=learning-to-learn --requires=learning-to-learn:0.0.3-beta.1
```

The publisher preserves existing settings when options are omitted. Use `--featured=` to clear the selection or `--requires=course-id:` to clear a minimum. Sign after changing metadata, even when package bytes stay the same. Only push the catalog, matching signature and intended course files to the course repository.
