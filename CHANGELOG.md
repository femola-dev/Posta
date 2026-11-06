# Posta changelog

Each version is listed in `src/posta/versions.ts` and frozen under `public/builds/v<N>/`. Since 1.0.0.0 the app shows only the latest version, short, in the panel heading ("Posta v1.0"); the release history lives here and in the repository, not in the app.

## Versioning

Posta launched publicly with **1.0.0.0** on 2026-11-05. Releases before it were **version 0**, numbered **0.MAJOR.MINOR.FIX** (for example 0.4.3.0). The first number is the owner's to move; the rules below apply to the three after it the same way (1.1.0.0, 1.0.1.0, 1.0.0.1).

- **Major — 0.5.0.0.** Work saved in the previous version no longer opens in full (content is lost or has to be redone), *or* the way you work changes across the app, so you would need to relearn it (for example the panel is rebuilt). The minor and fix numbers go back to 0.
- **Minor — 0.4.4.0.** A feature added, reworked or removed, a section changed, polish. Saved work carries over and the app still works the way you know. The fix number goes back to 0.
- **Fix — 0.4.3.1.** Only bug fixes: nothing new to learn or try.

A release that mixes kinds takes the biggest. After 0.3.9.0 comes 0.3.10.0, not 0.4.0.0: only a major change moves to 0.4.

### Renumbered on 2026-10-21

Every release moved from version 1 to version 0, so that launch can be 1.0.0.0: 1.A.B.C became 0.A.B.C (1.4.2.0 → 0.4.2.0, 1.0.0.0 → 0.0.0.0). Their frozen copies moved with them, with their paths and release lists patched to match. Nothing else changed: work saved by any version opens as before.

### Renumbered on 2026-10-18

Every release was moved under one first number: the old whole number became the second number, minus one (v4.10 → v0.3.10.0, then numbered 1.3.10.0). Their frozen copies moved with them. Releases before 2026-10-14 had been renumbered once already; both old numbers are listed, with today's number in the last column.

| First numbered | Until 2026-10-18 | Now |
| --- | --- | --- |
| v1 | v1 | v0.0.0.0 |
| v1.1 | v2 | v0.1.0.0 |
| v1.2 | v2.1 | v0.1.1.0 |
| v1.2.1 | v2.2 | v0.1.2.0 |
| v1.3 | v2.3 | v0.1.3.0 |
| v1.3.1 | v2.4 | v0.1.4.0 |
| v1.3.2 | v2.5 | v0.1.5.0 |
| v1.4 | v3 | v0.2.0.0 |
| | v3.1 | v0.2.1.0 |
| | v4 | v0.3.0.0 |
| | v4.1 … v4.10 | v0.3.1.0 … v0.3.10.0 |

## Releasing a new version

1. Pick the number with the rules above (the owner has the final say).
2. Add it to `postaVersions` in `src/posta/versions.ts` (a string such as `"0.3.11.0"`, with a one-line summary).
3. Add an entry below, newest first.
4. Run `npm run version:archive` to freeze the build.
5. Commit and push to `main`. GitHub keeps every frozen copy; Cloudflare deploys only the latest app (`npm run build:deploy` + `npx wrangler deploy`, see "Deploying" in `AGENTS.md`).

## v1.0.0.0 — 2026-11-05

Posta's public release.

- **Posta v1.0.** The panel heading reads "Posta v1.0", the one place the app names its version. Version numbers, the release list and the "frozen" badge are gone from the File menu; the history stays in this file and the repository.
- **Storage in the File menu.** Storage takes the release list's place under Save and Open: the project against its 500 MB limit, the browser's space with this project, deleted files and Undo & caches, and Free up, Keep data and Uploaded media right beside them, all reachable with the arrow keys. Free up still asks first. "Storage almost full" on the save chip opens the menu there. The separate Storage panel and its back arrow are gone.
- **The save chip is always there.** A brand-new project shows "File not saved | Press ⌘+S to save" beside the File menu chip from the first moment, instead of appearing only after the first edit.
- **A Glimm entrance to the editor.** Get Started plays Glimm's own page transition: a bright cyan-blue band sweeps up the homepage and wipes it to the page's background, then sweeps up again and uncovers the editor, 0.9 s in all, easeOutQuart, in light and dark. In Chrome, Edge, Brave, Arc and Dia the editor is prerendered as the pointer reaches Get Started, so the second sweep follows the first within a frame; Safari and Firefox load it after the click, a brief plain hold on the live site. Reduced motion skips it; browsers without WebGL get a plain fade and wipe.
- **Softer homepage header and icons.** Header labels, social icons and the theme icon use 65% opacity for grey tones in both themes; social links brighten on hover. Body copy uses solid black in light mode and solid near-white in dark mode.
- **Homepage copy matches the design.** The centered desktop copy is 552 × 60 px in Standard Regular, 14 px type with 20 px line spacing and −0.5 px letter spacing. “Free, no account needed, and everything stays in your browser.” stays on its own single line, sized to fit narrow phones.

