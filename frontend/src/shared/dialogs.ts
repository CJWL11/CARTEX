/**
 * dialogs.ts: the log in / create account popup, and the delete-account
 * confirmation. Built with the native <dialog> element (keyboard and
 * screen-reader friendly, Esc closes).
 */
import { api, API_ENABLED } from "../api/client";
import { session } from "./session";
import { LOGO_SVG } from "./logo";
import { button, el, field, input } from "./dom";

type AuthMode = "login" | "register";

/** Builds an empty dialog, shows it, and removes it from the page when closed. */
function makeDialog(): { dialog: HTMLDialogElement; body: HTMLElement } {
  const dialog = el("dialog", "dialog");
  const body = el("div", "dialog-body surface");
  const close = button("×", "btn btn-icon btn-quiet dialog-close", () => dialog.close());
  close.setAttribute("aria-label", "Close");
  body.append(close);
  dialog.append(body);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  return { dialog, body };
}

function logoBlock(): HTMLElement {
  const logo = el("div", "dialog-logo");
  logo.innerHTML = LOGO_SVG; // constant SVG
  return logo;
}

/** Explains that accounts need the server (GitHub Pages preview). */
function previewNotice(): Promise<boolean> {
  const { dialog, body } = makeDialog();
  body.append(
    logoBlock(),
    el("h2", "dialog-title", "Accounts are coming"),
    el(
      "p",
      "muted",
      "This preview runs without the CARTEX server, so accounts can't be created here yet. Your maps still autosave in this browser, and you can export them as files any time.",
    ),
    button("Got it", "btn btn-primary btn-block", () => dialog.close()),
  );
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(false)));
}

/**
 * Opens the log in / sign up dialog.
 * Resolves true once the user is logged in, false if they closed it.
 */
export function openAuthDialog(start: AuthMode = "login"): Promise<boolean> {
  if (!API_ENABLED) return previewNotice();

  const { dialog, body } = makeDialog();
  let mode: AuthMode = start;
  let success = false;

  const title = el("h2", "dialog-title");
  const tabs = el("div", "segmented");
  const loginTab = button("Log in", "segment");
  const registerTab = button("Create account", "segment");
  tabs.append(loginTab, registerTab);

  const form = el("form", "stack");
  form.noValidate = false;
  const name = input("text", "displayName", { required: true, maxLength: 60, autocomplete: "nickname", placeholder: "What should we call you?" });
  const email = input("email", "email", { required: true, maxLength: 254, autocomplete: "email", placeholder: "you@example.com" });
  const password = input("password", "password", { required: true, maxLength: 200 });
  const subscribe = input("checkbox", "subscribe");
  const nameField = field("Name", name);
  const passwordField = field("Password", password);
  const hint = el("span", "field-hint", "At least 10 characters. A short phrase works well.");
  const subscribeRow = el("label", "toggle");
  subscribeRow.append(subscribe, el("span", "", "Email me occasional CARTEX updates (optional)"));
  const error = el("p", "form-error");
  error.setAttribute("role", "alert");
  const submit = el("button", "btn btn-primary btn-block btn-lg");
  submit.type = "submit";
  const fine = el("p", "fine-print");
  const privacy = el("a", "", "privacy notice");
  privacy.href = "./#privacy";
  fine.append("We store your email, name and maps only to run your account. See our ", privacy, ".");

  form.append(nameField, field("Email", email), passwordField, subscribeRow, error, submit, fine);
  body.append(logoBlock(), title, tabs, form);

  function setMode(m: AuthMode): void {
    mode = m;
    const reg = m === "register";
    title.textContent = reg ? "Create your account" : "Welcome back";
    loginTab.classList.toggle("active", !reg);
    registerTab.classList.toggle("active", reg);
    nameField.hidden = !reg;
    name.required = reg;
    subscribeRow.hidden = !reg;
    fine.hidden = !reg;
    if (reg) passwordField.append(hint);
    else hint.remove();
    password.minLength = reg ? 10 : 1;
    password.autocomplete = reg ? "new-password" : "current-password";
    submit.textContent = reg ? "Create account" : "Log in";
    error.textContent = "";
  }
  loginTab.addEventListener("click", () => setMode("login"));
  registerTab.addEventListener("click", () => setMode("register"));
  setMode(start);

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    error.textContent = "";
    try {
      if (mode === "login") {
        await session.login(email.value, password.value);
      } else {
        await session.register({ email: email.value, password: password.value, displayName: name.value });
        if (subscribe.checked) {
          // Only with the box ticked: explicit consent.
          api.subscribe({ email: email.value, consent: true, source: "register" }).catch(() => {});
        }
      }
      success = true;
      dialog.close();
    } catch (err) {
      error.textContent = (err as Error).message;
    } finally {
      submit.disabled = false;
    }
  });

  dialog.showModal();
  (mode === "register" ? name : email).focus();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(success)));
}

/** Permanently deletes the account after re-entering the password. */
export function openDeleteAccountDialog(): Promise<boolean> {
  const { dialog, body } = makeDialog();
  let success = false;
  const form = el("form", "stack");
  const password = input("password", "password", { required: true, autocomplete: "current-password" });
  const error = el("p", "form-error");
  error.setAttribute("role", "alert");
  const submit = el("button", "btn btn-danger btn-block", "Delete my account forever");
  submit.type = "submit";
  form.append(field("Confirm your password", password), error, submit);
  body.append(
    el("h2", "dialog-title", "Delete account?"),
    el("p", "muted", "This permanently deletes your account and every map saved to it. It can't be undone. Export any maps you want to keep first."),
    form,
  );
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled = true;
    try {
      await session.deleteAccount(password.value);
      success = true;
      dialog.close();
    } catch (err) {
      error.textContent = (err as Error).message;
    } finally {
      submit.disabled = false;
    }
  });
  dialog.showModal();
  password.focus();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(success)));
}
