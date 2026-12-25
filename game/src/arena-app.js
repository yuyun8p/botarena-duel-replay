// BotArena screens: Arena (live duel), Replay, Leaderboard, Version comparison,
// Developer (bot interface + duel-log JSON export/import). Every screen is driven
// by the real engine in duel-engine.js — no hard-coded results, no network.

import {
  runDuel,
  duelSteps,
  exportDuelLogJson,
  importDuelLogJson,
  hashDuelLog,
  START_CAPACITY,
} from "./duel-engine.js";
import { referenceBots, botById, BOT_INTERFACE } from "./reference-bots.js";
import { runRoundRobinLeague, compareBotVersions } from "./league-and-compare.js";

const $ = (id) => document.getElementById(id);
const roster = [...referenceBots];
const params = new URLSearchParams(location.search);

// ---------- shared rendering ----------
function fillBotSelect(select, selectedId) {
  select.innerHTML = roster
    .map((b) => `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${b.name}</option>`)
    .join("");
}
function seedHashHtml(log, showResult = true) {
  return `<span><span class="k">Seed&nbsp;</span><span class="v">${escapeHtml(log.seed)}</span></span>
    <span><span class="k">Duel-log hash&nbsp;</span><span class="v hash">${log.hash}</span></span>
    <span class="muted">${log.botA.name} vs ${log.botB.name}${showResult ? " · " + log.result : ""}</span>`;
}
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
function pips(capacity, colour) {
  let html = '<div class="pips" title="capacity left">';
  for (let i = 0; i < START_CAPACITY; i++)
    html += `<span class="pip ${colour}${i < capacity ? " full" : ""}"></span>`;
  return html + "</div>";
}

/**
 * Render one duel position: stepIndex orders already revealed (0..60).
 * Bot A is always amber, Bot B cyan, whichever seat they hold this leg.
 */
function stageHtml(log, stepIndex) {
  const steps = duelSteps(log);
  const aId = log.botA.id;
  const totals = { [aId]: 0, [log.botB.id]: 0 };
  let capacity = { [aId]: START_CAPACITY, [log.botB.id]: START_CAPACITY };
  for (let k = 0; k < stepIndex; k++) {
    const s = steps[k];
    if (s.orderIndex === 1) capacity = { [aId]: START_CAPACITY, [log.botB.id]: START_CAPACITY };
    if (s.winnerBotId) {
      totals[s.winnerBotId] += s.profit;
      capacity[s.winnerBotId] -= s.size;
    }
  }
  const current = stepIndex > 0 ? steps[stepIndex - 1] : null;
  const next = stepIndex < steps.length ? steps[stepIndex] : null;
  const shown = current ?? next;

  const botCard = (bot, colour) => {
    const bidEntry = current?.bids.find((b) => b.botId === bot.id);
    const seat = shown ? (shown.seat1BotId === bot.id ? 1 : 2) : bot.id === aId ? 1 : 2;
    const won = current && current.winnerBotId === bot.id;
    const bidText = !current
      ? "sealed bid…"
      : bidEntry.bid === null
        ? "PASS"
        : `bid <b>${bidEntry.bid}</b>${bidEntry.valid ? "" : ` <span class="bad">(${bidEntry.reason})</span>`}`;
    return `<div class="botcard ${colour}${won ? " winner" : ""}">
      <div class="bothead"><div class="botname">${bot.name} <span class="muted" style="font-size:15px">Seat ${seat}${seat === 1 ? " · wins ties" : ""}</span></div>
      <div style="text-align:right"><div class="bigscore">${totals[bot.id]}</div><div class="muted" style="font-size:12px">points (both legs)</div></div></div>
      <div class="bidline">${bidText}${won ? ` <span class="good">✔ wins +${current.profit}</span>` : ""}</div>
      ${pips(capacity[bot.id], colour)}
      <div class="muted">capacity left this leg: <b style="color:var(--ink)">${capacity[bot.id]} / ${START_CAPACITY}</b></div>
    </div>`;
  };

  const orderCard = shown
    ? `<div class="ordercard">
        <div class="ord">Leg ${shown.leg} · Order ${shown.orderIndex} / 30</div>
        <div class="size">${shown.size} 📦</div>
        <div class="ceil">needs <b>${shown.size}</b> capacity · ceiling <b>${shown.ceiling}</b> pts</div>
        <div class="muted">cost ${shown.cost} pts (3/unit) · valid bid: ${shown.cost + 1}–${shown.ceiling}</div>
        <div class="muted" style="margin-top:8px">${stepIndex === 0 ? "Press Play or Step" : stepIndex >= 60 ? "Duel finished" : "sealed bids revealed ↓"}</div>
      </div>`
    : "";
  const why = current
    ? `<div class="why"><b>Why:</b> ${current.explanation}</div>`
    : `<div class="why">Both bots see the order size, the ceiling and their own remaining capacity, then bid blind. Lowest valid bid wins.</div>`;
  return `<div class="versus">${botCard(log.botA, "amber")}${orderCard}${botCard(log.botB, "cyan")}</div>${why}`;
}

