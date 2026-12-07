# Better ADA

Browser extension for https://ada.aspig.gg (Chrome + Firefox, one Manifest V3 codebase).

## Languages

Everything the extension shows (popup, background page, panels, pills, toasts, tooltips, Discord copies of the
weapon points) is in **Русский, English, Français or Português**: `extension/src/i18n.js` holds the four dictionaries.
The popup's "Language" picker defaults to the browser's language (English if it's none of the four); open ada tabs
pick up a new choice fully after a reload. The store name and description are in `extension/_locales`.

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
- **One look for everything added**: dark panels, gold accent and ADA's player colours from one set of CSS
  variables, in the system font (ADA uses GenshinImpact), each piece marked with the extension's small gold
  diamond; a quiet "◆ Better ADA" label with the gitv.xyz logo (linking to the site) sits after ADA's social links in the top bar. On the
  end-of-draft screen "Оружие", "Судья" and "Итог драфта" are pills next to "Replay"; only one panel is open
  at a time.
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

- **ADA 5 ban rules** (only the ones that leave no room for doubt; ADA itself doesn't check them in the
  waiting room): no more balancing or joker bans than ADA's `/draft-params` grants (`|balancingBans|`,
  `|jokerBans|`; the sign says which player gets them, the other gets none); balancing bans 5★ only and never the
  Traveler; joker bans never on a 4★ nor the Traveler. A breaking selection isn't sent to the server and a short
  message says why; 4★ and the Traveler are also hidden from the waiting room ban picker. Turn order and per-turn
  counts in the draft are already enforced by ADA. Not enforced because the rules leave room for interpretation
  or agreement: the number of first-phase bans, the timer, a joker on a character the opponent doesn't own.
  Toggle in the popup.
- Visual hints in the ban picker: a counter on top (`Джокер-баны · игрок 1: 2 / 3`, gold when full, red when that
  player has no bans of that kind); once the limit is reached the other cards are dimmed with a lock and a
  "not-allowed" cursor; a refused click shakes the card with a red flash and shows a short message.

