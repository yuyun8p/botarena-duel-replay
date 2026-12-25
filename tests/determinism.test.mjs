// Headless checks: node tests/determinism.test.mjs
// 1) Same seed + same bots => byte-identical duel log and hash, run twice.
// 2) Rules: 30 orders/leg, size 1-5, ceiling 8-28, capacity never negative,
//    profit = bid - cost, Seat 1 wins ties, legs swap seats, totals add up.
// 3) Export/import round-trip verifies the hash; a tampered log is rejected.
// 4) League and version comparison run on the real engine.
import assert from "node:assert";
import {
  runDuel, duelSteps, exportDuelLogJson, importDuelLogJson, generateOrders,
} from "../game/src/duel-engine.js";
import { referenceBots, botById } from "../game/src/reference-bots.js";
import { runRoundRobinLeague, compareBotVersions } from "../game/src/league-and-compare.js";

const a = botById("taktik-v2");
const b = botById("zufall-fix"); // seeded-random bot: the hardest determinism case
const run1 = runDuel("arena-7", a, b);
const run2 = runDuel("arena-7", a, b);
assert.equal(JSON.stringify(run1), JSON.stringify(run2), "same seed must give identical log");
assert.equal(run1.hash, run2.hash);
console.log(`determinism OK: seed arena-7, ${a.name} vs ${b.name}, ${run1.result}, hash ${run1.hash} (identical across two runs)`);

for (const seed of ["arena-7", "1", "xyz", "league-3"]) {
  const orders = generateOrders(seed);
  assert.equal(orders.length, 30);
  for (const o of orders) {
    assert.ok(o.size >= 1 && o.size <= 5, `size ${o.size}`);
    assert.ok(o.ceiling >= 8 && o.ceiling <= 28, `ceiling ${o.ceiling}`);
  }
  const log = runDuel(seed, botById("sprint"), botById("marge"));
  assert.equal(log.legs[0].seat1BotId, "sprint");
  assert.equal(log.legs[1].seat1BotId, "marge", "leg 2 seats swapped");
  assert.equal(log.totalA, log.legs[0].score[0] + log.legs[1].score[1]);
  for (const step of duelSteps(log)) {
    assert.ok(step.capacityAfter.every((c) => c >= 0 && c <= 24));
    if (step.winnerBotId) assert.equal(step.profit, step.winningBid - step.cost);
    const valid = step.bids.filter((x) => x.valid);
    if (valid.length === 2 && valid[0].bid === valid[1].bid)
      assert.equal(step.winnerSeat, 1, "Seat 1 wins equal bids");
    if (valid.length === 0) assert.equal(step.winnerBotId, null, "no valid bid => nobody");
  }
}
console.log("rules OK: orders, seat swap, capacity, profit, tie priority, no-bid orders");

const exported = exportDuelLogJson(run1);
assert.equal(importDuelLogJson(exported).hash, run1.hash);
assert.throws(() => importDuelLogJson(exported.replace('"totalA": ' + run1.totalA, '"totalA": 999')), /Hash mismatch/);
console.log("export/import OK: round-trip verified, tampered log rejected");

const league = runRoundRobinLeague(referenceBots, [1, 2, 3]);
assert.equal(league.matches.length, 21 * 3 * 2);
assert.ok(league.rows.every((r) => r.played === 36 && r.wins + r.draws + r.losses === 36));
console.log("league OK:", league.rows.map((r) => `${r.bot.name} ${r.points}`).join(" · "));

const cmp = compareBotVersions(botById("taktik-v1"), botById("taktik-v2"),
  [botById("sprint"), botById("marge"), botById("zufall-fix")], [1, 2, 3, 4]);
assert.equal(cmp.diff, cmp.totalY - cmp.totalX);
assert.ok(cmp.changedOrders.length > 0);
console.log(`compare OK: Taktik v1 ${cmp.totalX} vs v2 ${cmp.totalY} (diff ${cmp.diff}), ${cmp.changedOrders.length} changed orders`);
console.log("ALL TESTS PASS");
