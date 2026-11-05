import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

import { toolcraftAppDefaultsPlugin } from "./scripts/toolcraft-app-defaults-plugin.mjs";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
// `npm run build:deploy`: the latest app only, without the frozen copies in public/builds.
const deployBuild = process.env.VITE_POSTA_DEPLOY === "1";
// `npm run version:archive` freezes the editor alone (tools/archive-build.mjs).
const archiveBuild = process.env.POSTA_ARCHIVE_BUILD === "1";
// Two pages: the landing page at / and the editor at /app/.
const landingEntry = path.join(rootDir, "index.html");
const editorEntry = path.join(rootDir, "app", "index.html");
const headersFile = path.join(rootDir, "public", "_headers");
const toolcraftServerIdentityPath = "/.toolcraft/server-identity.json";
const testDependencyRoot = process.env.TOOLCRAFT_TEST_DEPENDENCY_ROOT;

function readHtmlAppTitle(source: string): string | null {
  const appTitleMeta = source
    .match(/<meta\b[^>]*>/gi)
    ?.find((tag) => tag.match(/\bname\s*=\s*["']toolcraft-app-title["']/i));

  return appTitleMeta?.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] ?? null;
}

async function createToolcraftServerIdentity() {
  const indexSource = await fs.readFile(editorEntry, "utf8");

  return {
    appTitle: readHtmlAppTitle(indexSource),
    root: await fs.realpath(rootDir),
  };
}

function toolcraftServerIdentityPlugin(): Plugin {
  function handleIdentityRequest(
    request: IncomingMessage,
    response: ServerResponse,
    next: (error?: unknown) => void,
  ) {
    const requestUrl = new URL(request.url ?? "/", "http://localhost");

    if (requestUrl.pathname !== toolcraftServerIdentityPath) {
      next();
      return;
    }

    createToolcraftServerIdentity()
      .then((identity) => {
        response.setHeader("content-type", "application/json; charset=utf-8");
        response.setHeader("cache-control", "no-store");
        response.end(JSON.stringify(identity));
      })
      .catch(next);
  }

  return {
    name: "toolcraft-server-identity",
    configurePreviewServer(server) {
      server.middlewares.use(handleIdentityRequest);
    },
    configureServer(server) {
      server.middlewares.use(handleIdentityRequest);
    },
  };
}

/**
 * /app → /app/, as Cloudflare does: without it the dev server's single-page
 * fallback answers /app with the landing page.
 */
function postaEditorSlashPlugin(): Plugin {
  const redirectEditorPath = (archiveRoot: string) => (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const requestUrl = new URL(request.url ?? "/", "http://localhost");
    // A frozen editor trims index.html for routing. Reload/Open project must
    // return to its real entry, before Vite's landing-page SPA fallback runs.
    if (/^\/builds\/v\d+(?:\.\d+)*\/$/u.test(requestUrl.pathname)) {
      void fs.access(path.join(archiveRoot, requestUrl.pathname.slice(1), "index.html")).then(() => {
        response.statusCode = 307;
        response.setHeader("location", `${requestUrl.pathname}index.html${requestUrl.search}`);
        response.end();
      }, () => next());
      return;
    }
    if (requestUrl.pathname !== "/app") {
      next();
      return;
    }
    response.statusCode = 308;
    response.setHeader("location", `/app/${requestUrl.search}`);
    response.end();
  };

  return {
    name: "posta-editor-slash",
    configurePreviewServer(server) {
      server.middlewares.use(redirectEditorPath(path.resolve(rootDir, server.config.build.outDir)));
    },
    configureServer(server) {
      server.middlewares.use(redirectEditorPath(path.join(rootDir, "public")));
    },
  };
}

/** The `/*` block of public/_headers as [name, value] pairs. */
async function readSiteHeaders(): Promise<[string, string][]> {
  const lines = (await fs.readFile(headersFile, "utf8")).split("\n");
  const headers: [string, string][] = [];
  let inSiteBlock = false;
  for (const line of lines) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/u.test(line)) {
      inSiteBlock = line.trim() === "/*";
      continue;
    }
    const colon = line.indexOf(":");
    if (inSiteBlock && colon > 0) headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
  }
  return headers;
}

