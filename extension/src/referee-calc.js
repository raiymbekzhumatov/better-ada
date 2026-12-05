/* Better ADA — ADA 5 match scoring (pure functions, shared by referee.js and the node tests).
 *
 * Rules (ADA 5, "Order of play", "Retries", "Forfeit"):
 * - each player plays chambers 12-1, 12-2, 12-3 in each leg; the lowest total time of both legs wins;
 * - retries are counted per player and per leg: 1st and 2nd free, 3rd = +10 s, from the 4th the time of
 *   each failed attempt is added;
 * - a chamber not cleared (or given up) counts as 10 minutes.
 * Times are in seconds (floats).
 */
const BADA_REF = (() => {
  const FORFEIT = 600; // 10 min
  const THIRD_RETRY = 10; // s

  // "1:23.45", "1:23", "83.4", "1m23s", "1m 23.5s" -> seconds; '' -> null; invalid -> NaN
  function parseTime(input) {
    const s = String(input ?? '').trim().replace(',', '.');
    if (!s) return null;
    let m = s.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
    if (m && Number(m[2]) < 60) return Number(m[1]) * 60 + Number(m[2]);
    m = s.match(/^(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+(?:\.\d+)?)\s*s?)?$/i);
    if (m && (m[1] || m[2])) return Number(m[1] || 0) * 60 + Number(m[2] || 0);
    return NaN;
  }

  function formatTime(sec) {
    if (sec === null || sec === undefined || Number.isNaN(sec)) return '–';
    const neg = sec < 0;
    const cs = Math.round(Math.abs(sec) * 100);
    const m = Math.floor(cs / 6000);
    const s = Math.floor((cs % 6000) / 100);
    const c = cs % 100;
    return `${neg ? '−' : ''}${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
  }

  // retries: number of retries in the leg; failed: seconds of the failed attempts from the 4th on (sum)
  function retryPenalty(retries, failed) {
    const n = Math.max(0, Math.floor(Number(retries) || 0));
    let p = 0;
    if (n >= 3) p += THIRD_RETRY;
    if (n >= 4) p += Math.max(0, Number(failed) || 0);
    return p;
  }

  // player leg = { rooms: [{ time: seconds|null, forfeit: bool } x3], retries, failed }
  // -> { total, complete } (complete = every chamber has a time or is a forfeit)
  function legTotal(leg) {
    let total = 0;
    let complete = true;
    for (const r of leg?.rooms ?? []) {
      if (r?.forfeit) total += FORFEIT;
      else if (typeof r?.time === 'number' && !Number.isNaN(r.time)) total += r.time;
      else complete = false;
    }
    if ((leg?.rooms ?? []).length < 3) complete = false;
    total += retryPenalty(leg?.retries, leg?.failed);
    return { total, complete };
  }

  // match = { legs: [ { a: leg, b: leg }, { a: leg, b: leg } ] } (a/b = the two players, fixed across legs)
  function matchResult(match) {
    const sum = { a: 0, b: 0 };
    let complete = true;
    for (const leg of match?.legs ?? []) {
      for (const k of ['a', 'b']) {
        const r = legTotal(leg?.[k]);
        sum[k] += r.total;
        complete &&= r.complete;
      }
    }
    const diff = sum.a - sum.b;
    return { a: sum.a, b: sum.b, diff, complete, winner: !complete || Math.abs(diff) < 0.005 ? null : diff < 0 ? 'a' : 'b' };
  }

  return { FORFEIT, THIRD_RETRY, parseTime, formatTime, retryPenalty, legTotal, matchResult };
})();
if (typeof module !== 'undefined') module.exports = BADA_REF;