- **Layers in reach.** Layers moved out of the Selection section into a popover beside the panel. It appears by itself when you select an element on a slide and goes when you deselect, sits level with the top of the Selection section and stays pinned there while you scroll the panel. It grows with its layers up to the Selection section's height and only then scrolls, and steps aside while another popover beside the panel is open (Shapes, Icons, Brand, Uploaded media, a color or font picker). It never takes focus from the canvas, so keyboard shortcuts keep working.
- **Select several layers.** Shift- or Cmd-click rows in Layers to select several (Shift-click a selected row to take it out). The buttons beside the Layers title duplicate, bring forward, send backward or delete what's selected, and the canvas's keys work from the list too: Cmd+D, Cmd+] / Cmd+[ (with Shift: to the front or back) and Delete.
- **Fields show they're editable.** Hovering any input (position, size, type settings, hex and opacity, slide count, font and icon search) brings up a faint outline and tint; typing shows the stronger line as before.
- **Field values stay put.** Scrolling with the pointer over a focused input no longer nudges its value up and down: inputs keep the font's own text box instead of the trimmed one.
- **Calmer panel sections.** Panel sections no longer tint when the pointer is over them; only the controls inside react.
- **Collapse from the whole header.** A click anywhere on the panel's header row, the Posta title included, collapses or expands the panel; dragging the header still moves it.
- **The panel lines up with the chips.** The controls panel now starts at the same height as the File menu and save chips at the top left, just below the ruler, and still ends 10 px above the bottom of the window.
- **Storage at a glance.** Storage shows two bars instead of paragraphs: the project against its 500 MB limit (amber when nearly full), and browser storage split into this project, deleted files and Undo & caches, each named with its size. Free up, Keep data, Uploaded media and Save sit beside what they act on, and a back arrow returns to the File menu.
- **The file's name and last save, at a glance.** The top-left chip shows the project file's name ("Untitled" until you save, download or open one); the running version moved into the menu, beside Versions. The save chip reads "File not saved | Press ⌘+S to save", then "Last saved 2:45pm", or "Unsaved changes" after an edit. In browsers that can save into a file (Chrome, Edge, Arc, Dia), ⌘S keeps rewriting that file without asking again. Where saving can only download (Safari, Firefox, Brave by default), the chip says "Downloaded 2:45pm" and keeps "Press ⌘+S to download", since those browsers can't confirm the download was kept.
- **New slides come into view.** Adding, duplicating or inserting a slide glides the canvas just far enough that the new slide sits clear of the controls panel; zoom stays as it is, and deleting a slide leaves the view alone. Reduce motion jumps instead.
- **Brand cyan in the editor.** The homepage's Get Started cyan is now the editor's primary color in both themes: switches, primary buttons (Save project, dialog buttons) with deep teal text, and the Position grid's chosen cell. Selection on the canvas and in Layers keeps its blue, so it reads on any slide.
- **Every screen on-brand.** The phone screen, the crash screen, the can't-save and "Saving paused" notices and the Open project and Free up dialogs now use the editor's surfaces, colors, 6 px buttons and Standard type, in both themes. The crash screen no longer falls back to blue buttons.
- **A finished homepage.** The liquid wordmark's look is fixed (Amount 100%, Outline intensity 100%, seven blobs at 58%, Flow speed 90%, Hover boost 78%, Cleanness 77%) and the local tweak panel is gone for good, with its presets and saved settings. The ring of cards shows eight sample posts made in Posta, the page is set in Standard like the editor (the Ronzino font file is gone), and a soft halo keeps the intro readable as the posts turn behind it. The X, Instagram and LinkedIn icons open the creator's profiles in a new tab. Both pages get a Posta favicon, and links shared to X, iMessage or Slack show a preview image. On phones the liquid wordmark rests after 8 seconds without a touch or scroll, cutting an idle phone's work by about 40%.
- **Homepage details.** “Made with ❤️ from Canada 🍁” fades only its words to grey; the heart and maple leaf keep full color. Get Started has 6 px corners with 60% smoothing, like the editor's buttons. The light / dark switch's icons are 18 px in a 24 px click area.
- **Light or dark homepage.** A sun / moon switch in the homepage's top bar (the editor toolbar's icons) turns it dark in the editor's own colors: its near-black page, near-white text and wordmark, and a hairline around each post. Light is the default on a first visit, on the homepage and in the editor alike, whatever the computer's own setting. The choice is the editor's own theme setting, so the editor opens in the mode picked on the homepage until you change it there, and changing it in the editor changes the homepage too. It applies before the page first draws, so there's no flash.
- **Crafted by.** The homepage's top bar reads "Crafted by" 8 px before the X, Instagram and LinkedIn icons (18 px, 8 px apart, to match the text and switch on the right), which link to x.com/femolaaa, instagram.com/femolaaa and linkedin.com/in/isaac1804. On a phone the bar wraps, with "Made with ❤️ from Canada" and the light / dark switch on a second line.
- **A plain homepage background.** Removed the experimental aurora gradient, its motion and its local contour controls.

## v0.4.10.0 — 2026-11-04

- **A second tab no longer pauses saving.** Opening Posta in another tab, or only zooming, panning or selecting there, no longer shows "Saving paused" in the first tab. Only a change to the work itself does, and that card now offers to save this tab's work to a file before reloading.
- **Liquid letter outlines.** The homepage wordmark's edges swell and recede as a smooth field flows across the letters, with optional blobs and a stronger hover response. Letter openings move with the strokes and distortion stays bounded to keep Posta readable; Reduce motion keeps the plain wordmark still.
- **Final homepage look.** Amount 100%, outline intensity 100%, seven blobs at 58% size, flow speed 90%, hover boost 78% and cleanness 77%. The tweak panel is removed from the production page and remains available for local testing.
- **Tune the goo locally.** A collapsible local-testing panel offers Amount, Outline intensity, Number of blobs (0–12), Blob size, Flow speed, Hover boost and Cleanness (broad, smooth waves with rounded edges instead of fine ripples), with Subtle / Liquid / Bold presets and Reset. Zero blobs gives flowing letters alone. Preferences stay in this browser. The public build uses the Liquid default without the panel.
- **Old version links still work.** A link to a frozen version (`/builds/…`) on the public site now opens the current editor instead of looping back to the homepage, and Get Started always goes to the editor.
- **Dropped files stay in Posta.** A file dropped beside the slides no longer makes the browser open it and leave the editor; Posta says to drop photos and videos onto a slide.
- **A lighter homepage.** The liquid wordmark looks the same but repaints at most 30 times a second (20 on phones) and pauses while off screen, using far less processor time.
- **Smoother editing in big projects.** Dragging or typing redraws only the slide you're on, the save chip checks your work once you pause, browser saving waits for a short pause (at least every two seconds while you keep editing) and tells other tabs without copying the whole project, and saving a project file reuses each file's checksum.
- **Tab skips hidden controls.** Keyboard focus no longer lands on controls inside a collapsed panel section.
- **A clear phone screen.** Opening the editor on a phone names Posta, links back to the homepage and offers Share link or Copy link, so you can open it on a computer.
- **Save is easier to find.** The version chip is named File menu (save, open, storage and versions) with a File heading, and the save chip shows what a click does, such as "Save ⌘S".
- **Patient with slow storage.** If the browser takes a while to open your saved work, Posta shows "Still opening your work…" and keeps waiting; if it never answers, it says it couldn't open your work rather than that site data is blocked.
- **A smaller first load.** GIF and All slides export code, the zip writer and the project-file compressor load the first time they're used.
- **A first step on an empty slide.** An empty slide you're working on says "Add text or media to start" (never exported), and the Instagram guide labels stay readable when zoomed out.
- **Export says what it saves.** Export as… lists PNG and MP4 with the slide they save, GIF as all slides in one animation and All slides as a .zip, and a finished export says so.
- **Release notes in plain words.** The public site lists the five newest releases in everyday language.
- **Easier to read and click.** Field labels such as Position and Effect have stronger contrast, and small controls (help buttons, the slide label and its ··· menu, layer buttons, the Position grid) take clicks across a larger area without looking different.
- **Clearer messages.** A HEIC photo is named with a tip to save it as JPEG or PNG; a video that can't be converted suggests exporting it again as H.264 MP4; Storage's button says it asks the browser to keep Posta's data; "Upload Font File" matches "Upload Logo"; the slide size reads "Instagram reel: 1080 × 1920 px"; screen readers hear "Pick Color".
- **Safari keeps project downloads whole.** Downloaded `.posta` files are no longer unzipped into a folder by Safari.
- **Tidier pages.** On a phone held sideways the homepage leaves out the ring of cards behind the text, and the Icons list no longer ends on a category title cut off from its icons.

