// Rendering: top-down harbour ice, house, both teams' stones, brush trails,
// and a HUD that always shows end, hammer, score and the volume strip.
// Flat colours only, so screenshots stay small and shrink cleanly.

import { ICE_GEOMETRY } from "./physics-curl-sweep.js";
import { stoneInHouse, distanceToTee } from "./rules-eight-ends.js";

export const LANTERN_TIDE_PALETTE = {
  harbour: "#0b2233",
  panel: "#11314a",
  panelEdge: "#2b5878",
  cedar: "#8a5a33",
  cedarDark: "#6e4525",
  iceLight: "#e3f0f6",
  iceDeep: "#b7d3e2",
  line: "#5b7d8f",
  lantern: "#0e7c86",
  lanternBright: "#17a2b0",
  ember: "#d95f2e",
  emberBright: "#f07f45",
  gold: "#e8b84b",
  ink: "#10222f",
  paper: "#f4ead8",
};

const TEAM_COLOURS = [
  { main: "#0e7c86", bright: "#17a2b0", name: "Lantern" },
  { main: "#d95f2e", bright: "#f07f45", name: "Ember" },
];

// Deterministic ice pebble speckle, sparse so PNG screenshots stay small.
const PEBBLES = (() => {
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const g = ICE_GEOMETRY;
  return Array.from({ length: 130 }, () => ({
    x: g.iceLeft + 14 + rand() * (g.iceRight - g.iceLeft - 28),
    y: g.iceTop + 12 + rand() * (g.iceBottom - g.iceTop - 24),
    r: 0.8 + rand() * 1.5,
  }));
})();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, colour, align = "left", weight = "600", family = "system-ui, sans-serif") {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

// Shrink-to-fit: long labels (drill names, goal lines) must never spill
// past their cell or panel, whatever font the browser substitutes.
function fittedSize(ctx, str, size, maxWidth, weight = "600", family = "system-ui, sans-serif") {
  let fitted = size;
  ctx.font = `${weight} ${fitted}px ${family}`;
  while (fitted > 11 && ctx.measureText(str).width > maxWidth) {
    fitted -= 1;
    ctx.font = `${weight} ${fitted}px ${family}`;
  }
  return fitted;
}

function fitText(ctx, str, x, y, size, maxWidth, colour, align = "left", weight = "600") {
  text(ctx, str, x, y, fittedSize(ctx, str, size, maxWidth, weight), colour, align, weight);
}

// Word-wrap into at most maxLines lines that each fit maxWidth; the last
// line shrinks instead of overflowing if the text still runs long.
function wrapLines(ctx, str, size, maxWidth, weight, maxLines) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(trial).width > maxWidth && lines.length < maxLines - 1) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function drawBackdrop(ctx, view) {
  const p = LANTERN_TIDE_PALETTE;
  ctx.fillStyle = p.harbour;
  ctx.fillRect(0, 0, 1280, 800);
  void view;
}

