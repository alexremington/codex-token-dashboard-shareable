const fs = require("node:fs/promises");
const path = require("node:path");
const { loadChromium, visibleInteractiveReachability } = require("../vendor/managed-app/scripts/smoke-test-harness");
const {
  createCompletedCodexSessionFixture
} = require("./fixtures/codex-usage-dashboard");

let chromium;
try {
  chromium = loadChromium();
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

const baseUrl = process.env.CODEX_TOKEN_DASHBOARD_URL || "http://127.0.0.1:5195";
const sessionRoot = process.env.CODEX_SESSION_LOG_ROOT || "";
const EXPECTED_INITIAL_TOTAL = 4020;
const EXPECTED_INITIAL_BUCKETS = 42;
const EXPECTED_INITIAL_ZERO_BUCKETS = 39;
const EXPECTED_REFRESH_TOTAL = 5520;
const EXPECTED_REFRESH_BUCKETS = 50;
const EXPECTED_REFRESH_ZERO_BUCKETS = 46;

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 }, deviceScaleFactor: 1 });
  try {
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.locator("#usageStartDate").waitFor({ state: "visible", timeout: 10000 });
    await assertDashboardLoaded(page);
    await assertGranularityModes(page);
    await assertSessionExplorerHighlightsJuneSpike(page);
    await assertSessionExplorerRespondsToFilters(page);
    await assertRefreshAddsNewSession(page);
    const reachability = await visibleInteractiveReachability(page);
    if (reachability.broken.length) {
      throw new Error(`Visible interactive reachability regression: ${JSON.stringify(reachability.broken, null, 2)}`);
    }
  } finally {
    await browser.close();
  }
}

async function assertDashboardLoaded(page) {
  const title = await page.locator("h1").textContent();
  if (!String(title || "").includes("Codex Token Dashboard")) {
    throw new Error(`Unexpected dashboard title: ${title}`);
  }

  await page.waitForFunction(() => {
    const loading = document.querySelector("#usageLoadingState");
    const error = document.querySelector("#usageErrorState");
    return Boolean(loading && error && loading.hidden && error.hidden);
  }, null, { timeout: 10000 });

  const loadingStateVisible = await page.locator("#usageLoadingState").isVisible();
  const errorStateVisible = await page.locator("#usageErrorState").isVisible();
  if (loadingStateVisible || errorStateVisible) {
    throw new Error("Expected loading and error states to remain hidden after the dashboard loads.");
  }

  const startDate = await page.locator("#usageStartDate").inputValue();
  if (startDate !== "2026-04-01") {
    throw new Error(`Expected the dashboard to start at 2026-04-01, got ${startDate}`);
  }

  await setDateInput(page, "#usageEndDate", "2026-05-12");
  await waitForChartState(page, {
    bucketCount: String(EXPECTED_INITIAL_BUCKETS),
    totalTokens: String(EXPECTED_INITIAL_TOTAL),
    zeroBucketCount: String(EXPECTED_INITIAL_ZERO_BUCKETS)
  });

  await assertSelectOptions(page, "#usageModelSelect", [
    "All models",
    "gpt-5.4 medium",
    "gpt-5.4 mini low",
    "gpt-5.4 mini medium"
  ]);
  await assertSelectOptions(page, "#usageOriginatorSelect", ["All origins", "codex-cli", "codex-tui"]);

  const sessionCount = await page.locator("#usageSessionCount").textContent();
  if (!String(sessionCount || "").includes("3 sessions")) {
    throw new Error(`Expected the dashboard to show 3 sessions, got ${sessionCount}`);
  }

  const granularityButtons = page.locator("#usageGranularityControl .segmented-button");
  if (await granularityButtons.count() !== 3) {
    throw new Error("Expected Day, Week, and Month granularity buttons.");
  }
  const activeGranularity = await granularityButtons.evaluateAll((buttons) => buttons.map((button) => ({
    text: button.textContent.trim(),
    pressed: button.getAttribute("aria-pressed")
  })));
  const activeDay = activeGranularity.find((entry) => entry.text === "Day");
  if (!activeDay || activeDay.pressed !== "true") {
    throw new Error(`Expected the default chart granularity to be Day, got ${JSON.stringify(activeGranularity)}`);
  }

  const svgClass = await page.locator("#usageDailyTimeline").getAttribute("class");
  if (!String(svgClass || "").includes("usage-area-chart")) {
    throw new Error(`Expected the chart to render as an SVG area chart, got class ${svgClass}`);
  }

  const areaPaths = await page.locator("#usageDailyTimeline path.usage-area").count();
  const totalLinePaths = await page.locator("#usageDailyTimeline path.usage-total-line").count();
  if (areaPaths !== 3 || totalLinePaths !== 1) {
    throw new Error(`Expected a stacked area chart, got areaPaths=${areaPaths}, totalLinePaths=${totalLinePaths}`);
  }

  const firstLabel = await page.locator("#usageDailyTimeline text.usage-chart-x-label").first().textContent();
  if (!String(firstLabel || "").includes("Apr 1")) {
    throw new Error(`Expected UTC label for the first bucket to stay on Apr 1, got ${firstLabel}`);
  }
}

