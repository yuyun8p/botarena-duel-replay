// BotArena duel engine — sealed-bid delivery orders, exactly as the brief states:
// 30 orders (size 1-5, price ceiling 8-28), each bot starts every leg with 24 capacity,
// cost is 3 points per capacity unit, a valid bid is an integer above cost and at or
// below the ceiling from a bot with enough capacity, the lowest valid bid wins, equal
// bids go to the fixed seat priority (Seat 1), the winner spends the capacity and earns
// bid minus cost, and the whole order sequence is played twice with the seats swapped.
// Everything is a pure function of (seed, botA, botB): same inputs, same log, same hash.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 1; // fixed: on equal valid bids, Seat 1 wins the order

/** Deterministic 32-bit hash of any seed text, so seeds can be words or numbers. */
export function hashSeedText(seed) {
  let h = 2166136261 >>> 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small fast seeded PRNG (mulberry32). Never Math.random: replays must match. */
export function seededRandom(seed) {
  let a = hashSeedText(seed);
  return function nextRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 delivery orders for a seed: size 1-5 capacity, ceiling 8-28 points. */
export function generateOrders(seed) {
  const rng = seededRandom(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

/** Why a bid counts or not. Returns { valid, reason } — the replay shows this text. */
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not an integer` };
  if (capacityLeft < order.size)
    return { valid: false, reason: `only ${capacityLeft} capacity left, order needs ${order.size}` };
  if (bid <= orderCost(order))
    return { valid: false, reason: `bid ${bid} is not above cost ${orderCost(order)}` };
  if (bid > order.ceiling)
    return { valid: false, reason: `bid ${bid} is above the ceiling ${order.ceiling}` };
  return { valid: true, reason: "valid" };
}

/**
 * One leg: both bots bid on the same 30 orders from fixed seats.
 * seat1Bot / seat2Bot are bot objects { id, name, bid(visibleState) }.
 * A bot only ever sees its own remaining capacity, never the opponent's bid.
 */
export function playLeg(seed, leg, orders, seat1Bot, seat2Bot) {
  const seats = [
    { seat: 1, bot: seat1Bot, capacity: START_CAPACITY, score: 0, won: 0 },
    { seat: 2, bot: seat2Bot, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  // Each bot gets its own seeded stream, keyed by bot id + leg, so a seeded-random
  // bot replays identically and seat swaps do not reshuffle its luck unfairly.
  for (const s of seats) s.rng = seededRandom(`bot:${seed}:${leg}:${s.bot.id}`);

  const rounds = orders.map((order, i) => {
    const bids = seats.map((s) => {
      const visibleState = {
        orderIndex: i + 1,
        ordersLeft: ORDERS_PER_LEG - i,
        size: order.size,
        ceiling: order.ceiling,
        cost: orderCost(order),
        capacityLeft: s.capacity,
        ownScore: s.score,
        seat: s.seat,
        leg,
        rng: s.rng,
      };
      let bid = null;
      try {
        bid = s.bot.bid(visibleState);
      } catch {
        bid = null; // a throwing bot passes; the duel never crashes
      }
      const judged = judgeBid(bid, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, bid: bid ?? null, ...judged };
    });

    const valid = bids.filter((b) => b.valid);
    let winner = null;
    let explanation;
    if (valid.length === 0) {
      explanation =
        bids.every((b) => b.bid === null)
          ? "Both bots passed, so the order goes to nobody."
          : "No valid bid, so the order goes to nobody.";
    } else if (valid.length === 1) {
      winner = valid[0];
      const other = bids.find((b) => b.seat !== winner.seat);
      explanation = `Only ${nameOf(seats, winner)} made a valid bid (${other.reason}), so it wins at ${winner.bid}.`;
    } else if (valid[0].bid === valid[1].bid) {
      winner = valid.find((b) => b.seat === SEAT_PRIORITY);
      explanation = `Equal bids of ${winner.bid}: fixed seat priority gives the order to Seat ${SEAT_PRIORITY} (${nameOf(seats, winner)}).`;
    } else {
      winner = valid[0].bid < valid[1].bid ? valid[0] : valid[1];
      const loser = valid.find((b) => b.seat !== winner.seat);
      explanation = `${nameOf(seats, winner)} bid lower (${winner.bid} < ${loser.bid}) and wins, earning ${winner.bid} - ${orderCost(order)} = ${winner.bid - orderCost(order)} points.`;
    }

    let profit = 0;
    if (winner) {
      const s = seats[winner.seat - 1];
      profit = winner.bid - orderCost(order);
      s.capacity -= order.size;
      s.score += profit;
      s.won += 1;
    }
    return {
      leg,
      orderIndex: i + 1,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      bids,
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.botId : null,
      winningBid: winner ? winner.bid : null,
      profit,
      explanation,
      capacityAfter: seats.map((s) => s.capacity),
      scoreAfter: seats.map((s) => s.score),
    };
  });

  return {
    leg,
    seat1BotId: seat1Bot.id,
    seat2BotId: seat2Bot.id,
    rounds,
    score: seats.map((s) => s.score),
    capacityLeft: seats.map((s) => s.capacity),
    ordersWon: seats.map((s) => s.won),
  };
}

function nameOf(seats, bidEntry) {
  return seats[bidEntry.seat - 1].bot.name;
}

/**
 * A full duel: the order sequence played twice, seats swapped for leg 2,
 * each bot starting each leg with a fresh 24 capacity. Higher total wins.
 */
export function runDuel(seed, botA, botB) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(seed, 1, orders, botA, botB);
  const leg2 = playLeg(seed, 2, orders, botB, botA); // seats swapped
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const log = {
    format: "botarena-duel-log/v1",
    seed: String(seed),
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    seatPriority: SEAT_PRIORITY,
    orders,
    legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    totalA,
    totalB,
    winnerBotId: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
    result:
      totalA === totalB
        ? `Draw ${totalA}-${totalB}`
        : `${totalA > totalB ? botA.name : botB.name} wins ${Math.max(totalA, totalB)}-${Math.min(totalA, totalB)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Short stable hash of the whole duel log (FNV-1a over canonical JSON). */
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = canonicalJson(rest);
  let h1 = 2166136261 >>> 0;
  let h2 = 42424242 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 16777619);
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 2654435761);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, "0") + "-" + (h2 >>> 0).toString(16).padStart(8, "0")
  );
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}

/** Developer page: export a full duel log as pretty JSON text. */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/** Developer page: import a duel log, verifying its hash before trusting it. */
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.format !== "botarena-duel-log/v1") throw new Error("Not a botarena-duel-log/v1 file.");
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error("Log must hold two legs.");
  const recomputed = hashDuelLog(log);
  if (log.hash && log.hash !== recomputed)
    throw new Error(`Hash mismatch: log says ${log.hash}, recomputed ${recomputed}.`);
  log.hash = recomputed;
  return log;
}

/** Flatten a duel into 60 replay steps (leg 1 orders 1-30, then leg 2 orders 1-30). */
export function duelSteps(log) {
  const steps = [];
  for (const leg of log.legs)
    for (const round of leg.rounds)
      steps.push({ ...round, seat1BotId: leg.seat1BotId, seat2BotId: leg.seat2BotId });
  return steps;
}
