// AI skips: candidate shots are solved against the curl, then judged by
// forward-simulating the real physics and valuing the resulting position.
// Strength comes from execution error and choice noise, so weak skips still
// show readable intent (guards, draws, takeouts) and strong skips punish.

import {
  ICE_GEOMETRY,
  simulateShot,
  speedToStopAt,
  stoneSpeed,
} from "./physics-curl-sweep.js";
import {
  scoreEnd,
  stoneInHouse,
  isFreeGuard,
  touchesCentreLine,
  distanceToTee,
  teamToThrow,
} from "./rules-eight-ends.js";

export const AI_SKIPS_CHOOSE_BY_FORWARD_SIMULATION = {
  candidatesPerShot: "12-20 draws, guards, freezes, takeouts and peels",
  strengthFrom: "execution error and choice noise by rating",
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Solve angle and speed so an unobstructed stone stops near (tx, ty).
export function solveDrawShot(tx, ty, turn, ice, team) {
  const g = ICE_GEOMETRY;
  let angle = Math.atan2(ty - g.centreY, tx - g.hackX);
  let speed = speedToStopAt(Math.hypot(tx - g.hackX, ty - g.centreY), ice);
  for (let i = 0; i < 4; i++) {
    const sim = simulateShot([], { team, angle, speed, turn }, ice, null, false);
    const stop = sim.stones[0];
    const ex = tx - stop.x;
    const ey = ty - stop.y;
    if (Math.abs(ex) < 3 && Math.abs(ey) < 3) break;
    angle += ey / Math.max(300, tx - g.hackX);
    const travelled = Math.max(120, stop.x - g.hackX);
    speed *= Math.sqrt(Math.max(0.55, Math.min(1.7, (travelled + ex) / travelled)));
  }
  return { angle, speed, turn };
}

// Solve angle so the stone passes through (tx, ty) at hit weight.
export function solveHitShot(tx, ty, turn, ice, team, hitSpeed) {
  const g = ICE_GEOMETRY;
  let angle = Math.atan2(ty - g.centreY, tx - g.hackX);
  for (let i = 0; i < 4; i++) {
    const sim = simulateShot(
      [],
      { team, angle, speed: hitSpeed, turn },
      ice,
      null,
      false
    );
    let yAtX = null;
    for (let p = 1; p < sim.path.length; p++) {
      const a = sim.path[p - 1];
      const b = sim.path[p];
      if (a.x <= tx && b.x >= tx && b.x > a.x) {
        yAtX = a.y + ((b.y - a.y) * (tx - a.x)) / (b.x - a.x);
        break;
      }
    }
    if (yAtX === null) break;
    const ey = ty - yAtX;
    if (Math.abs(ey) < 2) break;
    angle += ey / Math.max(300, tx - g.hackX);
  }
  return { angle, speed: hitSpeed, turn };
}

// Value of a position for `team`. Points late in the end dominate; guards,
// shot stone and hammer/blank value shape the early end.
export function boardValue(stones, team, state) {
  const result = scoreEnd(stones);
  const lateWeight = 1 + (state.thrown / 16) * 1.35;
  let value = 0;
  if (result.team === team) value += result.points * 2.05 * lateWeight;
  else if (result.team !== null) value -= result.points * 2.05 * lateWeight;
  else if (state.thrown < 13) value += state.hammer === team ? 0.34 : -0.34;

  const inHouse = stones.filter(stoneInHouse);
  const mine = inHouse.filter((s) => s.team === team).length;
  const theirs = inHouse.length - mine;
  value += (mine - theirs) * 0.26;
  const sorted = [...inHouse].sort((a, b) => distanceToTee(a) - distanceToTee(b));
  if (sorted[0]) value += sorted[0].team === team ? 0.5 : -0.5;
  if (sorted[1]) value += sorted[1].team === team ? 0.2 : -0.2;

  for (const stone of stones) {
    if (!isFreeGuard(stone)) continue;
    const sign = stone.team === team ? 1 : -1;
    value += sign * (touchesCentreLine(stone) ? 0.55 : 0.4);
    // A guard directly in front of the counting stone buries it.
    if (sorted[0] && stone.team === sorted[0].team) {
      if (Math.abs(stone.y - sorted[0].y) < 58 && stone.x < sorted[0].x) {
        value += sign * 0.38;
      }
    }
  }
  return value;
}

function candidateShots(state, team, skip) {
  const g = ICE_GEOMETRY;
  const ice = state.ice;
  const stones = state.stones;
  const opp = 1 - team;
  const list = [];
  const add = (intent, shot, targetX, targetY, bias = 0) =>
    list.push({ intent, ...shot, targetX, targetY, bias });

  const oppHouse = stones
    .filter((s) => s.team === opp && stoneInHouse(s))
    .sort((a, b) => distanceToTee(a) - distanceToTee(b));
  const myHouse = stones.filter((s) => s.team === team && stoneInHouse(s));
  const oppGuards = stones.filter((s) => s.team === opp && isFreeGuard(s));
  const myGuards = stones.filter((s) => s.team === team && isFreeGuard(s));
  const result = scoreEnd(stones);
  const late = state.thrown >= 10;

  // Draws, both turns where the line matters.
  for (const turn of [1, -1]) {
    add("Draw to the tee", solveDrawShot(g.teeX, g.teeY, turn, ice, team), g.teeX, g.teeY);
  }
  add("Draw to the front of the house",
    solveDrawShot(g.teeX - 78, g.teeY - 34, -1, ice, team), g.teeX - 78, g.teeY - 34);
  add("Draw to the back of the house",
    solveDrawShot(g.teeX + 78, g.teeY + 22, 1, ice, team), g.teeX + 78, g.teeY + 22);
  if (oppHouse[0]) {
    const t = oppHouse[0];
    add("Freeze to the shot stone",
      solveDrawShot(t.x - 40, t.y, t.y < g.centreY ? -1 : 1, ice, team),
      t.x - 40, t.y, 0.1);
  }

  // Guards, valued by patience and by whether we already count.
  const guardBias =
    (skip.patience - 0.5) * 0.7 +
    (result.team === team ? 0.35 : 0) +
    (state.thrown < 3 ? 2.7 : state.thrown < 5 ? 1.8 : state.thrown < 8 ? 0.7 : 0);
  if (myGuards.length < 2 && !late) {
    add("Centre guard", solveDrawShot(745, g.centreY, 1, ice, team), 745, g.centreY, guardBias);
    add("Corner guard", solveDrawShot(790, g.centreY - 148, -1, ice, team), 790, g.centreY - 148, guardBias);
    add("Corner guard", solveDrawShot(790, g.centreY + 148, 1, ice, team), 790, g.centreY + 148, guardBias);
  }

  // Hits on the closest opponent house stones.
  const hitBias =
    (skip.aggression - 0.5) * 0.6 - (state.thrown < 6 ? 0.6 : 0.12);
  for (const target of oppHouse.slice(0, 3)) {
    const turn = target.y < g.centreY ? -1 : 1;
    add("Takeout", solveHitShot(target.x, target.y, turn, ice, team, 362),
      target.x, target.y, hitBias);
    add("Hit and roll",
      solveHitShot(target.x, target.y + (target.y < g.centreY ? -17 : 17), turn, ice, team, 338),
      target.x, target.y, hitBias + 0.08);
    if (state.hammer === team && myHouse.length === 0 && state.thrown >= 7) {
      add("Clear the house for a blank",
        solveHitShot(target.x, target.y, turn, ice, team, 408),
        target.x, target.y, -0.05);
    }
  }

  // Peel an opponent guard once the free guard zone protection has expired.
  if (state.thrown >= 5) {
    for (const guard of oppGuards.slice(0, 2)) {
      const turn = guard.y < g.centreY ? -1 : 1;
      add("Peel the guard", solveHitShot(guard.x, guard.y, turn, ice, team, 398),
        guard.x, guard.y, hitBias + 0.12);
    }
  }

  // Raise our own guard into the house.
  for (const guard of myGuards.slice(0, 2)) {
    if (guard.x > g.teeX - 330) {
      const turn = guard.y < g.centreY ? -1 : 1;
      add("Raise the guard", solveHitShot(guard.x, guard.y, turn, ice, team, 322),
        guard.x, guard.y, 0.1);
    }
  }
  return list;
}

// Choose a shot for the team to throw. Returns angle/speed/turn/intent with
// execution error for this skip already applied.
export function chooseAiShot(state, skip, rng) {
  const team = teamToThrow(state);
  const candidates = candidateShots(state, team, skip);
  const skill = (skip.rating - 50) / 50; // 0.08 .. 0.9
  let best = null;
  for (const cand of candidates) {
    const sim = simulateShot(
      state.stones,
      { team, angle: cand.angle, speed: cand.speed, turn: cand.turn },
      state.ice,
      null,
      false
    );
    let value = boardValue(sim.stones, team, state) + cand.bias;
    // Never choose a shot the free guard zone or no-tick rule would undo.
    if (state.thrown < 5) {
      for (const guard of state.stones) {
        if (guard.team === team || !isFreeGuard(guard)) continue;
        const now = sim.stones.find((s) => s.id === guard.id);
        if (!now || !now.inPlay ||
            (touchesCentreLine(guard) && !touchesCentreLine(now) && isFreeGuard(now))) {
          value -= 8;
          break;
        }
      }
    }
    const delivered = sim.stones.find((s) => s.id === sim.deliveredId);
    if (!delivered.inPlay && !cand.intent.startsWith("Peel") &&
        !cand.intent.startsWith("Clear")) {
      value -= 0.18;
    }
    value += (rng() - 0.5) * (1 - skill) * 0.9;
    if (!best || value > best.value) best = { ...cand, value };
  }
  const angle = best.angle + gaussian(rng) * skip.aimError;
  const speed = best.speed * (1 + gaussian(rng) * skip.speedError);
  return {
    angle,
    speed,
    turn: best.turn,
    intent: best.intent,
    targetX: best.targetX,
    targetY: best.targetY,
    candidatesEvaluated: candidates.length,
  };
}

// AI sweeping: help draws and guards that look short, bias toward the line.
export function aiSweepDecision(shotInfo, stone, ice) {
  if (!shotInfo || !stone.inPlay) return { active: false, side: 0 };
  const speed = stoneSpeed(stone);
  if (speed <= 0 || speed > 205) return { active: false, side: 0 };
  const decel = 32 * (ice ? ice.friction : 1);
  const estimatedStopX = stone.x + (speed * speed) / (2 * decel);
  const wantsDistance =
    shotInfo.intent.startsWith("Draw") ||
    shotInfo.intent.startsWith("Freeze") ||
    shotInfo.intent.includes("guard");
  if (!wantsDistance) return { active: false, side: 0 };
  if (estimatedStopX > shotInfo.targetX + 26) return { active: false, side: 0 };
  const dy = shotInfo.targetY - stone.y;
  const side = Math.abs(dy) > 30 ? Math.sign(dy) : 0;
  return { active: true, side };
}
