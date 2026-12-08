# Chrome Web Store listing — Better ADA

Upload: `dist/better-ada-<version>.zip` (run `./scripts/build.sh`). Images: `store/images/` (re-render with
`./store/build-images.sh`).

| Field | Value |
|---|---|
| Name | Better ADA |
| Category | Tools (or Fun) |
| Language | English (the extension itself is in English, Russian, French and Portuguese; name and description are translated in `extension/_locales`) |
| Icon | `store/images/icon-128.png` (same as `extension/icons/icon128.png`) |
| Screenshots | `store/images/screenshot-1.png` … `screenshot-5.png` (1280×800) |
| Small promo tile | `store/images/promo-small-440x280.png` |
| Marquee promo tile | `store/images/promo-marquee-1400x560.png` (optional) |
| Visibility | **Unlisted** recommended (share the link with ADA players), or Public |
| Privacy policy URL | a public link to `PRIVACY.md` (see the bottom of this file) |

---

## Summary (≤ 132 characters, = manifest description)

> Unofficial helper for ada.aspig.gg: Abyss-style box sorted by cost, costs in draft, ADA 5 ban rules and joker-ban fix.

## Description (English)

Better ADA is an unofficial extension for **ada.aspig.gg**, the PVP draft site of L'Arène des Abysses
(Genshin Impact Spiral Abyss speedrun tournament).

**My box**
• Cards restyled like abyss.darte.gg: square portraits, rarity colours, compact 80px grid
• Sorted by cost from ADA's own balancing sheet (constellation + level 95/100), then rarity and element
• Constellation and level right under each card, cost with synergies (e.g. 55 +5)
• Synergies tab: every synergy of the sheet, whether it's active in your box and why not

**Waiting room & draft**
• Same cards in the ban/pick grid, with both players' constellations and costs (blue = P1, red = P2)
• Draft: only the characters playable on this turn are shown (your pick: yours, your ban: the opponent's),
  sorted by cost
• Picks shown as portraits with constellation, level and cost

**ADA 5 ban rules**
• You can't place more balancing or joker bans than the balancing system grants
• Balancing bans: 5★ only, never the Traveler; joker bans: never a 4★ nor the Traveler
• Clear visual hints: counter, locked cards, a shake and a message when something isn't allowed
• One-click "Reset pre-bans"
• Fix for a site bug: joker bans no longer disappear when balancing bans are confirmed after them

**More**
• Your own widescreen background
• Everything can be switched off in the popup

Better ADA talks to ada.aspig.gg / api.aspig.gg with your existing login and, for the optional Elo badges, downloads gitv.xyz's public player list. It collects no data.
Not affiliated with ada.aspig.gg.

## Description (Russian — optional extra listing)

Better ADA — неофициальное расширение для **ada.aspig.gg**, сайта драфта турнира L'Arène des Abysses
(PVP-спидраны Витой бездны в Genshin Impact).

**Мой бокс**
• Карточки в стиле abyss.darte.gg: квадратные портреты, цвета редкости, компактная сетка 80px
• Сортировка по косту из таблицы балансировки ada (созвездие + уровень 95/100), затем редкость и элемент
• Созвездие и уровень под каждой карточкой, кост с синергиями (например 55 +5)
• Вкладка «Синергии»: все синергии таблицы, активна ли каждая в твоём боксе и почему нет

**Комната ожидания и драфт**
• Такие же карточки в сетке банов и пиков, созвездия и косты обоих игроков (синий — И1, красный — И2)
• На драфте видны только персонажи, доступные в этот ход (твой пик — твои, твой бан — противника), по косту
• Пики — портреты с созвездием, уровнем и костом

**Правила банов ADA 5**
• Нельзя поставить больше банов балансировки и джокеров, чем дала балансировка
• Баны балансировки — только 5★ и не Путешественник; джокеры — не на 4★ и не на Путешественника
• Наглядно: счётчик, заблокированные карточки, встряска и подсказка, если что-то нельзя
• Сброс пребанов одним нажатием
• Исправлен баг сайта: джокер-баны больше не пропадают после банов балансировки

**Ещё**
• Свой широкоформатный фон
• Всё отключается в окне расширения

Расширение обращается к ada.aspig.gg / api.aspig.gg с твоим входом на ada, а для значков Эло скачивает публичный список игроков gitv.xyz. Данные не собирает.
Не связано с ada.aspig.gg.

---

## Privacy practices tab

**Single purpose**
> Improves the interface of ada.aspig.gg (the ADA draft site) and enforces its tournament's ban rules.

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's extension settings (card size, toggles) and their optional custom background image locally. |
| Host `https://ada.aspig.gg/*` | The extension only works on the ADA draft site: it restyles its pages (cards, sorting, costs) and runs a page-context script that reads the site's socket.io messages in the waiting room to fix a joker-ban bug and enforce the ban rules. |
| Host `https://api.aspig.gg/*` | Reads ADA's own data (character list, balancing sheet costs and synergies, sheet list) with the user's existing ADA session, to compute and display costs. |
| Host `https://gitv.xyz/*` | Downloads gitv.xyz's public player list (one GET, no cookies, cached 6 h) from the background script, to show an Elo badge next to ADA players whose pseudo matches. gitv.xyz sends no CORS header, so this can't be done from the content script. Can be switched off in the popup. |
| Background service worker (`src/background.js`) | Only performs the gitv.xyz download above and answers the content script with the cached list. |
| Content script in `world: "MAIN"` (`src/ws-fix.js`) | Needed to read the site's own WebSocket (socket.io) messages, which isolated content scripts can't see. It only sends the site's own messages ("send-joker-ban", "send-balanced-ban", "get-room") for the user's own side, on the user's actions. |

**Remote code**: No, I am not using remote code. (All JavaScript is in the package.)

**Data usage** — tick **none** of the data categories (the extension collects no user data), then certify:
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

## Notes for the reviewer (Distribution / "Notes" field)

> Better ADA is an unofficial helper for ada.aspig.gg (a Genshin Impact tournament draft site; login via Discord
> is required, so a test account can't be provided). It restyles the site and, in the tournament waiting room,
> reads the site's socket.io messages from a MAIN-world content script to (1) re-send the user's joker bans that
> the site's server drops due to a bug, (2) block ban selections that break the published tournament rules, and
> (3) offer a one-click reset of the user's pre-bans. It only ever sends the site's own messages, for the user's
> own side, triggered by the user's actions. No data is collected or sent anywhere else.

---

## Privacy policy URL

The repository is private, so publish `PRIVACY.md` somewhere public, e.g.:
- make the repository public and use `https://github.com/raiymbekzhumatov/better-ada/blob/main/PRIVACY.md`, or
- paste it into a public GitHub gist and use the gist's URL.
