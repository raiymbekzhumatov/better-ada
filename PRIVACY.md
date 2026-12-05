# Better ADA — Privacy Policy

_Last updated: December 5, 2026_

Better ADA is an unofficial browser extension that improves the interface of the PVP draft site
**ada.aspig.gg** (L'Arène des Abysses). It is not affiliated with ada.aspig.gg or its organizers.

## What the extension accesses

- **Pages on ada.aspig.gg**: the extension changes how they look (cards, sorting, costs, synergies) and reads
  what is shown on them.
- **ADA's own data from api.aspig.gg**, with your existing ADA login: the character list, the active balancing
  sheet (costs and synergies) and the list of sheets. These requests go to ADA's servers only, exactly like the
  site's own requests.
- **ADA's live connection (socket.io) on ada.aspig.gg**: the extension reads the messages the site exchanges
  with its server in the waiting room, to:
  - re-send your joker bans when ADA's server drops them after balancing bans are confirmed;
  - block ban selections that break the ADA 5 rules (more bans than granted, 4★ or Traveler bans);
  - reset your pre-bans when you click "Reset pre-bans".
  It only sends the same messages the site's own buttons send, and only for your own side.
- **gitv.xyz's public player list** (`https://gitv.xyz/api/v1/players?scope=all`), only if "Эло игроков с
  gitv.xyz" is on in the popup: a plain GET without cookies, to show the Elo of players whose ADA pseudo
  matches a gitv.xyz player. Nothing about you or ADA is sent to gitv.xyz; the list is cached locally for 6 hours.
- **Invite links**: the room name you share goes into the link itself; opening it keeps the name in the tab's
  session storage until the extension joins the room.

## What the extension stores

Only in your browser (`chrome.storage`):
- your extension settings (card size, toggles);
- the custom background image you choose, if any;
- weapon-points and referee sheets you fill on the end-of-draft screen;
- the cached gitv.xyz player list (names and Elo, public data).

## What the extension does not do

- It does not collect, sell or share any personal data.
- It does not send any data to the developer or to any third party. It talks to ada.aspig.gg / api.aspig.gg
  as part of the site's normal operation, and only downloads gitv.xyz's public player list (nothing is sent).
- It does not use analytics, tracking or advertising.
- It does not run on any other website (gitv.xyz is only downloaded from, never modified).

## Contact

Questions: open an issue on the project's GitHub repository (raiymbekzhumatov/better-ada).
