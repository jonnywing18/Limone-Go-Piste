# GoPiste Limone

Find your friends and get Easy, Medium or Hard piste-and-lift routes to them at Limone Piemonte (Riserva Bianca). A private test for about eight people, run as a web app: no app store, no accounts.

## Run it
Needs Node 22 or 24.

    npm install
    npm run dev        # http://localhost:3000
    npm test           # rules, routing, privacy
    npm run build && npm run test:e2e   # real browser, up to eight phones

Phones only allow GPS on an https address, so testing on phones needs it hosted.

## Host it on Render (free)
`render.yaml` sets everything up. In Render: New, Blueprint, choose this repository and branch, Apply. It needs **one** instance: groups live in that server's memory. Free services sleep after 15 minutes without visitors, so the first person each morning waits about a minute.

Other hosts work too: one always-on Node process, `npm ci --include=dev && npm run build`, `npm run start`, and a `GROUP_SECRET`. Serverless hosts such as Vercel won't work, because each request may reach a different copy.

## How it works
| Part | Where |
|---|---|
| Groups, who may see what | `src/server/groupStore.ts` |
| Routing | `src/lib/routing/` |
| Limone map data and its builder | `data-pipeline/` (`npm run data:refresh`) |
| Resort open/closed board | `src/lib/status/parse.ts`, `src/app/api/status/` |
| GPS, sharing, recording | `src/hooks/SessionProvider.tsx`, `src/hooks/useGeolocation.ts` |

There is no database. The server holds each person's latest position only. Each phone carries a signed pass that rebuilds the group if the server restarts.

## Map data
- Lines and altitudes: © OpenStreetMap contributors, Open Database License, read through OpenSkiMap on 28 December 2026. Sharing a changed copy of the data means keeping that licence and credit.
- Piste numbers, ratings and open/closed: riservabianca.it.
- Lift speeds and queues (about 4 minutes for most lifts) are **our estimates**.
- Piste 10 (Seggiovia del Sole), 11, 29, 35, 35a, 40b and the ski-school areas have no survey line in this data, so they aren't routed.
- These joins exist but their exact line is estimated, and the app says "line approximate": top of Cabanaira to Pancani, 26 alta, and the upper parts of 30 and 30a, lower 32a, and the track from 16 to Maneggio.

## Limits
- **GPS only works while GoPiste is on screen.** Phones stop web pages when locked. "Keep screen on" and Pocket mode work around it, at a cost in battery. Only a native app truly fixes it.
- The resort board is read from an ordinary web page. If its layout changes, the app shows "status unknown" instead of guessing.
- After a server restart, a removed person who still has their pass could get back in, and the meeting point and leaderboard reset. End the group and start a new one if that matters.
- Not a safety tool. It doesn't know about avalanche risk, ice, or a lift that stopped five minutes ago.

## Privacy
Only people in the group see positions, and only the latest one. Stopping sharing blocks sending on the phone and deletes the position on the server. Approximate mode moves your marker by up to about 50 m before it leaves the phone. Ending a group, or its expiry, erases it. Day tracks stay on the phone. Feedback comments go to the server's log.