function stripHtml(log, stepIndex) {
  return duelSteps(log)
    .map((s, k) => {
      const cls = k >= stepIndex ? "" : s.winnerBotId === log.botA.id ? "amber" : s.winnerBotId ? "cyan" : "none";
      return `<span class="cell ${cls}${k === stepIndex - 1 ? " now" : ""}" title="Leg ${s.leg} order ${s.orderIndex}: size ${s.size}, ceiling ${s.ceiling}">${s.size}</span>`;
    })
    .join("");
}

function scoreRaceSvg(log, stepIndex) {
  const steps = duelSteps(log);
  const series = { [log.botA.id]: [0], [log.botB.id]: [0] };
  for (const s of steps) {
    for (const id of Object.keys(series)) series[id].push(series[id].at(-1));
    if (s.winnerBotId) series[s.winnerBotId][series[s.winnerBotId].length - 1] += s.profit;
  }
  const max = Math.max(10, ...series[log.botA.id], ...series[log.botB.id]);
  const W = 1180, H = 120;
  const line = (id, colour) =>
    `<polyline fill="none" stroke="${colour}" stroke-width="3" points="${series[id]
      .slice(0, stepIndex + 1)
      .map((v, i) => `${(i / 60) * W},${H - 8 - (v / max) * (H - 20)}`)
      .join(" ")}"/>`;
  return `<div class="muted">Score race (cumulative points over 60 orders)</div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:54px;background:#0a0f1c;border-radius:10px">
    <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" stroke="#2a3a5f" stroke-dasharray="5 5"/>
    ${line(log.botA.id, "#ffb020")}${line(log.botB.id, "#22c8e5")}</svg>`;
}

// ---------- a steppable duel view (arena + replay share it) ----------
function makeDuelView({ log, render, playButton }) {
  const view = { log, step: 0, timer: null };
  view.show = () => {
    render(view.log, view.step);
    playButton.textContent = view.timer ? "⏸ Pause" : "▶ Play";
  };
  view.setStep = (n) => {
    view.step = Math.max(0, Math.min(60, n));
    if (view.step >= 60) view.pause();
    view.show();
  };
  view.pause = () => {
    clearInterval(view.timer);
    view.timer = null;
  };
  view.togglePlay = (ms) => {
    if (view.timer) view.pause();
    else {
      if (view.step >= 60) view.step = 0;
      view.timer = setInterval(() => view.setStep(view.step + 1), ms);
    }
    view.show();
  };
  return view;
}

// ---------- Arena ----------
let arena;
function newArenaDuel() {
  const botA = botById($("arena-a").value, roster);
  const botB = botById($("arena-b").value, roster);
  const log = runDuel($("arena-seed").value || "arena-7", botA, botB);
  arena?.pause();
  arena = makeDuelView({
    log,
    playButton: $("btn-play"),
    render: (l, step) => {
      $("arena-seedhash").innerHTML = seedHashHtml(l, step >= 60);
      $("arena-stage").innerHTML = stageHtml(l, step);
      $("arena-strip").innerHTML = stripHtml(l, step);
      $("arena-chart").innerHTML = scoreRaceSvg(l, step);
      $("arena-progress").textContent =
        step === 0 ? "order 0 / 60" : `leg ${step > 30 ? 2 : 1} · order ${((step - 1) % 30) + 1} / 30 · ${step} / 60 revealed`;
      $("arena-blurbs").textContent = `${botA.name}: ${botA.blurb}  ${botB.name}: ${botB.blurb}`;
    },
  });
  arena.show();
}