## v0.4.9.0 — 2026-11-03

- **Free deleted-file storage.** Storage separates the current project, total browser usage and deleted files that can be reclaimed. Cleanup asks before clearing Undo/Redo, keeps every file still in Uploaded media (including files not on a slide), and protects files needed by other tabs or the last successful browser save. Reloading also collects files whose Undo history has ended.
- **Safer project opening.** Compressed project entries have an actual expansion limit and expensive decompression runs in a worker. Matching media already in the browser is reused when opening a project, reducing temporary space needs.
- **Lighter large uploads.** Large files are hashed from bounded slices in a worker, preserving existing file identifiers without a whole-file hash buffer. Hashing reports progress and can be cancelled. Private-browser storage that cannot keep Blobs uses small byte chunks; older saved files still open.
- **Accurate save status after storage failure.** Live edits mark a confirmed project file as changed even when the browser cannot save the new workspace.
- **Save into one file.** Save or ⌘S / Ctrl+S chooses a `.posta` file the first time in browsers that support it, then replaces that same file on later saves. Save as… chooses a new destination. The saved timestamp and success message appear only after the file write finishes; cancelling or a failed write keeps the previous saved state. Safari and Firefox use Download a copy and show that its completion is unconfirmed.
- **A 500 MB project limit.** The limit covers the whole project, including all photos, videos, logos and uploaded fonts. Uploads count toward the same total; oversized project files are refused before opening. Remove unused media or use smaller files to stay within the limit.
- **Your project in a file.** Save in the Posta menu, or ⌘S / Ctrl+S, writes an editable `.posta` file with slides, media, logos and uploaded fonts. Download a copy is also available. Open project, ⌘O / Ctrl+O or a project-file drop checks it and offers to save your current work before replacing it. Older project files still open. Installed fonts stay on your computer.
- **Know where your work is.** A chip beside the version shows whether your work is only in this browser, matches your last confirmed file save or has changed since. A download request is never treated as proof that a file was saved. It reminds you after an upload or several days without a current copy. Moving the canvas view doesn't count as an edit.
- **A way out when saving fails.** Save a copy is available on the save-failed notice and crash screen, including the latest edits that couldn't be saved in the browser.
- **See space before it runs out.** Storage in the Posta menu shows the browser's space allowance, whether it agreed to keep your data and this project's media size. Uploads and project opens check that they fit before storing files; the chip warns when storage is almost full.
- **Large media stays in files.** Project files are built from Blob parts and opened with file slices, avoiding a whole-project byte buffer and enforcing the 500 MB project limit.

## v0.4.8.0 — 2026-10-28

- **Phosphor icons come with Posta.** Insert > Icons no longer fetches icons from Iconify, whose backup servers had started refusing icon downloads. Posta now bundles Phosphor's own package (`@phosphor-icons/core`), the way phosphoricons.com does: every icon in all six weights, loaded the first time you use a weight.
- **Search finds more.** Search runs on your device through Phosphor's names, tags and categories, best match first: "money" also finds bank, coins and wallet. It works offline.
- **Nothing leaves the browser for icons.** Searches and icon names are no longer sent to another site, and Iconify's servers are gone from the security headers. Icons already on your slides are unchanged.

## v0.4.7.1 — 2026-10-28

- **"Saving paused" in the middle.** When another tab changes your workspace, the notice now shows as a compact card in the center of the canvas, on the same surface as the popovers, with a small Reload button.
- **A compact Icons picker.** The popover is narrower, with five icons to a row (one row per category), smaller tiles and tighter spacing. Hovering an icon shows just its name, such as "Arrow up right".

## v0.4.7.0 — 2026-10-28

The landing page from Figma (Personal Brand, frame 143:123).

- **A front door.** Posta opens on a landing page: the intro, a Get Started button and the large Posta wordmark under a ring of 24 cards. It works on phones too; the editor itself still needs a desktop.
- **Liquid wordmark.** A liquid mass rolls back and forth through "Posta", swallowing the letters it passes while the rest of the word stays sharp, then shrinks away so the word is clean for a moment at each end. Point at it (or tap it) and the mass grows bigger and wetter, then eases back when you move away.
- **A turning ring.** The cards circle slowly (one turn in 90 seconds). The page itself never scrolls: scroll down and the ring spins on, scroll up and it spins back and keeps drifting that way. The cards are placeholders for post previews.
- **The editor is at /app/.** Get Started opens it. Saved work carries over, and the version menu's Latest opens /app/. Frozen copies open as before.
- **Still motion.** With Reduce motion turned on, the ring and wordmark hold still.
- **Tooltips in the clear.** Toolbar and playback tooltips show outside their chip and above every panel, instead of over the chip.

## v0.4.6.2 — 2026-10-27

- **Images are images.** Selecting an uploaded PNG or JPG no longer shows "This video can't play". The media inspector was opening every file with the video decoder to read its clip length; now only videos are, and only videos show clip controls or a playback warning.

## v0.4.6.1 — 2026-10-27

