# Posta changelog

Each version is listed in `src/posta/versions.ts` and frozen under `public/builds/v<N>/`. Open any of them from the version menu in the top-left corner of the app.

## Versioning

A release is either **major** (a whole number: 2, 3, 4) or **minor** (a decimal on the current major: 3.1, 3.2 … 3.10). A release that mixes both counts as major.

- **Major — next whole number.** Work saved in the previous version no longer opens in full (content is lost or has to be redone), *or* the way you work changes across the app, so you would need to relearn it (for example the panel is rebuilt).
- **Minor — next decimal.** Everything else: a feature added, reworked or removed, a section changed, fixes and polish. Saved work carries over and the app still works the way you know.

After 3.9 comes 3.10, not 4. Only a major change moves to 4.

### Renumbered on 2026-10-14

Releases before 2026-10-14 used patch numbers such as 1.2.1 for new features. They were renumbered with the rules above, and their frozen copies moved with them:

| Was | Now | Why |
| --- | --- | --- |
| v1 | v1 | First version |
| v1.1 | **v2** | Major: text boxes replaced headlines and body text, and v1 text did not carry over |
| v1.2 | v2.1 | Minor: formats, slide backgrounds, Media section, installed fonts (v2 slides carry over) |
| v1.2.1 | v2.2 | Minor: rulers and alignment guides |
| v1.3 | v2.3 | Minor: media library, several media frames per slide |
| v1.3.1 | v2.4 | Minor: logo placed freely, Brand colors section removed |
| v1.3.2 | v2.5 | Minor: shapes and icons, color picker, pan tool, pixel grid |
| v1.4 | **v3** | Major: the panel was rebuilt as Slides, Insert, Selection and Brand |

## Releasing a new version

1. Pick the number with the rules above (the owner has the final say).
2. Add it to `postaVersions` in `src/posta/versions.ts` (a string such as `"3"` or `"3.1"`, with a one-line summary).
3. Add an entry below, newest first.
4. Run `npm run version:archive` to freeze the build.

## v3 — 2026-10-14

A calmer, context-sensitive panel.

- **Four sections, one order.** The panel now reads **Slides → Insert → Selection → Brand**. Runtime Settings (canvas size, workspace, resolution, timeline) and the settings-file buttons move below them, so Format is at the top of the panel instead of below the fold.
- **Insert.** Text, Media and Logo buttons, plus the shapes and icons as one row of tiles, all add to the selected slide and select what they add. **Uploaded media (n)** opens the media library from here too. Insert > Logo uploads your logo the first time, then puts it back on a slide where it was removed.
- **Selection.** Shows only what applies to the selection, always in the same order: a title naming it (for example "Slide 2 · Text · Hello") with a **Delete** button, then **Position & size** (align grid beside X/Y/W/H, the same for text, media, shapes, icons and the logo), then its own controls (Text or Image/Video), then **Color**. With nothing selected it shows the slide's own background (moved here from Slides).
- **One Color block** replaces Typography's Light/Dark/Accent and the separate Color section. The brand swatches come first; text still follows the brand colors. Logo and media get **Tint**, with a new **Remove tint**.
- **Brand** holds the logo file and font files (upload and remove; moved out of Typography). Font uploads still restyle the selected text box or add one.
- **Logo position** moves to Position & size: whole pixels, proportions locked. Brand keeps the **Logo on this slide** switch.
- **Slides fit the screen.** A fresh workspace, a format change and a slide-count change fit every slide into the space left of the panel. Center canvas does the same. A saved view is kept on reload.
- **Selecting reveals its controls.** Selecting something new scrolls the panel to Selection when its controls were out of view.
- **Safer sections.** Posta's section headers no longer have a Reset button; it reset whole-deck values (every slide's text, media and shapes).
- Fixes: picking a format now updates Settings' aspect ratio as well (it kept showing the old ratio); finishing a text edit no longer adds a second undo step; right-click > **Delete ruler** works again (menu clicks were starting a canvas pan).
- Removed: the Movement, Shapes & icons, Color, Media, Typography, Logo file and Logo sections (their controls now live in Insert, Selection and Brand), and the "pick a font to add text" menu (use Insert > Text, then pick the font).

## v2.5 — 2026-10-14

