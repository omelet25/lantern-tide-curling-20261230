// Input: keyboard and mouse both drive the whole game. This module only
// translates events into canvas coordinates and key codes; the match flow
// decides what they mean in each phase.

export const KEYBOARD_AND_MOUSE_CONTROLS = {
  aimKeys: ["ArrowLeft", "ArrowRight", "KeyA", "KeyD"],
  weightKeys: ["ArrowUp", "ArrowDown", "KeyW", "KeyS"],
  throwKey: "Enter",
  sweepKey: "Space",
};

export function attachInput(canvas, handlers) {
  const held = new Set();

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  canvas.addEventListener("pointermove", (event) => {
    const pos = toCanvas(event);
    handlers.onPointerMove(pos.x, pos.y);
  });
  canvas.addEventListener("pointerdown", (event) => {
    canvas.focus();
    const pos = toCanvas(event);
    handlers.onPointerDown(pos.x, pos.y, event.button);
  });
  window.addEventListener("pointerup", (event) => {
    const pos = toCanvas(event);
    handlers.onPointerUp(pos.x, pos.y, event.button);
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      handlers.onWheel(Math.sign(event.deltaY));
    },
    { passive: false }
  );
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  window.addEventListener("keydown", (event) => {
    const gameKeys = [
      "Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown",
      "Enter", "Tab",
    ];
    if (gameKeys.includes(event.code)) event.preventDefault();
    held.add(event.code);
    handlers.onKey(event.code, true, event.repeat);
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.code);
    handlers.onKey(event.code, false, false);
  });

  return {
    isHeld(code) {
      return held.has(code);
    },
    anyHeld(codes) {
      return codes.some((code) => held.has(code));
    },
  };
}
