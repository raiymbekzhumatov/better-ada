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
- **Cost under every owned card**: just the number, e.g. `55` or `55 +5` (character + synergies); hover for the total.
- **Constellation picker** in the card's top-right corner, styled like ADA's level select (top-left).
  ADA's C0–C6 toggle row is hidden; the picker clicks it, so saving works as before. Cards are shorter as a result.
- **Synergies tab** (button on the right edge of `/box`): every synergy of the selected sheet with both characters,
  their constellation thresholds and values, whether it's active in your current box and, if not, why
  (missing character, constellation too low, marked unavailable). Filters: all / with my characters / active.
- **Rarity background**: `linear-gradient(150deg, <rarity colour> 60%, #191d23)`, 5★ `#efb16e`, 4★ `#ac87e8`.
- **Portraits instead of splash art**: card images switch from ADA's `.../<name>/profile.png` to
  `.../<name>/thumb.png`, ADA's own square portraits (same host, also used on its balancing page). Toggle in the popup.
- **Smaller cards**: scale slider in the popup (default 60%).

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
  src/content.js     box page: reads cards, computes cost, reorders via CSS `order`
  src/content.css    compact grid, rarity gradients, cost label
  src/settings.js    shared defaults
  popup/             settings UI
```