- **"Сбросить пребаны"** button under ADA's ban buttons: one click sends empty balancing and joker ban lists for
  the side you control (both in solo), with ADA's own messages, then re-reads the room and checks the server
  really has none left (a message says if it doesn't). The joker-bans restore is paused for the reset.
- Screen = server: after every `balanced-ban` the room is re-read (`get-room`), so ADA's screen ends up exactly as
  the server has it; empty ban sections ADA leaves with only their title are hidden.

## Weapon points (end of draft)

On ADA's end-of-draft screen an **"Оружие"** button (next to "Replay", like the other two) opens a panel with both players' 8 picks in their current order
(team 1 = first 4, team 2 = last 4). Each character gets a weapon (only weapons of the character's type, grouped by
category with the R1–R5 points) and a refinement; points come from the **ADA 5 weapon points sheet**
(`extension/src/weapons-data.js`, regenerated by `python3 tools/update-weapons.py`; the sheet's own calculator uses
columns R1..R5 of "Configuration armes"). Team and player totals are checked against the match limit (a number ≥ 16
or ∞, as in the sheet). "Скопировать для Discord" copies a text summary. Saved per draft in `storage.local`; nothing is
sent anywhere. Runs inside content.js's update pass (`globalThis.BADA_HOOKS`), no extra observer.

## Draft summary (end of draft)

An **"Итог драфта"** button next to ADA's "Rejouer" copies a plain-text summary for Discord: players and sheet,
balancing and joker bans, draft bans, and both teams in their current order with constellation, level and sheet
cost per character and per team. The data comes from the server's own `update-draft` / `picks-order-pN` events
(followed by `ws-fix.js`), not from scraping the screen.

## Unsaved box guard ("Ma box")

ADA lets you change your box and leave without saving (the changes are silently lost; it only says "(Modifié)"
when a sheet is selected). The box on screen is compared with the saved one (ADA's `GET /player`): with unsaved
changes, "Sauvegarder" glows with "Не сохранено: N изм." right of it, closing/reloading the tab asks first, and so do
ADA's menu links. A missing level counts as 90 (ADA's own comparison flags 90 vs "no level" as a change).

## Referee sheet (end of draft)

A **"Судья"** button on the end-of-draft screen replaces the ADA 5 referee spreadsheet: for both legs and both
players, the time of each chamber (12-1, 12-2, 12-3; "10:00" = not cleared), retries and the time of failed attempts
from the 4th one. Totals follow the rules (1st–2nd retry free, 3rd +10 s, from the 4th the failed attempt's time is
added; a chamber not cleared = 10 min), with the per-leg difference, the match total over both legs and the winner,
the order of play for each leg (P1/P2 swap in leg 2), and a text summary for Discord. Saved per match (the two
pseudos), so leg 2 continues the same sheet. Scoring is in `referee-calc.js` (tested in `tests/referee.test.js`
against the rules' own examples).

## Live box score ("Ma box")

ADA only shows "Score de box" with a sheet selected. In "Ma box" (where you edit) a chip next to the sheet dropdown
shows the live score with the active sheet: base cost of every character in the box + each active synergy once,
the same model as ADA's `/box/score` (checked live earlier: 974 + 85 = 1059 = server). Hover: base vs synergies.

## Type to search

Typing a letter anywhere (outside a field, no dialog open) focuses ADA's own "Chercher" field so the browser types
the letter there — no click needed, handy with the draft timer. Escape clears the search (ADA's clear button). In
the draft and the waiting room, Enter in the search picks the character when exactly one selectable card is left
(selection only — "Verrouiller"/"Bannir" is still yours to press).

## "Your turn" alert (draft, multiplayer)

When it's your turn, a pulsing banner in your player colour sits on top of the grid ("Твой ход: бан" / "пик"), and
while the tab is in the background its title blinks "▶ Твой ход". The turn is read from ADA's pulsing slot, your
role from the server's `update-role` (ws-fix.js). No alert in solo rooms.

## Invite link (online rooms, private included)

ADA shows private rooms as "Salon privé" and won't let anyone click them; the only way in is to type the exact
room name and press "Créer". In the waiting room of an online room, **"Пригласить по ссылке"** (next to
"Quitter") copies `https://ada.aspig.gg/#bada-join=<room name>`. The other player opens it (with Better ADA,
logged in or not — it waits through the Discord login) and lands in the room: the extension checks the room is
still open in ADA's own rooms list, fills the name and the "Privé" box and presses "Créer" for them, then they
take a player seat as usual. A closed room gets a short note and nothing is created. Without the extension the
link just opens ADA; the button's tooltip shows the room name to type instead.

## gitv.xyz Elo (waiting room, draft)

Many of ADA's strongest players also play the tournaments tracked on [gitv.xyz](https://gitv.xyz). When a
player's ADA pseudo matches a gitv.xyz player at **90 % or more** (`src/elo-match.js`: Levenshtein similarity
after dropping case, accents, decorative Unicode and superscript tags; former gitv names count; ambiguous
matches and players with 0 games are skipped), a small "◆ Эло 1964" pill appears under the player's box score
in the waiting room and next to their pseudo in the draft; it links to the gitv.xyz profile, the tooltip shows
rank, peak, games and match %. On the live data 37 of 639 ADA pseudos match, including gitv's top players.
The list is downloaded by `src/background.js` (gitv.xyz has no CORS header) and cached 6 h. Off switch in the
popup.

## Custom background

"Свой фон…" in the popup opens the options page: pick an image to replace ADA's background art (ADA's dark
overlay stays on top). Widescreen only — aspect ratio 1.5 to 2.5 (3:2 to 21:9); others are refused with the
reason. Narrower than the screen: fit width and repeat down; wider: fit height and crop the sides. Stored in
`storage.local`, downscaled to 2560px wide.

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

**Firefox (140+)**: `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* → pick `extension/manifest.json`.
On first use, allow the extension to access the sites if Firefox asks.

## Performance

One MutationObserver drives everything; a pass is scheduled at most every 60 ms. Text changes only count inside
ADA's selects (card level, sheet), so the draft/preparation timers ticking every second don't trigger passes.
Computed styles are cached per element and only re-read when its class or inline style changes (ADA's styles come
from class names), so a pass doesn't force style recalculation card by card. Synthetic 124-card box page,
headless Chrome: a pass after a change 5.8 ms → 2.3 ms; a ticking timer 30 passes / 155 ms per 3 s → none.

## Chrome Web Store

Listing texts, permission justifications and reviewer notes: `store/STORE.md`; privacy policy: `PRIVACY.md`;
images (1280×800 screenshots, promo tiles, icons) rendered from `store/src/*.html` by `./store/build-images.sh`
into `store/images/` (and `extension/icons/`).

## Firefox Add-ons (AMO)

The same zip is uploaded at https://addons.mozilla.org/developers/ (manifest declares
`data_collection_permissions: none`, required for new add-ons). See `store/STORE.md` for the listing texts.


## Tests

```bash
node tests/ws-fix.test.js     # replays ADA socket messages against ws-fix.js (joker restore, rules, reset, draft)
node tests/summary.test.js    # draft summary text
node tests/referee.test.js    # ADA 5 scoring rules (retries, forfeits, totals)
node tests/elo.test.js        # ADA pseudo → gitv.xyz player matching (≥ 90 %)
```

## Build

```bash
./scripts/build.sh   # → dist/better-ada-<version>.zip (same zip for Chrome Web Store and AMO)
```

## Layout

```
extension/
  manifest.json        MV3, same file for Chrome and Firefox
  src/content.js       box, waiting room and draft: reads cards, computes cost, reorders via CSS `order`;
                       runs the other scripts' hooks (globalThis.BADA_HOOKS) in the same update pass
  src/ws-fix.js        page context (MAIN world): joker bans fix, ADA 5 ban rules, pre-ban reset,
                       role/solo/draft data for the content scripts
  src/weapons*.js      weapon points panel + data generated from the ADA 5 weapon sheet
  src/summary.js       end-of-draft summary button
  src/referee*.js      referee sheet panel + ADA 5 scoring rules
  src/box-guard.js     unsaved "Ma box" changes guard
  src/quick-search.js  type anywhere to search
  src/turn-alert.js    "your turn" banner / tab title
  src/invite.js        invite link for online rooms + auto-join
  src/elo-match.js     ADA pseudo → gitv.xyz player matching (pure)
  src/elo.js           Elo pills (waiting room, draft)
  src/background.js    gitv.xyz list download + cache
  src/*.css            styles
  src/settings.js      shared defaults
  popup/               settings UI
  options/             custom background page
store/                 Chrome Web Store listing, images (store/build-images.sh), dev screenshots
tools/update-weapons.py  regenerates src/weapons-data.js from the weapon sheet
tests/                 node tests (no dependencies)
```
