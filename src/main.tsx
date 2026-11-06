import { startDesktopApp } from "./desktop-access";
import "./desktop-access.css";
import { startEditorTransition } from "./page-transition";

const disposeTransition = startEditorTransition();
const dispose = startDesktopApp(() => import("./app-bootstrap"));

if (import.meta.hot) import.meta.hot.dispose(() => { disposeTransition(); dispose(); });
