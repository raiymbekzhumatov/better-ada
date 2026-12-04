# Better ADA

Browser extension for https://ada.aspig.gg (Chrome + Firefox, one Manifest V3 codebase).

## Features (box page, `/box`)

- **Order by ADA cost**: cost (high → low) → rarity → element (Pyro, Hydro, Geo, Electro, Dendro, Cryo, Anemo) → name.
  Characters without a cost (not in your box) go after, ordered by rarity + element.
- **Cost** comes from ADA's own balancing sheet (`api.aspig.gg/sheet/:id`): `c<constellation>` + `lvl95` at level 95 / `lvl100` at level 100.
  The sheet is the one selected in the box page dropdown; on "Ma box" the first active sheet is used.
- **Synergies** from the sheet are included: when both characters are in the box (and not marked unavailable)
  at or above their constellation thresholds, `valueA + valueB` is added to each of them, so the card cost
  equals how much the box score changes when you toggle that character (matches ADA's `/box/score`).
- **Cards styled like abyss.darte.gg**: 80px square portrait, rarity gradient fill, thin rarity border
  with a soft glow (brighter on hover), red border for characters marked unavailable, dimmed grey for
  characters not in the box. Under each owned card: a `C1 | 90` pill and a cost pill (`55 +5`).
  `C1` is a constellation picker (clicks ADA's hidden C0–C6 toggles, so saving is unchanged); `90` is ADA's own
  level select moved onto the pill. The grid sits on a dark panel.
- **Synergies tab** (button on the right edge of `/box`): every synergy of the selected sheet with both characters,
  their constellation thresholds and values, whether it's active in your current box and, if not, why
  (missing character, constellation too low, marked unavailable). Filters: all / with my characters / active.
- **Portraits instead of splash art**: card images switch from ADA's `.../<name>/profile.png` to
  `.../<name>/thumb.png`, ADA's own square portraits (same host, also used on its balancing page). Toggle in the popup.
- **Card width** in px, the same on every screen (ADA sizes cards in rem, which grows with the window).
  Default 80px with 6px gaps like abyss.darte.gg; slider in the popup (56–160px).

## Waiting room (`/waitingRoom`)

- The ban picker grid gets the same look as the box: ADA portraits, 80px cards with rarity gradient/border,
  dark panel. ADA's blue/red corner badges become two pills under each card, blue half = player 1, red half =
  player 2 ("–" if that player lacks the character): constellations (`C2 | C6`) and costs (`30 | 100`).
- Costs use the active sheet like the box: `c<constellation>` + `lvl95`/`lvl100` (ADA shows the level as a second
  badge above 90). Constellations are remembered while ADA's "C0 / Pts" switch shows them, so both pills stay
  filled in "Pts" mode. The room's sheet isn't in the page, so the active sheet is used (ADA has one).
- Selected cards get ADA's selection colour as a border + glow; unselectable ones are dimmed.
  Order is ADA's own (its sort button and J1/J2 filter still work).

- Characters already in a ban list (balancing or joker) are hidden from the ban picker (a selected one stays).
- **Joker bans fix**: ADA's server drops the confirmed joker bans when balancing bans are confirmed after them.
  `src/ws-fix.js` (page context, `world: "MAIN"`) watches ADA's socket.io messages, remembers the joker bans and,
  when a `balanced-ban` event arrives without them, re-sends them with ADA's own `send-joker-ban` message
  (minus characters that just became balancing bans). Each player re-sends only their own; in solo, both.

## Draft (`/draft`)

- The pick/ban grid is the same picker as in the waiting room and gets the same cards and blue/red pill.
- Picks in the side columns: ADA's portrait in a rarity-bordered card instead of the zoomed splash art,
  with a `C2` (or `C6 · 100`) pill in the player's colour and the cost under it (mirrored for player 2);
  empty slots are dashed.
- Ban slots at the top: rounded, with the rarity border and gradient.
- Only the characters playable on this turn are shown, sorted by that player's cost: on your pick your own
  characters, on your ban the opponent's (and the other way round on the opponent's turns). The turn is read
  from ADA's pulsing empty slot (ban row or pick column, on the active player's side). Unselectable cards are
  hidden, a selected one stays. Toggle in the popup. The waiting room picker is sorted by the higher of the two costs.

Only ada.aspig.gg / api.aspig.gg are contacted, with your existing ADA login cookie.

## Install (development)

**Chrome / Edge / Brave**: `chrome://extensions` → Developer mode → *Load unpacked* → pick `extension/`.

**Firefox (128+)**: `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* → pick `extension/manifest.json`.
On first use, allow the extension to access the sites if Firefox asks.

## Build

```bash
./scripts/build.sh   # → dist/better-ada-<version>.zip (same zip for Chrome Web Store and AMO)
```

## Layout

```
extension/
  manifest.json      MV3, same file for Chrome and Firefox
  src/content.js     box, waiting room and draft: reads cards, computes cost, reorders via CSS `order`
  src/ws-fix.js      page-context fix that restores joker bans ADA's server drops
  src/content.css    compact grid, rarity gradients, cost label
  src/settings.js    shared defaults
  popup/             settings UI
```
