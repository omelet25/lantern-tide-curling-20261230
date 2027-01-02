// Lantern Tide: match flow for 8-end ladder matches, quick matches,
// sixteen challenge drills and an AI-versus-AI demo. Keyboard and mouse
// each drive every screen; nothing here touches the network.

import {
  ICE_GEOMETRY,
  createStone,
  cloneStones,
  stepStones,
  anyStoneMoving,
  predictShotPath,
  stoneSpeed,
} from "./physics-curl-sweep.js";
import {
  createMatchState,
  teamToThrow,
  stonesLeftForTeam,
  resolveShot,
  snapshotStones,
  endComplete,
  finishEnd,
  scoreEnd,
  endResultText,
  EIGHT_ENDS_SIXTEEN_STONES,
} from "./rules-eight-ends.js";
import {
  TEN_AI_SKIPS_ON_THE_LADDER,
  FIVE_ICE_CONDITIONS,
  SIXTEEN_CHALLENGE_DRILLS,
  drillStones,
  evaluateDrill,
} from "./content-ices-drills.js";
import { chooseAiShot, aiSweepDecision, mulberry32, solveDrawShot } from "./ai-ten-skips.js";
import { drawScene } from "./render-ice-hud.js";
import { attachInput } from "./input-keyboard-mouse.js";
import {
  ensureAudio,
  setMuted,
  playRelease,
  playCollision,
  playButton,
  playScore,
  startSweepSound,
  stopSweepSound,
} from "./audio-generated.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const TEAM_NAMES = EIGHT_ENDS_SIXTEEN_STONES.teamNames;

const storage = {
  get(key, fallback) {
    try {
      const value = window.localStorage.getItem("lantern-tide-" + key);
      return value === null ? fallback : JSON.parse(value);
    } catch (err) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem("lantern-tide-" + key, JSON.stringify(value));
    } catch (err) {
      // Private browsing may refuse storage; progress is a bonus, not a need.
    }
  },
};

const game = {
  mode: "match",
  state: null,
  skipIndex: 0,
  iceIndex: 0,
  drillIndex: 0,
  phase: "aim",
  overlay: null,
  aim: { angle: 0, speed: 240, turn: 1, prediction: null },
  aimCacheKey: "",
  sliding: null,
  trails: [],
  currentTrail: null,
  message: "",
  subMessage: "",
  speedFactor: 1,
  paused: false,
  muted: storage.get("muted", false),
  unlockedSkip: storage.get("unlockedSkip", 0),
  drillsDone: new Set(storage.get("drillsDone", [])),
  drillAttempts: 0,
  stats: null,
  lastFrames: null,
  replay: null,
  waitTimer: 0,
  waitAction: null,
  aiTimer: 0,
  aiShot: null,
  countingIds: [],
  impactFlashes: [],
  hoverButtonId: null,
  focusButtonId: null,
  buttons: [],
  sweepMouseHeld: false,
  biasHeld: 0,
  rng: mulberry32(Date.now() % 2147483647),
  time: 0,
  endOverlayDelay: 0,
};
setMuted(game.muted);

function freshStats() {
  return {
    shots: [0, 0],
    contacts: [0, 0],
    inHouse: [0, 0],
    steals: [0, 0],
    blanks: 0,
  };
}

function currentIce() {
  return FIVE_ICE_CONDITIONS[game.iceIndex];
}

function currentSkip() {
  return TEN_AI_SKIPS_ON_THE_LADDER[game.skipIndex];
}

function isPlayerTurn() {
  if (game.mode === "drill") return true;
  if (game.mode === "demo") return false;
  return teamToThrow(game.state) === 0;
}

function setMessage(message, sub = "") {
  game.message = message;
  game.subMessage = sub;
}

function startMatch(endsTotal, demo = false) {
  game.mode = demo ? "demo" : "match";
  game.state = createMatchState(endsTotal, currentIce(), 1);
  game.trails = [];
  game.currentTrail = null;
  game.stats = freshStats();
  game.lastFrames = null;
  game.replay = null;
  game.overlay = null;
  game.paused = false;
  game.rng = mulberry32((Date.now() + game.skipIndex * 7919) % 2147483647);
  setMessage(
    demo
      ? `Demo: Lantern AI vs ${currentSkip().name}`
      : `${endsTotal}-end match vs ${currentSkip().name} (${currentSkip().home})`,
    demo
      ? "Watch the skips trade guards, draws and takeouts. Menu stops the demo."
      : "You throw first; Ember holds the hammer. Aim with mouse or A/D, weight with wheel or W/S."
  );
  setupAim();
}