async function assertGranularityModes(page) {
  await clickGranularity(page, "Week", { bucketCount: "7", zeroBucketCount: "4", totalTokens: String(EXPECTED_INITIAL_TOTAL) });
  await clickGranularity(page, "Month", { bucketCount: "2", zeroBucketCount: "0", totalTokens: String(EXPECTED_INITIAL_TOTAL) });
  await clickGranularity(page, "Day", { bucketCount: String(EXPECTED_INITIAL_BUCKETS), zeroBucketCount: String(EXPECTED_INITIAL_ZERO_BUCKETS), totalTokens: String(EXPECTED_INITIAL_TOTAL) });
}

async function assertSessionExplorerHighlightsJuneSpike(page) {
  await setDateInput(page, "#usageStartDate", "2026-04-01");
  await setDateInput(page, "#usageEndDate", "2026-06-15");
  await waitForChartState(page, {
    bucketCount: "76",
    totalTokens: "16020",
    zeroBucketCount: "68"
  });

  await assertTextContains(page, "#usageExplorerSummary", "13 visible sessions");
  await assertTextContains(page, "#usageExplorerWindow", "Jun 8, 2026 to Jun 12, 2026");
  await assertTextContains(page, "#usageExplorerMonths .usage-explorer-item", "Jun 2026");
  await assertTextContains(page, "#usageExplorerMonths .usage-explorer-item", "10 sessions");
  await assertTextContains(page, "#usageExplorerDays .usage-explorer-item", "Jun 8, 2026");

  await page.getByRole("button", { name: /Jun 2026/, exact: false }).click();
  await waitForChartState(page, {
    bucketCount: "30",
    totalTokens: "12000",
    zeroBucketCount: "25"
  });

  const monthStart = await page.locator("#usageStartDate").inputValue();
  const monthEnd = await page.locator("#usageEndDate").inputValue();
  if (monthStart !== "2026-06-01" || monthEnd !== "2026-06-30") {
    throw new Error(`Expected the month click to set June 2026, got ${monthStart} to ${monthEnd}`);
  }

  await assertTextContains(page, "#usageExplorerWindow", "Jun 8, 2026 to Jun 12, 2026");

  await page.locator("#usageExplorerDays .usage-explorer-item").first().click();
  await waitForChartState(page, {
    bucketCount: "1",
    totalTokens: "2400",
    zeroBucketCount: "0"
  });

  const dayStart = await page.locator("#usageStartDate").inputValue();
  const dayEnd = await page.locator("#usageEndDate").inputValue();
  if (dayStart !== "2026-06-08" || dayEnd !== "2026-06-08") {
    throw new Error(`Expected the day click to set a single day, got ${dayStart} to ${dayEnd}`);
  }

  const sessionCount = await page.locator("#usageSessionCount").textContent();
  if (!String(sessionCount || "").includes("2 sessions")) {
    throw new Error(`Expected the day click to narrow the results to 2 sessions, got ${sessionCount}`);
  }
}

async function assertSessionExplorerRespondsToFilters(page) {
  await setDateInput(page, "#usageStartDate", "2026-04-01");
  await setDateInput(page, "#usageEndDate", "2026-06-15");
  await waitForChartState(page, {
    bucketCount: "76",
    totalTokens: "16020",
    zeroBucketCount: "68"
  });

  await page.locator("#usageModelSelect").selectOption("gpt-5.4 mini low");
  await page.waitForFunction(() => {
    const summary = document.querySelector("#usageExplorerSummary");
    return Boolean(summary && summary.textContent && summary.textContent.includes("1 visible session"));
  }, null, { timeout: 10000 });

  await assertTextContains(page, "#usageSessionCount", "1 session");
  await assertTextContains(page, "#usageExplorerSummary", "1 visible session");
  await assertTextContains(page, "#usageExplorerMonths .usage-explorer-item", "May 2026");
  await assertTextContains(page, "#usageExplorerDays .usage-explorer-item", "May 2, 2026");
}

