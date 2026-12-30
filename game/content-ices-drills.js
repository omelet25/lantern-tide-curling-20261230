// Content: ten AI skips on a ladder, five ice conditions, sixteen drills.
// Every number claimed on screen comes from these tables.

import { ICE_GEOMETRY } from "./physics-curl-sweep.js";
import { scoreEnd, stoneInHouse, distanceToTee } from "./rules-eight-ends.js";

export const TEN_AI_SKIPS_ON_THE_LADDER = [
  { name: "Pippa Lane", home: "Gull Steps", rating: 54, aimError: 0.0042, speedError: 0.030, aggression: 0.35, patience: 0.45, style: "Cheerful draws, loose takeouts" },
  { name: "Tomas Reed", home: "Cedar Quay", rating: 60, aimError: 0.0036, speedError: 0.026, aggression: 0.45, patience: 0.55, style: "Guards first, questions later" },
  { name: "June Harrow", home: "Slackwater", rating: 66, aimError: 0.0031, speedError: 0.022, aggression: 0.40, patience: 0.70, style: "Patient corner guards" },
  { name: "Ellis Brandt", home: "North Pier", rating: 70, aimError: 0.0027, speedError: 0.019, aggression: 0.60, patience: 0.40, style: "Hits anything that moves" },
  { name: "Mara Voss", home: "Lantern Steps", rating: 74, aimError: 0.0023, speedError: 0.016, aggression: 0.55, patience: 0.60, style: "Freezes stones to the shot rock" },
  { name: "Owen Tarr", home: "Tide Gate", rating: 78, aimError: 0.0020, speedError: 0.014, aggression: 0.65, patience: 0.50, style: "Hit and roll, both ways" },
  { name: "Sanna Lind", home: "Harbour Glass", rating: 82, aimError: 0.0017, speedError: 0.012, aggression: 0.50, patience: 0.75, style: "Blank ends, then strikes" },
  { name: "Victor Hale", home: "Quarry Wharf", rating: 86, aimError: 0.0014, speedError: 0.010, aggression: 0.75, patience: 0.45, style: "Peels guards without blinking" },
  { name: "Ines Duarte", home: "Beacon Rock", rating: 90, aimError: 0.0011, speedError: 0.008, aggression: 0.62, patience: 0.68, style: "Reads the curl like weather" },
  { name: "Aldous Crane", home: "The Long Pier", rating: 95, aimError: 0.0008, speedError: 0.006, aggression: 0.70, patience: 0.72, style: "The harbour champion" },
];

export const FIVE_ICE_CONDITIONS = [
  { name: "Slack Tide", friction: 1.00, curl: 1.00, note: "Standard harbour ice" },
  { name: "Harbour Glass", friction: 0.94, curl: 1.08, note: "Fast, with a late bend" },
  { name: "Cedar Grain", friction: 1.07, curl: 0.88, note: "Slow and fairly straight" },
  { name: "North Pier", friction: 0.97, curl: 1.20, note: "Big curl, mind the guards" },
  { name: "Quarry Polish", friction: 1.12, curl: 0.78, note: "Heavy ice, hit weight rules" },
];

// Drill stones are [team, dx, dy] from the tee. Team 0 throws in every drill.
function drill(name, goalText, stones, goal, end, score, hammer) {
  return { name, goalText, stones, goal, end, score, hammer };
}

