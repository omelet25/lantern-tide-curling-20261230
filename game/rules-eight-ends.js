// Rules: eight ends, sixteen stones, free guard zone, no-tick, hammer.
// Team 0 is Lantern (teal, the player), team 1 is Ember (orange, the AI).

import { ICE_GEOMETRY, cloneStones } from "./physics-curl-sweep.js";

export const EIGHT_ENDS_SIXTEEN_STONES = {
  endsInMatch: 8,
  quickEnds: 4,
  stonesPerTeamPerEnd: 8,
  freeGuardProtectedShots: 5, // shots 1-5; the 6th stone may remove a guard
  teamNames: ["Lantern", "Ember"],
};

export function createMatchState(endsTotal, ice, hammerTeam) {
  return {
    endsTotal,
    ice,
    end: 1,
    thrown: 0,
    hammer: hammerTeam,
    score: [0, 0],
    endScores: [],
    stones: [],
    finished: false,
    winner: null,
    extraEnd: false,
    lastEndResult: null,
  };
}

export function firstTeamOfEnd(state) {
  return 1 - state.hammer;
}

export function teamToThrow(state) {
  return state.thrown % 2 === 0 ? firstTeamOfEnd(state) : state.hammer;
}

export function stonesLeftForTeam(state, team) {
  let thrownByTeam = 0;
  for (let i = 0; i < state.thrown; i++) {
    const t = i % 2 === 0 ? firstTeamOfEnd(state) : state.hammer;
    if (t === team) thrownByTeam++;
  }
  return EIGHT_ENDS_SIXTEEN_STONES.stonesPerTeamPerEnd - thrownByTeam;
}

export function distanceToTee(stone) {
  const g = ICE_GEOMETRY;
  return Math.hypot(stone.x - g.teeX, stone.y - g.teeY);
}

export function stoneInHouse(stone) {
  return (
    stone.inPlay &&
    distanceToTee(stone) <= ICE_GEOMETRY.houseRadius + ICE_GEOMETRY.stoneRadius
  );
}

export function isFreeGuard(stone) {
  const g = ICE_GEOMETRY;
  return (
    stone.inPlay &&
    stone.x > g.hogLineX &&
    stone.x < g.teeX &&
    !stoneInHouse(stone)
  );
}

export function touchesCentreLine(stone) {
  return Math.abs(stone.y - ICE_GEOMETRY.centreY) <= ICE_GEOMETRY.stoneRadius;
}

// Counting stones: in the house and closer than the opponent's best.
// Only one team scores; a blank end scores nothing.
export function scoreEnd(stones) {
  const inHouse = stones
    .filter(stoneInHouse)
    .map((s) => ({ team: s.team, dist: distanceToTee(s), id: s.id }))
    .sort((a, b) => a.dist - b.dist);
  if (inHouse.length === 0) {
    return { team: null, points: 0, countingIds: [], shotTeam: null };
  }
  const shotTeam = inHouse[0].team;
  const opponentBest = inHouse.find((s) => s.team !== shotTeam);
  const limit = opponentBest ? opponentBest.dist : Infinity;
  const counting = inHouse.filter((s) => s.team === shotTeam && s.dist < limit);
  return {
    team: shotTeam,
    points: counting.length,
    countingIds: counting.map((s) => s.id),
    shotTeam,
  };
}

export function snapshotStones(stones) {
  return cloneStones(stones);
}

