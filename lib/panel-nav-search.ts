/**
 * Search for the panel menu (components/panel-nav-search.tsx).
 *
 * "Smart" means four things, in this order of trust:
 *   1. the label itself — a word that STARTS with what you typed ranks highest
 *      ("dom" → Domain), then the text appearing anywhere in it;
 *   2. keywords — the words people actually reach for, which are often not the
 *      label: "dns" → Domain, "logo" → Identitas situs, "harga" → Paket & harga,
 *      "gtm"/"pixel" → Tracking. Both languages, because the label is in one;
 *   3. the group name — "konten" lists everything under Konten;
 *   4. small typos — one wrong, missing, extra or swapped letter in a word of four
 *      letters or more ("domian", "kategri"), and letters in order ("idsts" →
 *      IDentitas SiTuS) as the last resort.
 * Every word of the query has to match somewhere, so "email masuk" narrows
 * instead of widening.
 *
 * Framework-free on purpose: the scoring is the part worth testing
 * (tests/panel-nav-search.test.ts), and it should not need a DOM for that.
 */

export type SearchableItem = {
  label: string;
  group: string;
  keywords?: readonly string[];
};

/** Lowercase, accents stripped, punctuation to spaces. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function words(s: string): string[] {
  const n = normalize(s);
  return n ? n.split(" ") : [];
}

/** Optimal-string-alignment distance, capped: we only care whether it is ≤ 1. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  // Same length: one substitution, or one adjacent swap.
  if (la === lb) {
    const diff: number[] = [];
    for (let i = 0; i < la; i++) if (a[i] !== b[i]) diff.push(i);
    if (diff.length === 1) return true;
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }
  // One insertion/deletion.
  const [s, l] = la < lb ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < s.length && j < l.length) {
    if (s[i] === l[j]) {
      i++;
      j++;
    } else if (skipped) {
      return false;
    } else {
      skipped = true;
      j++;
    }
  }
  return true;
}

/** Letters of `q` appear in `text` in order (not necessarily adjacent). */
function isSubsequence(q: string, text: string): boolean {
  let i = 0;
  for (const ch of text) if (ch === q[i] && ++i === q.length) return true;
  return q.length === 0;
}

/** How well one query word matches one field's words. 0 = no match. */
function tokenScore(token: string, fieldWords: string[], fieldText: string): number {
  let best = 0;
  for (const w of fieldWords) {
    if (w === token) best = Math.max(best, 100);
    else if (w.startsWith(token)) best = Math.max(best, 80);
    else if (token.length >= 4 && (withinOneEdit(token, w) || withinOneEdit(token, w.slice(0, token.length)))) {
      best = Math.max(best, 45);
    }
  }
  if (best === 0 && fieldText.includes(token)) best = 60;
  return best;
}

/**
 * Score an item against a query; 0 means it does not match. Higher is better.
 * An empty query matches everything with score 1 (the menu, unfiltered).
 */
export function scoreItem(query: string, item: SearchableItem): number {
  const tokens = words(query);
  if (tokens.length === 0) return 1;

  const label = normalize(item.label);
  const labelWords = words(item.label);
  const kw = (item.keywords ?? []).map(normalize).join(" ");
  const kwWords = kw ? kw.split(" ") : [];
  const group = normalize(item.group);
  const groupWords = words(item.group);

  let total = 0;
  for (const token of tokens) {
    const s = Math.max(
      tokenScore(token, labelWords, label),
      // Keywords are a strong signal but should never outrank the label itself.
      tokenScore(token, kwWords, kw) * 0.8,
      tokenScore(token, groupWords, group) * 0.5,
    );
    if (s === 0) {
      // Last resort for the whole query: letters in order across the label —
      // anchored on its first letter and at least four long, or three scattered
      // letters match half the menu ("dns" would find iDeNtitaS).
      const compact = label.replace(/ /g, "");
      if (tokens.length === 1 && token.length >= 4 && token[0] === compact[0] && isSubsequence(token, compact)) {
        return 20;
      }
      return 0;
    }
    total += s;
  }
  // A label that starts with the whole query is what the person was typing.
  if (label.startsWith(normalize(query))) total += 30;
  return total;
}

/** The items that match, best first; ties keep menu order. */
export function searchItems<T extends SearchableItem>(query: string, items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index, score: scoreItem(query, item) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.item);
}