async function assertRefreshAddsNewSession(page) {
  await appendNewSessionFixture();
  await setDateInput(page, "#usageStartDate", "2026-04-01", false);
  await setDateInput(page, "#usageEndDate", "2026-05-20", false);
  await page.locator("#usageModelSelect").selectOption("");
  await page.getByRole("button", { name: "Refresh", exact: true }).click();

  await waitForChartState(page, {
    bucketCount: String(EXPECTED_REFRESH_BUCKETS),
    totalTokens: String(EXPECTED_REFRESH_TOTAL),
    zeroBucketCount: String(EXPECTED_REFRESH_ZERO_BUCKETS)
  });

  const sessionCount = await page.locator("#usageSessionCount").textContent();
  if (!String(sessionCount || "").includes("4 sessions")) {
    throw new Error(`Expected the refreshed dashboard to show 4 sessions, got ${sessionCount}`);
  }

  await assertSelectOptions(page, "#usageModelSelect", [
    "All models",
    "gpt-5.4 medium",
    "gpt-5.4 mini low",
    "gpt-5.4 mini medium",
    "gpt-5.5 xfast"
  ]);
  await assertSelectOptions(page, "#usageOriginatorSelect", ["All origins", "codex-auto-review", "codex-cli", "codex-tui"]);

  await page.locator("#usageModelSelect").selectOption("gpt-5.5 xfast");
  await waitForChartState(page, {
    bucketCount: String(EXPECTED_REFRESH_BUCKETS),
    totalTokens: "1500",
    zeroBucketCount: "49"
  });
  await assertSummaryValue(page, "total", 1500);

  const selectedModel = await page.locator("#usageModelSelect").inputValue();
  if (selectedModel !== "gpt-5.5 xfast") {
    throw new Error(`Expected the new model filter to remain selected, got ${selectedModel}`);
  }

  const modelCount = await page.locator("#usageModelCount").textContent();
  if (!String(modelCount || "").includes("1 model")) {
    throw new Error(`Expected the filtered dashboard to show 1 model, got ${modelCount}`);
  }
}

async function appendNewSessionFixture() {
  if (!sessionRoot) {
    throw new Error("CODEX_SESSION_LOG_ROOT was not provided to the smoke test.");
  }

  const newSession = createCompletedCodexSessionFixture({
    sessionId: "019ebc38-3560-77f2-82d0-4692b1fea016",
    parentThreadId: "019ebc2d-2f07-77c3-a745-32901f2e040d",
    timestamp: "2026-05-20T14:35:45.000Z",
    originator: "codex-auto-review",
    cliVersion: "0.139.0",
    model: "gpt-5.5 xfast",
    firstTokens: {
      input_tokens: 800,
      cached_input_tokens: 100,
      output_tokens: 150,
      total_tokens: 1050
    },
    finalTokens: {
      input_tokens: 1120,
      cached_input_tokens: 160,
      output_tokens: 220,
      total_tokens: 1500
    },
    durationMs: 1110,
    timeToFirstTokenMs: 260,
    lastMessage: "Recorded the newly ingested session."
  });

  await fs.mkdir(path.join(sessionRoot, "nested"), { recursive: true });
  await fs.writeFile(path.join(sessionRoot, "nested", "session-d.jsonl"), newSession, "utf8");
}

async function clickGranularity(page, label, expected) {
  await page.getByRole("button", { name: label, exact: true }).click();
  await waitForChartState(page, expected);
  const pressed = await page.getByRole("button", { name: label, exact: true }).getAttribute("aria-pressed");
  if (pressed !== "true") {
    throw new Error(`Expected ${label} to become the active granularity, got aria-pressed=${pressed}`);
  }
}

async function waitForChartState(page, expected) {
  await page.waitForFunction((params) => {
    const chart = document.querySelector("#usageDailyTimeline");
    if (!chart) return false;
    return Object.entries(params).every(([key, value]) => chart.getAttribute(`data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`) === value);
  }, expected, { timeout: 10000 });
}

async function assertSummaryValue(page, key, expected) {
  const text = await page.locator(`[data-summary-key="${key}"] .summary-value`).textContent();
  const actual = Number(String(text || "").replace(/[^\d]/g, ""));
  if (actual !== expected) {
    throw new Error(`Expected summary ${key} to be ${expected}, got ${text}`);
  }
}

async function assertTextContains(page, selector, expectedText) {
  const text = await page.locator(selector).first().textContent();
  if (!String(text || "").includes(expectedText)) {
    throw new Error(`Expected ${selector} to include "${expectedText}", got ${text}`);
  }
}

async function assertSelectOptions(page, selector, expectedTexts) {
  const actualTexts = await page.locator(selector).evaluate((element) => Array.from(element.options).map((option) => option.textContent.trim()));
  const expectedSet = [...expectedTexts].sort();
  const actualSet = [...actualTexts].sort();
  if (expectedSet.length !== actualSet.length || expectedSet.some((value, index) => value !== actualSet[index])) {
    throw new Error(`Unexpected select options for ${selector}: ${JSON.stringify(actualTexts)}`);
  }
}

async function setDateInput(page, selector, value, dispatchChange = true) {
  await page.locator(selector).evaluate((element, nextValue) => {
    element.value = nextValue;
  }, value);
  if (dispatchChange) {
    await page.locator(selector).evaluate((element) => {
      element.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
}
