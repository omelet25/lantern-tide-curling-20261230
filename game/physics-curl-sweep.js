// Physics: sliding friction, late-growing curl, sweeping, elastic collisions.
// All distances are canvas pixels on a 1280x800 top-down ice surface.

export const ICE_GEOMETRY = {
  width: 1280,
  height: 800,
  iceLeft: 24,
  iceTop: 112,
  iceRight: 1256,
  iceBottom: 664,
  centreY: 388,
  hackX: 120,
  hogLineX: 520,
  teeX: 1020,
  teeY: 388,
  backLineX: 1196,
  sideTopY: 140,
  sideBottomY: 636,
  houseRadius: 150,
  stoneRadius: 19,
};

export const SLIDE_PHYSICS = {
  baseDeceleration: 32, // px/s^2 on standard ice: a draw to the tee takes about 7.5 s
  stopSpeed: 5,
  restitution: 0.96,
  tangentialKeep: 0.985,
  maxShotSeconds: 22,
};

let nextStoneId = 1;

export function createStone(team, x, y, turn = 1) {
  return {
    id: nextStoneId++,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    turn,
    rotation: 0,
    inPlay: true,
    delivered: false,
    contacted: false,
    order: 0,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function stoneSpeed(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function speedToStopAt(distance, ice) {
  const decel = SLIDE_PHYSICS.baseDeceleration * (ice ? ice.friction : 1);
  return Math.sqrt(Math.max(0, 2 * decel * distance));
}

// Curl acceleration grows as the stone slows, so the bend comes late.
export function curlAcceleration(speed, ice) {
  const curliness = ice ? ice.curl : 1;
  const slowFactor = 72 / (speed + 72);
  return 24 * curliness * Math.pow(slowFactor, 1.45);
}

// Sweeping cuts friction and can bias the line sideways. Both effects are
// stronger at low speed, matching the published sweeping measurements the
// design is based on (distance gain first, line change second, late effect).
export function sweepEffect(speed) {
  const slowFactor = 78 / (speed + 78);
  return {
    frictionKeep: 1 - 0.68 * Math.pow(slowFactor, 2.0),
    sideAcceleration: 6.0 * Math.pow(slowFactor, 1.6),
  };
}

function removeIfOutOfBounds(stone, events) {
  const g = ICE_GEOMETRY;
  const r = g.stoneRadius;
  if (!stone.inPlay) return;
  if (stone.y < g.sideTopY + r || stone.y > g.sideBottomY - r) {
    stone.inPlay = false;
    stone.vx = 0;
    stone.vy = 0;
    if (events) events.push({ type: "out-side", id: stone.id });
  } else if (stone.x - r > g.backLineX) {
    stone.inPlay = false;
    stone.vx = 0;
    stone.vy = 0;
    if (events) events.push({ type: "out-back", id: stone.id });
  } else if (stone.x < g.iceLeft + 4) {
    stone.inPlay = false;
    stone.vx = 0;
    stone.vy = 0;
    if (events) events.push({ type: "out-back", id: stone.id });
  }
}

// Advance every moving stone by dt. sweep = { active, side, stoneId } where
// side is -1 (bias up-screen), 0 (straight) or 1 (bias down-screen).
export function stepStones(stones, dt, ice, sweep, events) {
  const decelBase = SLIDE_PHYSICS.baseDeceleration * (ice ? ice.friction : 1);
  for (const stone of stones) {
    if (!stone.inPlay) continue;
    const speed = stoneSpeed(stone);
    if (speed <= 0) continue;
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    let decel = decelBase;
    let sideAccel = 0;
    if (sweep && sweep.active && sweep.stoneId === stone.id) {
      const effect = sweepEffect(speed);
      decel *= effect.frictionKeep;
      sideAccel = sweep.side * effect.sideAcceleration;
    }
    const curl = stone.turn * curlAcceleration(speed, ice);
    // Right-hand perpendicular of travel (screen y grows downward).
    const px = -uy;
    const py = ux;
    let ax = -decel * ux + curl * px;
    let ay = -decel * uy + curl * py + sideAccel;
    stone.vx += ax * dt;
    stone.vy += ay * dt;
    const newSpeed = stoneSpeed(stone);
    if (newSpeed < SLIDE_PHYSICS.stopSpeed && speed < 26) {
      stone.vx = 0;
      stone.vy = 0;
    } else {
      stone.x += stone.vx * dt;
      stone.y += stone.vy * dt;
      stone.rotation += stone.turn * dt * (0.55 + 26 / (newSpeed + 30));
    }
    removeIfOutOfBounds(stone, events);
  }
  resolveCollisions(stones, events);
}

export function resolveCollisions(stones, events) {
  const r = ICE_GEOMETRY.stoneRadius;
  const minDist = r * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq === 0) continue;
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (minDist - dist) / 2 + 0.05;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const closing = rvx * nx + rvy * ny;
      if (closing < 0) {
        const impulse = (-(1 + SLIDE_PHYSICS.restitution) / 2) * closing;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;
        // Slight tangential drag so hit-and-roll shots settle naturally.
        const tx = -ny;
        const ty = nx;
        const aTan = (a.vx * tx + a.vy * ty) * (1 - SLIDE_PHYSICS.tangentialKeep);
        const bTan = (b.vx * tx + b.vy * ty) * (1 - SLIDE_PHYSICS.tangentialKeep);
        a.vx -= aTan * tx;
        a.vy -= aTan * ty;
        b.vx -= bTan * tx;
        b.vy -= bTan * ty;
        a.contacted = true;
        b.contacted = true;
        if (events) {
          events.push({
            type: "collision",
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
            strength: Math.min(1, Math.abs(closing) / 260),
            ids: [a.id, b.id],
          });
        }
      }
      removeIfOutOfBounds(a, events);
      removeIfOutOfBounds(b, events);
    }
  }
}

