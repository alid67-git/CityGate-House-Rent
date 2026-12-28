// Daytime stay checks at 09:00, 14:00, and 20:00 local time.
(function (root) {
  const HOURS = [9, 14, 20];
  const reminderIds = [10900, 11400, 12000];

  function slotAt(now, dayOffset, hour) {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, hour, 0, 0, 0);
  }

  function latestDue(now) {
    const at = new Date(now).getTime();
    let best = null;
    for (let day = -1; day <= 0; day++) {
      HOURS.forEach(hour => {
        const slot = slotAt(now, day, hour);
        if (slot.getTime() <= at && (!best || slot.getTime() > best.getTime())) best = slot;
      });
    }
    return best;
  }

  function nextDue(now) {
    const at = new Date(now).getTime();
    for (let day = 0; day <= 1; day++) {
      for (let i = 0; i < HOURS.length; i++) {
        const slot = slotAt(now, day, HOURS[i]);
        if (slot.getTime() > at) return slot;
      }
    }
    return slotAt(now, 1, HOURS[0]);
  }

  function isDue(now, lastSlot) {
    const due = latestDue(now);
    if (!due) return false;
    return !lastSlot || Number(lastSlot) < due.getTime();
  }

  const api = { HOURS, reminderIds, latestDue, nextDue, isDue };
  if (typeof module !== 'undefined') module.exports = api; else root.SCHEDULE = api;
})(this);
