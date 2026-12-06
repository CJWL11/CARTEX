/**
 * home.ts: the home page (index.html).
 *
 *   - renders the example map onto the "desk" in the hero
 *   - "continue where you left off" card (from this browser's autosave)
 *   - "Your maps": maps saved in the user's account
 *   - feedback + update-email forms
 */
import "./styles/theme.css";
import "./styles/fonts.css";
import "./styles/home.css";
import { api, API_ENABLED, type MapSummary } from "./api/client";
import { Camera } from "./editor/camera";
import { renderMap } from "./editor/render";
import { createHeroDoc } from "./editor/heroMap";
import { parseDoc } from "./editor/validate";
import { ICONS } from "./ui/icons";
import type { ToolId } from "./editor/tools";
import { mountChrome } from "./shared/chrome";
import { session } from "./shared/session";
import { openAuthDialog } from "./shared/dialogs";
import { button, byId, el } from "./shared/dom";

mountChrome();
mountFeatureIcons();
mountHeroMap();
mountContinueCard();
mountMaps();
mountForms();
mountReveal();

// ---------------------------------------------------------------------------

function mountFeatureIcons(): void {
  document.querySelectorAll<HTMLElement>("[data-icon]").forEach((n) => {
    const icon = ICONS[n.dataset.icon as ToolId];
    if (icon) n.innerHTML = icon; // constant SVG
  });
}

/**
 * Sections slide into view as they scroll on screen. Only hides anything once
 * this has run (html.reveal-ready), so the page is complete without JS.
 */
function mountReveal(): void {
  document.querySelectorAll<HTMLElement>(".feature-grid .card").forEach((c) => (c.dataset.reveal = "card"));
  const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof IntersectionObserver === "undefined") return; // leave everything visible

  // Stagger cards within their row/grid; alternate the slide direction of the rest.
  let slide = 0;
  for (const t of targets) {
    if (t.dataset.reveal === "card") {
      const siblings = Array.from(t.parentElement?.children ?? []);
      t.style.setProperty("--i", String(Math.max(0, siblings.indexOf(t)) % 3));
    } else if (slide++ % 2 === 1) {
      t.dataset.reveal = "alt";
    }
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const t = e.target as HTMLElement;
        io.unobserve(t);
        t.classList.add("is-in");
        // Once settled, drop the marker so normal hover transitions apply again.
        window.setTimeout(() => t.removeAttribute("data-reveal"), 1400);
      }
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
  );
  document.documentElement.classList.add("reveal-ready");
  targets.forEach((t) => io.observe(t));
}

