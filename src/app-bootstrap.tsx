import * as React from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import { CrashBoundary } from "./app/CrashScreen";
import { installWorkspaceStorage, workspaceOpenTimedOut } from "./app/workspace-storage-setup";
import { ToolcraftPersistenceBackupContext } from "./toolcraft/runtime/react/app-shell/toolcraft-persistence-conflict-notice";
import { isOpeningProject, projectSaveMessage, saveProject, subscribeProjectOpening } from "./app/project-transfer";
import { loadProjectSaveTarget, projectFileSaveSupported } from "./app/project-save-target";
import { router } from "./router";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found.");
}

// The saved workspace is read from IndexedDB before the first render.
void Promise.all([installWorkspaceStorage(), loadProjectSaveTarget()])
  .catch((error: unknown) => console.error("Couldn't open the saved workspace.", error))
  .then(() => {
    createRoot(rootElement).render(
      <React.StrictMode>
        <CrashBoundary>
          <ToolcraftPersistenceBackupContext.Provider value={{ isOpening: isOpeningProject, subscribeOpening: subscribeProjectOpening, saveLabel: projectFileSaveSupported() ? "Save project" : "Download a copy", unavailableDescription: () => workspaceOpenTimedOut() ? "Posta couldn't open its saved work in this browser in time, so changes here aren't kept after you close this tab. Save a copy to keep your work, then reload to try again." : undefined, save: async () => {
            return projectSaveMessage(await saveProject());
          } }}>
            <RouterProvider router={router} />
          </ToolcraftPersistenceBackupContext.Provider>
        </CrashBoundary>
      </React.StrictMode>,
    );
  });
