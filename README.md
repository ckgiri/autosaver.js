<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ckgiri/autosaver.js/main/assets/logo-dark.svg">
  <img src="https://raw.githubusercontent.com/ckgiri/autosaver.js/main/assets/logo.svg" alt="autosaver.js logo" width="96" height="96">
</picture>

# autosaver.js

### Nobody has to type a form twice

Saves what users type, and restores it after a crash, a reload or a closed tab.<br>
Any framework, never saves passwords, zero dependencies, 3.3 kB.

[![npm version](https://img.shields.io/npm/v/autosaver.js?color=cb3837&logo=npm)](https://www.npmjs.com/package/autosaver.js)
[![CI](https://github.com/ckgiri/autosaver.js/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/autosaver.js/actions/workflows/ci.yml)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**[Try the demo](https://ckgiri.github.io/autosaver.js/)** · [Quick start](#-quick-start) · [Sending](#-when-the-form-is-sent) · [Ask first](#-ask-before-restoring) · [Options](#-options) · [Frameworks](#-frameworks) · [FAQ](#-faq)

</div>

---

## 🚀 Quick start

```sh
npm install autosaver.js
```

```js
import { autosave } from 'autosaver.js';

autosave('#form');
```

That is all for a plain HTML form. Every field needs a `name` or an `id`.

Without a bundler:

```html
<script type="module">
  import { autosave } from 'https://cdn.jsdelivr.net/npm/autosaver.js@1/dist/index.js';

  autosave('#form');
</script>
```

## 📨 When the form is sent

A normal HTML form deletes its draft when it is sent. If you send it with `fetch`, delete the draft when that has worked:

```js
const draft = autosave('#form');

form.onsubmit = async (event) => {
  event.preventDefault();
  const response = await fetch('/posts', { method: 'POST', body: new FormData(form) });
  if (response.ok) draft.clear();
};
```

If the request fails, the draft is still there.

## 💬 Ask before restoring

```js
const draft = autosave('#form', { restore: false });

if (draft.savedAt) {
  banner.hidden = false;
  banner.querySelector('p').textContent = `Draft from ${draft.savedAt.toLocaleString()}`;
  yes.onclick = () => draft.restore();
  no.onclick = () => draft.clear();
}
```

If the user starts typing without an answer, the newer text wins, and the rest of the draft is kept.

## 🔎 Details it takes care of

- **Secrets:** passwords, card numbers, one-time codes, hidden fields and files are never saved. A password field stays secret when a button shows the password.
- **Only changes:** the draft holds only the fields the user has changed. New default values from your server still show up in the others.
- **Closing the tab:** the last letters are saved too, without waiting for the pause.
- **React, Vue and others:** restored fields send the same events as typing, so your state follows.
- **Fields that appear later:** they are filled in when your script adds them.
- **Different records:** `/edit?id=1` and `/edit?id=2` have separate drafts.
- **Old drafts:** they are deleted after 30 days.
- **Full or blocked storage:** the form keeps working.

## ⚙️ Options

`autosave(form, options)`, with an element or a CSS selector. It can also be a `<div>` with fields in it, or one field.

| Option      | Default                    | Meaning                                                                               |
| ----------- | -------------------------- | ------------------------------------------------------------------------------------- |
| `key`       | page address and form `id` | Name of the draft                                                                     |
| `restore`   | `true`                     | Put the draft back at once                                                            |
| `delay`     | `500`                      | Milliseconds without typing before the draft is saved                                 |
| `days`      | `30`                       | Older drafts are deleted when the form is opened again                                |
| `ignore`    |                            | A CSS selector for fields that are not saved                                          |
| `warn`      | `false`                    | Let the browser ask before the page is closed with changes                            |
| `storage`   | `localStorage`             | For example `sessionStorage`, or an object with `getItem`, `setItem` and `removeItem` |
| `onSave`    |                            | Called with the time, for a message such as "Saved at 10:32"                          |
| `onRestore` |                            | Called with the time when the draft was saved                                         |
| `onError`   |                            | Called when the draft could not be saved or read                                      |

It returns:

| Name        | Meaning                                                        |
| ----------- | -------------------------------------------------------------- |
| `savedAt`   | A `Date`, or `null` if there is no draft                       |
| `restore()` | Puts the draft back                                            |
| `save()`    | Saves now. Useful after a script has changed a field           |
| `clear()`   | Deletes the draft. If you also empty the form, do that first   |
| `stop()`    | Saves a last time and stops watching the form. The draft stays |

## 🧩 Frameworks

### React

```jsx
useEffect(() => {
  const draft = autosave(formRef.current, { key: `post-${id}` });
  return () => draft.stop();
}, [id]);
```

### Vue

```js
let draft;
onMounted(() => (draft = autosave(form.value)));
onBeforeUnmount(() => draft.stop());
```

### Svelte

```svelte
<form {@attach (form) => {
  const draft = autosave(form);
  return () => draft.stop();
}}>
```

## ❓ FAQ

<details>
<summary><b>Where is the draft stored?</b></summary>

In the browser of the user, and nowhere else. Other scripts on your page can read it, and so can the next person on a shared computer. Use `ignore` for sensitive fields, and `storage: sessionStorage` to forget the draft when the tab is closed.

</details>

<details>
<summary><b>Do I have to tell my users?</b></summary>

A draft that the user can see and delete is good style. Privacy rules differ by country, so mention the storage in your privacy notice if you are not sure.

</details>

<details>
<summary><b>What if my server rejects a normal form?</b></summary>

The draft is already deleted then, because the page cannot see the answer. Send the values back with the error page, as most server frameworks do, or send the form with `fetch`.

</details>

<details>
<summary><b>Does it work with rich text editors?</b></summary>

Not by itself. Copy the content of the editor into a `<textarea>` with a `name`, and call `draft.save()`. Many editors do the first part for you.

</details>

<details>
<summary><b>What happens with two tabs?</b></summary>

Both tabs use the same draft, and the last change wins.

</details>

<details>
<summary><b>Which browsers does it support?</b></summary>

Chrome and Edge 93, Firefox 92, Safari 15.4 and newer. The tests run in current versions of Chromium, Firefox and WebKit, also with React and Vue.

</details>

## 🤝 Contributing

A field that is not restored is the most useful report. See [CONTRIBUTING.md](CONTRIBUTING.md).

## 💖 Sponsors

autosaver.js is free and MIT-licensed. If it helps you, please consider [sponsoring](https://github.com/sponsors/ckgiri).

## 📄 License

[MIT](LICENSE)
