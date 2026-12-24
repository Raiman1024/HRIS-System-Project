// Runs a job when the data changed - but not in the middle of busy moments (2026-10-15: the Excel copy and the SQLite
// backup were rebuilt while the morning Time In rush kept changing the data, and the server stalled each time). It is
// checked every `everyMs`; the job runs once the data has stayed the same for a whole check (and at least `gapMs` after
// its last run); if the data never stops changing, it still runs `longestMs` after the data first changed. Right after
// the server starts it runs at once. Used by export-db.js (the Excel copy) and local-database.js (the SQLite backup).
//   signature(): a value that changes whenever the data does    job(): the work    onError(error): when either fails
function runWhenQuiet({ signature, job, onError, everyMs = 60000, gapMs = 0, longestMs = 15 * 60000 }) {
  let lastSignature = null; // what the job last ran with
  let seenSignature = null; // what the last check saw
  let changedSince = 0, ranAt = 0;
  let busy = false;

  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const current = await signature(), now = Date.now();
      const quiet = current === seenSignature, first = lastSignature === null;
      if (current !== lastSignature && !changedSince) changedSince = now;
      seenSignature = current;
      if (current !== lastSignature && (first || (quiet && now - ranAt >= gapMs) || now - changedSince >= longestMs)) {
        await job();
        lastSignature = current;
        ranAt = Date.now(); changedSince = 0;
      }
    } catch (error) {
      onError(error);
    } finally {
      busy = false;
    }
  };

  tick();
  const timer = setInterval(tick, everyMs);
  timer.unref();
  return timer;
}

module.exports = { runWhenQuiet };