function startDrill(index) {
  game.mode = "drill";
  game.drillIndex = index;
  game.drillAttempts = 0;
  const drill = SIXTEEN_CHALLENGE_DRILLS[index];
  game.state = createMatchState(8, currentIce(), drill.hammer);
  game.state.end = drill.end;
  game.state.score = [...drill.score];
  game.state.thrown = 15;
  game.state.stones = drillStones(drill, createStone);
  game.trails = [];
  game.currentTrail = null;
  game.stats = freshStats();
  game.lastFrames = null;
  game.replay = null;
  game.overlay = null;
  game.paused = false;
  setMessage(`Drill ${index + 1}: ${drill.name}`, drill.goalText);
  setupAim();
}

function setupAim() {
  game.phase = "aim";
  game.sliding = null;
  game.currentTrail = null;
  stopSweepSound();
  const team = game.mode === "drill" ? 0 : teamToThrow(game.state);
  game.countingIds = scoreEnd(game.state.stones).countingIds;
  if (!isPlayerTurn()) {
    const skip = game.mode === "demo" && team === 0
      ? TEN_AI_SKIPS_ON_THE_LADDER[Math.min(9, game.skipIndex + 2)]
      : currentSkip();
    game.aiShot = chooseAiShot(game.state, skip, game.rng);
    game.aim.angle = game.aiShot.angle;
    game.aim.speed = game.aiShot.speed;
    game.aim.turn = game.aiShot.turn;
    game.aiTimer = 1.05;
    setMessage(
      `${TEAM_NAMES[team]} skip ${skip.name}: ${game.aiShot.intent}`,
      team === 1
        ? "Ember is delivering. You may sweep behind the tee in spirit only."
        : "Lantern AI is delivering in the demo."
    );
  } else {
    game.aiShot = null;
    const solved = solveDrawShot(
      ICE_GEOMETRY.teeX, ICE_GEOMETRY.teeY, game.aim.turn, currentIce(), 0
    );
    game.aim.angle = solved.angle;
    game.aim.speed = solved.speed;
    if (game.mode === "match") {
      const left = stonesLeftForTeam(game.state, 0);
      setMessage(
        `Your stone — ${left} left this end`,
        "Mouse or A/D aims, wheel or W/S sets weight, Q flips turn, Enter throws."
      );
    }
  }
  game.aimCacheKey = "";
  updatePrediction(team);
}

function updatePrediction(team) {
  const key = [
    Math.round(game.aim.angle * 4000),
    Math.round(game.aim.speed * 2),
    game.aim.turn,
    game.state.stones.length,
    game.state.thrown,
  ].join(":");
  if (key === game.aimCacheKey) return;
  game.aimCacheKey = key;
  game.aim.prediction = predictShotPath(
    game.state.stones,
    { team, angle: game.aim.angle, speed: game.aim.speed, turn: game.aim.turn },
    currentIce()
  );
}

function throwStone() {
  const team = game.mode === "drill" ? 0 : teamToThrow(game.state);
  const before = snapshotStones(game.state.stones);
  let angle = game.aim.angle;
  let speed = game.aim.speed;
  if (isPlayerTurn()) {
    // A whisper of delivery error; sweeping is the correction.
    angle += (game.rng() + game.rng() - 1) * 0.0011;
    speed *= 1 + (game.rng() + game.rng() - 1) * 0.004;
  }
  const stone = createStone(team, ICE_GEOMETRY.hackX, ICE_GEOMETRY.centreY, game.aim.turn);
  stone.delivered = true;
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  game.state.stones.push(stone);
  game.sliding = {
    deliveredId: stone.id,
    team,
    before,
    contacted: false,
    shotInfo: game.aiShot || {
      intent: "Player shot",
      targetX: ICE_GEOMETRY.teeX,
      targetY: ICE_GEOMETRY.teeY,
    },
    frames: [cloneStones(game.state.stones)],
    frameTimer: 0,
    trailTimer: 0,
  };
  game.phase = "slide";
  game.stats.shots[team]++;
  playRelease();
  setMessage(
    `${TEAM_NAMES[team]} stone away`,
    isPlayerTurn()
      ? "Hold Space or mouse to sweep. A/D biases the line while sweeping."
      : `Called shot: ${game.sliding.shotInfo.intent}`
  );
}

