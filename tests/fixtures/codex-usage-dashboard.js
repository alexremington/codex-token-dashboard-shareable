function codexUsageDashboardSmokeFixture() {
  return {
    rows: [
      {
        date: "2026-04-01",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.5 xfast",
        inputTokens: 1500,
        cachedInputTokens: 300,
        outputTokens: 700,
        totalTokens: 2500
      },
      {
        date: "2026-04-01",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.4 medium",
        inputTokens: 900,
        cachedInputTokens: 200,
        outputTokens: 350,
        totalTokens: 1450
      },
      {
        date: "2026-04-02",
        scopeType: "user",
        scopeId: "user-001",
        scopeLabel: "Jane Doe",
        model: "gpt-5.4 mini medium",
        inputTokens: 700,
        cachedInputTokens: 140,
        outputTokens: 260,
        totalTokens: 1100
      },
      {
        date: "2026-04-02",
        scopeType: "user",
        scopeId: "user-001",
        scopeLabel: "Jane Doe",
        model: "gpt-5.4 mini low",
        inputTokens: 650,
        cachedInputTokens: 130,
        outputTokens: 240,
        totalTokens: 1020
      },
      {
        date: "2026-04-08",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.4 medium",
        inputTokens: 800,
        cachedInputTokens: 180,
        outputTokens: 320,
        totalTokens: 1300
      },
      {
        date: "2026-04-15",
        scopeType: "user",
        scopeId: "user-001",
        scopeLabel: "Jane Doe",
        model: "gpt-5.5 xfast",
        inputTokens: 1000,
        cachedInputTokens: 250,
        outputTokens: 500,
        totalTokens: 1750
      },
      {
        date: "2026-04-24",
        scopeType: "workspace",
        scopeId: "workspace-001",
        scopeLabel: "POLITICO Workspace",
        model: "gpt-5.4 mini medium",
        inputTokens: 540,
        cachedInputTokens: 100,
        outputTokens: 260,
        totalTokens: 900
      },
      {
        date: "2026-05-02",
        scopeType: "user",
        scopeId: "user-001",
        scopeLabel: "Jane Doe",
        model: "gpt-5.4 medium",
        inputTokens: 1000,
        cachedInputTokens: 220,
        outputTokens: 380,
        totalTokens: 1600
      },
      {
        date: "2026-05-12",
        scopeType: "user",
        scopeId: "user-001",
        scopeLabel: "Jane Doe",
        model: "gpt-5.4 mini medium",
        inputTokens: 600,
        cachedInputTokens: 150,
        outputTokens: 230,
        totalTokens: 980
      }
    ]
  };
}

module.exports = {
  codexUsageDashboardSmokeFixture
};