- **Descenders show.** The tails of g, j, p, q and y are no longer cut off in one-line labels: Insert tiles, the font button and preview, select values and options, release summaries and file names. Text stays trimmed and where it was; long names still end in "…".
- **Uploaded media, restyled.** The media popover has the redesign's popover surface, a small uppercase title, files on soft cards, Replace and Import keys that rise on hover, and the raised Add media button. Its delete question, Brand's remove questions and the slide-count warning use a red Delete and a plain Cancel, like the delete dialog.
- **One slide-count label.** The count reads "No. of Slides" in every format, so the stepper keeps one width: − at its left edge, + at its right.

## v0.4.6.0 — 2026-10-27

The redesign from Figma (Personal Brand, frames 110:5095 to 120:14649).

- **Chips that answer the pointer.** The version chip, the playback button and the zoom toolbar sit on dark chips. Their keys, and the panel's −/+ keys, swatches, eyedropper, Export chevron, Insert tiles and Format and Effect options, rise only on hover or while their menu is open. The chosen option stays raised.
- **Softer corners.** Controls, popovers and menus have 6 px corners, the keys inside them 4 px, with smoothed corners in Chrome, Brave, Edge, Arc and Dia (Safari and Firefox draw plain round ones).
- **Steady text.** All interface text is Standard, numbers in fields included, trimmed to its capitals so labels sit centered in their controls. The Standard font files had their cap and x heights recorded at half size; both are corrected (glyphs unchanged).
- **Icons drawn as SVG.** Panel icons are inline SVGs in the text color, so they follow hover and the light theme. The playback button has new play and pause icons.
- **Quieter rulers.** Ticks, numbers and edges at 30% white on near-black, in Standard.
- **The release menu is back.** Click the version chip to see every release; locally, pick one to open its frozen copy.
- **One tray for everything.** The font picker has Built in, Uploaded fonts and On your machine sections under centered headings, with "Click here to use fonts installed on your machine" (Safari and Firefox offer "Upload font files…" there). Every select list and menu uses the same tray look.
- **Restyled popovers.** Shapes, Icons and Brand use the new surface; Upload SVG, Upload Logo and Upload Font file are raised buttons with an upload icon, and Icons shows its style and category side by side.
- **A compact Position grid.** Nine small cells with dots, the chosen one in blue.
- **A clearer delete dialog.** "Delete slide 1?" says what the slide contains, that Undo (⌘Z, or Ctrl+Z) brings it back, and confirms with a red Confirm Delete. Menus and the dialog now follow the light theme too.

## v0.4.5.0 — 2026-10-23

- **Saving has room to grow.** Slides, text and layout are now saved in the browser's IndexedDB, like media already was, instead of localStorage, which browsers cap at about 5 MB. Big decks no longer hit "Can't save: storage is full" while the disk has space. Work saved by earlier versions moves over the first time Posta opens.
- **Closing with unsaved changes asks first.** Closing or reloading the tab while an edit is still being saved, or couldn't be saved, shows the browser's "Leave site?" question.
- **Blocked storage is reported at once.** When the browser won't let Posta store anything (site data blocked), the notice appears as Posta opens instead of after the first edit, and says how to fix it.
- **A readable notice.** The "can't save" notice has a solid background instead of a see-through one.
- **Effects together.** A text box can have a shadow, an outline and a highlight at once, each with its own color and a delete key; None removes them all. The outline has a width in pixels. Saved effects carry over unchanged.
- **Exports in one folder.** In Chrome, Edge, Brave, Arc and Dia the first export asks for a folder (the picker opens in Downloads; make a Posta folder there) and every export goes into it after that, never overwriting a file. Change it from the Export menu. Safari and Firefox keep normal downloads.
- **Media on any slide.** The media popover offers "Import into slide N" for files not yet on the selected slide, so one file can be used on several slides. Each file's delete icon sits in its card's top-right corner, and the list no longer scrolls sideways.
- **Opens tidy.** Every time Posta opens, Slides, Selection and Settings start collapsed and only Insert is open. Selection still opens by itself for whatever you add or pick.
- **Phosphor icons.** Insert > Icons shows only Phosphor, in six styles (Regular, Thin, Light, Bold, Fill, Duotone); search looks in Phosphor only.
- **Quieter panel.** Input fields show a border only while typing. Labels and every 10 px text are now 12 px, and the slide background label matches the slide count's. "Apply to all slides" is gone.
- **Shorter help.** Brand lists only the file formats under Logos and Fonts, and every helper and help text is shorter.

## v0.4.4.0 — 2026-10-22

- **Playback waits for Play.** New and restored workspaces start paused, including older projects that saved a playing timeline. Importing media does not start playback.
- **A steady canvas view.** New workspaces and zoom reset use 25%. Changing slide format or custom dimensions preserves the zoom and pan, and saved zoom levels still restore. Center canvas remains an explicit fit action.
- **A simple version pill.** The top-left corner shows only Posta and the running version. The version dropdown is gone.
- **Project files and backups are gone for now.** Download project, Open project and the backup buttons on the crash screen and the "can't save" notice are removed, to come back redesigned in a later major release (`docs/project-backup-log.md` records how they worked). Work still saves automatically in the browser; the crash screen keeps Reload and Reset workspace.
- **Brand is for logos and fonts.** Removed its Light, Dark and Accent color settings. The existing color picker handles edits; saved brand colors still render as before.

## v0.4.3.0 — 2026-10-21

- **Select slides on their surface.** Hover over empty slide space to see an outline, then click to select the whole slide for GIF export or deletion. Shift/Cmd-click adds slides to the selection. Elements still select individually, and dragging empty space still draws a selection box. Empty margins beside legacy fitted media also select the slide.
- **Media beside Insert.** Uploaded media opens in a compact popover to the left of Insert, following panel scrolling and window resizing. Its list scrolls within a maximum height of 480 px. Escape, clicking outside, or the close button dismisses it, including in Safari.
- **Backgrounds belong to Slides.** The background swatch now edits the current slide in the Slides section. Apply to all slides copies that background across the deck. Selection has no background editor.
- **Quieter headings and export menu.** Removed help icons beside section titles. Export menu items read PNG, MP4, GIF and All slides (or the selected output format), without repeating “Export”.
- **Clear video resolution wording.** “Slide size (Instagram)” is now “Match slide”, which also makes sense for custom canvases. Its help explains the actual dimensions, the larger 4K option, and why 4K does not guarantee better Instagram playback. Export sizing itself is unchanged.

