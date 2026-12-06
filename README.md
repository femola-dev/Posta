# Posta

A lightweight poster and carousel design tool for everyday use. Posta runs entirely in the browser: load your brand fonts, logo and colours once, compose image, video and text slides at Instagram sizes, and export files ready to post from your phone. No account, no server, no subscription.

![Posta editor with a finished slide](docs/case-study/02-finished-slide.png)

| Homepage | Carousel |
| --- | --- |
| ![Posta homepage](docs/case-study/10-homepage-light.jpg) | ![Carousel view](docs/case-study/08-carousel.png) |

## Features

- **Brand kit.** Upload your own fonts, logo and colours and reuse them on every slide. This is the reason Posta exists: custom brand assets without a paid design plan.
- **Slides and carousels.** Build an ordered set of slides, reorder them by dragging, and check the whole carousel before export.
- **Insert anything a post needs:** text, media (images and video clips), shapes, icons and brand elements.
- **Precise layout tools:** rulers, alignment, position and size fields, typography controls, layers and Instagram safe-area guides.
- **Video on the canvas.** MP4 and MOV clips are decoded frame-accurately in the browser with WebCodecs, so the preview and the export always match.
- **Export** slides as JPG, PNG, MP4 or GIF at exact Instagram dimensions.
- **Local-first saving.** Projects are stored in the browser, with a file menu for saving and opening work. Light and dark themes.

## Tech stack

- React 19, TypeScript and [Vite](https://vite.dev)
- Built on [Toolcraft](NOTICE.md), with a shared Canvas2D renderer for preview and export
- WebCodecs plus a small custom MP4/MOV demuxer for video decoding; [Mediabunny](https://mediabunny.dev) for MP4 encoding; `gifenc` for GIFs
- TanStack Router, Base UI, dnd-kit, Motion and Tailwind CSS v4
- Vitest for unit tests and Playwright (Chromium and Safari) for end-to-end tests
- Deployed to Cloudflare Workers as static assets

## Getting started

```bash
npm install
npm run dev      # http://127.0.0.1:3002
```

Video decoding uses WebCodecs, so use a current Chromium-based browser or Safari.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3002 |
| `npm run build` | Type-check and build to `dist/` |
| `npm run build:deploy` | Run tests, then build the deployable app |
| `npm run preview` | Preview the production build |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright) |
| `npm run test:e2e:safari` | End-to-end tests in WebKit |
| `npm run lint` / `typecheck` | ESLint and TypeScript checks |
| `npm run release` | Cut a new version (see [CHANGELOG.md](CHANGELOG.md)) |

## Project structure

```
src/
  app/          editor UI: canvas, slide editor, controls, font and media pickers, file menu
  posta/        product logic: slides, video demuxing and decoding, export, versions
  landing/      homepage
  routes/       app routes
  toolcraft/    Toolcraft runtime and UI components
public/builds/  frozen copies of earlier releases
e2e/            Playwright tests and fixtures
docs/           case study screenshots and Toolcraft reference
tools/          release and build-archive scripts
```

## Documentation

- [PRD.md](PRD.md): the problem, users and scope
- [TECH_SCOPE.md](TECH_SCOPE.md): technical approach and trade-offs
- [CHANGELOG.md](CHANGELOG.md): release history and versioning rules

## License

MIT. See [LICENSE.md](LICENSE.md) and [NOTICE.md](NOTICE.md) for third-party notices.
