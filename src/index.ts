/** The part of `localStorage` that is used. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Options {
  /** Name of the draft. Default: the address of the page and the id, name or position of the form. */
  key?: string;
  /** Put the draft back at once. Default: true. With false, call `restore()` when the user wants it. */
  restore?: boolean;
  /** Milliseconds without typing before the draft is saved. Default: 500. */
  delay?: number;
  /** Older drafts are deleted. Default: 30. */
  days?: number;
  /** A CSS selector for fields that are not saved. */
  ignore?: string;
  /** Let the browser ask before the page is closed with changes. Default: false. */
  warn?: boolean;
  /** Default: `localStorage`. */
  storage?: DraftStorage;
  /** The draft was saved. */
  onSave?: (savedAt: Date) => void;
  /** The draft was put back into the form. */
  onRestore?: (savedAt: Date) => void;
  /** The draft could not be saved or read, for example because the storage is full. */
  onError?: (error: unknown) => void;
}

export interface Draft {
  /** When the draft in the storage was saved, or null if there is none. */
  readonly savedAt: Date | null;
  /** Puts the draft back into the form. Returns false if there is none. */
  restore(): boolean;
  /** Saves now, without waiting. */
  save(): void;
  /** Deletes the draft. The current content of the form counts as unchanged from now on. */
  clear(): void;
  /** Saves a last time and stops watching the form. The draft stays. */
  stop(): void;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Value = string | boolean | string[];
type Values = Record<string, Value>;

const PREFIX = 'autosaver:';
const DAY = 86_400_000;
const NEVER = /^(?:password|hidden|file|submit|button|reset|image)$/;
const SECRET = /(?:^|\s)(?:cc-\S+|one-time-code|current-password|new-password)(?:\s|$)/i;

/** Saves what the user types into a form, and puts it back after a crash, a reload or a closed tab. */
export function autosave(target: Element | string, options: Options = {}): Draft {
  const { delay = 500, days = 30, ignore, warn = false, onSave, onRestore, onError } = options;
  const root = typeof target === 'string' ? document.querySelector(target)! : target;
  if (!root) throw new Error(`autosaver.js: no element found for "${String(target)}"`);
  const page = root.ownerDocument;
  const view = page.defaultView ?? window;
  const key = PREFIX + (options.key ?? defaultKey(root, view.location));

  /** Fields that were a password field once stay secret when a button shows the password. */
  const secrets = new WeakSet<Element>();
  /** What was in the form before the user changed it. */
  let original: Values = {};
  /** Parts of the draft that are not in the form yet. */
  let waiting: Values = {};
  /** Parts of the draft that were put back. */
  const restored = new Set<string>();
  let savedAt: Date | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  let observer: MutationObserver | undefined;

  function attempt<T>(action: (storage: DraftStorage) => T): T | undefined {
    try {
      // Reading localStorage itself can fail, when the user blocks cookies.
      return action(options.storage ?? view.localStorage);
    } catch (error) {
      onError?.(error);
      return undefined;
    }
  }

  /** All fields that can be saved, by name. Radio buttons with the same name are one field. */
  function fields(): Map<string, Control[]> {
    const found = new Map<string, Control[]>();
    const controls =
      'elements' in root ? (root as HTMLFormElement).elements : root.querySelectorAll('input, select, textarea');
    for (const element of [...(root.matches('input, select, textarea') ? [root] : []), ...controls]) {
      if (!/^(?:input|select|textarea)$/.test(element.localName)) continue;
      const control = element as Control;
      if (control.type === 'password') secrets.add(control);
      const name = control.getAttribute('name') || control.id;
      if (!name || NEVER.test(control.type) || secrets.has(control)) continue;
      if (SECRET.test(control.getAttribute('autocomplete') ?? '') || (ignore && control.matches(ignore))) continue;
      const base = control.type === 'checkbox' ? `${name}=${control.value}` : name;
      if (control.type === 'radio') {
        const id = `${base} (radio)`;
        found.set(id, [...(found.get(id) ?? []), control]);
        continue;
      }
      let id = base;
      for (let count = 2; found.has(id); count++) id = `${base} (${count})`;
      found.set(id, [control]);
    }
    return found;
  }

  function current(): Values {
    const values: Values = {};
    for (const [id, controls] of fields()) values[id] = read(controls);
    return values;
  }

  /** What has to be in the draft. */
  function changes(): Values {
    const changed = { ...waiting };
    for (const [id, value] of Object.entries(current())) {
      const before = original[id] ?? (typeof value === 'string' ? '' : Array.isArray(value) ? [] : false);
      if (String(value) !== String(before)) changed[id] = value;
      else if (restored.has(id)) changed[id] = value;
    }
    return changed;
  }

  function save(): void {
    clearTimeout(timer);
    timer = undefined;
    const values = changes();
    if (!Object.keys(values).length) {
      if (savedAt) remove();
      return;
    }
    const time = new Date();
    attempt((storage) => {
      storage.setItem(key, JSON.stringify({ time: time.getTime(), values }));
      savedAt = time;
    });
    if (savedAt === time) onSave?.(time);
  }

  function remove(): void {
    savedAt = null;
    attempt((storage) => storage.removeItem(key));
  }

  function load(): void {
    const text = attempt((storage) => storage.getItem(key));
    if (!text) return;
    try {
      const { time, values } = JSON.parse(text) as { time: number; values: Values };
      if (Date.now() - time > days * DAY || !values || typeof values !== 'object') return remove();
      savedAt = new Date(time);
      waiting = values;
    } catch {
      remove();
    }
  }

  /** Fills in the fields that are there. The rest waits for fields that a script adds later. */
  function fill(): void {
    busy = true;
    try {
      for (const [id, controls] of fields()) {
        if (!Object.hasOwn(waiting, id)) continue;
        const value = waiting[id]!;
        Reflect.deleteProperty(waiting, id);
        original[id] ??= read(controls);
        restored.add(id);
        write(controls, value);
      }
    } finally {
      busy = false;
    }
    if (Object.keys(waiting).length) {
      if (observer) return;
      observer = new view.MutationObserver(fill);
      observer.observe(root, { childList: true, subtree: true });
    } else {
      observer?.disconnect();
      observer = undefined;
    }
  }

  function restore(): boolean {
    if (!savedAt || !Object.keys(waiting).length) return false;
    const time = savedAt;
    fill();
    onRestore?.(time);
    return true;
  }

  function clear(): void {
    clearTimeout(timer);
    timer = undefined;
    observer?.disconnect();
    observer = undefined;
    waiting = {};
    restored.clear();
    original = current();
    remove();
  }

  function onInput(event: Event): void {
    if (busy) return;
    for (const [id, controls] of fields()) {
      if (!controls.includes(event.target as Control)) continue;
      // What the user types now is newer than the draft.
      Reflect.deleteProperty(waiting, id);
      clearTimeout(timer);
      timer = setTimeout(save, delay);
      return;
    }
  }

  function onSubmit(event: Event): void {
    // A script that stops the event sends the form itself, and calls clear() when that has worked.
    if (event.target === root && !event.defaultPrevented) clear();
  }

  function onReset(event: Event): void {
    // The fields change right after this event.
    if (event.target === root) setTimeout(() => !event.defaultPrevented && clear());
  }

  function flush(): void {
    if (timer !== undefined) save();
  }

  function onHide(): void {
    if (page.visibilityState === 'hidden') flush();
  }

  function onUnload(event: Event): void {
    // A draft that the user has not asked for is no reason to stay.
    if (Object.keys(changes()).some((id) => !Object.hasOwn(waiting, id))) event.preventDefault();
  }

  // Fields can belong to a form without being inside it, so the events are caught further up.
  const top = root.getRootNode();
  const listeners: [EventTarget, string, (event: Event) => void][] = [
    [top, 'input', onInput],
    [top, 'change', onInput],
    [top, 'submit', onSubmit],
    [top, 'reset', onReset],
    [page, 'visibilitychange', onHide],
    [view, 'pagehide', flush],
  ];
  if (warn) listeners.push([view, 'beforeunload', onUnload]);
  for (const [on, type, listener] of listeners) on.addEventListener(type, listener);

  const draft: Draft = {
    get savedAt() {
      return savedAt;
    },
    restore,
    save,
    clear,
    stop() {
      flush();
      observer?.disconnect();
      for (const [on, type, listener] of listeners) on.removeEventListener(type, listener);
    },
  };

  original = current();
  load();
  if (options.restore !== false) restore();
  return draft;
}

function defaultKey(root: Element, { pathname, search }: Location): string {
  const same = [...root.ownerDocument.querySelectorAll(root.localName)];
  const name = root.getAttribute('id') || root.getAttribute('name') || `${root.localName}${same.indexOf(root)}`;
  return `${pathname}${search}#${name}`;
}

function read(controls: Control[]): Value {
  const control = controls[0]!;
  if (control.type === 'radio') return controls.find((radio) => (radio as HTMLInputElement).checked)?.value ?? '';
  if (control.type === 'checkbox') return (control as HTMLInputElement).checked;
  if (control.type === 'select-multiple')
    return [...(control as HTMLSelectElement).options].filter(({ selected }) => selected).map(({ value }) => value);
  return control.value;
}

/** Changes a field the way a user would, so that React, Vue and others notice it. */
function write(controls: Control[], value: Value): void {
  const control = controls[0]!;
  if (String(read(controls)) === String(value)) return;
  if (control.type === 'radio' || control.type === 'checkbox') {
    const box = controls.find((radio) => radio.type === 'checkbox' || radio.value === value);
    // A click on a disabled field does nothing.
    box?.click();
    return;
  }
  if (control.disabled || ('readOnly' in control && control.readOnly)) return;
  if (control.localName === 'select') {
    const { options } = control as HTMLSelectElement;
    const wanted = Array.isArray(value) ? value : [String(value)];
    // The page may no longer have this option.
    if (!Array.isArray(value) && ![...options].some((option) => option.value === value)) return;
    for (const option of options) {
      const selected = wanted.includes(option.value);
      if (option.selected !== selected) option.selected = selected;
    }
  } else {
    // React puts its own setter on the element, and only notices changes that go around it.
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value')?.set;
    if (setter) setter.call(control, value);
    else control.value = String(value);
  }
  for (const type of ['input', 'change']) {
    control.dispatchEvent(new (control.ownerDocument.defaultView ?? window).Event(type, { bubbles: true }));
  }
}