function currentSweep(stone) {
  if (!stone || !stone.inPlay || stoneSpeed(stone) <= 0) {
    return { active: false, side: 0 };
  }
  if (isPlayerTurn() || game.mode === "drill") {
    const held =
      input.isHeld("Space") || game.sweepMouseHeld;
    let side = game.biasHeld;
    if (input.isHeld("KeyA") || input.isHeld("ArrowLeft")) side = -1;
    if (input.isHeld("KeyD") || input.isHeld("ArrowRight")) side = 1;
    return { active: held, side };
  }
  return aiSweepDecision(game.sliding.shotInfo, stone, currentIce());
}

function updateSlide(dt) {
  const sliding = game.sliding;
  if (!sliding) return;
  const stone = game.state.stones.find((s) => s.id === sliding.deliveredId);
  const sweep = currentSweep(stone);
  game.currentSweepState = sweep;
  if (sweep.active) startSweepSound();
  else stopSweepSound();

  let remaining = dt * game.speedFactor;
  const step = 1 / 240;
  while (remaining > 0 && anyStoneMoving(game.state.stones)) {
    const h = Math.min(step, remaining);
    const events = [];
    const liveSweep = currentSweep(stone);
    stepStones(
      game.state.stones,
      h,
      currentIce(),
      liveSweep.active
        ? { active: true, side: liveSweep.side, stoneId: sliding.deliveredId }
        : null,
      events
    );
    for (const event of events) {
      if (event.type === "collision") {
        sliding.contacted = true;
        playCollision(event.strength);
        game.impactFlashes.push({ x: event.x, y: event.y, age: 0 });
      }
    }
    remaining -= h;
    sliding.frameTimer += h;
    sliding.trailTimer += h;
    if (sliding.frameTimer >= 1 / 30) {
      sliding.frameTimer = 0;
      sliding.frames.push(cloneStones(game.state.stones));
    }
    if (liveSweep.active && stone.inPlay && sliding.trailTimer >= 0.045) {
      sliding.trailTimer = 0;
      if (!game.currentTrail) {
        game.currentTrail = { points: [], team: sliding.team, bright: true };
        game.trails.push(game.currentTrail);
      }
      game.currentTrail.points.push({ x: stone.x, y: stone.y });
    }
    if (!liveSweep.active && game.currentTrail) {
      game.currentTrail.bright = false;
      game.currentTrail = null;
    }
  }
  game.countingIds = scoreEnd(game.state.stones).countingIds;
  if (!anyStoneMoving(game.state.stones)) finishShot();
}

function finishShot() {
  const sliding = game.sliding;
  stopSweepSound();
  if (game.currentTrail) game.currentTrail.bright = false;
  game.currentTrail = null;
  game.lastFrames = sliding.frames;
  const delivered = game.state.stones.find((s) => s.id === sliding.deliveredId);
  if (sliding.contacted) game.stats.contacts[sliding.team]++;
  if (delivered && delivered.inPlay &&
      Math.hypot(delivered.x - ICE_GEOMETRY.teeX, delivered.y - ICE_GEOMETRY.teeY) <=
        ICE_GEOMETRY.houseRadius + ICE_GEOMETRY.stoneRadius) {
    game.stats.inHouse[sliding.team]++;
  }

  if (game.mode === "drill") {
    game.drillAttempts++;
    const drill = SIXTEEN_CHALLENGE_DRILLS[game.drillIndex];
    const success = evaluateDrill(
      drill, game.state.stones, sliding.deliveredId, sliding.before
    );
    game.countingIds = scoreEnd(game.state.stones).countingIds;
    if (success) {
      game.drillsDone.add(game.drillIndex);
      storage.set("drillsDone", [...game.drillsDone]);
      playScore(2, true);
    } else {
      playScore(1, false);
    }
    game.phase = "wait";
    game.waitTimer = 0.9;
    game.waitAction = () => {
      game.overlay = {
        type: "drillResult",
        data: {
          title: success ? "Drill complete" : "Not this time",
          line: success
            ? `${drill.name} solved in ${game.drillAttempts} attempt${game.drillAttempts === 1 ? "" : "s"}.`
            : drill.goalText,
          sub: `${game.drillsDone.size} of 16 drills complete.`,
        },
      };
    };
    setMessage(success ? "Drill complete." : "The stone settles short of the goal.",
      drill.goalText);
    game.sliding = null;
    return;
  }

  const result = resolveShot(
    game.state, sliding.before, sliding.deliveredId, sliding.contacted
  );
  game.countingIds = scoreEnd(game.state.stones).countingIds;
  game.sliding = null;
  if (endComplete(game.state)) {
    const record = finishEnd(game.state);
    if (record.blank) game.stats.blanks++;
    if (record.steal) game.stats.steals[record.team]++;
    playScore(record.points, record.team === 0);
    game.phase = "wait";
    game.waitTimer = 1.25;
    const finished = game.state.finished;
    game.waitAction = () => {
      if (finished) showResult(record);
      else if (game.mode === "demo") {
        showEndPanel(record);
        game.phase = "wait";
        game.waitTimer = 2.4;
        game.waitAction = () => nextEnd();
      } else showEndPanel(record);
    };
    setMessage(endResultText(record, TEAM_NAMES),
      `Score: Lantern ${game.state.score[0]} — ${game.state.score[1]} Ember.`);
    return;
  }
  if (result.message) {
    setMessage(result.message, "The end continues.");
    game.phase = "wait";
    game.waitTimer = 1.1;
    game.waitAction = () => setupAim();
  } else {
    setupAim();
  }
}

