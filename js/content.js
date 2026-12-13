(function(root) {
  function escape(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }
  async function load(url, kind) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Content unavailable');
    const records = await response.json();
    if (!Array.isArray(records)) throw new Error('Invalid content');
    records.forEach(record => {
      if (!record || !/^[a-z0-9][a-z0-9-]{0,119}$/i.test(String(record.id)) || typeof record.title !== 'string') throw new Error('Invalid content record');
      if (kind === 'printable') {
        if (record.pdf !== 'generated/' + record.id + '.pdf' || !record.content || !Array.isArray(record.content.items)) throw new Error('Invalid printable');
      } else if (!Array.isArray(record.items) || !record.items.length || record.items.some(item => typeof item.t !== 'string' || typeof item.s !== 'string')) {
        throw new Error('Invalid checklist');
      }
      if (kind === 'weekend' && (!Array.isArray(record.tags) || record.tags.some(tag => typeof tag !== 'string'))) throw new Error('Invalid weekend tags');
    });
    return records;
  }
  function unique(records) {
    const seen = new Set();
    return records.filter(record => { const id = String(record.id); if (seen.has(id)) return false; seen.add(id); return true; });
  }
  root.RC_CONTENT = { escape, load, unique };
})(window);
