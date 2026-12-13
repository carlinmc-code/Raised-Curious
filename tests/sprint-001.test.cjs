const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const experiments = vm.runInNewContext(read('js/experiments-data.js') + ';EXPERIMENTS');
const total = experiments.length;

// Run the actual page scripts with a small DOM double. Browser checks cover
// rendering; these tests catch ID coercion and selectors that damage cards.
class Element {
  constructor(dataset = {}) {
    this.dataset = new Proxy({}, { set(target, key, value) { target[key] = String(value); return true; } });
    Object.assign(this.dataset, dataset);
    this.className = '';
    this.style = {};
    this.listeners = {};
    this.children = [];
    this.innerHTML = '';
    this.classList = {
      add: value => this.classList.toggle(value, true),
      remove: value => this.classList.toggle(value, false),
      toggle: (value, force) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        const on = force === undefined ? !classes.has(value) : force;
        if (on) classes.add(value); else classes.delete(value);
        this.className = [...classes].join(' ');
        return on;
      },
      contains: value => this.className.split(/\s+/).includes(value)
    };
  }
  addEventListener(event, callback) { this.listeners[event] = callback; }
  appendChild(child) { this.children.push(child); }
  click() { this.listeners.click?.({ target: this }); }
}
function lab(search = '') {
  const ids = Object.fromEntries(['search', 'tier-pills', 'cat-pills', 'count', 'empty-state',
    'modal-content', 'modal-prev', 'modal-next', 'modal-close', 'overlay',
    ...['Beginner', 'Explorer', 'Scientist'].map(t => 'grid-' + t),
    ...['beginner', 'explorer', 'scientist'].map(t => t + '-section')].map(id => [id, new Element()]));
  const tiers = ['all', 'Beginner', 'Explorer', 'Scientist'].map(tier => new Element({ tier }));
  const cats = ['Chemistry', 'Physics', 'Biology', 'Earth Science', 'Engineering', 'Math & Patterns'].map(cat => new Element({ cat }));
  const cards = () => ['Beginner', 'Explorer', 'Scientist'].flatMap(t => ids['grid-' + t].children).filter(e => e.classList.contains('exp-item'));
  for (const tier of ['Beginner', 'Explorer', 'Scientist']) {
    ids[tier.toLowerCase() + '-section'].querySelectorAll = () => ids['grid-' + tier].children.filter(e => e.classList.contains('exp-item') && !e.classList.contains('hidden'));
  }
  const context = vm.createContext({ URLSearchParams, location: { search }, document: {
    body: new Element(), createElement: () => new Element(), getElementById: id => ids[id], addEventListener() {},
    querySelectorAll(selector) {
      if (selector === '.exp-item') return cards();
      if (selector === '#tier-pills [data-tier]') return tiers;
      if (selector === '#cat-pills [data-cat]') return cats;
      if (selector === '[data-tier]') return [...tiers, ...cards()];
      if (selector === '[data-cat]') return [...cats, ...cards()];
      throw new Error('Unexpected selector: ' + selector);
    }
  } });
  vm.runInContext(read('js/experiments-data.js'), context);
  const script = read('experiments/index.html').split('<script>').find(s => s.includes('// State')).split('</script>')[0];
  vm.runInContext(script, context);
  return {
    ids, cards, visible: () => cards().filter(c => !c.classList.contains('hidden')),
    search(value) { ids.search.listeners.input({ target: { value } }); },
    filter(kind, value) {
      const button = (kind === 'tier' ? tiers : cats).find(b => b.dataset[kind] === value);
      ids[kind + '-pills'].listeners.click({ target: { closest: () => button } });
    }
  };
}

