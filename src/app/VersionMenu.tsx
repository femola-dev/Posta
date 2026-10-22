// A non-interactive version pill in the top-left corner of the canvas.
import { latestPostaVersion, readRunningBuild } from "../posta/versions";
import styles from "./VersionMenu.module.css";

export function VersionMenu() {
  const running = readRunningBuild(import.meta.env.BASE_URL);
  const version = running === "latest" ? latestPostaVersion : running;
  return (
    <div className={styles.pill} data-posta-version-pill="">
      <span className={styles.name}>Posta</span>{" "}
      <span className={styles.version}>v{version}</span>
    </div>
  );
}