export const SIXTEEN_CHALLENGE_DRILLS = [
  drill("First Draw", "Draw within the 4-foot circle of the tee.",
    [], { type: "drawWithin", radius: 78 }, 1, [0, 0], 1),
  drill("Guard the Centre", "Stop a guard on the centre line, in the free guard zone.",
    [], { type: "guardCentre" }, 1, [0, 0], 0),
  drill("Corner Guard", "Stop a corner guard in the free guard zone, off the centre line.",
    [], { type: "cornerGuard" }, 2, [1, 0], 1),
  drill("Takeout the Shot Stone", "Remove the Ember shot stone and keep yours in the house.",
    [[1, 0, 0]], { type: "takeoutStay" }, 3, [2, 2], 0),
  drill("Hit and Roll", "Remove the shot stone and roll yours to the side of the house.",
    [[1, -10, 10]], { type: "hitRoll" }, 3, [1, 2], 1),
  drill("Freeze to the Shot", "Freeze your stone against the Ember shot stone.",
    [[1, 15, -5]], { type: "freeze", maxGap: 62 }, 4, [3, 2], 0),
  drill("Draw Behind Cover", "Use your centre guard: draw in and take the shot.",
    [[0, -260, 0], [1, 25, 15]], { type: "drawAndScore", radius: 85 }, 5, [3, 3], 1),
  drill("Peel the Guard", "Peel the Ember centre guard clean out of play.",
    [[1, -250, 0], [1, 10, 0]], { type: "peelGuard", target: 0 }, 5, [4, 3], 0),
  drill("Double Takeout", "Remove both Ember stones from the house with one shot.",
    [[1, -25, -28], [1, 35, 30]], { type: "removeAllHouse" }, 6, [4, 4], 1),
  drill("Raise Your Guard", "Raise your own guard into the house to score.",
    [[0, -185, 0], [1, 20, 0]], { type: "scoreAtLeast", points: 1 }, 6, [4, 5], 0),
  drill("Split the House", "Draw between the two Ember stones and take the shot.",
    [[1, -55, -85], [1, -45, 95], [0, 60, 60]],
    { type: "drawAndScore", radius: 85 }, 7, [5, 4], 1),
  drill("Around the Guard", "Curl around the centre guard and draw to the tee.",
    [[1, -220, 0], [1, 55, -40]], { type: "drawWithin", radius: 72 }, 7, [5, 5], 0),
  drill("Blank the End", "Clear the house completely: no stone of either team left in it.",
    [[1, -15, 20]], { type: "blankHouse" }, 8, [5, 6], 0),
  drill("Steal Two", "Ember holds the hammer. Score at least two anyway.",
    [[0, -40, -55], [0, 45, 35], [1, 30, -30], [1, -330, 0]],
    { type: "scoreAtLeast", points: 2 }, 7, [4, 5], 1),
  drill("Draw for Three", "Last stone of the end: make it count for three.",
    [[0, -70, -60], [0, 55, 65], [1, 20, -15], [1, -260, -120]],
    { type: "scoreAtLeast", points: 3 }, 8, [5, 5], 0),
  drill("Final Stone at the Lantern", "Thirteen stones down, one to throw. Score at least two.",
    [
      [0, -95, -70], [0, -30, 95], [0, 70, 55], [0, 115, -35],
      [1, 18, -22], [1, -60, 40], [1, 95, 80], [1, -120, -105], [1, 40, -110],
      [0, -280, 0], [1, -240, 150], [0, -360, -140], [1, -330, -60],
    ],
    { type: "scoreAtLeast", points: 2 }, 8, [5, 5], 0),
];

export function drillStones(drillDef, createStone) {
  const g = ICE_GEOMETRY;
  return drillDef.stones.map(([team, dx, dy], index) => {
    const stone = createStone(team, g.teeX + dx, g.teeY + dy, index % 2 ? -1 : 1);
    stone.order = index;
    return stone;
  });
}

// Judge a finished drill shot. stones = final stones, deliveredId = the
// thrown stone, before = stones as they stood before the throw.
export function evaluateDrill(drillDef, stones, deliveredId, before) {
  const g = ICE_GEOMETRY;
  const goal = drillDef.goal;
  const mine = stones.find((s) => s.id === deliveredId);
  const oppHouse = stones.filter((s) => s.team === 1 && stoneInHouse(s));
  const result = scoreEnd(stones);
  const myPoints = result.team === 0 ? result.points : 0;
  switch (goal.type) {
    case "drawWithin":
      return mine.inPlay && distanceToTee(mine) <= goal.radius;
    case "drawAndScore":
      return mine.inPlay && distanceToTee(mine) <= goal.radius && myPoints >= 1;
    case "guardCentre":
      return (
        mine.inPlay &&
        mine.x > g.hogLineX + 60 &&
        mine.x < g.teeX - 130 &&
        Math.abs(mine.y - g.centreY) <= 36 &&
        !stoneInHouse(mine)
      );
    case "cornerGuard":
      return (
        mine.inPlay &&
        mine.x > g.hogLineX + 90 &&
        mine.x < g.teeX - 110 &&
        Math.abs(mine.y - g.centreY) >= 105 &&
        Math.abs(mine.y - g.centreY) <= 205 &&
        !stoneInHouse(mine)
      );
    case "takeoutStay":
      return oppHouse.length === 0 && mine.inPlay && stoneInHouse(mine);
    case "hitRoll":
      return (
        oppHouse.length === 0 &&
        mine.inPlay &&
        stoneInHouse(mine) &&
        Math.abs(mine.y - g.centreY) >= 48
      );
    case "freeze": {
      const target = stones.find((s) => s.team === 1 && s.id !== deliveredId);
      return (
        mine.inPlay &&
        stoneInHouse(mine) &&
        target &&
        target.inPlay &&
        Math.hypot(mine.x - target.x, mine.y - target.y) <= goal.maxGap
      );
    }
    case "peelGuard": {
      const targetBefore = before[goal.target];
      const targetNow = stones.find((s) => s.id === targetBefore.id);
      return !targetNow || !targetNow.inPlay;
    }
    case "removeAllHouse":
      return oppHouse.length === 0;
    case "blankHouse":
      return stones.filter(stoneInHouse).length === 0;
    case "scoreAtLeast":
      return myPoints >= goal.points;
    default:
      return false;
  }
}