function drawIce(ctx, view) {
  const g = ICE_GEOMETRY;
  const p = LANTERN_TIDE_PALETTE;
  // Cedar frame.
  ctx.fillStyle = p.cedarDark;
  roundRect(ctx, g.iceLeft - 12, g.iceTop - 12, g.iceRight - g.iceLeft + 24, g.iceBottom - g.iceTop + 24, 18);
  ctx.fill();
  ctx.fillStyle = p.cedar;
  roundRect(ctx, g.iceLeft - 7, g.iceTop - 7, g.iceRight - g.iceLeft + 14, g.iceBottom - g.iceTop + 14, 14);
  ctx.fill();
  // Flat ice colour with lane bands: gradients bloat PNG screenshots.
  ctx.fillStyle = "#d7e9f1";
  roundRect(ctx, g.iceLeft, g.iceTop, g.iceRight - g.iceLeft, g.iceBottom - g.iceTop, 10);
  ctx.fill();
  ctx.save();
  roundRect(ctx, g.iceLeft, g.iceTop, g.iceRight - g.iceLeft, g.iceBottom - g.iceTop, 10);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.13)";
  for (let i = 0; i < 6; i++) {
    if (i % 2 === 0) ctx.fillRect(g.iceLeft + i * 206, g.iceTop, 103, g.iceBottom - g.iceTop);
  }
  ctx.fillStyle = "rgba(90,130,155,0.13)";
  for (const pebble of PEBBLES) {
    ctx.beginPath();
    ctx.arc(pebble.x, pebble.y, pebble.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Free guard zone tint between hog line and tee.
  ctx.fillStyle = "rgba(232,184,75,0.09)";
  ctx.fillRect(g.hogLineX, g.sideTopY, g.teeX - g.hogLineX, g.sideBottomY - g.sideTopY);
  // Delivery lane guides and harbour-lantern reflections, so the long
  // run from hack to hog line reads as part of the sheet, not empty ice.
  ctx.strokeStyle = "rgba(20,112,126,0.16)";
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 14]);
  for (const dy of [-118, 118]) {
    ctx.beginPath();
    ctx.moveTo(g.iceLeft + 26, g.centreY + dy);
    ctx.lineTo(g.hogLineX - 18, g.centreY + dy);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (let i = 0; i < 7; i++) {
    const lx = g.iceLeft + 70 + i * 72;
    for (const ly of [g.sideTopY + 26, g.sideBottomY - 26]) {
      ctx.fillStyle = "rgba(232,184,75,0.20)";
      ctx.beginPath();
      ctx.arc(lx, ly, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(138,100,20,0.55)";
      ctx.beginPath();
      ctx.arc(lx, ly, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Lines.
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(g.iceLeft + 8, g.centreY);
  ctx.lineTo(g.iceRight - 8, g.centreY);
  ctx.moveTo(g.teeX, g.sideTopY);
  ctx.lineTo(g.teeX, g.sideBottomY);
  ctx.moveTo(g.backLineX, g.sideTopY);
  ctx.lineTo(g.backLineX, g.sideBottomY);
  ctx.moveTo(g.iceLeft + 8, g.sideTopY);
  ctx.lineTo(g.iceRight - 8, g.sideTopY);
  ctx.moveTo(g.iceLeft + 8, g.sideBottomY);
  ctx.lineTo(g.iceRight - 8, g.sideBottomY);
  ctx.stroke();
  // Hog line, unmistakable.
  ctx.strokeStyle = "#c33d2e";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(g.hogLineX, g.sideTopY);
  ctx.lineTo(g.hogLineX, g.sideBottomY);
  ctx.stroke();
  // Hack marks.
  ctx.fillStyle = "#33424e";
  roundRect(ctx, g.hackX - 26, g.centreY - 34, 34, 9, 4);
  ctx.fill();
  roundRect(ctx, g.hackX - 26, g.centreY + 25, 34, 9, 4);
  ctx.fill();

  drawHouse(ctx);
  text(ctx, "HOG LINE", g.hogLineX, g.sideTopY - 16, 16, "#8e2f23", "center", "800");
  text(ctx, "FREE GUARD ZONE", (g.hogLineX + g.teeX) / 2, g.sideTopY - 16, 16, "#7a5c14", "center", "800");
  text(ctx, "BACK LINE", g.backLineX, g.sideBottomY + 17, 15, p.line, "center", "800");
}

function drawHouse(ctx) {
  const g = ICE_GEOMETRY;
  const rings = [
    [g.houseRadius, "#14707e"],
    [g.houseRadius * 0.68, "#f2f5f4"],
    [g.houseRadius * 0.4, "#d95f2e"],
    [g.houseRadius * 0.16, "#f7f3e8"],
  ];
  for (const [radius, colour] of rings) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(g.teeX, g.teeY, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(16,34,47,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(g.teeX, g.teeY, g.houseRadius, 0, Math.PI * 2);
  ctx.stroke();
  // Lantern dot on the tee.
  ctx.fillStyle = LANTERN_TIDE_PALETTE.gold;
  ctx.beginPath();
  ctx.arc(g.teeX, g.teeY, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#8a6414";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawTrails(ctx, view) {
  for (const trail of view.trails) {
    if (trail.points.length < 2) continue;
    ctx.strokeStyle = trail.bright
      ? "rgba(255,255,255,0.42)"
      : "rgba(255,255,255,0.24)";
    ctx.lineWidth = trail.bright ? 17 : 13;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(trail.points[0].x, trail.points[0].y);
    for (const point of trail.points) ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.strokeStyle = trail.team === 0
      ? "rgba(14,124,134,0.20)"
      : "rgba(217,95,46,0.20)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(trail.points[0].x, trail.points[0].y);
    for (const point of trail.points) ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }
}

function drawStone(ctx, stone, view) {
  const r = ICE_GEOMETRY.stoneRadius;
  const colours = TEAM_COLOURS[stone.team];
  ctx.fillStyle = "rgba(16,34,47,0.28)";
  ctx.beginPath();
  ctx.ellipse(stone.x + 3, stone.y + 5, r, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7d868f";
  ctx.beginPath();
  ctx.arc(stone.x, stone.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(16,34,47,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(stone.x, stone.y, r - 4.5, 0, Math.PI * 2);
  ctx.stroke();
  // Handle, rotated by the stone's spin so curl direction reads on screen.
  ctx.save();
  ctx.translate(stone.x, stone.y);
  ctx.rotate(stone.rotation);
  ctx.fillStyle = colours.main;
  roundRect(ctx, -13, -5, 26, 10, 5);
  ctx.fill();
  ctx.fillStyle = colours.bright;
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(-9, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (view.countingIds && view.countingIds.includes(stone.id)) {
    ctx.strokeStyle = LANTERN_TIDE_PALETTE.gold;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(stone.x, stone.y, r + 5 + Math.sin(view.time * 4) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawSweeper(ctx, view) {
  const stone = view.slidingStone;
  if (!stone || !view.sweeping.active) return;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= 0) return;
  const ux = stone.vx / speed;
  const uy = stone.vy / speed;
  const px = -uy;
  const py = ux;
  const scrub = Math.sin(view.time * 17) * 18;
  const sideOffset = view.sweeping.side * 20;
  const brushX = stone.x + ux * 44 + px * (scrub + sideOffset);
  const brushY = stone.y + uy * 44 + py * (scrub + sideOffset);
  const personX = stone.x + px * 66 - ux * 8;
  const personY = stone.y + py * 66 - uy * 8;
  // Brush handle and head.
  ctx.strokeStyle = "#6e4525";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(personX, personY);
  ctx.lineTo(brushX, brushY);
  ctx.stroke();
  ctx.save();
  ctx.translate(brushX, brushY);
  ctx.rotate(Math.atan2(uy, ux));
  ctx.fillStyle = TEAM_COLOURS[stone.team].main;
  roundRect(ctx, -8, -26, 16, 52, 6);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = -20; i <= 20; i += 8) ctx.fillRect(5, i, 7, 4);
  ctx.restore();
  // Sweeper figure: head, coat, skates. Sized to read at contact-sheet
  // scale, not as a dot beside the stone.
  ctx.fillStyle = "rgba(16,34,47,0.25)";
  ctx.beginPath();
  ctx.ellipse(personX + 3, personY + 16, 17, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = TEAM_COLOURS[stone.team].main;
  ctx.beginPath();
  ctx.arc(personX, personY, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = "#e8c39a";
  ctx.beginPath();
  ctx.arc(personX, personY - 5, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = TEAM_COLOURS[stone.team].bright;
  ctx.beginPath();
  ctx.arc(personX, personY - 10, 12, Math.PI, Math.PI * 2);
  ctx.fill();
  // Label pill trails behind and above the stone, clear of the stone and
  // the sweeper, on an opaque ground so it stays readable over the house.
  const labelX = Math.max(86, Math.min(1194, stone.x - ux * 92));
  const labelY = Math.max(128, Math.min(648, stone.y - uy * 92 - 40));
  ctx.fillStyle = "rgba(11,58,74,0.92)";
  roundRect(ctx, labelX - 52, labelY - 17, 104, 34, 17);
  ctx.fill();
  ctx.strokeStyle = LANTERN_TIDE_PALETTE.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, "SWEEP", labelX, labelY + 1, 21, "#ffffff", "center", "900");
  if (view.sweeping.side !== 0) {
    const arrow = view.sweeping.side < 0 ? "▲ line up" : "▼ line down";
    text(ctx, arrow, labelX, labelY - 32, 17, "#0b4a52", "center", "800");
  }
}

function drawAim(ctx, view) {
  if (!view.aim || view.phase !== "aim") return;
  const g = ICE_GEOMETRY;
  const pred = view.aim.prediction;
  // Delivery stone waiting at the hack.
  drawStone(ctx, {
    id: -1, team: view.turnTeam, x: g.hackX, y: g.centreY,
    rotation: view.aim.turn > 0 ? 0.5 : -0.5,
  }, view);
  if (pred && pred.path.length > 1) {
    ctx.fillStyle = "rgba(11,58,74,0.75)";
    pred.path.forEach((point, i) => {
      if (i % 2 !== 0) return;
      const fade = 1 - i / pred.path.length;
      ctx.globalAlpha = 0.25 + fade * 0.65;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (pred.staysInPlay) {
      ctx.strokeStyle = TEAM_COLOURS[view.turnTeam].main;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pred.stopX, pred.stopY, g.stoneRadius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pred.stopX - 9, pred.stopY);
      ctx.lineTo(pred.stopX + 9, pred.stopY);
      ctx.moveTo(pred.stopX, pred.stopY - 9);
      ctx.lineTo(pred.stopX, pred.stopY + 9);
      ctx.stroke();
    } else {
      text(ctx, "through the house", Math.min(pred.stopX, 1150), pred.stopY - 34,
        19, "#8e2f23", "center", "800");
    }
  }
  // Turn indicator near the hack.
  const turnLabel = view.aim.turn > 0 ? "turn ↻ curls down" : "turn ↺ curls up";
  text(ctx, turnLabel, g.hackX + 6, g.centreY + 58, 18, "#0b4a52", "left", "800");
}

function hammerIcon(ctx, x, y, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.55);
  ctx.fillStyle = colour;
  roundRect(ctx, -9, -2.5, 17, 5, 2.5);
  ctx.fill();
  roundRect(ctx, 5, -7, 8, 14, 2.5);
  ctx.fill();
  ctx.restore();
}

function drawHud(ctx, view) {
  const p = LANTERN_TIDE_PALETTE;
  const state = view.state;
  // Title and volume strip, present in every screenshot.
  text(ctx, "LANTERN TIDE", 26, 34, 35, p.paper, "left", "800", "Georgia, serif");
  text(ctx, "8 ENDS · 10 SKIPS · 5 ICES · 16 DRILLS", 28, 70, 19, p.gold, "left", "800");
  // Score panel: names and score, hammer pill under the hammer team,
  // stones-remaining pips and the end counter along the bottom.
  ctx.fillStyle = p.panel;
  roundRect(ctx, 408, 6, 464, 90, 14);
  ctx.fill();
  ctx.strokeStyle = p.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, "LANTERN", 492, 28, 25, TEAM_COLOURS[0].bright, "center", "900");
  text(ctx, "EMBER", 788, 28, 25, TEAM_COLOURS[1].bright, "center", "900");
  text(ctx, `${state.score[0]} — ${state.score[1]}`, 640, 30, 40, "#ffffff", "center", "900");
  const hammerX = state.hammer === 0 ? 492 : 788;
  ctx.fillStyle = "rgba(232,184,75,0.18)";
  roundRect(ctx, hammerX - 58, 44, 116, 22, 11);
  ctx.fill();
  hammerIcon(ctx, hammerX - 44, 55, p.gold);
  text(ctx, "HAMMER", hammerX + 8, 55, 16, p.gold, "center", "900");
  const endLabel = state.extraEnd
    ? `EXTRA END ${state.end}`
    : `END ${state.end} / ${state.endsTotal}`;
  text(ctx, endLabel, 640, 80, 21, p.paper, "center", "800");
  for (let team = 0; team < 2; team++) {
    const left = view.stonesLeft[team];
    const baseX = team === 0 ? 430 : 724;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i < left ? TEAM_COLOURS[team].bright : "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.arc(baseX + i * 16, 80, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Opponent and ice, top right (buttons sit below this line).
  if (view.mode === "drill" && view.drill) {
    text(ctx, `DRILL ${view.drillIndex + 1} / 16`, 1254, 24, 23, p.paper, "right", "900");
    text(ctx, view.drill.name, 1254, 47, 19, p.gold, "right", "700");
  } else if (view.skip) {
    text(ctx, `vs ${view.skip.name} · ${view.skip.rating}`, 1254, 24, 23, p.paper, "right", "900");
    text(ctx, `${view.ice.name} ice`, 1254, 47, 19, "#a9c8d8", "right", "700");
  }
}

const WEIGHT_MARKERS = [
  { speed: 196, label: "Guard" },
  { speed: 240, label: "Draw" },
  { speed: 300, label: "Firm" },
  { speed: 362, label: "Hit" },
  { speed: 408, label: "Peel" },
];

export function weightName(speed) {
  let name = "Guard";
  for (const marker of WEIGHT_MARKERS) {
    if (speed >= marker.speed - 14) name = marker.label;
  }
  return name;
}

function drawBottomBar(ctx, view) {
  const p = LANTERN_TIDE_PALETTE;
  ctx.fillStyle = "rgba(9,28,42,0.92)";
  roundRect(ctx, 14, 682, 1252, 104, 14);
  ctx.fill();
  ctx.strokeStyle = p.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  fitText(ctx, view.message || "", 32, 712, 25, 660, "#ffffff", "left", "800");
  fitText(ctx, view.subMessage || "", 32, 748, 18, 660, "#a9c8d8", "left", "600");
  if (view.phase === "aim" && view.aim) {
    const barX = 700;
    const barW = 300;
    const min = 150;
    const max = 435;
    text(ctx, `Weight ${Math.round(view.aim.speed)} · ${weightName(view.aim.speed)}`,
      barX + barW / 2, 704, 21, p.gold, "center", "900");
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    roundRect(ctx, barX, 722, barW, 14, 7);
    ctx.fill();
    const frac = (view.aim.speed - min) / (max - min);
    ctx.fillStyle = TEAM_COLOURS[view.turnTeam].bright;
    roundRect(ctx, barX, 722, Math.max(14, barW * frac), 14, 7);
    ctx.fill();
    for (const marker of WEIGHT_MARKERS) {
      const mx = barX + ((marker.speed - min) / (max - min)) * barW;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(mx - 1, 718, 2, 22);
      text(ctx, marker.label, mx, 758, 15, "#cfe0ea", "center", "700");
    }
  }
  if (view.phase === "slide" && view.isPlayerTurn) {
    const label = view.sweeping.active
      ? "Sweeping: A / D biases the line"
      : "Hold SPACE or mouse to sweep";
    text(ctx, label, 850, 730, 21, "#cfe0ea", "center", "800");
  }
}

export function drawButton(ctx, button, hovered, focused = false) {
  const p = LANTERN_TIDE_PALETTE;
  const fill = !button.enabled
    ? "rgba(90,105,118,0.55)"
    : button.active
      ? TEAM_COLOURS[0].main
      : hovered || focused
        ? "#1d4a68"
        : p.panel;
  ctx.fillStyle = fill;
  roundRect(ctx, button.x, button.y, button.w, button.h, 10);
  ctx.fill();
  ctx.strokeStyle = focused || button.active ? p.gold : p.panelEdge;
  ctx.lineWidth = focused ? 4 : button.active ? 2.5 : 1.8;
  ctx.stroke();
  if (focused) {
    // Keyboard focus marker: a caret in the left margin of the cell.
    ctx.fillStyle = p.gold;
    ctx.beginPath();
    ctx.moveTo(button.x + 9, button.y + button.h / 2 - 8);
    ctx.lineTo(button.x + 21, button.y + button.h / 2);
    ctx.lineTo(button.x + 9, button.y + button.h / 2 + 8);
    ctx.closePath();
    ctx.fill();
  }
  const labelColour = button.enabled ? "#ffffff" : "#9fb2bf";
  if (button.labelLines && button.labelLines.length > 1) {
    button.labelLines.forEach((line, i) => {
      fitText(ctx, line, button.x + button.w / 2,
        button.y + button.h / 2 - 24 + i * 24,
        button.fontSize || 20, button.w - 34, labelColour, "center", "800");
    });
  } else {
    const labelY = button.sub ? button.y + button.h / 2 - 13 : button.y + button.h / 2;
    fitText(ctx, button.label, button.x + button.w / 2, labelY,
      button.fontSize || 20, button.w - 34, labelColour, "center", "800");
  }
  if (button.sub) {
    fitText(ctx, button.sub, button.x + button.w / 2, button.y + button.h / 2 + 19,
      15, button.w - 24, "#b9d2df", "center", "600");
  }
}

function panel(ctx, x, y, w, h, title) {
  const p = LANTERN_TIDE_PALETTE;
  ctx.fillStyle = "rgba(6,22,34,0.66)";
  ctx.fillRect(0, 0, 1280, 800);
  ctx.fillStyle = "rgba(13,38,56,0.97)";
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = p.gold;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(ctx, title, x + w / 2, y + 38, 34, p.paper, "center", "800", "Georgia, serif");
}

function drawOverlay(ctx, view) {
  const overlay = view.overlay;
  if (!overlay) return;
  const p = LANTERN_TIDE_PALETTE;
  const d = overlay.data || {};
  if (overlay.type === "menu") {
    panel(ctx, 290, 104, 700, 572, "Lantern Tide");
    text(ctx, "Eight ends under the harbour lanterns. Beat ten skips,",
      640, 184, 21, "#cfe0ea", "center", "600");
    text(ctx, "read five ices, master sixteen challenge shots.",
      640, 212, 21, "#cfe0ea", "center", "600");
    text(ctx, d.progressLine || "", 640, 600, 18, p.gold, "center", "700");
  } else if (overlay.type === "ladder") {
    panel(ctx, 240, 92, 800, 620, "The Ladder of Ten Skips");
    text(ctx, "Win an 8-end match to unlock the next skip.",
      640, 158, 18, "#cfe0ea", "center", "600");
  } else if (overlay.type === "ices") {
    panel(ctx, 300, 128, 680, 520, "Five Ice Conditions");
  } else if (overlay.type === "drills") {
    panel(ctx, 190, 104, 900, 576, "Sixteen Challenge Shots");
    text(ctx, d.progressLine || "", 640, 172, 19, p.gold, "center", "700");
  } else if (overlay.type === "help") {
    panel(ctx, 210, 92, 860, 624, "How to Play");
    const left = [
      "Aim: mouse or A / D and arrow keys",
      "Weight: mouse wheel, W / S, or up / down",
      "Turn: Q or E flips the curl",
      "Throw: Enter or the Throw button",
      "Sweep: hold Space or mouse while sliding",
      "Bias the line: A / D while sweeping",
      "Pause P · Speed F · Replay R · Sound M",
      "Menus: arrow keys or Tab move, Enter picks",
      "Every screen works with keyboard alone",
      "and with mouse alone.",
    ];
    const right = [
      "8 ends, 16 stones each end, hammer last.",
      "Only the closest team scores, one point",
      "per stone beating the opponent's best.",
      "Blank end: no score, hammer stays.",
      "Steal: score without the hammer.",
      "Free guard zone: for the first 5 stones",
      "a guard cannot be removed; a centre",
      "guard cannot be ticked off the line.",
      "Hogged stones and stones on a side",
      "line or past the back line are removed.",
      "Tied after 8 ends: extra end decides.",
    ];
    left.forEach((line, i) =>
      fitText(ctx, line, 262, 188 + i * 34, 20, 382, "#e6f0f5", "left", "600"));
    right.forEach((line, i) =>
      fitText(ctx, line, 672, 188 + i * 34, 20, 368, "#e6f0f5", "left", "600"));
    text(ctx, "Aim", 262, 158, 23, p.gold, "left", "900");
    text(ctx, "Rules in force", 672, 158, 23, p.gold, "left", "900");
  } else if (overlay.type === "end") {
    // Offset left so the house and counting stones stay visible.
    panel(ctx, 130, 160, 580, 450, d.title || "End complete");
    wrapLines(ctx, d.line || "", 23, 516, "800", 2).forEach((line, i) =>
      fitText(ctx, line, 420, 232 + i * 30, 23, 516, "#ffffff", "center", "800"));
    (d.tableLines || []).forEach((line, i) =>
      fitText(ctx, line, 420, 300 + i * 31, 20, 516, "#cfe0ea", "center", "600"));
    text(ctx, "8 ENDS · 10 SKIPS · 5 ICES · 16 DRILLS",
      420, 580, 18, p.gold, "center", "800");
  } else if (overlay.type === "result") {
    panel(ctx, 130, 140, 640, 500, d.title || "Match complete");
    wrapLines(ctx, d.line || "", 26, 576, "900", 2).forEach((line, i) =>
      fitText(ctx, line, 450, 220 + i * 32, 26, 576, "#ffffff", "center", "900"));
    (d.tableLines || []).forEach((line, i) =>
      fitText(ctx, line, 450, 288 + i * 31, 20, 576, "#cfe0ea", "center", "600"));
  } else if (overlay.type === "drillResult") {
    panel(ctx, 140, 190, 600, 380, d.title || "Drill");
    const goalLines = wrapLines(ctx, d.line || "", 24, 524, "800", 3);
    goalLines.forEach((line, i) =>
      fitText(ctx, line, 440, 268 + i * 32, 24, 524, "#ffffff", "center", "800"));
    fitText(ctx, d.sub || "", 440, 268 + goalLines.length * 32 + 14, 19, 524,
      "#cfe0ea", "center", "600");
  } else if (overlay.type === "pause") {
    panel(ctx, 440, 250, 400, 270, "Paused");
    text(ctx, "P resumes. The ice waits.", 640, 356, 21, "#cfe0ea", "center", "600");
  }
}

export function drawScene(ctx, view) {
  drawBackdrop(ctx, view);
  drawIce(ctx, view);
  drawTrails(ctx, view);
  const stones = [...view.state.stones]
    .filter((s) => s.inPlay)
    .sort((a, b) => a.y - b.y);
  for (const stone of stones) drawStone(ctx, stone, view);
  for (const flash of view.impactFlashes || []) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.8 - flash.age * 2.4)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(flash.x, flash.y, 14 + flash.age * 90, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawAim(ctx, view);
  drawSweeper(ctx, view);
  drawHud(ctx, view);
  drawBottomBar(ctx, view);
  drawOverlay(ctx, view);
  for (const button of view.buttons) {
    drawButton(ctx, button, button.id === view.hoverButtonId,
      button.id === view.focusButtonId);
  }
}

export { TEAM_COLOURS, text as drawText, roundRect };
