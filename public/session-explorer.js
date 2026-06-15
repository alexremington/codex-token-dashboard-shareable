(function () {
  function buildSessionExplorer(rows, dailyRows) {
    const monthMap = new Map();
    const dayMap = new Map();

    for (const row of rows) {
      if (!row.date) continue;
      const monthKey = row.date.slice(0, 7);
      incrementDensity(monthMap, monthKey, row);
      incrementDensity(dayMap, row.date, row);
    }

    return {
      totalSessions: rows.length,
      months: sortDensityEntries(monthMap).slice(0, 3),
      days: sortDensityEntries(dayMap).slice(0, 5),
      window: buildDensestWindow(dailyRows, 5)
    };
  }

  function incrementDensity(map, key, row) {
    const current = map.get(key) || {
      key,
      count: 0,
      totalTokens: 0
    };
    current.count += 1;
    current.totalTokens += Number(row.totalTokens || 0);
    map.set(key, current);
  }

  function sortDensityEntries(map) {
    return [...map.values()].sort((left, right) => {
      return right.count - left.count ||
        right.totalTokens - left.totalTokens ||
        left.key.localeCompare(right.key);
    });
  }

  function buildDensestWindow(dailyRows, windowSize) {
    if (!dailyRows.length) return null;
    const size = Math.min(Math.max(1, windowSize), dailyRows.length);
    let best = null;

    for (let index = 0; index <= dailyRows.length - size; index += 1) {
      const slice = dailyRows.slice(index, index + size);
      const sessionCount = slice.reduce((sum, row) => sum + Number(row.rowCount || 0), 0);
      const totalTokens = slice.reduce((sum, row) => sum + Number(row.totalTokens || 0), 0);
      if (!best ||
        sessionCount > best.sessionCount ||
        (sessionCount === best.sessionCount && totalTokens > best.totalTokens) ||
        (sessionCount === best.sessionCount && totalTokens === best.totalTokens && slice[0].date < best.startDate)
      ) {
        best = {
          startDate: slice[0].date,
          endDate: slice[slice.length - 1].date,
          sessionCount,
          totalTokens,
          length: size
        };
      }
    }

    if (!best || best.sessionCount === 0) return null;
    return best;
  }

  const api = {
    buildSessionExplorer,
    buildDensestWindow,
    incrementDensity,
    sortDensityEntries
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof window !== "undefined") {
    window.CodexSessionExplorer = api;
  }
})();
