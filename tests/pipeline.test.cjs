const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');
const { normalize, normalizeList, mergeById, readArray } = require('../scripts/content');
const { integrate } = require('../scripts/integrate');
const { renderPrintable } = require('../scripts/printable-pdf');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-pipeline-'));
  for (const file of ['js/experiments-data.js', 'weekend/index.html', 'printables/index.html', 'data/new-experiments.json', 'data/new-weekend-lists.json', 'data/new-printables.json']) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(dir, file));
  }
  return dir;
}
function write(dir, file, value) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), JSON.stringify(value, null, 2) + '\n');
}
function snapshot(dir) {
  const files = {};
  function visit(folder) {
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, item.name);
      if (item.isDirectory()) visit(full); else files[path.relative(dir, full)] = fs.readFileSync(full).toString('base64');
    }
  }
  visit(dir);
  return files;
}

test('legacy IDs are deterministic and normalization preserves both printable shapes', () => {
  for (const [kind, file] of [['weekend', 'data/new-weekend-lists.json'], ['printable', 'data/new-printables.json']]) {
    const records = JSON.parse(read(file)).map(({ id, ...item }) => item);
    const first = normalizeList(kind, records);
    const second = normalizeList(kind, records.slice().reverse()).reverse();
    assert.deepEqual(first.map(x => x.id), second.map(x => x.id));
    assert.equal(new Set(first.map(x => x.id)).size, records.length);
    for (let i = 0; i < records.length; i++) {
      for (const [key, value] of Object.entries(records[i])) assert.deepEqual(first[i][key], value);
      if (kind === 'printable') assert.ok(first[i].content.items.length);
    }
  }
});

test('integration dry-run does not write; all 43 records and PDFs integrate once', async () => {
  const dir = sandbox();
  const before = snapshot(dir);
  const dry = await integrate(dir, { dryRun: true });
  assert.equal(dry.added, 43);
  assert.deepEqual(snapshot(dir), before);
  const result = await integrate(dir);
  assert.equal(result.added, 43);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'data/weekend-lists.json'))).length, 22);
  const printables = JSON.parse(fs.readFileSync(path.join(dir, 'data/printables.json')));
  assert.equal(printables.length, 21);
  for (const item of printables) {
    const pdf = fs.readFileSync(path.join(dir, 'printables', item.pdf));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.toString().includes('%%EOF'));
  }
  assert.equal(fs.readFileSync(path.join(dir, 'js/experiments-data.js')).toString('base64'), before['js/experiments-data.js']);
  const after = snapshot(dir);
  assert.deepEqual(await integrate(dir), { added: 0, changed: [], dryRun: false });
  assert.deepEqual(snapshot(dir), after);
});

test('malformed JSON and malformed records fail before any file is changed', async () => {
  for (const damage of ['json', 'shape', 'array']) {
    const dir = sandbox();
    if (damage === 'json') fs.writeFileSync(path.join(dir, 'data/new-printables.json'), '{');
    if (damage === 'array') write(dir, 'data/new-printables.json', {});
    if (damage === 'shape') write(dir, 'data/new-printables.json', [{ title: 'Broken', dateAdded: '2026-12-12' }]);
    const before = snapshot(dir);
    await assert.rejects(integrate(dir));
    assert.deepEqual(snapshot(dir), before);
  }
});

test('duplicates within a batch collapse; conflicting IDs and unsafe paths fail', () => {
  const item = normalize('weekend', JSON.parse(read('data/new-weekend-lists.json'))[0]);
  assert.equal(mergeById([], [item, { ...item }]).added.length, 1);
  assert.throws(() => mergeById([item], [{ ...item, title: 'Different' }]), /Conflicting/);
  assert.throws(() => normalize('weekend', { ...item, id: '../../bad' }), /invalid ID/);
});

test('new experiments append without rewriting existing records or interpreting dollar substitutions', async () => {
  const dir = sandbox();
  const old = fs.readFileSync(path.join(dir, 'js/experiments-data.js'), 'utf8');
  const item = { ...JSON.parse(read('data/new-experiments.json'))[0], id: 'regression-append', name: 'Literal $& and $1 remain text' };
  write(dir, 'data/new-experiments.json', [item]);
  await integrate(dir);
  const output = fs.readFileSync(path.join(dir, 'js/experiments-data.js'), 'utf8');
  const initial = readArray(old, 'EXPERIMENTS');
  const result = readArray(output, 'EXPERIMENTS');
  assert.deepEqual(result.slice(0, initial.length), initial);
  assert.equal(result.at(-1).name, item.name);
  execFileSync(process.execPath, ['--check', path.join(dir, 'js/experiments-data.js')]);
});