/** Draws the example map onto the tilted sheet of paper in the hero. */
function mountHeroMap(): void {
  const canvas = byId<HTMLCanvasElement>("hero-map");
  const g = canvas.getContext("2d");
  if (!g) return;
  const doc = createHeroDoc();
  const view = { showGrid: true, showContours: true, showLabels: true, snapPoints: false, snapGrid: false };

  const draw = () => {
    const size = canvas.clientWidth;
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(size * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cam = new Camera();
    cam.fit(doc.width, doc.height, size, size, 0);
    renderMap(g, doc, cam, size, size, { view, forExport: true });
  };
  new ResizeObserver(draw).observe(canvas);
  // Map labels use the DM Mono web font; redraw once it has loaded.
  document.fonts?.load(`500 12px "DM Mono"`).then(draw, () => {});
}

/** If this browser has an autosaved map, offer to jump back into it. */
function mountContinueCard(): void {
  try {
    const raw = localStorage.getItem("cartex:autosave:v1");
    if (!raw) return;
    const doc = parseDoc(JSON.parse(raw));
    byId("continue-title").textContent = doc.title;
    byId("continue-meta").textContent = `${doc.features.length} features · ${doc.width / 1000} × ${doc.height / 1000} km`;
    byId("continue-card").hidden = false;
  } catch {
    /* nothing usable saved */
  }
}

// ---------------------------------------------------------------------------
// Your maps
// ---------------------------------------------------------------------------

function mountMaps(): void {
  const body = byId("maps-body");

  const notice = (title: string, text: string, ...actions: HTMLElement[]) => {
    const card = el("div", "card surface notice");
    const row = el("div", "cta-row");
    row.append(...actions);
    card.append(el("h3", "", title), el("p", "muted", text), row);
    body.replaceChildren(card);
  };

  const builderLink = (text: string, cls = "btn btn-primary") => {
    const a = el("a", cls, text);
    a.href = "./editor.html";
    return a;
  };

  const render = async () => {
    if (!API_ENABLED) {
      notice(
        "Accounts arrive with the CARTEX server",
        "This preview runs without the server, so maps can't be saved to an account yet. Your work autosaves in your browser, and you can export map files from the builder.",
        builderLink("Open the builder"),
      );
      return;
    }
    if (!session.loaded) {
      body.replaceChildren(el("p", "muted", "Loading…"));
      return;
    }
    if (!session.user) {
      notice(
        "Keep your maps in your account",
        "Log in or create a free account to save maps and open them on any device.",
        button("Log in", "btn btn-ghost", () => void openAuthDialog("login")),
        button("Create account", "btn btn-primary", () => void openAuthDialog("register")),
      );
      return;
    }

    let maps: MapSummary[];
    try {
      maps = await api.listMaps();
    } catch (err) {
      notice("Couldn't load your maps", (err as Error).message, button("Try again", "btn btn-ghost", () => void render()));
      return;
    }
    if (!maps.length) {
      notice("No saved maps yet", "Open the builder, draw something, and press Save. It'll appear here.", builderLink("Start a map"));
      return;
    }

    const grid = el("div", "map-grid");
    for (const m of maps) grid.append(mapCard(m, render));
    body.replaceChildren(grid);
  };

  session.subscribe(() => void render());
  void render();
}

function mapCard(m: MapSummary, refresh: () => Promise<void>): HTMLElement {
  const card = el("article", "map-card surface");
  const open = el("a", "map-card-open");
  open.href = `./editor.html?map=${encodeURIComponent(m.id)}`;
  const updated = new Date(m.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  open.append(
    el("span", "map-card-thumb"),
    el("span", "map-card-title", m.title),
    el("span", "map-card-meta", `${m.featureCount} features · edited ${updated}`),
  );
  const del = button("Delete", "btn btn-quiet btn-sm map-card-delete", async () => {
    if (!confirm(`Delete "${m.title}" from your account? This can't be undone.`)) return;
    try {
      await api.deleteMap(m.id);
      await refresh();
    } catch (err) {
      alert(`Couldn't delete: ${(err as Error).message}`);
    }
  });
  card.append(open, del);
  return card;
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

function mountForms(): void {
  wireForm("feedback-form", async (form) => {
    const data = new FormData(form);
    await api.sendFeedback({
      message: String(data.get("message") ?? ""),
      email: String(data.get("email") ?? "").trim() || undefined,
      contactOk: data.get("contactOk") === "on",
    });
    return "Thanks! Your feedback has been sent.";
  });

  wireForm("subscribe-form", async (form) => {
    const data = new FormData(form);
    await api.subscribe({ email: String(data.get("email") ?? ""), consent: true, source: "home" });
    return "You're on the list. Thanks for following along.";
  });
}

function wireForm(id: string, submit: (form: HTMLFormElement) => Promise<string>): void {
  const form = byId<HTMLFormElement>(id);
  const status = form.querySelector<HTMLElement>(".form-status")!;
  const btn = form.querySelector<HTMLButtonElement>("button[type=submit]")!;

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    if (!API_ENABLED) {
      status.textContent = "Forms go live once the CARTEX server is running. This is a preview.";
      status.className = "form-status";
      return;
    }
    btn.disabled = true;
    status.textContent = "Sending…";
    status.className = "form-status";
    try {
      status.textContent = await submit(form);
      status.className = "form-status ok";
      form.reset();
    } catch (err) {
      status.textContent = (err as Error).message;
      status.className = "form-status error";
    } finally {
      btn.disabled = false;
    }
  });
}
