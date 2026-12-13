#!/usr/bin/env node
// Validate the complete batch before writing. Legacy records get stable IDs;
// repeated runs preserve content and do not duplicate entries or PDFs.
const fs = require('node:fs');
const path = require('node:path');
const { normalizeList, mergeById, readArray } = require('./content');
const { renderPrintable } = require('./printable-pdf');

function readJson(file, fallback = []) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
}
async function integrate(root = path.resolve(__dirname, '..'), { dryRun = false } = {}) {
  const writes = new Map();
  const summaries = [];
  const json = (file, value) => writes.set(path.join(root, file), JSON.stringify(value, null, 2) + '\n');
  const groups = [
    ['experiment', 'new-experiments.json', 'js/experiments-data.js'],
    ['weekend', 'new-weekend-lists.json', 'data/weekend-lists.json'],
    ['printable', 'new-printables.json', 'data/printables.json'],
    ['outside', 'new-outside-guides.json', 'data/outside-guides.json']
  ];
  for (const [kind, source, target] of groups) {
    const incomingFile = path.join(root, 'data', source);
    const raw = readJson(incomingFile);
    const incoming = normalizeList(kind, raw);
    // Backfill IDs only in the staging source. Original text/shape is retained.
    if (fs.existsSync(incomingFile) && raw.some(item => item.id === undefined)) json('data/' + source, raw.map((item, i) => ({ ...item, id: incoming[i].id })));
    const targetFile = path.join(root, target);
    const sourceText = kind === 'experiment' ? fs.readFileSync(targetFile, 'utf8') : null;
    const existing = normalizeList(kind, kind === 'experiment' ? readArray(sourceText, 'EXPERIMENTS') : readJson(targetFile));
    const { merged, added } = mergeById(existing, incoming);
    if (kind === 'experiment' && added.length) {
      // Append just the new records; never regenerate existing experiment text.
      const match = /((?:const|let)\s+EXPERIMENTS\s*=\s*\[[\s\S]*?)(\n\];)/.exec(sourceText);
      if (!match) throw new Error('Cannot append experiments');
      const prefix = match[1].replace(/\s*$/, '');
      const separator = existing.length && !prefix.endsWith(',') ? ',' : '';
      writes.set(targetFile, sourceText.replace(match[0], () => prefix + separator + '\n' + added.map(x => JSON.stringify(x, null, 2)).join(',\n') + match[2]));
    } else if (kind !== 'experiment') {
      json(target, merged);
    }
    if (kind === 'printable') {
      for (const item of merged) writes.set(path.join(root, 'printables', item.pdf), await renderPrintable(item));
    }
    summaries.push(...added.map(item => kind + ': ' + (item.title || item.name) + ' (' + item.id + ')'));
  }
  if (summaries.length) {
    const file = path.join(root, 'data/CHANGELOG.md');
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '# RaisedCurious Changelog\n\n';
    const split = old.indexOf('\n\n') + 2;
    const entry = '## ' + new Date().toISOString().slice(0, 10) + '\n\n' + summaries.map(s => '- ' + s).join('\n') + '\n\n';
    writes.set(file, old.slice(0, split) + entry + old.slice(split));
  }
  const changed = [...writes].filter(([file, value]) => !fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(value)));
  if (!dryRun) {
    for (const [file, value] of changed) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, value);
    }
  }
  return { added: summaries.length, changed: changed.map(([file]) => path.relative(root, file)), dryRun };
}
if (require.main === module) integrate(undefined, { dryRun: process.argv.includes('--dry-run') })
  .then(result => console.log(JSON.stringify(result, null, 2)))
  .catch(error => { console.error('Integration failed: ' + error.message); process.exitCode = 1; });
module.exports = { integrate };
