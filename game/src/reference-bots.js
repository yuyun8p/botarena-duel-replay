// The bot interface and the built-in reference bots.
//
// A bot is a plain object { id, name, blurb, bid(visibleState) }.
// bid() receives ONLY what the rules let it see — the order size, the price
// ceiling, its own remaining capacity (plus order position, seat, leg and a
// seeded rng stream) — and returns one hidden integer bid, or null to pass.
// A bid counts only if it is above cost (3 per unit), at or below the ceiling,
// and the bot still has the capacity. Lowest valid bid wins; Seat 1 wins ties.
//
// To add your own bot: copy one entry below, change id/name, write bid(state),
// and add it to referenceBots. Keep it deterministic (use state.rng, never
// Math.random) or replays of its duels will not reproduce.

export const BOT_INTERFACE = `// visibleState = {
//   orderIndex, ordersLeft,   // 1..30, counting this order
//   size, ceiling, cost,      // capacity units, max price, 3 * size
//   capacityLeft, ownScore,   // your remaining capacity and score this leg
//   seat, leg,                // 1 or 2 (Seat 1 wins ties), leg 1 or 2
//   rng,                      // seeded () => [0,1), deterministic per duel
// }
// Return an integer bid, or null to pass.
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  blurb: "Bids cost + 2 per unit, passes on thin orders.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const bid = state.cost + 2 * state.size;
    return bid <= state.ceiling ? bid : null;
  },
};`;

const clampBid = (bid, state) =>
  bid > state.cost && bid <= state.ceiling && state.capacityLeft >= state.size ? bid : null;

export const sprintBot = {
  id: "sprint",
  name: "Sprint",
  blurb: "Bids cost + 1 to win volume. Fills its 24 capacity fast, thin profit per order.",
  bid(state) {
    return clampBid(state.cost + 1, state);
  },
};

export const margeBot = {
  id: "marge",
  name: "Marge",
  blurb: "Bids for margin: cost + 3 per unit.",
  bid(state) {
    if (state.ceiling < state.cost + 2 * state.size) return null;
    return clampBid(Math.min(state.ceiling, state.cost + 3 * state.size), state);
  },
};

export const dichteBot = {
  id: "dichte",
  name: "Dichte",
  blurb: "Value-density greedy: only chases orders paying well per capacity unit.",
  bid(state) {
    const density = (state.ceiling - state.cost) / state.size;
    if (density < 2.2) return null;
    return clampBid(state.cost + Math.ceil(1.6 * state.size), state);
  },
};

export const taktikV1Bot = {
  id: "taktik-v1",
  name: "Taktik v1",
  blurb: "First version: flat cost + 2 per unit, no sense of time or scarcity.",
  bid(state) {
    return clampBid(state.cost + 2 * state.size, state);
  },
};

export const taktikV2Bot = {
  id: "taktik-v2",
  name: "Taktik v2",
  blurb: "Adapts margin to remaining capacity per order left.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const density = (state.ceiling - state.cost) / state.size;
    const capacityPerOrder = state.capacityLeft / state.ordersLeft;
    if (capacityPerOrder < 0.8 && density < 2.5) return null; // save room for better orders
    const marginPerUnit = capacityPerOrder > 2 ? 1.2 : capacityPerOrder > 1.2 ? 2 : 2.8;
    const bid = state.cost + Math.max(1, Math.round(marginPerUnit * state.size));
    return clampBid(bid, state);
  },
};

export const sparsamBot = {
  id: "sparsam",
  name: "Sparsam",
  blurb: "Conservative: keeps a capacity reserve, only bids on rich ceilings.",
  bid(state) {
    const reserve = state.ordersLeft > 10 ? 6 : 0;
    if (state.capacityLeft - state.size < reserve) return null;
    if (state.ceiling < state.cost + 3 * state.size) return null;
    return clampBid(state.cost + 2 * state.size + 1, state);
  },
};

export const zufallFixBot = {
  id: "zufall-fix",
  name: "Zufall-fix",
  blurb: "Seeded pseudo-random bids (state.rng), so its duels still replay exactly.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    if (state.rng() < 0.15) return null;
    const low = state.cost + 1;
    if (low > state.ceiling) return null;
    return low + Math.floor(state.rng() * (state.ceiling - low + 1));
  },
};

export const referenceBots = [
  sprintBot,
  margeBot,
  dichteBot,
  taktikV1Bot,
  taktikV2Bot,
  sparsamBot,
  zufallFixBot,
];

export function botById(id, roster = referenceBots) {
  return roster.find((b) => b.id === id) ?? roster[0];
}
