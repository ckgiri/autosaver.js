// Tests real typing, reloads, React and Vue in Chromium, Firefox and WebKit, with a strict Content Security Policy.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium, firefox, webkit } from 'playwright-core';

const page = (body, scripts) => `<!doctype html><html lang="en"><title>Test</title>${body}
${scripts.map((name) => `<script type="module" src="/${name}.js"></script>`).join('')}`;
const PAGES = {
  '/plain': page(
    `<form id="form" action="/sent"><input name="title"><textarea name="text"></textarea><input type="password" name="secret">
    <label><input type="checkbox" name="ok">ok</label><input type="date" name="day"><input type="range" name="range" value="10">
    <select name="color"><option>red<option>blue</select><button>Send</button></form>`,
    ['plain'],
  ),
  '/react': page('<div id="app"></div>', ['react']),
  '/vue': page('<div id="app"></div>', ['vue']),
  '/sent': page('<p>Sent</p>', []),
};
const FILES = {
  '/index.js': '../dist/index.js',
  '/react.umd.js': '../node_modules/react/umd/react.production.min.js',
  '/react-dom.umd.js': '../node_modules/react-dom/umd/react-dom.production.min.js',
  '/vue.esm.js': '../node_modules/vue/dist/vue.esm-browser.prod.js',
};
const SCRIPTS = {
  '/plain.js': `import { autosave } from './index.js'; window.draft = autosave('#form');`,
  '/react.js': `import './react.umd.js'; import './react-dom.umd.js'; import { autosave } from './index.js';
    const { createElement: h, useState, useEffect, useRef } = React;
    function App() {
      const [text, setText] = useState(''); const [ok, setOk] = useState(false); const [size, setSize] = useState('s');
      const form = useRef(null);
      useEffect(() => { const draft = autosave(form.current); window.draft = draft; return () => draft.stop(); }, []);
      return h('form', { id: 'form', ref: form },
        h('input', { name: 'text', value: text, onChange: (e) => setText(e.target.value) }),
        h('input', { type: 'checkbox', name: 'ok', checked: ok, onChange: (e) => setOk(e.target.checked) }),
        h('select', { name: 'size', value: size, onChange: (e) => setSize(e.target.value) }, h('option', null, 's'), h('option', null, 'l')),
        ok && h('input', { name: 'more', defaultValue: '' }),
        h('p', { id: 'state' }, JSON.stringify([text, ok, size])));
    }
    ReactDOM.createRoot(document.querySelector('#app')).render(h(App));`,
  '/vue.js': `import { createApp, h, ref, onMounted, withDirectives, vModelText, vModelCheckbox, vModelSelect } from './vue.esm.js';
    import { autosave } from './index.js';
    createApp({ setup() {
      const text = ref(''), ok = ref(false), size = ref('s'), form = ref(null);
      onMounted(() => { window.draft = autosave(form.value); });
      const model = (type, props, value, directive, children) => withDirectives(
        h(type, { ...props, 'onUpdate:modelValue': (next) => (value.value = next) }, children), [[directive, value.value]]);
      return () => h('form', { id: 'form', ref: form }, [
        model('input', { name: 'text' }, text, vModelText), model('input', { type: 'checkbox', name: 'ok' }, ok, vModelCheckbox),
        model('select', { name: 'size' }, size, vModelSelect, [h('option', 's'), h('option', 'l')]),
        ok.value ? h('input', { name: 'more' }) : null,
        h('p', { id: 'state' }, JSON.stringify([text.value, ok.value, size.value]))]);
    } }).mount('#app');`,
};

const server = createServer(async (request, response) => {
  const url = request.url.split('?')[0];
  response.setHeader('Content-Security-Policy', "default-src 'self'");
  const send = (type, body) => response.setHeader('Content-Type', type).end(body);
  if (PAGES[url]) send('text/html', PAGES[url]);
  else if (SCRIPTS[url]) send('text/javascript', SCRIPTS[url]);
  else if (FILES[url]) send('text/javascript', await readFile(new URL(FILES[url], import.meta.url)));
  else response.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `http://127.0.0.1:${server.address().port}`;

async function check(type) {
  const browser = await type.launch();
  try {
    const context = await browser.newContext();
    const problems = [];
    const open = async (path) => {
      const tab = await context.newPage();
      tab.on('pageerror', (error) => problems.push(String(error)));
      await tab.goto(address + path);
      await tab.waitForFunction(() => window.draft);
      return tab;
    };
    const values = (tab) =>
      tab.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('#form [name]')].map((field) => [
            field.name,
            field.type === 'checkbox' ? field.checked : field.value,
          ]),
        ),
      );

    // Typing, and a reload right away, before the pause is over.
    let tab = await open('/plain');
    await tab.locator('[name=title]').pressSequentially('Héllo');
    await tab.locator('[name=text]').fill('one\ntwo');
    await tab.locator('[name=secret]').fill('hunter2');
    await tab.locator('[name=ok]').check();
    await tab.locator('[name=day]').fill('2027-01-31');
    await tab.locator('[name=range]').fill('70');
    await tab.locator('[name=color]').selectOption('blue');
    await tab.reload();
    await tab.waitForFunction(() => window.draft);
    const all = { title: 'Héllo', text: 'one\ntwo', ok: true, day: '2027-01-31', range: '70', color: 'blue' };
    assert.deepEqual({ ...(await values(tab)), secret: '' }, { ...all, secret: '' });
    assert.ok(!(await tab.evaluate(() => JSON.stringify({ ...localStorage }))).includes('hunter2'));

    // One more change after the reload keeps the rest, also in a new tab.
    await tab.locator('[name=title]').fill('Changed');
    await tab.waitForTimeout(650);
    await tab.close();
    tab = await open('/plain');
    assert.deepEqual(await values(tab), { ...all, title: 'Changed', secret: '' });

    // Sending the form deletes the draft.
    await tab.getByRole('button').click();
    await tab.waitForURL('**/sent?**');
    assert.equal(await tab.evaluate(() => localStorage.length), 0);
    await tab.close();

    // The state of React and Vue follows, and a field that appears because of it is filled in too.
    for (const path of ['/react', '/vue']) {
      tab = await open(path);
      await tab.locator('[name=text]').pressSequentially('abc');
      await tab.locator('[name=ok]').check();
      await tab.locator('[name=size]').selectOption('l');
      await tab.locator('[name=more]').pressSequentially('more');
      await tab.waitForTimeout(650);
      await tab.close();
      tab = await open(path);
      await tab.waitForFunction(() => document.querySelector('[name=more]')?.value === 'more', null, { timeout: 5000 });
      assert.equal(await tab.locator('#state').textContent(), '["abc",true,"l"]', path);
      assert.deepEqual(await values(tab), { text: 'abc', ok: true, size: 'l', more: 'more' }, path);
      await tab.close();
    }
    assert.deepEqual(problems, []);
    console.log(`${type.name()} ${browser.version()}: ok`);
  } finally {
    await browser.close();
  }
}

const results = await Promise.allSettled([chromium, firefox, webkit].map(check));
server.close();
for (const { reason } of results) if (reason) console.error(String(reason.stack ?? reason).slice(0, 1500));
process.exitCode = results.some(({ status }) => status === 'rejected') ? 1 : 0;
