const crypto = require('node:crypto');
const vm = require('node:vm');
const { isDeepStrictEqual } = require('node:util');

const prefixes = { experiment: 'experiment', weekend: 'weekend', printable: 'printable', outside: 'outside' };
function requireText(value, label, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) throw new Error(label + ' must be text');
}
function normalize(kind, record) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !prefixes[kind]) throw new Error('Invalid ' + kind + ' record');
  const item = { ...record };
  requireText(item[kind === 'experiment' ? 'name' : 'title'], kind + ' title');
  if (item.id === undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateAdded || '')) throw new Error(kind + ' requires dateAdded for a stable ID');
    const key = JSON.stringify([item.dateAdded, item.title || item.name]);
    item.id = prefixes[kind] + '-' + item.dateAdded + '-' + crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
  }
  if (!(typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0) &&
      !(typeof item.id === 'string' && /^[a-z0-9][a-z0-9-]{0,119}$/i.test(item.id))) throw new Error(kind + ' has an invalid ID');
  if (kind === 'experiment') {
    if (!['Beginner', 'Explorer', 'Scientist'].includes(item.tier)) throw new Error('Invalid experiment tier');
    for (const key of ['cat', 'materials', 'why']) requireText(item[key], 'experiment ' + key);
    for (const key of ['safety', 'next']) requireText(item[key], 'experiment ' + key, true);
    if (!Array.isArray(item.steps) || !item.steps.length) throw new Error('Experiment steps must be a nonempty array');
    item.steps.forEach(step => requireText(step, 'experiment step'));
  } else if (kind === 'printable') {
    for (const key of ['type', 'ageRange', 'timeNeeded', 'description']) requireText(item[key], 'printable ' + key);
    if (/word search|crossword/i.test(item.type)) throw new Error('Puzzle grids are not supported by the printable template');
    // Two legacy records stored these at the top level. Retain those fields.
    item.content = item.content || { instructions: item.instructions, items: item.items };
    requireText(item.content.instructions, 'printable instructions');
    if (!Array.isArray(item.content.items) || !item.content.items.length) throw new Error('Printable items must be a nonempty array');
    item.content.items.forEach(value => requireText(value, 'printable item'));
    item.pdf = 'generated/' + item.id + '.pdf';
  } else {
    requireText(item.intro, kind + ' intro');
    requireText(item.season, kind + ' season');
    if (!Array.isArray(item.items) || !item.items.length) throw new Error(kind + ' items must be a nonempty array');
    item.items.forEach(value => {
      if (!value || typeof value !== 'object') throw new Error('Invalid ' + kind + ' item');
      requireText(value.t, kind + ' item title');
      requireText(value.s, kind + ' item detail', true);
    });
    if (kind === 'weekend') {
      if (!Array.isArray(item.tags) || !item.tags.length) throw new Error('Weekend tags must be a nonempty array');
      item.tags.forEach(value => requireText(value, 'weekend tag'));
      const context = item.tags.join(' ');
      if (item.indoor === undefined) item.indoor = /indoor|inside/i.test(context) || item.season === 'indoor';
      if (item.outdoor === undefined) item.outdoor = /outdoor|outside/i.test(context) || item.season === 'outdoor';
    } else {
      for (const key of ['label', 'ageRange', 'timeNeeded', 'location']) requireText(item[key], 'outside ' + key);
    }
  }
  return item;
}
function normalizeList(kind, list) {
  if (!Array.isArray(list)) throw new Error(kind + ' input must be an array');
  return list.map(record => normalize(kind, record));
}
function mergeById(existing, incoming) {
  const merged = [];
  const added = [];
  const seen = new Map();
  for (const [records, isNew] of [[existing, false], [incoming, true]]) {
    for (const item of records) {
      const key = String(item.id);
      if (seen.has(key)) {
        if (!isDeepStrictEqual(seen.get(key), item)) throw new Error('Conflicting content for ID ' + key);
        continue;
      }
      seen.set(key, item);
      merged.push(item);
      if (isNew) added.push(item);
    }
  }
  return { merged, added };
}
function readArray(source, name) {
  const match = source.match(new RegExp('(?:const|let)\\s+' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\n\\]);'));
  if (!match) throw new Error('Cannot find ' + name + ' array');
  return JSON.parse(JSON.stringify(vm.runInNewContext(match[1], {}, { timeout: 1000 }))); 
}
module.exports = { normalize, normalizeList, mergeById, readArray };
