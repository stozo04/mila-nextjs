# Draft letter notes

Steven can write or revise any letter's body from the letter page — draft or published. An admin-only **Edit** button sits next to **Listen**; it opens a rich-text editor — bold, italic, underline, strikethrough, headings, lists, quotes, and emoji — with **Save** and **Cancel**. A letter with no body yet (for example one made with **Create New Blog** and an empty Content field) opens straight into an empty editor for the admin, the same empty box Create New Blog shows, so he can write it in place. On a draft the saved text stays hidden from every other visitor and becomes the letter when he chooses **Publish Letter**; on a published letter it is live for readers as soon as it is saved, and the old narration is discarded so **Listen** reads the new text. Readers never see the editor or the button.

## Sub-features

- `notes-entry` shows **Edit** beside **Listen** for the admin on every letter, draft or published, and never for a non-admin. **Publish Letter** stays above the greeting on drafts only.
- `notes-empty` opens the editor automatically, empty, when the admin loads a letter whose body is blank. A non-admin sees the blank letter unchanged.
- `notes-editor` replaces the letter body with an editable region labelled `Letter text`, prefilled with the saved letter, plus **Save** and **Cancel**. **Edit**, **Listen**, and **Publish Letter** are disabled while it is open.
- `notes-toolbar` offers **Bold**, **Italic**, **Underline**, **Strikethrough**, **Heading**, **Bullet list**, **Numbered list**, **Quote**, **Undo**, and **Redo**; each toggle shows pressed while active at the cursor. Ctrl+B, Ctrl+I, and Ctrl+U also work.
- `notes-emoji` accepts emoji typed or pasted from the system picker (Win + . on Windows, the emoji key on phones), and a hint under the toolbar says so.
- `notes-save` stores the text, returns to the rendered letter, and shows "Draft saved." on a draft or "Letter saved." on a published letter. Mutating — presence only.
- `notes-narration-reset` discards the cached narration when a published letter's text is saved, so the next **Listen** narrates the new text. Mutating — presence only.
- `notes-format` renders the saved formatting on the draft page exactly as it looked in the editor.
- `notes-cancel` discards unsaved edits and restores the rendered draft unchanged.
- `notes-error` keeps the editor open with the typed text and shows the server's message when a save fails.
- `notes-guard` rejects anonymous callers (401), non-admins (403), and an unknown slug (404) server-side.
- `notes-html` opens a plain HTML text box labelled `Letter text`, instead of the formatting editor, on a letter whose body contains markup the formatting editor cannot represent (spans, `h5`, classes or other attributes, inline styles, images), so that markup is never silently dropped.
- `notes-mode-switch` lets the admin choose **Edit HTML** in the formatting editor to edit or paste raw HTML, and **Formatted** in the HTML box to go back. **Formatted** is disabled while the HTML holds markup the formatting editor would drop. HTML pasted into the HTML box is saved and rendered as markup.
- `notes-unsafe` rejects scripts, embedded frames, forms, and inline event handlers server-side (400), whichever editor sent them.

## How to get to it (user POV)

- Sign in as Steven, open **Blogs**, and choose **Read More** on any letter, draft or published.
- Open `http://127.0.0.1:3000/blogs/<slug>` directly.
- After **Create New Blog** on the blogs index, open the new letter through its **Read More**; with an empty Content it lands in the empty editor.
- After **Prepare Mila's Month**, which lands on the journey card, reach the new draft through the blogs index.

## Driving it with control-mila

Preconditions:

- `doctor` exits 0 and a signed-in **admin** Chrome is available.
- Any published letter slug from the blogs index. `notes-empty` needs a letter with a blank body; at last count (2026-12-07) one existed. Do not create one to test this.
- **Save writes to the live `blogs` row** and, on a published letter, deletes its cached narration. Never press it during verification without Steven's explicit approval for that run.

