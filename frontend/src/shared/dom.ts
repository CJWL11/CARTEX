/**
 * dom.ts: tiny helpers for building the page safely.
 * `el(tag, class, text)` sets text with textContent, never innerHTML.
 */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(text: string, cls = "btn btn-ghost", onClick?: () => void): HTMLButtonElement {
  const b = el("button", cls, text);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

export function field(label: string, control: HTMLElement): HTMLLabelElement {
  const l = el("label", "field");
  l.append(el("span", "field-label", label), control);
  return l;
}

export function input(type: string, name: string, attrs: Partial<HTMLInputElement> = {}): HTMLInputElement {
  const i = el("input");
  i.type = type;
  i.name = name;
  Object.assign(i, attrs);
  return i;
}
