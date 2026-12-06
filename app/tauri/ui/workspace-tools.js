/* Shared, DOM-free navigation and search rules. UTF-16 offsets match textarea. */
(function (host) {
  function fuzzyScore(value, query) {
    const text = String(value).normalize('NFKC').toLowerCase();
    const needle = String(query).normalize('NFKC').toLowerCase().trim();
    if (!needle) return 0;
    if (text === needle) return 10000;
    if (text.startsWith(needle)) return 5000 - text.length;
    const at = text.indexOf(needle);
    if (at >= 0) return 3000 - at - text.length / 1000;
    let position = 0, gap = 0;
    for (const char of needle) {
      const next = text.indexOf(char, position);
      if (next < 0) return null;
      gap += next - position;
      position = next + char.length;
    }
    return 1000 - gap - text.length / 1000;
  }

  function rankEntries(entries, query) {
    return entries.map((entry, index) => {
      const scores = [entry.title, entry.detail || ''].map(value => fuzzyScore(value, query));
      const matches = scores.filter(score => score !== null);
      return {entry, index, score: matches.length ? Math.max(...matches) : null};
    }).filter(row => row.score !== null)
      .sort((a, b) => b.score - a.score || a.index - b.index).map(row => row.entry);
  }

  function findPattern(query, matchCase = false, regex = false) {
    if (!query) return null;
    const source = regex ? String(query) : String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try { return new RegExp(source, matchCase ? 'gu' : 'giu'); } catch { return null; } // хибний regex — без збігів
  }

  function findMatches(body, query, matchCase = false, regex = false) {
    const pattern = findPattern(query, matchCase, regex);
    if (!pattern) return [];
    return Array.from(body.matchAll(pattern), match => ({start: match.index, end: match.index + match[0].length, text: match[0]}));
  }

  function shortcutKey(event) {
    const physical = event.code?.match(/^Key([A-Z])$/)?.[1];
    if (physical) return physical.toLowerCase();
    // Some WebView2 input paths omit code. Preserve familiar physical
    // Ctrl+O/P/F/S positions in Russian and Ukrainian layouts as well.
    const key = event.key.toLowerCase();
    return ({'щ':'o', 'з':'p', 'а':'f', 'ы':'s', 'і':'s'})[key] || key;
  }

  const tools = {fuzzyScore, rankEntries, findPattern, findMatches, shortcutKey};
  if (typeof module !== 'undefined' && module.exports) module.exports = tools;
  else host.WriterTools = tools;
})(globalThis);