// ---------- Replay ----------
let replay;
function openReplay(log, step = 0) {
  replay?.pause();
  replay = makeDuelView({
    log,
    playButton: $("r-play"),
    render: (l, s) => {
      $("replay-seedhash").innerHTML = seedHashHtml(l);
      $("replay-stage").innerHTML = stageHtml(l, s);
      $("r-slider").value = s;
      $("replay-progress").textContent = `${s} / 60 orders`;
      $("replay-table").innerHTML =
        `<tr><th>Leg</th><th>#</th><th>Size</th><th>Ceiling</th><th>${l.botA.name} bid</th><th>${l.botB.name} bid</th><th>Winner</th><th>Profit</th><th>Why</th></tr>` +
        duelSteps(l)
          .map((r, k) => ({ r, k }))
          .filter(({ k }) => (s === 0 ? k < 13 : Math.abs(k - (s - 1)) <= 6))
          .map(({ r, k }) => {
            const bid = (id) => {
              const e = r.bids.find((b) => b.botId === id);
              return e.bid === null ? "pass" : e.valid ? e.bid : `${e.bid} ✗`;
            };
            const winnerName =
              r.winnerBotId === l.botA.id ? l.botA.name : r.winnerBotId ? l.botB.name : "— nobody";
            return `<tr class="${k === s - 1 ? "now" : ""}"><td>${r.leg}</td><td>${r.orderIndex}</td><td>${r.size}</td><td>${r.ceiling}</td><td>${bid(l.botA.id)}</td><td>${bid(l.botB.id)}</td><td>${winnerName}</td><td>${r.profit ? "+" + r.profit : "0"}</td><td class="muted">${r.explanation}</td></tr>`;
          })
          .join("");
    },
  });
  replay.setStep(step);
}

// ---------- Leaderboard ----------
function runLeague() {
  const count = Math.max(1, Math.min(40, Number($("league-seeds").value) || 10));
  const seeds = Array.from({ length: count }, (_, i) => `league-${i + 1}`);
  const { rows, matches } = runRoundRobinLeague(roster, seeds);
  $("league-note").textContent =
    `${roster.length} bots · every pair on ${count} seeds in both seat orders = ${matches.length} duels (${matches.length * 60} orders). ` +
    `Each duel already swaps seats between legs. Points: 3 win / 1 draw.`;
  const medals = ["🥇", "🥈", "🥉"];
  $("league-podium").innerHTML =
    `<div class="podium">` +
    rows
      .slice(0, 3)
      .map(
        (r, i) =>
          `<div class="pod"><div class="medal">${medals[i]}</div><div class="nm">${r.bot.name}</div><div class="pts">${r.points} pts</div><div class="muted">${r.wins}W · ${r.draws}D · ${r.losses}L · avg ${r.avgScore.toFixed(1)}</div></div>`,
      )
      .join("") +
    `</div>`;
  $("league-table").innerHTML =
    `<tr><th>#</th><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League points</th><th>Avg score / duel</th><th>Score for–against</th><th>Strategy</th></tr>` +
    rows
      .map(
        (r, i) =>
          `<tr><td>${i + 1}</td><td><b>${r.bot.name}</b></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td><td>${r.scoreFor}–${r.scoreAgainst}</td><td class="muted">${r.bot.blurb}</td></tr>`,
      )
      .join("");
}

