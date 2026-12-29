# Create a course

Open **Courses → Create**. Your browser saves one draft per profile. Export it before replacing the draft, clearing site data or switching devices. An account syncs study data, while creator drafts stay on the device.

1. Open **Course details**. Enter a short ID such as `beginner-japanese`, a title, description and release notes. Use **Open JSON** to edit an existing package.
2. Name the first module and chapter in the outline. Drag modules or chapters into a new order among siblings. On a phone, expand **Course outline** and use the arrow buttons.
3. Write the lesson and its source. Use headings, bold, inline code, fenced code or dash lists. Preview updates as you type. On small screens use **Write / Preview**. Course text excludes HTML and scripts.
4. Add questions. Supply the correct answer first and three alternatives, or choose a numeric response. Each chapter needs a question and each module needs at least five in total. Give each question a distinct prompt and an explanation.
5. Open **Flashcards** on any course, module or chapter to add decks. [Practice](practice.md) explains how cards are scheduled.
6. Choose **Preview** to read the whole course and reveal answers. Use **Validate** and **Install** under course details to try the finished course in Learn.

## Media

Use the Image and Video controls to insert a PNG (up to 899 KB) or short MP4 or WebM clip (up to 2,699 KB). Replace the label inside square brackets with descriptive text. Media lives inside the course and works offline. The whole JSON file must fit in 4 MB after base64 encoding. Playback depends on browser codecs. Removing the text reference leaves the file available for reuse. Remove unused files before exporting.

## Distribute an update

**Export ZIP** produces an unsigned, single-course repository with repository.json and the course JSON. Import it through the library ZIP uploader or extract both files to a static HTTPS folder. **Export repository** writes those files directly into an empty directory in browsers supporting folder access on HTTPS or localhost. For multiple courses or a signed repository, follow [the publishing guide](../README.md#publish-a-collection).

Keep IDs stable for edits and reordering. For a different learning objective, create a new item. Increase the version using **Bump patch** or enter a higher three-part version. ZIP export checks against the last ZIP version exported by this profile. The catalog publisher checks existing repositories. Structural changes preserve matching question progress and can reset incompatible rounds and module completion checks. Back up progress before testing an update.
