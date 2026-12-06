/**
 * chrome.ts: the parts every page shares: logo, click sounds, the sound
 * toggle and the account button/menu in the header.
 *
 * Each page calls mountChrome() once at startup.
 */
import { session } from "./session";
import { installClickSounds, mountSoundToggle } from "./sound";
import { openAuthDialog, openDeleteAccountDialog } from "./dialogs";
import { LOGO_SVG } from "./logo";
import { button, el } from "./dom";

export function mountChrome(): void {
  installClickSounds();
  document.querySelectorAll<HTMLElement>("[data-logo]").forEach((n) => (n.innerHTML = LOGO_SVG));
  // Wordmark: "CARTE" + a vermillion "X" (X marks the spot).
  document.querySelectorAll<HTMLElement>(".brand-name").forEach((n) => {
    const x = document.createElement("span");
    x.className = "brand-x";
    x.textContent = "X";
    n.replaceChildren("CARTE", x);
  });
  const sound = document.getElementById("btn-sound");
  if (sound) mountSoundToggle(sound);
  const account = document.getElementById("account");
  if (account) mountAccount(account);
  void session.refresh();
}

function mountAccount(root: HTMLElement): void {
  let open = false;

  const render = () => {
    root.replaceChildren();
    root.className = "account";
    if (!session.loaded) return;

    const user = session.user;
    if (!user) {
      root.append(button("Log in", "btn btn-ghost", () => void openAuthDialog("login")));
      return;
    }

    const trigger = el("button", "account-btn");
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", String(open));
    trigger.append(el("span", "avatar", (user.displayName.trim()[0] ?? "?").toUpperCase()), el("span", "account-name", user.displayName));

    const menu = el("div", "account-menu surface");
    menu.setAttribute("role", "menu");
    menu.hidden = !open;
    const myMaps = el("a", "menu-item", "My maps");
    myMaps.href = "./#maps";
    menu.append(
      el("div", "menu-email", user.email),
      myMaps,
      button("Log out", "menu-item", () => {
        open = false;
        void session.logout();
      }),
      el("hr", "menu-sep"),
      button("Delete account…", "menu-item danger", () => {
        open = false;
        render();
        void openDeleteAccountDialog();
      }),
    );

    trigger.addEventListener("click", () => {
      open = !open;
      render();
    });
    root.append(trigger, menu);
  };

  // Close the menu on outside click or Esc.
  document.addEventListener("pointerdown", (ev) => {
    if (open && !root.contains(ev.target as Node)) {
      open = false;
      render();
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (open && ev.key === "Escape") {
      open = false;
      render();
    }
  });

  session.subscribe(render);
  render();
}
