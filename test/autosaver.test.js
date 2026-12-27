import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { Window } from 'happy-dom';
import { autosave } from '../dist/index.js';

const FORM = `<form id="form"><input name="title"><textarea name="text"></textarea>
<input type="checkbox" name="tag" value="a"><input type="checkbox" name="tag" value="b">
<input type="radio" name="size" value="s" checked><input type="radio" name="size" value="l">
<select name="color"><option value="red">r</option><option value="blue">b</option></select>
<select name="many" multiple><option value="1">1</option><option value="2">2</option><option value="3">3</option></select>
<input name="twice"><input name="twice"><input id="byid"></form><input name="outside" form="form">`;
const KEY = 'autosaver:/post?id=1#form';

let page;
let store;
let drafts;

/** Opens the page again. The storage stays. */
function open(html = FORM) {
  page = new Window({ url: 'https://example.com/post?id=1' });
  globalThis.document = page.document;
  page.document.body.innerHTML = html;
}

const storage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: (key) => store.delete(key),
};
const $ = (selector) => page.document.querySelector(selector);
const field = (name) => $(`[name="${name}"]`);
const saved = () => (store.has(KEY) ? JSON.parse(store.get(KEY)).values : undefined);

function start(options) {
  const draft = autosave('#form', { storage, ...options });
  drafts.push(draft);
  return draft;
}

function type(element, value) {
  element.value = value;
  element.dispatchEvent(new page.Event('input', { bubbles: true }));
}

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  store = new Map();
  drafts = [];
  open();
});

afterEach(() => {
  mock.timers.reset();
  delete globalThis.document;
});

test('saves after a pause in typing', () => {
  const times = [];
  const draft = start({ onSave: (time) => times.push(time.getTime()) });
  type(field('title'), 'H');
  mock.timers.tick(400);
  type(field('title'), 'Hello');
  mock.timers.tick(499);
  assert.equal(saved(), undefined);
  mock.timers.tick(1);
  assert.deepEqual(saved(), { title: 'Hello' });
  assert.deepEqual(times, [1_000_900]);
  assert.equal(draft.savedAt.getTime(), 1_000_900);
});

test('restores every kind of field, and tells the page', () => {
  start();
  type(field('title'), 'T');
  type(field('text'), 'a\nb');
  $('[value="b"]').click();
  $('[value="l"]').click();
  type(field('color'), 'blue');
  $('[value="1"]').selected = true;
  $('[value="3"]').selected = true;
  type(page.document.querySelectorAll('[name="twice"]')[1], 'second');
  type($('#byid'), 'x');
  type(field('outside'), 'o');
  mock.timers.tick(500);

  open();
  const events = [];
  page.document.addEventListener('input', ({ target }) => events.push(target.name || target.id));
  let when;
  const draft = start({ onRestore: (time) => (when = time) });
  assert.equal(field('title').value, 'T');
  assert.equal(field('text').value, 'a\nb');
  assert.deepEqual(
    [...page.document.querySelectorAll('[name="tag"]')].map((box) => box.checked),
    [false, true],
  );
  assert.equal($('[value="l"]').checked, true);
  assert.equal(field('color').value, 'blue');
  assert.deepEqual(
    [...field('many').options].map((option) => option.selected),
    [true, false, true],
  );
  assert.deepEqual(
    [...page.document.querySelectorAll('[name="twice"]')].map((input) => input.value),
    ['', 'second'],
  );
  assert.equal($('#byid').value, 'x');
  assert.equal(field('outside').value, 'o');
  assert.ok(events.includes('title') && events.includes('color'));
  assert.deepEqual(when, draft.savedAt);
  assert.equal(draft.restore(), false);
});

test('never saves secrets', () => {
  open(`<form id="form"><input type="password" name="p" id="p"><input type="hidden" name="token"><input name="card" autocomplete="billing cc-number">
    <input name="code" autocomplete="one-time-code"><input name="no" class="skip"><input type="file" name="file"><input name="yes"></form>`);
  start({ ignore: '.skip' });
  field('p').type = 'text';
  for (const name of ['p', 'token', 'card', 'code', 'no', 'yes']) type(field(name), 'secret');
  mock.timers.tick(500);
  assert.deepEqual(saved(), { yes: 'secret' });
});

test('keeps the rest of a restored draft when one field changes', () => {
  start();
  type(field('title'), 'T');
  type(field('text'), 'x');
  mock.timers.tick(500);
  open();
  // Firefox fills in the old values itself when a page is reloaded.
  field('title').value = 'T';
  start();
  type(field('text'), 'y');
  mock.timers.tick(500);
  assert.deepEqual(saved(), { title: 'T', text: 'y' });
});

test('deletes the draft when everything is as before', () => {
  start();
  type(field('title'), 'T');
  mock.timers.tick(500);
  type(field('title'), '');
  mock.timers.tick(500);
  assert.equal(saved(), undefined);
});

