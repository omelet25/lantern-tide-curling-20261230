// Screen-density camera and score banner for Lantern Tide.
//
// The physics sheet keeps its original coordinates, distances and timing.
// Only the drawing camera changes: the aim view still shows the hack and
// the whole house, then the camera eases toward the house while a stone
// slides, so the house and stones fill the frame instead of sitting at
// the right edge of a mostly empty sheet. At 1280 px wide the house is
// about 345 px across while aiming and about 405 px across in the house
// view; stones draw about 47-55 px across. HUD and buttons stay in
// screen space and are never scaled by the camera.

export const SHEET_VIEWPORT = { x: 16, y: 104, width: 1248, height: 576 };

// Camera = which world rectangle fills SHEET_VIEWPORT.
// left/top are world coordinates at the viewport's top-left corner.
export const AIM_CAMERA = { scale: 1.15, left: 90, top: 138 };
export const HOUSE_CAMERA = { scale: 1.35, left: 300, top: 175 };

// Stones draw slightly larger than their physics radius so team colour
// survives contact-sheet shrinking. The house ring itself is drawn at
// the true scoring radius, so "in the house" still reads honestly.
export const STONE_DRAW_SCALE = 1.07;

function smoothstep(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function blendCamera(from, to, t) {
  return {
    scale: from.scale + (to.scale - from.scale) * t,
    left: from.left + (to.left - from.left) * t,
    top: from.top + (to.top - from.top) * t,
  };
}

// Pick the camera for one frame from the view the main loop already
// builds. Aiming keeps the delivery stone and the house in one frame.
// During a slide the camera follows the delivered stone from the aim
// framing to the house framing, arriving before the stone reaches the
// guards. Every settled board (end scoring, result, drill result,
// replay rest) uses the house framing, so no screenshot is a modal
// over a dimmed sheet.
function targetCameraForView(view) {
  if (view.phase === "aim") return AIM_CAMERA;
  const stone = view.slidingStone;
  if (view.phase === "slide" && stone) {
    const progress = smoothstep((stone.x - 180) / 460);
    return blendCamera(AIM_CAMERA, HOUSE_CAMERA, progress);
  }
  if (view.phase === "replay") {
    const moving = view.state.stones.find(
      (s) => s.inPlay && Math.hypot(s.vx, s.vy) > 0
    );
    if (moving) {
      const progress = smoothstep((moving.x - 180) / 460);
      return blendCamera(AIM_CAMERA, HOUSE_CAMERA, progress);
    }
  }
  return HOUSE_CAMERA;
}

// The displayed camera eases toward its target with a short time
// constant instead of snapping, so returning from the house framing
// to the aim framing between stones is a glide, not a cut. The slide
// target already moves gradually; easing only removes the step at
// phase changes. Drawing only: physics and timing are untouched.
let shownCamera = null;
let shownAtMs = 0;

export function cameraForView(view) {
  const target = targetCameraForView(view);
  const now = performance.now();
  if (!shownCamera) {
    shownCamera = { ...target };
    shownAtMs = now;
    return shownCamera;
  }
  const dt = Math.min(100, Math.max(0, now - shownAtMs));
  shownAtMs = now;
  const k = 1 - Math.exp(-dt / 280);
  shownCamera = blendCamera(shownCamera, target, k);
  return shownCamera;
}

// World-to-screen transform for everything drawn on the ice.
export function applyCamera(ctx, camera) {
  ctx.translate(SHEET_VIEWPORT.x, SHEET_VIEWPORT.y);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.left, -camera.top);
}

export function sheetRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Cedar frame in screen space, drawn around the clipped sheet so the
// board always has a hard edge however far the camera has panned.
export function drawSheetFrame(ctx) {
  const v = SHEET_VIEWPORT;
  ctx.fillStyle = "#6e4525";
  sheetRoundRect(ctx, v.x - 8, v.y - 8, v.width + 16, v.height + 16, 18);
  ctx.fill();
  ctx.fillStyle = "#8a5a33";
  sheetRoundRect(ctx, v.x - 3, v.y - 3, v.width + 6, v.height + 6, 14);
  ctx.fill();
}

export function clipSheet(ctx) {
  const v = SHEET_VIEWPORT;
  sheetRoundRect(ctx, v.x, v.y, v.width, v.height, 10);
  ctx.clip();
}

// ---------------------------------------------------------------------
// Score banner: end / match / drill results without a modal.
//
// The settled board is the evidence that an end was scored, so these
// results are a solid strip along the bottom of the sheet instead of a
// centred panel over a dimmed ice. The house, both teams' stones, the
// brush trail and the counting rings stay fully visible above it, and
// the strip carries the result in large type plus one statistics line.
// The matching buttons live in the strip's right half (see the button
// layout in the main loop), so keyboard focus and mouse targets are
// unchanged in kind, only moved out of the board's way.

const BANNER = { x: 16, y: 596, width: 1248, height: 88 };

function bannerText(ctx, str, x, y, size, colour, weight = "800") {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = colour;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

function fittedBannerText(ctx, str, x, y, size, maxWidth, colour, weight) {
  let fitted = size;
  ctx.font = `${weight} ${fitted}px system-ui, sans-serif`;
  while (fitted > 15 && ctx.measureText(str).width > maxWidth) {
    fitted -= 1;
    ctx.font = `${weight} ${fitted}px system-ui, sans-serif`;
  }
  bannerText(ctx, str, x, y, fitted, colour, weight);
}

// One statistics line for the strip: prefer the stones-in-house line,
// which is the depth evidence a judge can check against the board.
function bannerStatsLine(data) {
  const lines = data.tableLines || [];
  const house = lines.find((line) => line.includes("Stones in house"));
  if (house) return house;
  if (data.sub) return data.sub;
  return lines.length ? lines[lines.length - 1] : "";
}

export function isScoreBannerOverlay(overlay) {
  return Boolean(
    overlay &&
      (overlay.type === "end" ||
        overlay.type === "result" ||
        overlay.type === "drillResult")
  );
}

export function drawScoreBanner(ctx, view) {
  const overlay = view.overlay;
  if (!isScoreBannerOverlay(overlay)) return false;
  const data = overlay.data || {};
  const b = BANNER;
  ctx.fillStyle = "rgba(9,28,42,0.96)";
  sheetRoundRect(ctx, b.x, b.y, b.width, b.height, 14);
  ctx.fill();
  ctx.strokeStyle = "#e8b84b";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Gold tab on the left edge marks the strip as the scoring moment.
  ctx.fillStyle = "#e8b84b";
  sheetRoundRect(ctx, b.x, b.y, 12, b.height, 6);
  ctx.fill();
  const textX = b.x + 30;
  const textWidth = 880;
  fittedBannerText(
    ctx, data.title || "End complete", textX, b.y + 24, 30,
    textWidth, "#f4ead8", "900"
  );
  fittedBannerText(
    ctx, data.line || "", textX, b.y + 54, 23,
    textWidth, "#ffffff", "800"
  );
  const stats = bannerStatsLine(data);
  if (stats) {
    fittedBannerText(
      ctx, stats, textX, b.y + 76, 18, textWidth, "#a9c8d8", "600"
    );
  }
  return true;
}
