// Compares dotted versions such as 1.2.0 and 1.3.0.
(function (root) {
  function parts(v) {
    return String(v || '').split('.').map(n => parseInt(n, 10) || 0);
  }
  function isNewer(remote, local) {
    const a = parts(remote), b = parts(local);
    const n = Math.max(a.length, b.length, 3);
    for (let i = 0; i < n; i++) {
      if ((a[i] || 0) > (b[i] || 0)) return true;
      if ((a[i] || 0) < (b[i] || 0)) return false;
    }
    return false;
  }
  function newest(versions) {
    let best = '';
    (versions || []).forEach(v => {
      const clean = String(v || '').replace(/^v/i, '');
      if (!/^\d+\.\d+\.\d+$/.test(clean)) return;
      if (!best || isNewer(clean, best)) best = clean;
    });
    return best;
  }
  const api = { isNewer, newest };
  if (typeof module !== 'undefined') module.exports = api; else root.UPDATE = api;
})(this);