- **Deleting a slide with content asks first.** The Delete key on selected slides and a slide's ⋯ menu show "Delete slide 2?" when a slide has text, media, shapes, logos or its own background; Cancel, Escape or a click outside keeps it. Empty slides still go at once, and Undo still brings slides back.
- **Selection is never empty.** With nothing on the slide selected, Selection shows Alignment, Position, Color and text formatting, greyed out, ready for the first element.
- **Popovers close on a click outside.** The Uploaded media popover and the right-click arrange menu now also close when the click lands on a slide, and the media popover stays level with Insert when the panel above it changes height.
- **Version 0 until launch.** Every release moved from 1.A.B.C to 0.A.B.C (1.4.2.0 is now 0.4.2.0), so the launch release can be 1.0.0.0. Frozen copies moved with their numbers and now open locally on addresses such as `v0-4-2-0.localhost`, so anything saved inside a frozen copy itself stays at its old address; your work in the latest app is untouched.

## v0.4.2.0 — 2026-10-21

- **The view stays put.** Adding, duplicating, inserting or deleting slides (and changing the slide count) no longer re-zooms or re-centers the canvas. Changing the format or the slide size still fits every slide on screen, which had stopped working: it framed only slide 1.
- **Insert is always open.** The Insert section can't be collapsed. The "This slide is empty" card on a new slide is gone.
- **Color row from the Figma design.** Swatch, hex and opacity sit in one row with no label, and the eyedropper is back beside it: in Chrome, Brave, Edge, Arc and Dia it picks any color on screen; in Safari and Firefox the next click on a slide picks from it (Escape cancels).
- **Layers belong to a slide.** Layers shows only while a slide, or something on it, is selected; with nothing selected or several slides selected it hides.
- **No stray highlighting.** Panel labels, buttons and menus can't be highlighted by a drag or select-all; text fields and text you're typing on a slide still can.
- **Less helper text.** Selection no longer says "Click something on the slide to edit it…".

## v0.4.1.0 — 2026-10-21

- **Sharper MP4s on Instagram.** Instagram re-encodes every video, so Posta now hands it a clean one: about 15 Mbps for a 1080 × 1920 Reel (it was about 3 Mbps) and up to 60 Mbps at 4K. **4K** now turns with the slide, so a Reel exports at 2160 × 3840 instead of 1216 × 2160. The first video size is now called **Slide size (Instagram)**: Reels and Stories are shown at 1080 × 1920, so this size isn't rescaled on upload. Also turn on Instagram's own Settings › Media quality › Upload at highest quality.
- **Standard everywhere.** The whole app now uses the Standard typeface, not just the panel, and Standard (Book and Bold, with italics) is a built-in font for slides in every browser.
- **Click outside to deselect.** A click on empty workspace outside the slides deselects what's selected on them; a drag or pan there doesn't.
- **Drag layers.** In Layers, drag a row up to bring that element forward or down to send it back (Alt+↑ / Alt+↓ from the keyboard). Each move is one undo step.
- **Proportional resizing.** Hold Shift while dragging a corner of a shape, icon or media frame to keep its proportions.
- **Triangle icon.** The triangle in Insert > Shapes is an outline, like the rectangle and ellipse.

## v0.4.0.0 — 2026-10-20

A major release: the controls panel is rebuilt from the Figma panel design, so the way you work in it changes. Saved work opens as before.

- **A new look.** The panel has a near-black surface, controls sit in soft tracks, and whatever is chosen rises on a lighter key. The panel uses the Standard typeface (Bryce Wilner, SIL Open Font License), and every icon is now the design's own.
- **Slides.** Format is a track with the chosen size raised. The size line reads "Instagram reel : 1080 × 1920 px", and the slide count has − and + keys. Each switch's label sits on the left with the switch at the end.
- **Insert.** The five tiles share one track and rise when hovered or open. The "Adds to slide 1" hint is gone.
- **Selection, rebuilt.** Alignment comes first, then the Position grid beside X, Y, W and H. Format text holds the font, weight and size, line height, letter spacing and alignment. The color is one swatch with its hex and opacity, labelled Color Picker; the opacity box sets the element's opacity. A text box's Effect sits under its color, with a trash key that removes the effect. Layers stays at the bottom, restyled.
- **Gone from Selection.** The element's name row with its delete button, the Arrange buttons, the Light/Dark/Accent chips, the eyedropper and the inline picker with its opacity slider are gone. Delete is on the Delete key and the right-click menu. Arrange is Cmd+[ / Cmd+] and the right-click menu.
- **A color picker beside the panel.** Clicking a swatch opens "Colour Picker" 8 px left of the panel, level with the swatch. It shows the color area, hue, the Hex row with its opacity, and a close key.
- **Export as.** The four export buttons are one "Export as ..." button whose menu lists Export PNG, Export MP4, Export GIF and Export all slides.
- **Settings.** Infinity canvas is now **Clip slides**, the same setting read the other way round: on clips whatever reaches past a slide's edges. Clip slides and Timeline have help buttons. The panel header's Reset controls button is gone; Settings keeps its own reset.
- **Resize from any side.** Shapes, icons, SVGs, media frames and logos now resize from all four sides and corners, as text boxes did, with a resize cursor on each edge. A logo keeps its proportions.

## v0.3.11.0 — 2026-10-18

- **One first number until launch.** Releases got four-part numbers under one first number (1 at the time, 0 since 0.4.3.0): v4.10 is now v0.3.10.0, v1 is v0.0.0.0 (see "Renumbered on 2026-10-18" above). Frozen copies moved with their numbers. A frozen copy now opens on a new address (such as `v0-3-9-0.localhost`), so anything you saved inside a frozen copy itself stays at the old address; your work in the latest app is untouched.
- **A compact version menu.** Each release takes two short lines: its number and date, then its summary cut to one line. Hover a release to read all of it.

## v0.3.10.0 — 2026-10-18

- **Resolution scale removed.** The setting in Canvas settings did nothing after v0.3.9.0: the preview draws at your screen's resolution and image and video exports at their own. Work saved with it opens as before.
- **A steadier Safari test.** The "one video placed twice" browser test now waits for both uploads before checking, so it no longer fails at random in Safari.

