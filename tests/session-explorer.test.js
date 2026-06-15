const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildSessionExplorer
} = require("../public/session-explorer");

test("buildSessionExplorer ranks dense months, days, and windows deterministically", () => {
  const rows = [
    { date: "2026-06-02", totalTokens: 100 },
    { date: "2026-05-02", totalTokens: 60 },
    { date: "2026-06-01", totalTokens: 90 },
    { date: "2026-05-01", totalTokens: 50 },
    { date: "2026-06-02", totalTokens: 80 },
    { date: "2026-06-01", totalTokens: 40 },
    { date: "2026-04-03", totalTokens: 30 },
    { date: "2026-04-02", totalTokens: 20 },
    { date: "2026-04-01", totalTokens: 10 }
  ];

  const dailyRows = [
    { date: "2026-06-01", rowCount: 2, totalTokens: 130 },
    { date: "2026-06-02", rowCount: 2, totalTokens: 180 },
    { date: "2026-06-03", rowCount: 0, totalTokens: 0 },
    { date: "2026-06-04", rowCount: 0, totalTokens: 0 },
    { date: "2026-06-05", rowCount: 0, totalTokens: 0 }
  ];

  const explorer = buildSessionExplorer(rows, dailyRows);
  const reversed = buildSessionExplorer([...rows].reverse(), dailyRows);

  assert.deepEqual(reversed.months, explorer.months);
  assert.deepEqual(reversed.days, explorer.days);
  assert.deepEqual(reversed.window, explorer.window);
  assert.equal(explorer.months[0].key, "2026-06");
  assert.equal(explorer.days[0].key, "2026-06-02");
  assert.equal(explorer.window.startDate, "2026-06-01");
  assert.equal(explorer.window.endDate, "2026-06-05");
  assert.equal(explorer.window.sessionCount, 4);
  assert.equal(explorer.window.totalTokens, 310);
});
