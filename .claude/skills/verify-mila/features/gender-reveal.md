# Gender reveal

A single dated page for the January 21, 2023 gender reveal party: a YouTube embed of the reveal above the shared photo gallery, which loads the `gender-reveal` folder from Supabase Storage three at a time, settles on a disabled **No More Images** at the end, and opens each photo in a lightbox.

## Sub-features

- `reveal-header` shows "Gender Reveal Party" and the date "January 21, 2023".
- `reveal-video` embeds the reveal video in a 16:9 frame.
- `reveal-grid` lists photos from the `gender-reveal` folder of `mila_storage_bucket`, three at a time, sorted by name.
- `reveal-paging` appends the next three photos per **View More** press, then settles on a disabled **No More Images** once the last photo is shown.
- `reveal-lightbox` opens a clicked photo full-size with an accessible close control and an Escape handler; the backdrop also closes it.

## How to get to it (user POV)

- Choose **Gender Reveal** in the top nav.
- Open `http://127.0.0.1:3000/gender-reveal` directly.
- Follow the legacy bookmark `/gender-reveal.html`, which 308s here.

## Driving it with control-mila

Preconditions:

- `doctor` exits 0 and a signed-in session is available (`session` for requests, Chrome for rendered UI).
- Reads Supabase Storage. Read-only — the page has no upload or delete control.

- **Confirm the gate.** Open `/gender-reveal` signed out. Run `node .claude/skills/verify-mila/control-mila.mjs get /gender-reveal --save gender-reveal/anonymous`. Status is `307` with `location: /login`.
- **Confirm the legacy redirect.** Run `node .claude/skills/verify-mila/control-mila.mjs get /gender-reveal.html`. Status is `308 Permanent Redirect` with `location: /gender-reveal`.
- **Load the page.** In a signed-in tab, open `http://127.0.0.1:3000/gender-reveal`. The header reads `Gender Reveal Party` on the left and `January 21, 2023` on the right.
- **Confirm the video frame.** A YouTube iframe titled `Gender Reveal` renders above the grid in a 16:9 container. Assert the frame's presence and title. Do not play it.
- **Confirm the first page of photos.** Three photo cards render below the video once the Storage list resolves. Each card's image sits inside a button named `View photo <filename>`.
- **Page the grid.** Choose **View More**. Three more photos append, for six total. Repeat once more and confirm nine.
- **Page to the end.** Keep choosing **View More** until the control reads **No More Images** and is disabled. The press that shows the last photo is the one that disables it — no extra empty press. Record the final card count.
- **Open the lightbox.** Choose any photo. A modal opens with a close control named `Close photo preview`, which takes focus. Press `Escape`; it dismisses. Reopen and click the dark backdrop; it also dismisses.
- **Proof.** Screenshot the page showing the header, the video frame, and the grid after one paging press, and the disabled **No More Images** at the end. Record how many photos were visible before and after each.

## Gotchas

- At last count (2026-12-07) the folder held 60 JPEGs, so reaching the end takes 19 presses. Never hardcode that total.
- Photos come from the live bucket, so the count is whatever is in Storage today. Never hardcode an expected total; assert that a press adds up to three more.
- This is the same gallery component as the [baby shower](./baby-shower.md) pages; paging and lightbox behavior verified there applies here too.
