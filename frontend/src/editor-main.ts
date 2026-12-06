/**
 * editor-main.ts: starting point of the map builder page (editor.html).
 *
 *   Store  : the map data, undo/redo, autosave   (editor/store.ts)
 *   Editor : canvas, mouse/keyboard, tools        (editor/editor.ts)
 *   UI     : toolbar, side panel, top bar         (ui/ui.ts)
 *   Chrome : logo, click sounds, account menu     (shared/chrome.ts)
 */
import "./styles/theme.css";
import "./styles/fonts.css";
import { Store } from "./editor/store";
import { Editor } from "./editor/editor";
import { mountUi } from "./ui/ui";
import { mountChrome } from "./shared/chrome";

const canvas = document.getElementById("canvas") as HTMLCanvasElement | null;
if (!canvas) throw new Error("Missing #canvas element");

mountChrome();
const store = new Store();
const editor = new Editor(canvas, store);
mountUi(editor, store);