// ---------- Version comparison ----------
function runCompare() {
  const versionX = botById($("cmp-x").value, roster);
  const versionY = botById($("cmp-y").value, roster);
  const opponents = roster.filter((b) => b.id !== versionX.id && b.id !== versionY.id).slice(0, 3);
  const count = Math.max(1, Math.min(30, Number($("cmp-count").value) || 8));
  const seeds = Array.from({ length: count }, (_, i) => `${$("cmp-seed").value || "cmp"}-${i + 1}`);
  const cmp = compareBotVersions(versionX, versionY, opponents, seeds);
  const verdict =
    cmp.diff === 0
      ? "Dead even on identical tasks."
      : `${cmp.diff > 0 ? versionY.name : versionX.name} scores ${Math.abs(cmp.diff)} more points on identical tasks.`;
  $("cmp-summary").innerHTML = `<div class="seedhash">
    <span><span class="k">${versionX.name} total&nbsp;</span><span class="v">${cmp.totalX}</span></span>
    <span><span class="k">${versionY.name} total&nbsp;</span><span class="v hash">${cmp.totalY}</span></span>
    <span><span class="k">Difference (Y − X)&nbsp;</span><span class="v" style="color:var(--green)">${cmp.diff > 0 ? "+" : ""}${cmp.diff}</span></span>
    <span class="muted">${verdict} Same 3 opponents (${opponents.map((o) => o.name).join(", ")}), same ${count} seeds, ${cmp.duelsEach} duels each. Duel wins: X ${cmp.winsX} · Y ${cmp.winsY}. ${cmp.changedOrders.length} orders changed outcome.</span></div>`;
  $("cmp-table").innerHTML =
    `<tr><th>Opponent (same seeds)</th><th>${versionX.name} scored</th><th>${versionY.name} scored</th><th>Diff Y−X</th><th>Opponent vs X</th><th>Opponent vs Y</th></tr>` +
    cmp.perOpponent
      .map(
        (r) =>
          `<tr><td><b>${r.opponent.name}</b></td><td>${r.scoreX}</td><td>${r.scoreY}</td><td><b class="${r.diff >= 0 ? "good" : "bad"}">${r.diff > 0 ? "+" : ""}${r.diff}</b></td><td>${r.oppScoreVsX}</td><td>${r.oppScoreVsY}</td></tr>`,
      )
      .join("");
  $("cmp-changed").innerHTML =
    `<tr><th>Opponent</th><th>Seed</th><th>Leg·#</th><th>Size</th><th>Ceiling</th><th>${versionX.name} bid → outcome</th><th>${versionY.name} bid → outcome</th><th>Δ profit</th></tr>` +
    cmp.changedOrders
      .slice(0, 120)
      .map(
        (c) =>
          `<tr><td>${c.opponentName}</td><td>${escapeHtml(c.seed)}</td><td>${c.leg}·${c.orderIndex}</td><td>${c.size}</td><td>${c.ceiling}</td><td>${c.xBid} → ${c.xOutcome}</td><td>${c.yBid} → ${c.yOutcome}</td><td class="${c.delta >= 0 ? "good" : "bad"}">${c.delta > 0 ? "+" : ""}${c.delta}</td></tr>`,
      )
      .join("");
}

// ---------- Developer: custom bot + log export/import ----------
function addCustomBot() {
  const name = $("custom-name").value.trim() || "My Bot";
  try {
    const bidFn = new Function("state", $("custom-code").value);
    const probe = { orderIndex: 1, ordersLeft: 30, size: 2, ceiling: 20, cost: 6, capacityLeft: 24, ownScore: 0, seat: 1, leg: 1, rng: () => 0.5 };
    bidFn(probe); // smoke test before it can break a duel
    const bot = {
      id: "custom-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name,
      blurb: "Your custom bot (added on the Developer page).",
      bid: bidFn,
    };
    const existing = roster.findIndex((b) => b.id === bot.id);
    if (existing >= 0) roster[existing] = bot;
    else roster.push(bot);
    refreshPickers();
    $("custom-msg").innerHTML = `<span class="good">✔ ${escapeHtml(name)} added — pick it in Arena, Replay, Leaderboard or Compare.</span>`;
  } catch (err) {
    $("custom-msg").innerHTML = `<span class="bad">✗ ${escapeHtml(err.message)}</span>`;
  }
}

function refreshPickers() {
  fillBotSelect($("arena-a"), $("arena-a").value || "taktik-v2");
  fillBotSelect($("arena-b"), $("arena-b").value || "marge");
  fillBotSelect($("replay-a"), $("replay-a").value || "taktik-v2");
  fillBotSelect($("replay-b"), $("replay-b").value || "marge");
  fillBotSelect($("cmp-x"), $("cmp-x").value || "taktik-v1");
  fillBotSelect($("cmp-y"), $("cmp-y").value || "taktik-v2");
}