/**
 * The deploy build copies only public/_headers (Cloudflare's response
 * headers) and the share image, and writes _redirects, not the 90+ MB of frozen builds; `vite preview` sends the same
 * headers, so the CSP can be checked locally before deploying.
 */
function postaSiteHeadersPlugin(): Plugin {
  return {
    name: "posta-site-headers",
    async generateBundle() {
      if (!deployBuild) return;
      this.emitFile({ fileName: "_headers", source: await fs.readFile(headersFile, "utf8"), type: "asset" });
      // The deployed site has no frozen copies, so an old /builds/v<N>/ link
      // would get the landing page from the single-page fallback (and Get
      // Started would loop back to it). Cloudflare's _redirects sends it to the
      // current editor instead; landing.ts does the same if it is ever missed.
      this.emitFile({ fileName: "_redirects", source: "/builds/* /app/ 302\n", type: "asset" });
      // The share image link previews show; index.html names it by full URL,
      // which Vite doesn't rewrite, so it needs this fixed path.
      this.emitFile({ fileName: "og-image.png", source: await fs.readFile(path.join(rootDir, "src", "landing", "assets", "og-image.png")), type: "asset" });
    },
    async configurePreviewServer(server) {
      const headers = await readSiteHeaders();
      server.middlewares.use((_request, response, next) => {
        for (const [name, value] of headers) response.setHeader(name, value);
        next();
      });
    },
  };
}

const phosphorAssets = path.join(rootDir, "node_modules", "@phosphor-icons", "core", "assets");
const phosphorWeightId = /^virtual:phosphor-weight\/(regular|thin|light|bold|fill|duotone)$/u;

/**
 * `virtual:phosphor-weight/<weight>`: every SVG of one Phosphor weight as one
 * module ({ "heart-fill": "<svg…>" }), so Insert > Icons loads a weight as a
 * single chunk (src/posta/phosphor.ts) instead of 1,500 files.
 */
function postaPhosphorWeightsPlugin(): Plugin {
  return {
    name: "posta-phosphor-weights",
    resolveId(id) {
      return phosphorWeightId.test(id) ? `\0${id}` : null;
    },
    async load(id) {
      const weight = phosphorWeightId.exec(id.replace(/^\0/u, ""))?.[1];
      if (!id.startsWith("\0") || !weight) return null;
      const folder = path.join(phosphorAssets, weight);
      const files = (await fs.readdir(folder)).filter((file) => file.endsWith(".svg")).sort();
      const svgs: Record<string, string> = {};
      for (const file of files) svgs[file.slice(0, -".svg".length)] = (await fs.readFile(path.join(folder, file), "utf8")).trim();
      return `export default ${JSON.stringify(svgs)};`;
    },
  };
}

export default defineConfig(async () => ({
  build: {
    copyPublicDir: !deployBuild,
    rolldownOptions: { input: archiveBuild ? [editorEntry] : [editorEntry, landingEntry] },
  },
  optimizeDeps: {
    entries: ["index.html", "app/index.html"],
    // ffmpeg.wasm starts its own module worker next to its files; pre-bundling breaks that.
    exclude: ["@ffmpeg/ffmpeg", "@ffmpeg/util"],
  },
  // The ffmpeg worker is an ES module worker.
  worker: { format: "es" as const },
  plugins: [
    toolcraftServerIdentityPlugin(),
    postaEditorSlashPlugin(),
    toolcraftAppDefaultsPlugin({ appRoot: rootDir }),
    postaSiteHeadersPlugin(),
    postaPhosphorWeightsPlugin(),
    tailwindcss(),
    react(),
  ],
  server: testDependencyRoot
    ? {
        fs: {
          allow: [rootDir, path.resolve(testDependencyRoot)],
        },
      }
    : undefined,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
}));
