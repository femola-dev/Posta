// Editor behavior that must not depend on a panel section being expanded
// (collapsed sections unmount): the media file input and library popup, and
// placing a newly uploaded logo. Mounted in the top-left chrome slot.

import { LogoPlacementHost } from "./LogoControl";
import { MediaLibraryHost } from "./MediaLibrary";

export function EditorHosts() {
  return (
    <>
      <MediaLibraryHost />
      <LogoPlacementHost />
    </>
  );
}
