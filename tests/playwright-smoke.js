const { loadChromium, visibleInteractiveReachability } = require("../vendor/managed-app/scripts/smoke-test-harness");

let chromium;
try {
  chromium = loadChromium();
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

const baseUrl = process.env.CODEX_TOKEN_DASHBOARD_URL || "http://127.0.0.1:5195";
const EXPECTED_TOTAL = 12600;
const EXPECTED_WORKSPACE_TOTAL = 6150;
const EXPECTED_MODEL_TOTAL = 4350;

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
    await assertFiltersWork(page);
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

  const loadingStateVisible = await page.locator("#usageLoadingState").isVisible();
  const errorStateVisible = await page.locator("#usageErrorState").isVisible();
  if (loadingStateVisible || errorStateVisible) {
    throw new Error("Expected loading and error states to remain hidden after the dashboard loads.");
  }

  const startDate = await page.locator("#usageStartDate").inputValue();
  if (startDate !== "2026-04-01") {
    throw new Error(`Expected the dashboard to start at 2026-04-01, got ${startDate}`);
  }
  const scopeValue = await page.locator("#usageScopeSelect").inputValue();
  if (scopeValue !== "all") {
    throw new Error(`Expected the dashboard to default to all scopes, got ${scopeValue}`);
  }

  await assertSelectOptions(page, "#usageModelSelect", [
    "All models",
    "gpt-5.4 medium",
    "gpt-5.4 mini low",
    "gpt-5.4 mini medium",
    "gpt-5.5 xfast"
  ]);
  await assertSelectOptions(page, "#usageScopeSelect", ["All scopes", "Users", "Workspace"]);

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

  await page.getByLabel("End date").fill("2026-05-17");
  await waitForChartState(page, { bucketCount: "47", totalTokens: String(EXPECTED_TOTAL), zeroBucketCount: "40" });

  const svgClass = await page.locator("#usageDailyTimeline").getAttribute("class");
  if (!String(svgClass || "").includes("usage-area-chart")) {
    throw new Error(`Expected the chart to render as an SVG area chart, got class ${svgClass}`);
  }

  const areaPaths = await page.locator("#usageDailyTimeline path.usage-area").count();
  const totalLinePaths = await page.locator("#usageDailyTimeline path.usage-total-line").count();
  const barBuckets = await page.locator(".usage-day-bucket").count();
  if (areaPaths !== 3 || totalLinePaths !== 1 || barBuckets !== 0) {
    throw new Error(`Expected a stacked area chart with no bar buckets, got areaPaths=${areaPaths}, totalLinePaths=${totalLinePaths}, barBuckets=${barBuckets}`);
  }

  const firstLabel = await page.locator("#usageDailyTimeline text.usage-chart-x-label").first().textContent();
  if (!String(firstLabel || "").includes("Apr 1")) {
    throw new Error(`Expected UTC label for the first bucket to stay on Apr 1, got ${firstLabel}`);
  }
}

async function assertGranularityModes(page) {
  await clickGranularity(page, "Week", { bucketCount: "7", zeroBucketCount: "1", totalTokens: String(EXPECTED_TOTAL) });
  await clickGranularity(page, "Month", { bucketCount: "2", zeroBucketCount: "0", totalTokens: String(EXPECTED_TOTAL) });
  await clickGranularity(page, "Day", { bucketCount: "47", zeroBucketCount: "40", totalTokens: String(EXPECTED_TOTAL) });
}

async function assertFiltersWork(page) {
  await page.locator("#usageScopeSelect").selectOption("workspace");
  await waitForChartState(page, { bucketCount: "47", totalTokens: String(EXPECTED_WORKSPACE_TOTAL), zeroBucketCount: "44" });
  await assertSummaryValue(page, "total", EXPECTED_WORKSPACE_TOTAL);

  await page.locator("#usageScopeSelect").selectOption("all");
  await waitForChartState(page, { bucketCount: "47", totalTokens: String(EXPECTED_TOTAL), zeroBucketCount: "40" });

  await page.locator("#usageModelSelect").selectOption("gpt-5.4 medium");
  await waitForChartState(page, { bucketCount: "47", totalTokens: String(EXPECTED_MODEL_TOTAL), zeroBucketCount: "44" });
  await assertSummaryValue(page, "total", EXPECTED_MODEL_TOTAL);

  await page.getByLabel("End date").fill("2026-04-24");
  await waitForChartState(page, { bucketCount: "24", totalTokens: String(2750), zeroBucketCount: "22" });
  const modelSelected = await page.locator("#usageModelSelect").inputValue();
  if (modelSelected !== "gpt-5.4 medium") {
    throw new Error(`Expected the model filter to remain selected, got ${modelSelected}`);
  }

  await assertSelectOptions(page, "#usageModelSelect", [
    "All models",
    "gpt-5.4 medium",
    "gpt-5.4 mini low",
    "gpt-5.4 mini medium",
    "gpt-5.5 xfast"
  ]);
  await assertSelectOptions(page, "#usageScopeSelect", ["All scopes", "Users", "Workspace"]);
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

async function assertSelectOptions(page, selector, expectedTexts) {
  const actualTexts = await page.locator(selector).evaluate((element) => Array.from(element.options).map((option) => option.textContent.trim()));
  const expectedSet = [...expectedTexts].sort();
  const actualSet = [...actualTexts].sort();
  if (expectedSet.length !== actualSet.length || expectedSet.some((value, index) => value !== actualSet[index])) {
    throw new Error(`Unexpected select options for ${selector}: ${JSON.stringify(actualTexts)}`);
  }
}