function endTableLines() {
  return game.state.endScores.map((record) => {
    const score = record.blank
      ? "blank"
      : `${TEAM_NAMES[record.team]} +${record.points}${record.steal ? " (steal)" : ""}`;
    return `End ${record.end}: ${score} · hammer ${TEAM_NAMES[record.hammerTeam]}`;
  }).slice(-6);
}

function showEndPanel(record) {
  game.overlay = {
    type: "end",
    data: {
      title: record.blank ? `End ${record.end}: blank` : `End ${record.end} complete`,
      line: `${endResultText(record, TEAM_NAMES)}  Score ${game.state.score[0]} — ${game.state.score[1]}.`,
      tableLines: [
        ...endTableLines(),
        `Stones in house so far: Lantern ${game.stats.inHouse[0]} · Ember ${game.stats.inHouse[1]}`,
        `Contact shots: Lantern ${game.stats.contacts[0]} · Ember ${game.stats.contacts[1]}`,
        record.steal ? "Steal recorded. Hammer changes hands." :
          record.blank ? "Blank end. Hammer retained." : "Hammer passes to the other team.",
      ],
    },
  };
}

function showResult(record) {
  const state = game.state;
  const playerWon = state.winner === 0;
  let unlockLine = "";
  if (game.mode === "match" && playerWon && state.endsTotal === 8 &&
      game.skipIndex === game.unlockedSkip && game.skipIndex < 9) {
    game.unlockedSkip = game.skipIndex + 1;
    storage.set("unlockedSkip", game.unlockedSkip);
    unlockLine = `Unlocked skip ${game.unlockedSkip + 1}: ${TEN_AI_SKIPS_ON_THE_LADDER[game.unlockedSkip].name}.`;
  }
  game.overlay = {
    type: "result",
    data: {
      title: game.mode === "demo"
        ? "Demo complete"
        : playerWon ? "Lantern wins the harbour" : `${currentSkip().name} takes it`,
      line: `Final: Lantern ${state.score[0]} — ${state.score[1]} Ember` +
        (state.extraEnd ? " after an extra end." : "."),
      tableLines: [
        ...endTableLines(),
        `Stones in house: Lantern ${game.stats.inHouse[0]} · Ember ${game.stats.inHouse[1]}`,
        `Contact shots: Lantern ${game.stats.contacts[0]} · Ember ${game.stats.contacts[1]} · Blank ends ${game.stats.blanks}`,
        unlockLine,
      ].filter(Boolean),
    },
  };
}

function nextEnd() {
  game.overlay = null;
  game.state.stones = [];
  game.trails = [];
  game.lastFrames = null;
  setMessage(
    `End ${game.state.end}${game.state.extraEnd ? " (extra)" : ""} — hammer ${TEAM_NAMES[game.state.hammer]}`,
    `Score: Lantern ${game.state.score[0]} — ${game.state.score[1]} Ember.`
  );
  setupAim();
}

function startReplay() {
  if (!game.lastFrames || game.phase !== "aim" || game.overlay) return;
  game.replay = {
    frames: game.lastFrames,
    index: 0,
    savedStones: cloneStones(game.state.stones),
    timer: 0,
  };
  game.phase = "replay";
  setMessage("Replaying the last shot", "R or any click returns to the live ice.");
}

function updateReplay(dt) {
  const replay = game.replay;
  if (!replay) return;
  replay.timer += dt * game.speedFactor;
  const target = Math.floor(replay.timer * 30);
  if (target >= replay.frames.length) {
    endReplay();
    return;
  }
  replay.index = target;
  game.state.stones = cloneStones(replay.frames[target]);
}