test('PDF output is deterministic and unsupported characters fail visibly', async () => {
  const item = normalize('printable', JSON.parse(read('data/new-printables.json'))[0]);
  assert.deepEqual(await renderPrintable(item), await renderPrintable(item));
  await assert.rejects(renderPrintable({ ...item, title: 'Unsupported 🐛' }), /unsupported/);
});

test('browser content loading rejects failed requests, malformed data and unsafe PDF links', async () => {
  const context = { window: {}, fetch: async () => ({ ok: false }) };
  vm.runInNewContext(read('js/content.js'), context);
  const api = context.window.RC_CONTENT;
  await assert.rejects(api.load('/fixture', 'weekend'));
  context.fetch = async () => ({ ok: true, json: async () => ({}) });
  await assert.rejects(api.load('/fixture', 'weekend'));
  context.fetch = async () => ({ ok: true, json: async () => [{ id: 'safe', title: '<img>', content: { items: [] }, pdf: 'https://example.com' }] });
  await assert.rejects(api.load('/fixture', 'printable'));
  assert.equal(api.escape('<img src=x onerror="bad">'), '&lt;img src=x onerror=&quot;bad&quot;&gt;');
  assert.equal(api.unique([{ id: 1 }, { id: '1' }, { id: 2 }]).length, 2);
});

test('counts match original plus integrated content and existing PDF files', () => {
  const context = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.runInNewContext(read('js/counts.js'), context);
  const counts = context.window.RC_COUNTS;
  assert.equal(counts.weekendLists, readArray(read('weekend/index.html'), 'LISTS').length + JSON.parse(read('data/weekend-lists.json')).length);
  assert.equal(counts.printables, 6 + JSON.parse(read('data/printables.json')).length);
});

test('generator assigns IDs before staging and rejects malformed generated content without an API call', async () => {
  let response = JSON.parse(read('data/new-weekend-lists.json'))[0];
  delete response.id;
  const files = new Map();
  class Client { constructor() { this.messages = { create: async () => ({ content: [{ text: JSON.stringify(response) }] }) }; } }
  const fakeFS = {
    existsSync: file => files.has(file) || file === 'data',
    readFileSync: file => files.get(file),
    writeFileSync: (file, value) => files.set(file, value),
    appendFileSync() {}, mkdirSync() {}
  };
  const context = vm.createContext({ console: { log() {} }, process: { env: {} }, require(name) {
    if (name === '@anthropic-ai/sdk') return Client;
    if (name === 'fs') return fakeFS;
    if (name === './content') return require('../scripts/content');
    if (name === 'path') return path;
    throw new Error('Unexpected dependency ' + name);
  } });
  vm.runInContext(read('scripts/generate.js').replace(/\nmain\(\);\s*$/, ''), context);
  const item = await context.generateWeekendList();
  assert.match(item.id, /^weekend-\d{4}-\d{2}-\d{2}-[a-f0-9]{16}$/);
  assert.equal(JSON.parse(files.get('data/new-weekend-lists.json'))[0].id, item.id);
  const previous = files.get('data/new-weekend-lists.json');
  response = { title: 'Malformed output' };
  await assert.rejects(context.generateWeekendList(), /validation failed/);
  assert.equal(files.get('data/new-weekend-lists.json'), previous);
});

test('nightly staging includes generated outputs and excludes dependency and unrelated source changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-staging-'));
  const generated = ['data/example.json', 'js/experiments-data.js', 'js/counts.js', 'printables/generated/example.pdf'];
  const excluded = ['node_modules/.package-lock.json', 'index.html'];
  for (const file of [...generated, ...excluded]) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), 'before');
  }
  const git = args => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  git(['init', '-b', 'development']);
  git(['add', '.']);
  git(['-c', 'user.name=Pipeline Test', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'fixture']);
  for (const file of [...generated, ...excluded]) fs.writeFileSync(path.join(dir, file), 'after');
  const stage = read('.github/workflows/nightly.yml').split('\n').find(line => line.trim().startsWith('git add '));
  assert.ok(stage);
  git(stage.trim().split(/\s+/).slice(1));
  const staged = git(['diff', '--cached', '--name-only']).trim().split('\n').sort();
  assert.deepEqual(staged, generated.slice().sort());
});

test('future outside guides get stable IDs and reach the page data file', async () => {
  const dir = sandbox();
  const item = { title: 'Observation fixture', dateAdded: '2026-12-12', season: 'winter', label: 'Winter outdoors', ageRange: 'All ages', timeNeeded: '10 minutes', location: 'Backyard', intro: 'Observe the weather.', items: [{ t: 'Look up', s: 'Record the cloud shapes.' }] };
  write(dir, 'data/new-outside-guides.json', [item]);
  const result = await integrate(dir);
  assert.equal(result.added, 44);
  const output = JSON.parse(fs.readFileSync(path.join(dir, 'data/outside-guides.json')));
  assert.match(output[0].id, /^outside-2026-12-12-/);
  assert.deepEqual(output[0].items, item.items);
});
