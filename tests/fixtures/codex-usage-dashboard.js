function codexUsageDashboardSmokeFixture() {
  return {
    rows: [
      {
        date: "2026-04-01",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.4",
        inputTokens: 1200,
        cachedInputTokens: 320,
        outputTokens: 480,
        totalTokens: 2000
      },
      {
        date: "2026-04-01",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-4.1-mini",
        inputTokens: 420,
        cachedInputTokens: 80,
        outputTokens: 160,
        totalTokens: 660
      },
      {
        date: "2026-04-02",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.4",
        inputTokens: 1400,
        cachedInputTokens: 260,
        outputTokens: 540,
        totalTokens: 2200
      },
      {
        date: "2026-04-02",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-4.1-mini",
        inputTokens: 500,
        cachedInputTokens: 120,
        outputTokens: 150,
        totalTokens: 770
      },
      {
        date: "2026-04-03",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.4",
        inputTokens: 900,
        cachedInputTokens: 200,
        outputTokens: 430,
        totalTokens: 1530
      }
    ]
  };
}

module.exports = {
  codexUsageDashboardSmokeFixture
};