function endReplay() {
  if (!game.replay) return;
  game.state.stones = game.replay.savedStones;
  game.replay = null;
  game.phase = "aim";
  game.countingIds = scoreEnd(game.state.stones).countingIds;
  setupAim();
}

function button(id, x, y, w, h, label, options = {}) {
  return { id, x, y, w, h, label, enabled: true, ...options };
}

function buildButtons() {
  const buttons = [];
  // One Menu button, top right. Help, sound, pause and speed retired
  // into the menu (and keep their shortcut keys), so the playing
  // screen carries no row of small always-on buttons.
  buttons.push(button("menu", 1152, 60, 112, 34, "Menu", { fontSize: 20 }));

  if (game.overlay) {
    const type = game.overlay.type;
    if (type === "menu") {
      const items = [
        ["ladder-match", `Ladder match · 8 ends vs ${currentSkip().name}`],
        ["quick-match", "Quick match · 4 ends"],
        ["choose-skip", "Choose skip (ladder of 10)"],
        ["choose-ice", `Choose ice · ${currentIce().name}`],
        ["drills", `Challenge drills · ${game.drillsDone.size}/16 done`],
        ["demo", "Watch demo · AI vs AI"],
        ["help", "How to play"],
        ["sound", `Sound ${game.muted ? "off" : "on"} (M)`],
        ["speed", `Speed ${game.speedFactor}x (F)`],
        ["pause", game.paused ? "Resume (P)" : "Pause (P)"],
        ["close-overlay", "Back to ice"],
      ];
      items.forEach(([id, label], i) => {
        buttons.push(button(id, 430, 208 + i * 42, 420, 38, label, { fontSize: 19 }));
      });
    } else if (type === "ladder") {
      TEN_AI_SKIPS_ON_THE_LADDER.forEach((skip, i) => {
        const locked = i > game.unlockedSkip;
        buttons.push(button(
          `skip-${i}`, 300, 172 + i * 47, 680, 41,
          locked
            ? `${i + 1}. Locked — beat ${TEN_AI_SKIPS_ON_THE_LADDER[i - 1].name} first`
            : `${i + 1}. ${skip.name} · ${skip.home} · rating ${skip.rating} · ${skip.style}`,
          { enabled: !locked, active: i === game.skipIndex, fontSize: 18 }
        ));
      });
      buttons.push(button("menu", 560, 648, 160, 38, "Back", { fontSize: 18 }));
    } else if (type === "ices") {
      FIVE_ICE_CONDITIONS.forEach((ice, i) => {
        buttons.push(button(
          `ice-${i}`, 360, 196 + i * 66, 560, 56,
          `${ice.name} — ${ice.note}`,
          { active: i === game.iceIndex, fontSize: 20 }
        ));
      });
      buttons.push(button("menu", 560, 552, 160, 38, "Back", { fontSize: 18 }));
    } else if (type === "drills") {
      SIXTEEN_CHALLENGE_DRILLS.forEach((drill, i) => {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const label = `${i + 1}. ${drill.name}`;
        // Long drill names wrap onto two lines inside the cell instead
        // of shrinking to illegibility or spilling past its edge.
        let labelLines = null;
        if (label.length > 21) {
          const words = label.split(" ");
          let first = "";
          while (words.length > 1 && (first + " " + words[0]).trim().length <= 16) {
            first = (first + " " + words.shift()).trim();
          }
          labelLines = [first, words.join(" ")];
        }
        buttons.push(button(
          `drill-${i}`, 226 + col * 212, 196 + row * 104, 200, 92,
          label,
          {
            fontSize: 18,
            labelLines,
            sub: game.drillsDone.has(i) ? "complete ✓" : drill.goalText.slice(0, 21) + "…",
          }
        ));
      });
      buttons.push(button("menu", 560, 620, 160, 38, "Back", { fontSize: 18 }));
    } else if (type === "help") {
      buttons.push(button("close-overlay", 560, 648, 160, 38, "Close", { fontSize: 18 }));
    } else if (type === "end") {
      // Score-banner strip along the bottom of the sheet: the settled
      // board above it stays visible, buttons sit in its right half.
      buttons.push(button("next-end", 952, 614, 288, 52, `Start end ${game.state.end}`, { fontSize: 23, active: true }));
    } else if (type === "result") {
      buttons.push(button("rematch", 640, 614, 190, 52, "Rematch", { fontSize: 21, active: true }));
      if (game.skipIndex < 9 && game.unlockedSkip > game.skipIndex) {
        buttons.push(button("next-skip", 842, 614, 190, 52, "Next skip", { fontSize: 21 }));
      }
      buttons.push(button("menu", 1044, 614, 196, 52, "Menu", { fontSize: 21 }));
    } else if (type === "drillResult") {
      buttons.push(button("retry-drill", 640, 614, 190, 52, "Retry", { fontSize: 21, active: true }));
      if (game.drillIndex < 15) {
        buttons.push(button("next-drill", 842, 614, 190, 52, "Next drill", { fontSize: 21 }));
      }
      buttons.push(button("menu", 1044, 614, 196, 52, "Menu", { fontSize: 21 }));
    } else if (type === "pause") {
      buttons.push(button("pause", 520, 392, 240, 48, "Resume", { fontSize: 21 }));
      buttons.push(button("concede", 520, 452, 240, 42, "Concede match", { fontSize: 19 }));
    }
    return buttons;
  }

  if (game.phase === "aim" && isPlayerTurn()) {
    buttons.push(button("throw", 1036, 694, 216, 46, "Throw  (Enter)", { fontSize: 23, active: true }));
    buttons.push(button("turn", 1036, 748, 104, 34, "Turn  (Q)", { fontSize: 18 }));
    buttons.push(button("replay", 1148, 748, 104, 34, "Replay (R)",
      { fontSize: 18, enabled: Boolean(game.lastFrames) }));
  } else if (game.phase === "slide" && isPlayerTurn()) {
    buttons.push(button("sweep", 1036, 694, 216, 46, "Hold to sweep", { fontSize: 23, active: game.sweepMouseHeld }));
    buttons.push(button("bias-left", 1036, 748, 104, 34, "◀ line", { fontSize: 18 }));
    buttons.push(button("bias-right", 1148, 748, 104, 34, "line ▶", { fontSize: 18 }));
  } else if (game.phase === "aim" && game.lastFrames) {
    buttons.push(button("replay", 1036, 694, 216, 46, "Replay last shot (R)", { fontSize: 20 }));
  }
  return buttons;
}

