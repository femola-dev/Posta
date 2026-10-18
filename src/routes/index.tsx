import { ToolcraftApp, ToolcraftDefaultsAuthoringProvider } from "@/toolcraft/runtime/react";
import { ToolcraftPersistenceBackupContext } from "@/toolcraft/runtime/react/app-shell/toolcraft-persistence-conflict-notice";

import { useAppDefaultsAuthoring } from "../toolcraft/app-defaults-authoring";
import { appComposition } from "../app/app-composition";
import { downloadProjectOrReport } from "../app/project-transfer";

// When saving fails (storage full or blocked), the notice offers the download.
const backupAction = { label: "Download project", run: () => void downloadProjectOrReport() };

export function AppHome(): React.JSX.Element {
  const authoring = useAppDefaultsAuthoring();
  return (
    <ToolcraftDefaultsAuthoringProvider value={authoring}>
      <ToolcraftPersistenceBackupContext.Provider value={backupAction}>
        <ToolcraftApp
          canvasContent={appComposition.canvasContent}
          canvasOverlay={appComposition.canvasOverlay}
          chromeTopLeft={appComposition.chromeTopLeft}
          className="h-dvh min-h-dvh"
          controlRenderers={appComposition.controlRenderers}
          exportRenderer={appComposition.exportRenderer}
          infiniteCanvasContent={appComposition.infiniteCanvasContent}
          modelPresentation={appComposition.modelPresentation}
          onPanelAction={appComposition.onPanelAction}
          renderDefaultCanvasMedia={appComposition.renderDefaultCanvasMedia}
          rendererPipelineRegistration={appComposition.rendererPipelineRegistration}
          sceneBoundsProvider={appComposition.sceneBoundsProvider}
          schema={appComposition.schema}
          svgExportRenderer={appComposition.svgExportRenderer}
        />
      </ToolcraftPersistenceBackupContext.Provider>
    </ToolcraftDefaultsAuthoringProvider>
  );
}