export function anyStoneMoving(stones) {
  return stones.some((s) => s.inPlay && stoneSpeed(s) > 0);
}

// Simulate one delivered shot on a clone. shot = { team, angle, speed, turn }.
// sweepPlan(speed, stone) may return { active, side } for AI and measurement.
export function simulateShot(stones, shot, ice, sweepPlan, recordFrames, stepSeconds = 1 / 180) {
  const g = ICE_GEOMETRY;
  const sim = cloneStones(stones);
  const delivered = createStone(shot.team, g.hackX, g.centreY, shot.turn);
  delivered.delivered = true;
  delivered.vx = Math.cos(shot.angle) * shot.speed;
  delivered.vy = Math.sin(shot.angle) * shot.speed;
  sim.push(delivered);
  const events = [];
  const path = [{ x: delivered.x, y: delivered.y }];
  const frames = recordFrames ? [cloneStones(sim)] : null;
  const dt = stepSeconds;
  let time = 0;
  let frameTimer = 0;
  while (anyStoneMoving(sim) && time < SLIDE_PHYSICS.maxShotSeconds) {
    let sweep = null;
    if (sweepPlan && delivered.inPlay && stoneSpeed(delivered) > 0) {
      const plan = sweepPlan(stoneSpeed(delivered), delivered, time);
      if (plan && plan.active) {
        sweep = { active: true, side: plan.side || 0, stoneId: delivered.id };
      }
    }
    stepStones(sim, dt, ice, sweep, events);
    time += dt;
    frameTimer += dt;
    if (frameTimer >= 1 / 30) {
      frameTimer = 0;
      if (delivered.inPlay) path.push({ x: delivered.x, y: delivered.y });
      if (frames) frames.push(cloneStones(sim));
    }
  }
  for (const stone of sim) {
    stone.vx = 0;
    stone.vy = 0;
  }
  if (frames) frames.push(cloneStones(sim));
  return {
    stones: sim,
    deliveredId: delivered.id,
    contacted: delivered.contacted,
    duration: time,
    path,
    frames,
    events,
  };
}

// Predicted path for the aiming display: same physics, no sweeping.
export function predictShotPath(stones, shot, ice) {
  const result = simulateShot(stones, shot, ice, null, false, 1 / 90);
  const delivered = result.stones.find((s) => s.id === result.deliveredId);
  return {
    path: result.path,
    stopX: delivered.x,
    stopY: delivered.y,
    staysInPlay: delivered.inPlay,
    contacted: result.contacted,
    stones: result.stones,
  };
}