## v0.3.9.0 — 2026-10-18

From a full review of performance, UX and the codebase.

- **Export all slides.** One click saves every slide in order as `posta-01.png`, `posta-02.mp4` … (video slides as MP4, the rest as images) in one zip, with progress and Cancel. Single-slide exports carry the slide number too.
- **Your work is safer.** Download project / Open project (Posta menu) saves and restores slides, media, logos and uploaded fonts in one file. Posta asks the browser to keep its storage, says so when a save fails because storage is full, and a crash shows a screen with Download backup, Reload and Reset instead of a blank page.
- **Brand colors are editable** in Insert > Brand; text in a brand color follows the change.
- **Slides.** Each slide label has a menu (Duplicate, Insert before/after, Move, Delete) and labels drag to reorder. Lowering the slide count asks before deleting slides with content.
- **Layers.** Arrange buttons and Cmd+] / Cmd+[ in Selection, a Layers list with hide and lock, and Alt-click to pick what's underneath.
- **Editing.** Snapping to slide edges, centre, margins and other elements with guides (its own switch; Cmd drags freely), 1 px / 10 px nudges, copy, paste, Cmd+D, Escape, a selection box, and Cmd+A for the elements on a slide.
- **Text effects.** Shadow, outline and highlight; spellcheck while typing on the canvas.
- **Video.** A start–end range per clip, limited to the clip's length; the same clip can play in two places at once; conversion can be cancelled.
- **Media.** Drag photos and videos in from Finder; uploads queue instead of being ignored; deleting media, a logo or a font asks first and undoes in one step.
- **Clearer feedback.** Errors look different from hints, missing fonts are flagged on the slide, the version menu is "App version", and copy no longer assumes a Mac or Chrome. Built-in Bebas Neue, Playfair Display and Inter for browsers that can't list installed fonts.
- **Accessibility.** Elements on a slide can be reached with Tab, the font list previews each font, and motion respects Reduce motion.
- **Faster and lighter.** Only the slide that changed redraws, at screen resolution; the first load is about a third smaller; media is kept as files rather than copies; caches are bounded; installed fonts are re-listed only when stale.
- **Under the hood.** Saved work carries a data version with tested upgrades (a deck you set to Carousel stays a Carousel). Frozen builds each get their own storage. The video converter's download is checked against known fingerprints. Security headers, ESLint, CI on GitHub, unit tests before every deploy, unused Toolcraft 3D code removed, and `npm run release`.

## v0.3.8.0 — 2026-10-16

- **Every browser, not just Chrome.** Checked feature by feature in Chrome, Brave, Edge, Dia and Safari's engine (`npm run test:e2e:safari` runs the browser tests in WebKit).
- **Installed fonts in Brave and Safari.** Installed fonts are drawn from their own files instead of by name, which Brave and Safari block. A copy of each font in use is kept in the browser, so text draws at once after a reload (listing fonts takes about a minute in Brave). Safari and Firefox can't list installed fonts: the font menu offers "Upload font files…" instead, and the uploaded font goes onto the selected text.
- **Font permission, explained.** Chrome asks per site whether Posta may use your fonts; the font menu now says when that prompt is waiting by the address bar, how to unblock fonts in Site settings, and loads them as soon as they're allowed.
- **Any video plays.** A video the browser can't decode (H.264 4:2:2 10-bit stock footage in Dia and Safari) is converted once on import, with progress shown, instead of refused. The converter (31 MB) downloads the first time it's needed.
- **Eyedropper everywhere.** Where the browser has no screen eyedropper (Safari, Firefox), the next click picks a color from the slides.
- **Safari fixes.** Escape closes Insert's popovers, Cmd+A and Delete work after clicking a slide label, and Backspace on the canvas no longer goes back a page.
- **Canvas settings.** Infinity canvas and Timeline are back; the slide-selection note under Slides is gone.
- **Reel by default.** A workspace saved as a Carousel before Reel became the default switches to Reel once; after that the chosen format is kept.

## v0.3.7.0 — 2026-10-15

- **Opacity.** Selection includes an opacity percentage for text, shapes, icons, media and logos, including multi-selections. Background swatches also have opacity. Preview and exports use the saved transparency.
- **Layer order.** Right-click an element for Move backwards / Move forward, across element types. The canvas hit areas and every export follow the same saved order.
- **Shift tools.** Hold Shift while dragging a media frame's corner to preserve its proportions. Hold Shift with elements selected to see four temporary pixel measurements to the nearest neighboring element or slide edge.
- **Whole-slide selection.** Click slide labels, Shift-click labels or empty slide space to select several, or use Cmd/Ctrl+A while focused on the canvas to select all slides. Selected slides are highlighted. Export GIF uses selected slides in deck order (all slides when none are selected). Delete/Backspace removes selected slides; undo restores them. Deleting the entire deck leaves one empty slide.
- **Icon families.** The family menu is always available, with Lucide initially selected. Families can be browsed without searching. Previews use fetched, cached SVG data and the same fallback hosts as insertion, with visible loading/error states instead of blank tiles.
- **Custom format.** Slides > Format > Custom exposes pixel width and height. Aspect ratio, canvas width/height, Infinity canvas and Timeline switches are removed from Canvas settings; video playback remains available.
- **Cleaner settings.** Removed the settings-file import/export section. Image, GIF and video export options and buttons remain.
- **Media brightness.** New slides no longer apply an automatic shade to background media; deliberately saved shade settings remain editable.
- **Reel by default.** A new workspace starts on Reel (1080 × 1920). Saved work keeps its format.
- **Installed fonts that work.** The list of fonts installed on this Mac is saved, so the font picker shows it at once on later visits while Chrome re-reads it in the background (the first read takes a few seconds on a Mac with thousands of fonts, and the picker says so). Changing a text box's font, weight, size, line height or letter spacing resizes the box once the new font has loaded: a box as wide as its text hugs it again, any other box keeps its width and grows taller if needed. One undo reverts both.

## v0.3.6.0 — 2026-10-15

- **The color picker, right in Selection.** The Color/Tint block now shows Toolcraft's color picker itself instead of a swatch and hex code: a color area, a hue bar and a HEX field (switchable to RGB or HSL), under the Light/Dark/Accent brand swatches. It works for one element or a whole multi-selection.
- **Eyedropper.** A pipette button in the Color header samples any color on screen (Chrome and Edge; Escape cancels) and applies it to what's selected.
- Fix: typing a hex code into the picker and pressing Enter now applies it (it used to be ignored).

## v0.3.5.0 — 2026-10-14

- **Stock and camera footage plays.** H.264 video in High 10, 4:2:2 or 4:4:4 profiles (common in stock footage, such as Vecteezy's 2560×1440 10-bit 4:2:2 clips) now decodes in software. On a Mac, Chrome picked the hardware decoder for these files, which can't handle them, and failed with "Unsupported configuration". If any other file's decoder fails the same way, Posta now switches it to software decoding and carries on.

## v0.3.4.0 — 2026-10-14

- **Videos play again.** Video decoding now uses Mediabunny (already used for MP4 export) instead of Posta's own MP4 reader. Fragmented MP4s (most downloaded videos and screen recordings) used to load as a black frame and never play; they now show and play, as do WebM and MKV. Videos are read from the file a piece at a time instead of loaded whole.
- **Clear reasons instead of black frames.** Uploading a video first checks that this browser can decode it; if not, the media library says why (for example an unsupported codec) and suggests re-exporting as H.264 MP4. A video that fails to play later says so under Selection. Files over 1 GB are refused with a message, since the browser can't store them.

## v0.3.3.0 — 2026-10-14

- **Text boxes hug their text.** Hover a text box's edge or corner for a resize cursor; drag it to resize from that side (the opposite side stays put), or double-click it to fit the box to its text: sides and corners make it hug the text, top and bottom fit the height to the wrapped lines.
- **Icon styles.** Insert > Icons has a Fill / Line / Duotone switch. It changes every icon shown, and searches only that style.
- **Icons in categories.** Icons opens on 50 icons in ten clusters (Popular, Social, Arrows, Shapes, Business, Communication, Media, Nature & weather, Food & drink, Travel & places). Pick a category to see all of it, or search Iconify for more; search results are grouped by icon set.
- Fixes: text boxes, shapes and icons now show the move cursor (a global cursor reset hid it), and their corner handles the resize cursor.

## v0.3.2.0 — 2026-10-14

- **One Export settings dropdown.** Settings now holds Canvas settings and **Export settings**: pick Image, Video or GIF from the dropdown to see that format's options (format and resolution, or seconds per slide, width and loop). Export PNG, Export GIF and Export MP4 all stay in the footer.

## v0.3.1.0 — 2026-10-14

- **Position and Alignment.** In Selection, the nine-spot grid is now called **Position** (it places the element inside the safe margins). A new **Alignment** row lines one element up with the slide's left, center or right and top, middle or bottom, or a multi-selection with each other (like Figma's align buttons).
- **One Settings section.** Settings, Image Export and Video Export are one **Settings** section with subheadings: Canvas settings, Image settings, Video settings and the new GIF settings. One header collapses and resets them all.
- **Export GIF.** A new footer button saves every slide on the canvas, in order, as one animated GIF (video slides use their clip-start frame). GIF settings set the seconds per slide, the width (1080, 720 or 540 px) and whether it loops. The footer now reads Export PNG and Export GIF, then Export MP4.
- **Slides sit on the pixel grid.** The grid is now measured from slide 1's top-left corner at its true 16px scale at every zoom (it used to keep a minimum cell size and drift away from the slides), and slides are spaced 104px apart so every slide starts on a grid line.

## v0.3.0.0 — 2026-10-14

Major: Iconify icons, and logos as placed elements.


- **Multi-select.** Shift-click elements on a slide (text, shapes, icons, media frames, logos) to select several; shift-click again to take one out. Drag any of them to move the group, nudge with the arrow keys, or press Delete to remove them all. Selection edits them together: Position & size works on the group's box (W/H scale it), Text styles every selected text box, Media sets Fit/Zoom/Clip start on every frame, and Color recolors or tints everything selected.
- **Center canvas frames your slide.** With several slides, the toolbar's Center canvas fits and centers the slide you're working on. Changing the format or slide count still fits the whole row.
- **Many brand logos.** Insert > Brand holds any number of logo files. Drag one onto any slide (or click it to add it to the selected slide); a slide can hold several, each moved, resized and tinted on its own. Removing a logo file removes it from every slide. The "Logo on this slide" switch is gone; a logo is on a slide when you've put it there. Logos from earlier versions are converted in place.
- **Custom SVG.** Insert > Shapes has a Custom SVG button: upload an SVG file and it becomes a shape in its own proportions. Its own colors are kept; parts drawn in currentColor follow the color picker. Scripts and links in the file are stripped.
- **Iconify icons.** Insert > Icons searches more than 200,000 open-source icons from Iconify, across all sets or one (Material Design, Lucide, Tabler, Phosphor, Font Awesome, Simple Icons brands, Twemoji…), with suggestions before you type. Hover shows each icon's set and license. An inserted icon's SVG is saved with the project, so it renders and exports offline.

## v0.2.1.0 — 2026-10-14

- **Toolcraft's color picker in Selection.** The Color/Tint block now uses Toolcraft's own color control (the same one as Background), replacing the outside `react-colorful` picker. Brand swatches and Remove tint stay.
- **Brand moves into Insert.** The Brand section is gone; Insert's Logo button is now **Brand**, a popover with the logo (upload, replace, remove, show on the selected slide) and the brand font files.
- **Separate Shapes and Icons.** Insert is one row: Text, Media, Shapes, Icons, Brand. Shapes and Icons each open their own popover beside the panel, and Icons offers twelve icons.
- **Glass Insert buttons.** The Insert row and its popovers use Toolcraft's buttons and the panel's frosted-glass surface.
- **Selection opens for what you add.** Inserting something (or selecting it on the canvas) expands a collapsed Selection section and scrolls to it.
- **Slides row.** A narrower slide-count stepper with the Background color beside it.

## v0.2.0.0 — 2026-10-14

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

## v0.1.5.0 — 2026-10-14

- **Canvas pan tool.** Drag empty workspace with the hand cursor to pan the canvas; Space-drag continues to pan from over slide content.
- **Text auto-fit.** Editing a text box and finishing the edit resizes its frame to fit the text content.
- **Shapes and icons.** Insert editable vector shapes and Lucide icons, then drag, resize, align and recolor them. The existing Lucide React package supplies the open-source icons.
- **Color picker.** Added an element color panel powered by the MIT-licensed `react-colorful` package; it recolors text, shapes and icons, and tints logos and media frames.
- **Pixel grid.** The Workspace menu includes a 16-pixel grid, and dragging or entering positions snaps placed objects to it.
- **Cleaner sections.** Clicking anywhere in a section header expands or collapses it; the chevron control is removed.

## v0.1.4.0 — 2026-10-14

- **One Logo section.** Upload, per-slide visibility, position and size now live together; the separate Logo size section and fixed placement grid are removed.
- **Freely positioned logos.** New uploads start centered on the selected slide. Drag a logo anywhere, resize its corner with proportions locked, use arrow keys to nudge (Shift for 10px), or enter X/Y/W/H in Logo. Each slide saves its own placement and size, used by both preview and export. Existing logos keep their placement until edited.
- **Brand colors section removed.** Saved text colors remain in existing workspaces and exported settings.

## v0.1.3.0 — 2026-10-13

- **Media library.** Upload images and videos together. A popup on the left opens after upload and lists every uploaded media file across the deck, with a preview, slide number, Replace and Delete actions. Reopen it with **Uploaded media** in the Media section.
- **Multiple media frames.** Uploads add independent frames to the selected slide, centered at their natural aspect ratio and sized to 70% of the slide bounds. Drag to move, drag the corner to resize, or edit X/Y/W/H in Movement. Fit, zoom and clip start apply to the selected frame. Newer frames sit above earlier ones, with text above media.
- Replacing media preserves its frame; deleting a library file removes its frames. Image and video exports use the same framed-media renderer as preview. Existing background-style media keeps its placement.
- Red guides show directional resize cursors and offer **Delete ruler** on right-click.

## v0.1.2.0 — 2026-10-13

- **Canvas rulers.** Pixel rulers along the top and left viewport edges follow pan and zoom, measured from slide 1's top-left corner.
- **Red alignment guides.** Drag down from the top ruler for a horizontal guide, or right from the left ruler for a vertical guide. Drag existing guides to move them; drag back onto a ruler or outside the viewport to remove them. Escape cancels a drag. Focus a guide to nudge with arrow keys (Shift for 10px) or remove with Delete. Keyboard users can activate a ruler to create a centered guide.
- Guides save locally in this browser and stay out of image and video exports.

## v0.1.1.0 — 2026-10-13

Slides that stand on their own.

- **Slides section** (merges the old Slides and Carousel sections). Pick **Reel**, **Story** or **Carousel** to size every slide for Instagram (1080×1920, 1080×1920, 1080×1350), then set the **number of slides** (1–20). All slides show side by side on the canvas, labelled Slide 1, Slide 2, …; click one to select it.
- **Backgrounds.** Slides start black. One **Background** color sets every slide; the selected slide can override it with its own color (**Use default** puts it back). The logo switch moved here too, per slide.
- **Media section** (right above Typography). For the selected slide: choose **Image** or **Video**, upload, replace or remove it, and set Fit, Zoom and Shade; video slides also get Clip start and **Match timeline to clip length**.
- **Export** saves the selected slide (slide 1 if none is selected).
- **Center canvas** now centers the whole row of slides; changing the format or slide count recenters automatically.
- **Instagram guides, redesigned.** Each format shows the area Instagram's UI covers ("UI Elements", light blue) around a dashed safe zone. Reels also mark the 3:4 **Profile Grid** (with darker UI bands above and below it) and step the safe zone in for the like/comment buttons. Carousels label the safe zone with the post size. Guides are editor-only and never exported.
- Removed: Margin and the Carousel tools (Move earlier/later, Delete slide, Check carousel). Slides are added or removed from the end with the slide count.
- Slides from v0.1.0.0 carry over, with their photos/videos, settings and text boxes.
- **Installed fonts.** The Typography font picker is now searchable and lists fonts installed on this Mac alongside uploaded ones. Click **Use fonts installed on this Mac** once (Chrome asks for permission); after that the list loads by itself. Only the fonts you use are loaded, and the highlighted font previews in its own typeface. The Weight menu lists every face your Mac has for that family, by its own name (e.g. Book, Roman, Condensed Bold), with the weight read from the font file itself. Installed fonts don't travel with a project the way uploaded fonts do. Chrome and Edge only.
- **Version menu** moved out of the controls panel into a dropdown in the top-left corner ("Posta v0.1.1.0 ▾"), listing every release with its date and summary. The panel title is back to "Posta".

## v0.1.0.0 — 2026-10-13

Typography and movement.

- **Text boxes on the slide.** Add as many as you like per slide. Double-click one to type straight into it; drag it to move; drag its corner to resize. Arrow keys nudge (Shift for 10px), Delete removes, Escape stops typing. Undo treats one drag or one typing session as a single step.
- **Typography panel** (replaces "Font files" and "Type styles"). Upload font files right there; Posta reads each file's family, weight and italic. Picking a font, or uploading one, drops a new text box onto the slide. For the selected box: font, weight, size (with presets), line height (Auto, % or px), letter spacing (%), horizontal and vertical alignment, and brand color.
- **Movement section.** One place to position whatever is selected: the photo/video or a text box. A 3×3 grid snaps it to the safe margins; X, Y, W and H set a text box exactly. The photo/video can also be dragged on the slide.
- Removed the per-slide Headline, Body, Text position, Align, Text color and Position fields; text now lives in text boxes. Headlines and body text written in v0.0.0.0 do not carry over; fonts uploaded in v0.0.0.0 do.
- Under the hood: Toolcraft is forked into this project (`src/toolcraft/` is now Posta's code), and its governance tooling was removed in favour of plain Vitest and Playwright tests.

## v0.0.0.0 — 2026-10-12

First version.

- Brand kit: heading and body font files, logo, brand colors and type styles.
- Photo and video slides in order, each with headline, body, text position and color, shade, fit, position, clip start and a logo switch.
- Instagram crop and safe-zone guides in the editor.
- Export each slide as JPG/PNG (photo) or MP4 (video).
- Carousel tools: move, delete, match clip length, check carousel.
- Version section: open frozen copies of earlier builds (added 2026-10-13).