test('asks first with restore: false', () => {
  start();
  type(field('title'), 'old');
  type(field('text'), 'old');
  mock.timers.tick(500);
  open();
  const draft = start({ restore: false });
  assert.equal(field('title').value, '');
  assert.ok(draft.savedAt);
  type(field('title'), 'new');
  mock.timers.tick(500);
  assert.deepEqual(saved(), { text: 'old', title: 'new' });
  assert.equal(draft.restore(), true);
  assert.equal(field('title').value, 'new');
  assert.equal(field('text').value, 'old');
  draft.clear();
  assert.equal(draft.savedAt, null);
  assert.equal(saved(), undefined);
});

test('fills in fields that are added later', async () => {
  start();
  type(field('title'), 'T');
  type(field('text'), 'later');
  mock.timers.tick(500);
  open('<form id="form"><input name="title"></form>');
  const draft = start();
  type(field('title'), 'T2');
  mock.timers.tick(500);
  assert.deepEqual(saved(), { text: 'later', title: 'T2' });
  mock.timers.reset();
  $('#form').append(Object.assign(page.document.createElement('textarea'), { name: 'text' }));
  await page.happyDOM.waitUntilComplete();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(field('text').value, 'later');
  draft.stop();
});

test('submit and reset delete the draft, unless a script stops them', () => {
  start();
  const send = (name, stopped) => {
    const event = new page.Event(name, { bubbles: true, cancelable: true });
    const stop = (submit) => submit.preventDefault();
    if (stopped) $('#form').addEventListener(name, stop, { once: true });
    $('#form').dispatchEvent(event);
    mock.timers.tick(0);
  };
  type(field('title'), 'T');
  mock.timers.tick(500);
  send('submit', true);
  send('reset', true);
  assert.deepEqual(saved(), { title: 'T' });
  send('submit');
  assert.equal(saved(), undefined);
  type(field('title'), 'T2');
  mock.timers.tick(500);
  send('reset');
  assert.equal(saved(), undefined);
});

test('saves at once when the page goes away', () => {
  start();
  type(field('title'), 'T');
  page.dispatchEvent(new page.Event('pagehide'));
  assert.deepEqual(saved(), { title: 'T' });
  type(field('title'), 'T2');
  Object.defineProperty(page.document, 'visibilityState', { value: 'hidden', configurable: true });
  page.document.dispatchEvent(new page.Event('visibilitychange'));
  assert.deepEqual(saved(), { title: 'T2' });
});

test('warns only when there are changes', () => {
  const draft = start({ warn: true });
  const leave = () => {
    const event = new page.Event('beforeunload', { cancelable: true });
    page.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(leave(), false);
  type(field('title'), 'T');
  assert.equal(leave(), true);
  draft.clear();
  assert.equal(leave(), false);
  type(field('title'), 'T2');
  draft.stop();
  assert.equal(leave(), false);
  assert.deepEqual(saved(), { title: 'T2' });
  open();
  start({ warn: true, restore: false });
  assert.equal(leave(), false);
});

test('forgets old and broken drafts', () => {
  const write = (text) => store.set(KEY, text);
  const day = 86_400_000;
  mock.timers.setTime(100 * day);
  write(JSON.stringify({ time: 69 * day, values: { title: 'old' } }));
  assert.equal(start().savedAt, null);
  assert.equal(store.size, 0);
  write(JSON.stringify({ time: 71 * day, values: { title: 'ok', gone: 'x', color: 'green' } }));
  assert.ok(start().savedAt);
  assert.equal(field('title').value, 'ok');
  assert.equal(field('color').value, 'red');
  for (const text of ['{', '{}', 'null', '{"time":8640000000,"values":3}']) {
    write(text);
    assert.equal(start().savedAt, null, text);
    assert.equal(store.size, 0);
  }
});

test('leaves locked fields alone', () => {
  store.set(KEY, JSON.stringify({ time: 1_000_000, values: { title: 'x', text: 'x' } }));
  field('title').disabled = true;
  field('text').readOnly = true;
  start();
  assert.equal(field('title').value + field('text').value, '');
});

test('reports a full or blocked storage and goes on', () => {
  const errors = [];
  const fail = () => {
    throw new Error('full');
  };
  const draft = start({
    storage: { getItem: fail, setItem: fail, removeItem: fail },
    onError: ({ message }) => errors.push(message),
    onSave: () => assert.fail('not saved'),
  });
  type(field('title'), 'T');
  draft.save();
  assert.deepEqual(errors, ['full', 'full']);
  assert.equal(draft.savedAt, null);
});

test('uses localStorage, a name of your choice, and a clear message', () => {
  const draft = autosave($('#form'), { key: 'post-1' });
  type(field('title'), 'T');
  draft.save();
  assert.ok(page.localStorage.getItem('autosaver:post-1').includes('"title":"T"'));
  assert.throws(() => autosave('#nothing'), /no element found for "#nothing"/);
});

test('works without a form, with one field, and with a field named id', () => {
  open('<div><input name="a"></div><div><input name="b"></div><form name="f"><input name="id"></form>');
  const [, second] = page.document.querySelectorAll('div');
  for (const target of [second, field('a'), $('form')]) autosave(target, { storage });
  type(field('b'), '1');
  type(field('a'), '2');
  type(field('id'), '3');
  mock.timers.tick(500);
  assert.deepEqual([...store.keys()].sort(), [
    'autosaver:/post?id=1#a',
    'autosaver:/post?id=1#div1',
    'autosaver:/post?id=1#f',
  ]);
});
