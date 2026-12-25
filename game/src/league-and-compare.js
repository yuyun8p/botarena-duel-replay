// Leaderboard (round-robin) and version comparison, both driven by runDuel.
// No hard-coded results anywhere: every number below is computed from real duels.

import { runDuel, duelSteps } from "./duel-engine.js";

/**
 * Round-robin of all built-in bots: each pair meets on every seed in BOTH seat
 * orders (A starts in Seat 1, then B does). Each single duel already swaps seats
 * between its two legs, so the league is fully seat-balanced.
 * League points: 3 per win, 1 per draw. Sorted by points, then average score.
 */
export function runRoundRobinLeague(bots, seeds) {
  const table = new Map(
    bots.map((b) => [
      b.id,
      { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 },
    ]),
  );
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [home, away] of [
          [bots[i], bots[j]],
          [bots[j], bots[i]],
        ]) {
          const log = runDuel(seed, home, away);
          matches.push({
            seed: String(seed),
            homeId: home.id,
            awayId: away.id,
            totalHome: log.totalA,
            totalAway: log.totalB,
            hash: log.hash,
          });
          const h = table.get(home.id);
          const a = table.get(away.id);
          h.played++;
          a.played++;
          h.scoreFor += log.totalA;
          h.scoreAgainst += log.totalB;
          a.scoreFor += log.totalB;
          a.scoreAgainst += log.totalA;
          if (log.totalA === log.totalB) {
            h.draws++;
            a.draws++;
            h.points += 1;
            a.points += 1;
          } else if (log.totalA > log.totalB) {
            h.wins++;
            a.losses++;
            h.points += 3;
          } else {
            a.wins++;
            h.losses++;
            a.points += 3;
          }
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, avgScore: r.played ? r.scoreFor / r.played : 0 }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.bot.name.localeCompare(y.bot.name));
  return { rows, matches, seeds: seeds.map(String) };
}

/**
 * Version comparison: version X and version Y each face the SAME three opponents
 * on the SAME seeds. Reports totals, the difference, and every order whose
 * outcome changed between the X duel and the Y duel (winner or profit).
 */
export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;

  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppScoreVsX = 0;
    let oppScoreVsY = 0;
    for (const seed of seeds) {
      const duelX = runDuel(seed, versionX, opponent);
      const duelY = runDuel(seed, versionY, opponent);
      scoreX += duelX.totalA;
      oppScoreVsX += duelX.totalB;
      scoreY += duelY.totalA;
      oppScoreVsY += duelY.totalB;
      if (duelX.totalA > duelX.totalB) winsX++;
      if (duelY.totalA > duelY.totalB) winsY++;

      const stepsX = duelSteps(duelX);
      const stepsY = duelSteps(duelY);
      for (let k = 0; k < stepsX.length; k++) {
        const x = stepsX[k];
        const y = stepsY[k];
        // Compare from the version bot's point of view: did it win, and for how much?
        const xWon = x.winnerBotId === versionX.id;
        const yWon = y.winnerBotId === versionY.id;
        const xProfit = xWon ? x.profit : 0;
        const yProfit = yWon ? y.profit : 0;
        if (xWon !== yWon || xProfit !== yProfit) {
          changedOrders.push({
            opponentName: opponent.name,
            seed: String(seed),
            leg: x.leg,
            orderIndex: x.orderIndex,
            size: x.size,
            ceiling: x.ceiling,
            xBid: bidOf(x, versionX.id),
            yBid: bidOf(y, versionY.id),
            opponentBidVsX: bidOf(x, opponent.id),
            opponentBidVsY: bidOf(y, opponent.id),
            xOutcome: xWon ? `won +${xProfit}` : "lost/passed",
            yOutcome: yWon ? `won +${yProfit}` : "lost/passed",
            delta: yProfit - xProfit,
          });
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, oppScoreVsX, oppScoreVsY, diff: scoreY - scoreX });
  }

  return {
    versionX,
    versionY,
    opponents,
    seeds: seeds.map(String),
    perOpponent,
    totalX,
    totalY,
    diff: totalY - totalX,
    winsX,
    winsY,
    duelsEach: opponents.length * seeds.length,
    changedOrders,
  };
}

function bidOf(step, botId) {
  const entry = step.bids.find((b) => b.botId === botId);
  return entry && entry.bid !== null ? entry.bid : "pass";
}
