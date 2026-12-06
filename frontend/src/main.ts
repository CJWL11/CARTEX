/**
 * main.ts: the website's starting point.
 *
 *   Store  : the map data, undo/redo, autosave   (editor/store.ts)
 *   Editor : canvas, mouse/keyboard, tools        (editor/editor.ts)
 *   UI     : toolbar, side panel, top bar         (ui/ui.ts)
 */
import "./styles/theme.css";
import { Store } from "./editor/store";
import { Editor } from "./editor/editor";
import { mountUi } from "./ui/ui";

const canvas = document.getElementById("canvas") as HTMLCanvasElement | null;
if (!canvas) throw new Error("Missing #canvas element");

const store = new Store();
const editor = new Editor(canvas, store);
mountUi(editor, store);
