import { createRouter } from "@tanstack/react-router";

import { CrashScreen } from "./app/CrashScreen";
import { routeTree } from "./routes/root";

const routerBasePath = import.meta.env.BASE_URL.replace(/\/$/u, "") || "/";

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
