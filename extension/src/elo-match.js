/* Better ADA — matching an ADA pseudo to a gitv.xyz player (pure functions, used by elo.js and tests).
 *
 * Nicks are compared after normalising decoration away: superscript/modifier letters ("Divizorⁱˢᵃˢⁱᵐᵖ"),
 * fancy Unicode alphabets ("𝔫𝔦𝔫𝔞" → "nina"), accents, case, spaces and symbols. Similarity is
 * 1 − Levenshtein / longer length, against the gitv name and its former names. A player is matched only
 * when the best similarity is ≥ 90 %, the nick has at least 3 characters, the gitv player has played
 * (games > 0: 0 games is just the starting rating) and no other gitv player is as close.
 */
const BADA_ELO_MATCH = (() => {
  const MIN = 0.9;

  function norm(s) {
    return String(s ?? '')
      .replace(/\p{Lm}/gu, '')
      .normalize('NFKC')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  }

  function levenshtein(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const t = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = t;
      }
    }
    return d[b.length];
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  }

  // players: [{ n, o: [former names], g: games, … }] → index reused for every lookup.
  function buildIndex(players) {
    return (players ?? [])
      .filter((p) => p && p.g > 0)
      .map((p) => ({ p, keys: [...new Set([p.n, ...(p.o ?? [])].map(norm).filter(Boolean))] }));
  }

  // → { player, score } or null.
  function match(pseudo, index) {
    const key = norm(pseudo);
    if (key.length < 3) return null;
    let best = null;
    let second = 0;
    for (const e of index) {
      // Lengths too far apart can't reach the threshold: skip the full comparison.
      let s = 0;
      for (const k of e.keys) {
        if (Math.min(k.length, key.length) / Math.max(k.length, key.length) < MIN) continue;
        s = Math.max(s, similarity(key, k));
      }
      if (s < MIN) continue;
      if (!best || s > best.score) {
        second = best?.score ?? second;
        best = { player: e.p, score: s };
      } else if (s >= second) second = s;
    }
    if (!best || second === best.score) return null; // nobody, or two equally close players
    return best;
  }

  return { norm, similarity, buildIndex, match, MIN };
})();
