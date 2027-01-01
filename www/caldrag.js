// Hold the calendar months, then drag sideways to move the three-month window.
(function (root) {
  const HOLD_MS = 400;
  const MOVE_CANCEL = 10;
  const DRAG_MIN = 40;

  function stepForDrag(dx, dy, held) {
    if (!held) return 0;
    if (Math.abs(dx) < DRAG_MIN) return 0;
    if (Math.abs(dx) <= Math.abs(dy)) return 0;
    return dx < 0 ? 1 : -1;
  }

  function movedTooFar(dx, dy) {
    return Math.hypot(dx, dy) > MOVE_CANCEL;
  }

  const api = { HOLD_MS, MOVE_CANCEL, DRAG_MIN, stepForDrag, movedTooFar };
  if (typeof module !== 'undefined') module.exports = api; else root.CALDRAG = api;
})(this);
