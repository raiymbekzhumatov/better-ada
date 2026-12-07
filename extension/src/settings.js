// Shared defaults (loaded by both the content script and the popup).
const BADA_DEFAULTS = {
  sort: true,
  colors: true,
  costLabel: true,
  portraits: true,
  draftFilter: true, // draft: only the characters playable this turn
  rules: true, // block bans the ADA 5 rules forbid (counts, 5★ only, no Traveler)
  elo: true, // gitv.xyz Elo next to players whose pseudo matches at ≥ 90 %
  lang: 'auto', // 'auto' (browser language) | 'ru' | 'en' | 'fr' | 'pt'
  cardSize: 80, // card width in px (abyss.darte.gg uses 80)
};
