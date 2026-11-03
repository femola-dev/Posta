// Shown instead of the editor when it crashes (a root error boundary in
// app-bootstrap.tsx, and the router's error component). Saved work is only in
// this browser, so Reload comes first; resetting the workspace is the last
// resort and asks first.

import * as React from "react";

import { Button } from "@/toolcraft/ui";

import { resetWorkspace } from "./workspace-reset";
import styles from "./CrashScreen.module.css";
import { projectSaveMessage, saveProject } from "./project-transfer";
import { projectFileSaveSupported } from "./project-save-target";

export function CrashScreen({ error }: Readonly<{ error: unknown }>) {
  const [confirmingReset, setConfirmingReset] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const message = error instanceof Error ? error.message : String(error);
  const save = (downloadOnly = false) => {
    setSaving(true); setStatus("Saving…");
    void saveProject({ downloadOnly }).then((result) => setStatus(projectSaveMessage(result)), (error: unknown) => setStatus(error instanceof Error ? error.message : "Couldn't save the project. Please try again.")).finally(() => setSaving(false));
  };

  return (
    <main className={styles.screen} data-posta-crash="">
      <section aria-labelledby="posta-crash-title" className={styles.card}>
        <h1 className={styles.title} id="posta-crash-title">Posta ran into a problem</h1>
        <p className={styles.text}>
          Save your project to a file, then reload to try again. If Posta keeps crashing,
          resetting the workspace starts an empty project.
        </p>
        <div className={styles.actions}>
          <Button disabled={saving} onClick={() => save()} type="button">{projectFileSaveSupported() ? "Save project" : "Download a copy"}</Button>
          {projectFileSaveSupported() && <Button disabled={saving} onClick={() => save(true)} type="button" variant="outline">Download a copy</Button>}
          <Button disabled={saving} onClick={() => window.location.reload()} type="button">
            Reload
          </Button>
          {confirmingReset ? null : (
            <Button disabled={saving} onClick={() => setConfirmingReset(true)} type="button" variant="ghost">
              Reset workspace…
            </Button>
          )}
        </div>
        {status && <p className={styles.text} role="status">{status}</p>}
        {confirmingReset ? (
          <div className={styles.confirm} role="alertdialog" aria-labelledby="posta-reset-title" aria-describedby="posta-reset-text">
            <p className={styles.confirmTitle} id="posta-reset-title">Reset the workspace?</p>
            <p className={styles.text} id="posta-reset-text">
              This deletes the slides, media, logos and fonts saved in this browser and starts empty. It can't be
              undone, so save a copy first.
            </p>
            <div className={styles.actions}>
              <Button onClick={() => void resetWorkspace()} type="button" variant="destructive">
                Delete and reset
              </Button>
              <Button onClick={() => setConfirmingReset(false)} type="button" variant="outline">
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
        <details className={styles.details}>
          <summary>Error details</summary>
          <pre>{message}</pre>
        </details>
      </section>
    </main>
  );
}

/** Root error boundary: anything that escapes the router lands here too. */
export class CrashBoundary extends React.Component<Readonly<{ children: React.ReactNode }>, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") };
  }

  override componentDidCatch(error: unknown) {
    console.error("Posta crashed.", error);
  }

  override render() {
    return this.state.error ? <CrashScreen error={this.state.error} /> : this.props.children;
  }
}