- **Canvas pan tool.** Drag empty workspace with the hand cursor to pan the canvas; Space-drag continues to pan from over slide content.
- **Text auto-fit.** Editing a text box and finishing the edit resizes its frame to fit the text content.
- **Shapes and icons.** Insert editable vector shapes and Lucide icons, then drag, resize, align and recolor them. The existing Lucide React package supplies the open-source icons.
- **Color picker.** Added an element color panel powered by the MIT-licensed `react-colorful` package; it recolors text, shapes and icons, and tints logos and media frames.
- **Pixel grid.** The Workspace menu includes a 16-pixel grid, and dragging or entering positions snaps placed objects to it.
- **Cleaner sections.** Clicking anywhere in a section header expands or collapses it; the chevron control is removed.

## v2.4 — 2026-10-14

- **One Logo section.** Upload, per-slide visibility, position and size now live together; the separate Logo size section and fixed placement grid are removed.
- **Freely positioned logos.** New uploads start centered on the selected slide. Drag a logo anywhere, resize its corner with proportions locked, use arrow keys to nudge (Shift for 10px), or enter X/Y/W/H in Logo. Each slide saves its own placement and size, used by both preview and export. Existing logos keep their placement until edited.
- **Brand colors section removed.** Saved text colors remain in existing workspaces and exported settings.

## v2.3 — 2026-10-13

- **Media library.** Upload images and videos together. A popup on the left opens after upload and lists every uploaded media file across the deck, with a preview, slide number, Replace and Delete actions. Reopen it with **Uploaded media** in the Media section.
- **Multiple media frames.** Uploads add independent frames to the selected slide, centered at their natural aspect ratio and sized to 70% of the slide bounds. Drag to move, drag the corner to resize, or edit X/Y/W/H in Movement. Fit, zoom and clip start apply to the selected frame. Newer frames sit above earlier ones, with text above media.
- Replacing media preserves its frame; deleting a library file removes its frames. Image and video exports use the same framed-media renderer as preview. Existing background-style media keeps its placement.
- Red guides show directional resize cursors and offer **Delete ruler** on right-click.

## v2.2 — 2026-10-13

- **Canvas rulers.** Pixel rulers along the top and left viewport edges follow pan and zoom, measured from slide 1's top-left corner.
- **Red alignment guides.** Drag down from the top ruler for a horizontal guide, or right from the left ruler for a vertical guide. Drag existing guides to move them; drag back onto a ruler or outside the viewport to remove them. Escape cancels a drag. Focus a guide to nudge with arrow keys (Shift for 10px) or remove with Delete. Keyboard users can activate a ruler to create a centered guide.
- Guides save locally in this browser and stay out of image and video exports.

## v2.1 — 2026-10-13

Slides that stand on their own.

- **Slides section** (merges the old Slides and Carousel sections). Pick **Reel**, **Story** or **Carousel** to size every slide for Instagram (1080×1920, 1080×1920, 1080×1350), then set the **number of slides** (1–20). All slides show side by side on the canvas, labelled Slide 1, Slide 2, …; click one to select it.
- **Backgrounds.** Slides start black. One **Background** color sets every slide; the selected slide can override it with its own color (**Use default** puts it back). The logo switch moved here too, per slide.
- **Media section** (right above Typography). For the selected slide: choose **Image** or **Video**, upload, replace or remove it, and set Fit, Zoom and Shade; video slides also get Clip start and **Match timeline to clip length**.
- **Export** saves the selected slide (slide 1 if none is selected).
- **Center canvas** now centers the whole row of slides; changing the format or slide count recenters automatically.
- **Instagram guides, redesigned.** Each format shows the area Instagram's UI covers ("UI Elements", light blue) around a dashed safe zone. Reels also mark the 3:4 **Profile Grid** (with darker UI bands above and below it) and step the safe zone in for the like/comment buttons. Carousels label the safe zone with the post size. Guides are editor-only and never exported.
- Removed: Margin and the Carousel tools (Move earlier/later, Delete slide, Check carousel). Slides are added or removed from the end with the slide count.
- Slides from v2 carry over, with their photos/videos, settings and text boxes.
- **Installed fonts.** The Typography font picker is now searchable and lists fonts installed on this Mac alongside uploaded ones. Click **Use fonts installed on this Mac** once (Chrome asks for permission); after that the list loads by itself. Only the fonts you use are loaded, and the highlighted font previews in its own typeface. The Weight menu lists every face your Mac has for that family, by its own name (e.g. Book, Roman, Condensed Bold), with the weight read from the font file itself. Installed fonts don't travel with a project the way uploaded fonts do. Chrome and Edge only.
- **Version menu** moved out of the controls panel into a dropdown in the top-left corner ("Posta v2.1 ▾"), listing every release with its date and summary. The panel title is back to "Posta".

## v2 — 2026-10-13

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