test('search works across the original and generated experiments, then resets', () => {
  const page = lab();
  assert.equal(page.cards().length, total);
  page.search('  VOLCANO  ');
  assert.ok(page.visible().some(c => c.dataset.id === '1'));
  assert.ok(page.visible().some(c => c.dataset.id === '65'));
  assert.equal(page.ids.count.textContent, page.visible().length + ' experiments');
  page.search('magnetic cereal');
  assert.ok(page.visible().length >= 6);
  assert.ok(page.visible().some(c => c.dataset.id === 'auto-2026-09-14'));
  page.search('no-such-experiment-001');
  assert.equal(page.visible().length, 0);
  assert.ok(page.ids['empty-state'].classList.contains('show'));
  page.search('');
  assert.equal(page.visible().length, total);
});

test('tier/category filtering keeps every card intact and can return to All', () => {
  const page = lab();
  page.filter('tier', 'Beginner');
  assert.equal(page.cards().length, total);
  assert.equal(page.visible().length, experiments.filter(e => e.tier === 'Beginner').length);
  page.filter('cat', 'Chemistry');
  assert.equal(page.visible().length, experiments.filter(e => e.tier === 'Beginner' && e.cat === 'Chemistry').length);
  assert.ok(page.visible().some(c => c.dataset.id === 'auto-2026-08-03'));
  page.filter('tier', 'all');
  page.filter('cat', 'Chemistry');
  assert.equal(page.visible().length, total);
});

test('generated cards open safety notes and navigate among filtered results', () => {
  const page = lab();
  page.search('magnetic cereal');
  page.visible()[0].click();
  assert.match(page.ids['modal-content'].innerHTML, /Magnetic Cereal Treasure Hunt/);
  assert.match(page.ids['modal-content'].innerHTML, /Adult supervision recommended/);
  assert.equal(page.ids['modal-prev'].disabled, true);
  page.ids['modal-next'].click();
  assert.match(page.ids['modal-content'].innerHTML, /Iron in Your Breakfast/);
  page.ids['modal-prev'].click();
  assert.match(page.ids['modal-content'].innerHTML, /Magnetic Cereal Treasure Hunt/);
});

test('deep links accept exact numeric and string IDs, reject partial IDs', () => {
  assert.match(lab('?id=173').ids['modal-content'].innerHTML, /Paper Circuit Cards/);
  assert.match(lab('?id=auto-2026-09-14').ids['modal-content'].innerHTML, /Magnetic Cereal Float/);
  for (const search of ['', '?id=173junk', '?id=missing']) assert.equal(lab(search).ids.overlay.classList.contains('open'), false);
});

test('newsletter never claims signup, clears input, or creates duplicate messages', () => {
  const form = new Element();
  const input = { value: 'test@example.com', disabled: false };
  const button = { textContent: 'Subscribe Free', disabled: false, style: {} };
  let status;
  let appended = 0;
  form.querySelector = selector => selector === 'button' ? button : input;
  form.parentElement = { querySelector: () => status };
  form.insertAdjacentElement = (_, element) => { status = element; appended++; };
  const document = {
    querySelector: selector => selector === '.newsletter-form' ? form : null,
    querySelectorAll: () => [],
    createElement: () => ({ setAttribute() {} })
  };
  vm.runInNewContext(read('js/site.js'), { document, window: { location: { pathname: '/' } },
    IntersectionObserver: class {}, setTimeout() {} });
  let prevented = 0;
  for (let i = 0; i < 2; i++) form.listeners.submit({ preventDefault() { prevented++; } });
  assert.equal(prevented, 2);
  assert.equal(appended, 1);
  assert.match(status.textContent, /You have not been subscribed/);
  assert.equal(input.value, 'test@example.com');
  assert.equal(input.disabled, false);
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, 'Subscribe Free');
});

test('Lab and About use generated experiment counts; Home Lab keeps its own total', () => {
  const context = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.runInNewContext(read('js/counts.js'), context);
  assert.equal(context.window.RC_COUNTS.experiments, total);
  for (const file of ['index.html', 'about/index.html', 'experiments/index.html']) {
    assert.match(read(file), /src="(?:\.\.\/)?js\/counts\.js"/);
    assert.match(read(file), /data-count="experiments"/);
  }
  assert.match(read('index.html'), /Browse and explore the original 250 experiments/);
});