function openMenu() {
  game.overlay = {
    type: "menu",
    data: {
      progressLine:
        `Ladder unlocked to skip ${game.unlockedSkip + 1} of 10 · ` +
        `${game.drillsDone.size} of 16 drills complete · ${currentIce().name} ice`,
    },
  };
}

function activateButton(id) {
  // Scoring/result panels must not be replaced by menu, help or pause:
  // the match flow is waiting on their own buttons.
  const panelType = game.overlay && game.overlay.type;
  if ((panelType === "end" && ["menu", "help", "pause"].includes(id)) ||
      ((panelType === "result" || panelType === "drillResult") &&
        ["help", "pause"].includes(id))) {
    return;
  }
  ensureAudio();
  playButton();
  const overlayBefore = game.overlay ? game.overlay.type : null;
  if (id === "menu") openMenu();
  else if (id === "help") game.overlay = { type: "help", data: {} };
  else if (id === "close-overlay") game.overlay = null;
  else if (id === "sound") {
    game.muted = !game.muted;
    setMuted(game.muted);
    storage.set("muted", game.muted);
  } else if (id === "pause") {
    game.paused = !game.paused;
    if (game.paused) stopSweepSound();
    game.overlay = game.paused ? { type: "pause", data: {} } : null;
  } else if (id === "speed") {
    const speeds = [1, 2, 4, 8, 0.25];
    const next = speeds[(speeds.indexOf(game.speedFactor) + 1) % speeds.length];
    game.speedFactor = next;
    if (game.phase !== "aim") {
      setMessage(`Speed ${next}x`, next === 0.25 ? "Slow motion for reading the curl." : "");
    }
  } else if (id === "ladder-match") startMatch(8);
  else if (id === "quick-match") startMatch(4);
  else if (id === "demo") startMatch(8, true);
  else if (id === "choose-skip") game.overlay = { type: "ladder", data: {} };
  else if (id === "choose-ice") game.overlay = { type: "ices", data: {} };
  else if (id === "drills") {
    game.overlay = {
      type: "drills",
      data: { progressLine: `${game.drillsDone.size} of 16 drills complete.` },
    };
  } else if (id.startsWith("skip-")) {
    game.skipIndex = Number(id.slice(5));
    openMenu();
  } else if (id.startsWith("ice-")) {
    game.iceIndex = Number(id.slice(4));
    game.state.ice = currentIce();
    openMenu();
  } else if (id.startsWith("drill-")) {
    startDrill(Number(id.slice(6)));
  } else if (id === "throw") {
    if (game.phase === "aim" && isPlayerTurn() && !game.overlay) throwStone();
  } else if (id === "turn") {
    game.aim.turn *= -1;
    game.aimCacheKey = "";
    updatePrediction(0);
  } else if (id === "replay") startReplay();
  else if (id === "next-end") nextEnd();
  else if (id === "rematch") startMatch(game.state.endsTotal, game.mode === "demo");
  else if (id === "next-skip") {
    game.skipIndex = Math.min(9, game.skipIndex + 1);
    startMatch(8);
  } else if (id === "retry-drill") startDrill(game.drillIndex);
  else if (id === "next-drill") startDrill(Math.min(15, game.drillIndex + 1));
  else if (id === "concede") {
    game.paused = false;
    game.state.finished = true;
    game.state.winner = 1;
    showResult(null);
  }
  const overlayAfter = game.overlay ? game.overlay.type : null;
  if (overlayAfter !== overlayBefore) game.focusButtonId = null;
}

