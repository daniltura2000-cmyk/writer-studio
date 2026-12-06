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

  function chapterOutline(body) {
    const rows = [], lines = String(body).split('\n');
    let offset = 0, fence = null;
    for (let line = 0; line < lines.length; line++) {
      const raw = lines[line], text = raw.replace(/\r$/, '');
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
      if (fence) {
        if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      } else if (marker) { fence = marker[1]; }
      else {
        const atx = /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(text);
        const underline = line + 1 < lines.length && /^ {0,3}(=+|-+)[ \t]*\r?$/.exec(lines[line + 1]);
        if (atx) rows.push({title:atx[2].replace(/[ \t]+#+[ \t]*$/, '').trim(), level:atx[1].length, offset, line, scene:false});
        else if (text.trim() && !/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(text) && underline) {
          rows.push({title:text.trim(), level:underline[1][0] === '=' ? 1 : 2, offset, line, scene:false});
          offset += raw.length + 1; line++;
          offset += lines[line].length + 1; continue;
        } else if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(text)) {
          rows.push({title:'', level:1, offset, line, scene:true});
        }
      }
      offset += raw.length + 1;
    }
    return rows;
  }
  function writingProgress(body, goal = 0) {
    const words = (String(body).match(/\S+/g) || []).length;
    return {words, minutes:Math.ceil(words / 200), percent:goal > 0 ? Math.min(100, Math.floor(words * 100 / goal)) : 0};
  }
  const tools = {fuzzyScore, rankEntries, findPattern, findMatches, shortcutKey, chapterOutline, writingProgress};
  if (typeof module !== 'undefined' && module.exports) module.exports = tools;
  else host.WriterTools = tools;
})(globalThis);
