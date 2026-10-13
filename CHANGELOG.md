# Posta changelog

Each version is listed in `src/posta/versions.ts` and frozen under `public/builds/v<N>/`. Open any of them from the version menu in the top-left corner of the app.

## Releasing a new version

1. Add the version to `postaVersions` in `src/posta/versions.ts` (a dotted string such as `"1.2"` or `"2"`, with a one-line summary).
2. Add an entry below.
3. Run `npm run version:archive` to freeze the build.

## v1.2 — 2026-10-13

Slides that stand on their own.

- **Slides section** (merges the old Slides and Carousel sections). Pick **Reel**, **Story** or **Carousel** to size every slide for Instagram (1080×1920, 1080×1920, 1080×1350), then set the **number of slides** (1–20). All slides show side by side on the canvas, labelled Slide 1, Slide 2, …; click one to select it.
- **Backgrounds.** Slides start black. One **Background** color sets every slide; the selected slide can override it with its own color (**Use default** puts it back). The logo switch moved here too, per slide.
- **Media section** (right above Typography). For the selected slide: choose **Image** or **Video**, upload, replace or remove it, and set Fit, Zoom and Shade; video slides also get Clip start and **Match timeline to clip length**.
- **Export** saves the selected slide (slide 1 if none is selected).
- **Center canvas** now centers the whole row of slides; changing the format or slide count recenters automatically.
- **Instagram guides, redesigned.** Each format shows the area Instagram's UI covers ("UI Elements", light blue) around a dashed safe zone. Reels also mark the 3:4 **Profile Grid** (with darker UI bands above and below it) and step the safe zone in for the like/comment buttons. Carousels label the safe zone with the post size. Guides are editor-only and never exported.
- Removed: Margin and the Carousel tools (Move earlier/later, Delete slide, Check carousel). Slides are added or removed from the end with the slide count.
- Slides from v1.1 carry over, with their photos/videos, settings and text boxes.
- **Installed fonts.** The Typography font picker is now searchable and lists fonts installed on this Mac alongside uploaded ones. Click **Use fonts installed on this Mac** once (Chrome asks for permission); after that the list loads by itself. Only the fonts you use are loaded, and the highlighted font previews in its own typeface. The Weight menu lists every face your Mac has for that family, by its own name (e.g. Book, Roman, Condensed Bold), with the weight read from the font file itself. Installed fonts don't travel with a project the way uploaded fonts do. Chrome and Edge only.
- **Version menu** moved out of the controls panel into a dropdown in the top-left corner ("Posta v1.2 ▾"), listing every release with its date and summary. The panel title is back to "Posta".

## v1.1 — 2026-10-13

Typography and movement.

- **Text boxes on the slide.** Add as many as you like per slide. Double-click one to type straight into it; drag it to move; drag its corner to resize. Arrow keys nudge (Shift for 10px), Delete removes, Escape stops typing. Undo treats one drag or one typing session as a single step.
- **Typography panel** (replaces "Font files" and "Type styles"). Upload font files right there; Posta reads each file's family, weight and italic. Picking a font, or uploading one, drops a new text box onto the slide. For the selected box: font, weight, size (with presets), line height (Auto, % or px), letter spacing (%), horizontal and vertical alignment, and brand color.
- **Movement section.** One place to position whatever is selected: the photo/video or a text box. A 3×3 grid snaps it to the safe margins; X, Y, W and H set a text box exactly. The photo/video can also be dragged on the slide.
- Removed the per-slide Headline, Body, Text position, Align, Text color and Position fields; text now lives in text boxes. Headlines and body text written in v1 do not carry over; fonts uploaded in v1 do.
- Under the hood: Toolcraft is forked into this project (`src/toolcraft/` is now Posta's code), and its governance tooling was removed in favour of plain Vitest and Playwright tests.

## v1 — 2026-10-12

First version.

- Brand kit: heading and body font files, logo, brand colors and type styles.
- Photo and video slides in order, each with headline, body, text position and color, shade, fit, position, clip start and a logo switch.
- Instagram crop and safe-zone guides in the editor.
- Export each slide as JPG/PNG (photo) or MP4 (video).
- Carousel tools: move, delete, match clip length, check carousel.
- Version section: open frozen copies of earlier builds (added 2026-10-13).
