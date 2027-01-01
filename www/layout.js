// Home module order and visibility. Settings stays at the bottom.
(function (root) {
  const MODULES = ['calendar', 'history', 'year', 'summary', 'report', 'ledger'];

  function normalize(saved) {
    const order = [];
    const hidden = {};
    const source = saved && Array.isArray(saved.order) ? saved.order : [];
    source.forEach(id => {
      if (MODULES.indexOf(id) >= 0 && order.indexOf(id) < 0) order.push(id);
    });
    MODULES.forEach(id => {
      if (order.indexOf(id) < 0) order.push(id);
    });
    MODULES.forEach(id => {
      if (saved && saved.hidden && saved.hidden[id]) hidden[id] = true;
    });
    return { order, hidden };
  }

  function move(layout, id, dir) {
    const next = normalize(layout);
    const index = next.order.indexOf(id);
    const swap = index + (dir < 0 ? -1 : 1);
    if (index < 0 || swap < 0 || swap >= next.order.length) return next;
    const item = next.order[index];
    next.order[index] = next.order[swap];
    next.order[swap] = item;
    return next;
  }

  function toggle(layout, id) {
    const next = normalize(layout);
    if (MODULES.indexOf(id) < 0) return next;
    if (next.hidden[id]) delete next.hidden[id];
    else next.hidden[id] = true;
    return next;
  }

  const api = { MODULES, normalize, move, toggle };
  if (typeof module !== 'undefined') module.exports = api; else root.LAYOUT = api;
})(this);