// Resolve a finished shot. before = snapshot taken before delivery.
// Returns { violation, removedHog, message } and mutates state.stones.
export function resolveShot(state, before, deliveredId, contacted) {
  const g = ICE_GEOMETRY;
  const throwingTeam = teamToThrow(state);
  const delivered = state.stones.find((s) => s.id === deliveredId);
  let message = "";

  // Free guard zone and no-tick, judged against the pre-shot snapshot.
  if (state.thrown < EIGHT_ENDS_SIXTEEN_STONES.freeGuardProtectedShots) {
    const protectedBefore = before.filter(
      (s) => s.team !== throwingTeam && isFreeGuard(s)
    );
    let violation = null;
    for (const guard of protectedBefore) {
      const now = state.stones.find((s) => s.id === guard.id);
      if (!now || !now.inPlay) {
        violation = "free-guard";
        break;
      }
      if (
        touchesCentreLine(guard) &&
        !touchesCentreLine(now) &&
        isFreeGuard(now)
      ) {
        violation = "no-tick";
        break;
      }
    }
    if (violation) {
      state.stones = cloneStones(before);
      message =
        violation === "free-guard"
          ? "Free guard zone: the guard is restored and the delivered stone is removed."
          : "No-tick: the centre guard is restored and the delivered stone is removed.";
      state.thrown++;
      return { violation, removedHog: false, message };
    }
  }

  // Hog line: an untouched stone that stops short is removed.
  let removedHog = false;
  if (delivered && delivered.inPlay && !contacted) {
    if (delivered.x - g.stoneRadius < g.hogLineX) {
      delivered.inPlay = false;
      removedHog = true;
      message = "Hogged: the stone did not fully cross the hog line and is removed.";
    }
  }

  // Stones resting on a side line are out (motion removal covers most).
  for (const stone of state.stones) {
    if (!stone.inPlay) continue;
    if (
      stone.y < g.sideTopY + g.stoneRadius ||
      stone.y > g.sideBottomY - g.stoneRadius ||
      stone.x - g.stoneRadius > g.backLineX
    ) {
      stone.inPlay = false;
    }
  }

  state.thrown++;
  return { violation: null, removedHog, message };
}

export function endComplete(state) {
  return state.thrown >= EIGHT_ENDS_SIXTEEN_STONES.stonesPerTeamPerEnd * 2;
}

// Score the end, move the hammer, and either advance or finish the match.
// Blank end: hammer stays. Scoring team gives the hammer to the opponent,
// so a steal means scoring without it. A tie after the last end plays one
// extra end with the hammer passing by the same rule.
export function finishEnd(state) {
  const result = scoreEnd(state.stones);
  const wasHammer = state.hammer;
  const record = {
    end: state.end,
    team: result.team,
    points: result.points,
    countingIds: result.countingIds,
    hammerTeam: wasHammer,
    steal: result.team !== null && result.team !== wasHammer,
    blank: result.team === null,
  };
  if (result.team !== null) {
    state.score[result.team] += result.points;
    state.hammer = 1 - result.team;
  }
  state.endScores.push(record);
  state.lastEndResult = record;

  // Stones stay on the ice so the scoring panel can show them; the caller
  // clears them when the next end actually starts.
  const lastScheduled = state.end >= state.endsTotal && !state.extraEnd;
  if (lastScheduled && state.score[0] === state.score[1]) {
    state.extraEnd = true;
    state.end++;
    state.thrown = 0;
    return { ...record, matchFinished: false, extraEndNext: true };
  }
  if (state.end >= state.endsTotal || state.extraEnd) {
    if (state.score[0] !== state.score[1]) {
      state.finished = true;
      state.winner = state.score[0] > state.score[1] ? 0 : 1;
      return { ...record, matchFinished: true, extraEndNext: false };
    }
    // Still tied after an extra end: play another.
    state.end++;
    state.thrown = 0;
    return { ...record, matchFinished: false, extraEndNext: true };
  }
  state.end++;
  state.thrown = 0;
  return { ...record, matchFinished: false, extraEndNext: false };
}

export function endResultText(record, teamNames) {
  if (record.blank) {
    return "Blank end. No score, and the hammer stays with " +
      teamNames[record.hammerTeam] + ".";
  }
  const name = teamNames[record.team];
  const steal = record.steal ? " A steal without the hammer." : "";
  return name + " scores " + record.points + "." + steal;
}
