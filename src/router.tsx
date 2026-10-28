import { createRouter } from "@tanstack/react-router";

import { CrashScreen } from "./app/CrashScreen";
import { readRunningBuild } from "./posta/versions";
import { routeTree } from "./routes/root";

// The latest editor is at /app/ (the landing page has /); a frozen copy's
// editor is at the root of its /builds/v<N>/ folder (tools/archive-build.mjs).
const baseUrl = import.meta.env.BASE_URL;
const editorBaseUrl = readRunningBuild(baseUrl) === "latest" ? `${baseUrl}app/` : baseUrl;
const routerBasePath = editorBaseUrl.replace(/\/$/u, "") || "/";

export const router = createRouter({
  basepath: routerBasePath,
  // A crash offers a backup of the work instead of TanStack's bare message.
  defaultErrorComponent: ({ error }) => <CrashScreen error={error} />,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  routeTree,
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
