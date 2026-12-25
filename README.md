# botarena-duel-replay
[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yuyun8p/botarena-duel-replay/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yuyun8p/botarena-duel-replay/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two bot strategies compete in
sealed-bid delivery-order duels; developers watch a duel live, replay a loss order by order,
and compare two versions of their own bot on identical tasks. Static files only, no network
request, no build step.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders** per leg. Each order needs **1–5 capacity** units
  and pays at most **8–28 points** (its price ceiling).
- Each bot starts each leg with **24 capacity** units.
- On every order both bots see the order size, the price ceiling and **their own** remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above the bot's cost (3 points per capacity unit)**, **not
  above the ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins**; on equal bids the fixed seat priority decides (**Seat 1**,
  shown in the app). An order with no valid bid goes to nobody.
- The winner spends the capacity and earns **its own bid minus its cost**.
- Every order sequence is played **twice with the seats swapped** (fresh 24 capacity each
  leg). The higher total score wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose Bot A, Bot B and a seed; play, pause, step forward/back
   through all 60 orders with both bids, the winner, capacity pips, running score, an
   order strip and a score-race chart. Seed and duel-log hash are shown large.
2. **Replay** — open any finished duel from its seed (or import its JSON log), step/slider
   through every order, read *why* each order was won or lost, and re-run to verify the hash.
3. **Leaderboard** — round-robin of all built-in bots: every pair on the chosen seeds in
   both seat orders, with wins/draws/losses, league points (3 per win, 1 per draw) and
   average score.
4. **Version comparison** — run version X and version Y against the same three opponents on
   the same seeds; see the total difference, per-opponent split, and every order whose
   outcome changed.
5. **Developer** — the bot interface, a paste-your-own-bot tester that adds it to the
   roster, and JSON export/import of a full duel log (import verifies the hash).

## Built-in bots (all deterministic)

Sprint (cost+1 volume), Marge (margin), Dichte (value-density greedy), Taktik v1 (flat
margin), Taktik v2 (adapts to remaining capacity per order left), Sparsam (conservative
reserve) and Zufall-fix (seeded pseudo-random via `state.rng`).

## Determinism

Orders and each bot's random stream derive from the seed (mulberry32); there is no
`Math.random`, clock or network anywhere. Same seed + same two bots ⇒ byte-identical duel
log and the same short hash, shown on the Arena and Replay screens.
Proof: `node tests/determinism.test.mjs`.

## How to open the app

```sh
node serve.ts            # then open http://localhost:8080
# or any static server over game/, e.g. python3 -m http.server --directory game
```

`game/index.html` is the entry point; it loads plain ES modules from `game/src/`
(`duel-engine.js`, `reference-bots.js`, `league-and-compare.js`, `arena-app.js`).
Deep links for screenshots: `?shot=arena|replay|leaderboard|compare&seed=arena-7`.

## Bot interface — how to add a bot

A bot is a JavaScript object with a `bid(visibleState)` function. It receives only what the
rules let it see and returns one integer bid or `null` to pass:

```js
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  blurb: "Bids cost + 2 per unit, passes on thin orders.",
  bid(state) {
    // state: { orderIndex, ordersLeft, size, ceiling, cost,
    //          capacityLeft, ownScore, seat, leg, rng }
    if (state.capacityLeft < state.size) return null;
    const bid = state.cost + 2 * state.size;
    return bid <= state.ceiling ? bid : null;
  },
};
```

Add it to `referenceBots` in `game/src/reference-bots.js`, or paste a `bid(state)` body on
the Developer page to try it immediately. Use `state.rng()` for randomness, never
`Math.random`, or the bot's replays will not reproduce.

## Repository layout

- `game/` — the app (static, opens directly, no build step)
- `main.ts` — Node 22 entry program: copies `game/` + `screenshots/` to `/output` and
  writes `dossier.json` with the vendored make.fun library (`vendor/makefun-game.ts`)
- `serve.ts` — tiny local static server
- `screenshots/` — 1-arena, 2-replay, 3-leaderboard, 4-compare (real captures, 1280×800)
- `tests/determinism.test.mjs` — headless determinism + rules checks

## License

MIT — see `LICENSE`. No third-party libraries are used.