- **Prove the guard first.** Run `node .cursor/skills/verify-mila/control-mila.mjs get /api/blog/test-slug/draft --method POST --body '{"html":"<p>x</p>"}' --expect-unauthorized`. It returns `401` with `{"error":"Sign in to continue."}`.
- **Find the entry point.** In the admin tab, open a published letter. **Edit** sits immediately beside **Listen**; **Publish Letter** is absent. In a non-admin signed-in tab, the same letter shows **Listen** and no **Edit**.
- **Check the empty letter.** In the admin tab, open the letter with a blank body. The editor is already open and empty, with **Save** and **Cancel** below it. In a non-admin tab the same letter shows only the greeting, date, and sign-off.
- **Open the editor.** On a letter with editor-safe text, choose **Edit**. The body becomes an editable region labelled `Letter text` containing the saved letter, with the formatting toolbar above it, with **Save** and **Cancel** below it. **Edit** and **Listen** are disabled while editing.
- **Check formatting.** Type a word, select it, and choose **Bold**; the word renders bold and **Bold** shows pressed. Repeat for **Italic** and **Underline**. Paste an emoji; it appears inline.
- **Check cancel.** Type a short string, then choose **Cancel**. The rendered draft returns unchanged; reopening the editor shows the saved text, not the typed string.
- **Check pasting HTML.** On the blank letter's open editor, choose **Edit HTML**; a monospace box labelled `Letter text` replaces the formatting editor. Paste a fragment such as `<h5>Title</h5><p>Hi</p>`; **Formatted** turns disabled. Choose **Cancel** — do not save unless approved. With approval, save and confirm the letter renders a heading and paragraph, not literal tags.
- **Check the HTML box.** On a letter containing images or inline styles, choose **Edit**. A monospace text box labelled `Letter text` shows the letter's raw HTML, with a note that it is edited as HTML, and **Save** and **Cancel** below it. No formatting toolbar is shown, and **Formatted** is disabled. **Cancel** restores the rendered letter unchanged.
- **Stop at the save.** Do not press **Save** unless Steven approved a write for this run. With approval: type two paragraphs with one bold and one underlined word and an emoji, save, confirm "Draft saved." and the same formatting on the rendered draft, reload to confirm persistence, then restore the original text and save again.
- **Verify the logic offline.** Run `node scripts/check-monthly-workflow.mjs`, which exercises the save handler's guards and draft-only update without network access.
- **Proof.** Screenshot a published letter with **Edit** beside **Listen** (admin) and without it (non-admin), the empty letter's open editor, the open editor on a filled letter, plus the `401` output. State whether the save path was exercised and with whose approval.

## Gotchas

- **Saved text is the letter.** There is no separate private notes field: whatever is in the draft when **Publish Letter** is pressed is what readers see. On a published letter, **Save** is immediately live for readers — there is no unpublish.
- Narration is tied to the letter's last save: a clip whose generation started before the save is never served afterwards, even if it finishes later or the cleanup delete failed. The first **Listen** after an edit therefore generates (and bills) a fresh reading.
- **HTML pasted into the formatting editor is saved as literal text**, not markup: the editor treats pasted source as words, and the letter then shows `<h5>`… on the page. Paste HTML only after **Edit HTML**. Observed 2026-12-07 on `three-years-six-months` before the mode switch existed.
- Saving a published letter does not refresh the search index; letter search shows the old text until the index is rebuilt on the admin search-index page.
- The editor saves HTML, the same format published letters use. Photos, videos, and inline colours are not typed here — images come from the journey card gallery's featured/detail buttons. Markup the formatting editor cannot represent switches **Edit** to the HTML text box (`notes-html`).
- There is no emoji button: browsers cannot open the operating system's picker from a page, so emoji come from the system picker or keyboard.
- Draft letters 404 for non-admins, so a missing **Edit** on a draft in a reader tab is proven by the 404, not by an absent button.
- **Listen** stays disabled on drafts and on blank letters even after text is saved; narration only runs on a published letter with a body.
- At last count (2026-12-07) about 21 of 72 letters held spans, `h5` headings, or inline styles in their body, so **Edit** opens those in the HTML text box. Assert which editor appeared before asserting on its controls.
- Two open tabs can overwrite each other: the last **Save** wins. Reload before editing in a second tab.