// ---------- wiring ----------
$("rules-strip").innerHTML = [
  "<b>30</b> orders/leg · size <b>1–5</b> · ceiling <b>8–28</b>",
  "<b>24</b> capacity per bot per leg",
  "cost <b>3</b>/unit · bid &gt; cost, ≤ ceiling",
  "<b>lowest</b> valid bid wins · <b>Seat 1</b> wins ties",
  "winner earns <b>bid − cost</b>",
  "played <b>twice, seats swapped</b>",
]
  .map((r) => `<span class="rule">${r}</span>`)
  .join("");

$("tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-screen]");
  if (!btn) return;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b === btn));
  document.querySelectorAll("section.screen").forEach((s) =>
    s.classList.toggle("on", s.id === `screen-${btn.dataset.screen}`),
  );
});
function showScreen(name) {
  document.querySelector(`#tabs button[data-screen="${name}"]`)?.click();
}

refreshPickers();
$("dev-interface").textContent = BOT_INTERFACE;
newArenaDuel();
openReplay(runDuel("arena-7", botById("taktik-v2", roster), botById("marge", roster)), 0);
runLeague();
runCompare();

$("arena-new").onclick = newArenaDuel;
$("btn-step").onclick = () => arena.setStep(arena.step + 1);
$("btn-back").onclick = () => arena.setStep(arena.step - 1);
$("btn-end").onclick = () => arena.setStep(60);
$("btn-play").onclick = () => arena.togglePlay(Number($("speed").value));
$("replay-load").onclick = () => {
  $("replay-verdict").textContent = "";
  openReplay(
    runDuel($("replay-seed").value || "arena-7", botById($("replay-a").value, roster), botById($("replay-b").value, roster)),
    0,
  );
};
$("replay-verify").onclick = () => {
  const log = replay.log;
  const rerun = runDuel(log.seed, botById(log.botA.id, roster), botById(log.botB.id, roster));
  const ok = rerun.hash === log.hash && hashDuelLog(log) === log.hash;
  $("replay-verdict").innerHTML = ok
    ? `<span class="good">✔ Re-ran seed “${escapeHtml(log.seed)}”: identical log, hash ${log.hash} verified.</span>`
    : `<span class="bad">✗ Hash mismatch on re-run.</span>`;
};
$("r-step").onclick = () => replay.setStep(replay.step + 1);
$("r-back").onclick = () => replay.setStep(replay.step - 1);
$("r-play").onclick = () => replay.togglePlay(450);
$("r-slider").oninput = (e) => replay.setStep(Number(e.target.value));
$("league-run").onclick = runLeague;
$("cmp-run").onclick = runCompare;
$("custom-add").onclick = addCustomBot;
$("log-export").onclick = () => {
  $("log-json").value = exportDuelLogJson(arena.log);
  $("log-msg").innerHTML = `<span class="good">✔ Exported ${arena.log.botA.name} vs ${arena.log.botB.name}, seed “${escapeHtml(arena.log.seed)}”, hash ${arena.log.hash}.</span>`;
};
$("log-download").onclick = () => {
  if (!$("log-json").value) $("log-export").click();
  const url = URL.createObjectURL(new Blob([$("log-json").value], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `botarena-duel-${arena.log.seed}.json`;
  a.click();
  URL.revokeObjectURL(url);
};
$("log-import").onclick = () => {
  try {
    const log = importDuelLogJson($("log-json").value);
    openReplay(log, 0);
    showScreen("replay");
    $("replay-verdict").innerHTML = `<span class="good">✔ Imported log verified against hash ${log.hash}.</span>`;
  } catch (err) {
    $("log-msg").innerHTML = `<span class="bad">✗ ${escapeHtml(err.message)}</span>`;
  }
};

// Screenshot / deep-link states: ?shot=arena|replay|leaderboard|compare&seed=…
const shot = params.get("shot");
if (shot) {
  const seed = params.get("seed") || "arena-7";
  if (shot === "arena") {
    $("arena-seed").value = seed;
    newArenaDuel();
    arena.setStep(14);
  } else if (shot === "replay") {
    $("replay-seed").value = seed;
    openReplay(runDuel(seed, botById("taktik-v2", roster), botById("marge", roster)), 44);
    showScreen("replay");
  } else if (shot === "leaderboard") {
    showScreen("leaderboard");
  } else if (shot === "compare") {
    showScreen("compare");
  }
}