function buttonAt(x, y) {
  return [...game.buttons].reverse().find(
    (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
  );
}

// Keyboard menu navigation: every overlay keeps a visible focus that
// arrow keys, WASD and Tab move, and Enter or Space activates. The
// single Menu button stays on its shortcut key (Esc), so focus cycles
// only through the overlay's own items.
function focusableButtons() {
  if (!game.overlay) return [];
  return game.buttons.slice(1).filter((b) => b.enabled);
}

function ensureFocus() {
  const list = focusableButtons();
  if (!list.length) {
    game.focusButtonId = null;
    return;
  }
  if (list.some((b) => b.id === game.focusButtonId)) return;
  const preferred = list.find((b) => b.active) ||
    list.find((b) => ["ladder-match", "next-end", "rematch", "retry-drill",
      "close-overlay", "pause"].includes(b.id)) ||
    list[0];
  game.focusButtonId = preferred.id;
}

function moveFocus(code) {
  const list = focusableButtons();
  if (!list.length) return;
  ensureFocus();
  const cols = game.overlay.type === "drills" ? 4 : 1;
  const step = {
    Tab: 1,
    ArrowDown: cols, KeyS: cols,
    ArrowUp: -cols, KeyW: -cols,
    ArrowRight: 1, KeyD: 1,
    ArrowLeft: -1, KeyA: -1,
  }[code];
  if (!step) return;
  const index = list.findIndex((b) => b.id === game.focusButtonId);
  const next = ((index + step) % list.length + list.length) % list.length;
  game.focusButtonId = list[next].id;
  playButton();
}

const input = attachInput(canvas, {
  onPointerMove(x, y) {
    const hovered = buttonAt(x, y);
    game.hoverButtonId = hovered ? hovered.id : null;
    if (hovered && hovered.enabled && game.overlay &&
        focusableButtons().some((b) => b.id === hovered.id)) {
      game.focusButtonId = hovered.id;
    }
    if (game.phase === "aim" && isPlayerTurn() && !game.overlay && !game.paused) {
      if (x > ICE_GEOMETRY.hackX + 60) {
        const angle = Math.atan2(y - ICE_GEOMETRY.centreY, x - ICE_GEOMETRY.hackX);
        game.aim.angle = Math.max(-0.17, Math.min(0.17, angle));
        updatePrediction(0);
      }
    }
  },
  onPointerDown(x, y) {
    ensureAudio();
    if (game.phase === "replay") {
      endReplay();
      return;
    }
    const clicked = buttonAt(x, y);
    if (clicked && clicked.enabled) {
      if (clicked.id === "sweep") game.sweepMouseHeld = true;
      else if (clicked.id === "bias-left") game.biasHeld = -1;
      else if (clicked.id === "bias-right") game.biasHeld = 1;
      else activateButton(clicked.id);
      return;
    }
    if (game.phase === "slide" && isPlayerTurn()) game.sweepMouseHeld = true;
  },
  onPointerUp() {
    game.sweepMouseHeld = false;
    game.biasHeld = 0;
  },
  onWheel(direction) {
    if (game.phase === "aim" && isPlayerTurn() && !game.overlay) {
      game.aim.speed = Math.max(150, Math.min(435, game.aim.speed - direction * 6));
      updatePrediction(0);
    }
  },
  onKey(code, down, repeat) {
    if (!down) return;
    ensureAudio();
    if (code === "KeyM") activateButton("sound");
    else if (code === "KeyF") activateButton("speed");
    else if (code === "KeyP") activateButton("pause");
    else if (code === "Escape") {
      if (game.overlay && game.overlay.type !== "end" && game.overlay.type !== "result") {
        game.overlay = null;
        game.paused = false;
        game.focusButtonId = null;
      } else if (!game.overlay) {
        openMenu();
        game.focusButtonId = null;
      }
    } else if (game.overlay) {
      if (["Tab", "ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft",
        "KeyW", "KeyA", "KeyS", "KeyD"].includes(code)) {
        if (!repeat) moveFocus(code);
      } else if ((code === "Enter" || code === "Space") && !repeat) {
        ensureFocus();
        if (game.focusButtonId) activateButton(game.focusButtonId);
      }
    } else if (code === "Enter" && game.phase === "aim" && isPlayerTurn()) {
      throwStone();
    } else if ((code === "KeyQ" || code === "KeyE") && game.phase === "aim" && isPlayerTurn()) {
      activateButton("turn");
    } else if (code === "KeyR") {
      if (game.phase === "replay") endReplay();
      else startReplay();
    }
  },
});

function updateAimKeys(dt) {
  if (game.phase !== "aim" || !isPlayerTurn() || game.overlay || game.paused) return;
  let changed = false;
  if (input.isHeld("KeyA") || input.isHeld("ArrowLeft")) {
    game.aim.angle -= 0.05 * dt;
    changed = true;
  }
  if (input.isHeld("KeyD") || input.isHeld("ArrowRight")) {
    game.aim.angle += 0.05 * dt;
    changed = true;
  }
  if (input.isHeld("KeyW") || input.isHeld("ArrowUp")) {
    game.aim.speed += 60 * dt;
    changed = true;
  }
  if (input.isHeld("KeyS") || input.isHeld("ArrowDown")) {
    game.aim.speed -= 60 * dt;
    changed = true;
  }
  if (changed) {
    game.aim.angle = Math.max(-0.17, Math.min(0.17, game.aim.angle));
    game.aim.speed = Math.max(150, Math.min(435, game.aim.speed));
    updatePrediction(0);
  }
}

let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  game.time += dt;
  for (const flash of game.impactFlashes) flash.age += dt;
  game.impactFlashes = game.impactFlashes.filter((f) => f.age < 0.45);

  if (!game.paused) {
    updateAimKeys(dt);
    if (game.phase === "aim" && !isPlayerTurn() && !game.overlay) {
      game.aiTimer -= dt * Math.max(1, game.speedFactor);
      if (game.aiTimer <= 0) throwStone();
    } else if (game.phase === "slide") {
      updateSlide(dt);
    } else if (game.phase === "wait") {
      game.waitTimer -= dt;
      if (game.waitTimer <= 0 && game.waitAction) {
        const action = game.waitAction;
        game.waitAction = null;
        action();
      }
    } else if (game.phase === "replay") {
      updateReplay(dt);
    }
  }

  game.buttons = buildButtons();
  ensureFocus();
  const slidingStone = game.sliding
    ? game.state.stones.find((s) => s.id === game.sliding.deliveredId)
    : null;
  drawScene(ctx, {
    state: game.state,
    mode: game.mode,
    phase: game.phase,
    aim: game.aim,
    turnTeam: game.mode === "drill" ? 0 : teamToThrow(game.state),
    stonesLeft: game.mode === "drill"
      ? [game.phase === "aim" ? 1 : 0, 0]
      : [stonesLeftForTeam(game.state, 0), stonesLeftForTeam(game.state, 1)],
    skip: currentSkip(),
    ice: currentIce(),
    drill: SIXTEEN_CHALLENGE_DRILLS[game.drillIndex],
    drillIndex: game.drillIndex,
    trails: game.trails,
    slidingStone,
    isPlayerTurn: isPlayerTurn(),
    sweeping: game.currentSweepState || { active: false, side: 0 },
    message: game.message,
    subMessage: game.subMessage,
    overlay: game.overlay,
    buttons: game.buttons,
    hoverButtonId: game.hoverButtonId,
    focusButtonId: game.focusButtonId,
    countingIds: game.countingIds,
    impactFlashes: game.impactFlashes,
    time: game.time,
  });
  requestAnimationFrame(frame);
}

startMatch(8);
requestAnimationFrame(frame);
