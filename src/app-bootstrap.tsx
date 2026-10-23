import * as React from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import { CrashBoundary } from "./app/CrashScreen";
import { installWorkspaceStorage } from "./app/workspace-storage-setup";
import { router } from "./router";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found.");
}

// The saved workspace is read from IndexedDB before the first render.
void installWorkspaceStorage()
  .catch((error: unknown) => console.error("Couldn't open the saved workspace.", error))
  .then(() => {
    createRoot(rootElement).render(
      <React.StrictMode>
        <CrashBoundary>
          <RouterProvider router={router} />
        </CrashBoundary>
      </React.StrictMode>,
    );
  });
