const { loadChromium, visibleInteractiveReachability } = require("../vendor/managed-app/scripts/smoke-test-harness");

let chromium;
try {
  chromium = loadChromium();
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

const baseUrl = process.env.CODEX_TOKEN_DASHBOARD_URL || "http://127.0.0.1:5195";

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

  await page.getByLabel("End date").fill("2026-04-03");
  await page.waitForFunction(() => {
    const pill = document.querySelector("#usageRangePill");
    return String(pill?.textContent || "").includes("2026-04-03");
  }, null, { timeout: 10000 });

  const rows = await page.locator("#usageDailyTimeline .usage-day-bucket").count();
  const modelRows = await page.locator("#usageModelRows .usage-model-row").count();
  if (rows !== 3) throw new Error(`Expected 3 daily buckets, got ${rows}`);
  if (modelRows !== 4) throw new Error(`Expected 4 model rows, got ${modelRows}`);

  const firstLabel = await page.locator("#usageDailyTimeline .usage-day-axis strong").first().textContent();
  if (!String(firstLabel || "").includes("Apr 1") || String(firstLabel || "").includes("Mar 31")) {
    throw new Error(`Expected UTC label for the first bucket to stay on Apr 1, got ${firstLabel}`);
  }

  const activeDayBucket = page.locator('#usageDailyTimeline .usage-day-bucket[data-date="2026-04-02"]');
  const activeDayTotal = await activeDayBucket.getAttribute("data-total-tokens");
  if (activeDayTotal !== "2120") {
    throw new Error(`Expected the selected range to include Apr 2 in the default aggregate view, got ${activeDayTotal}`);
  }

  await assertSelectOptions(page, "#usageModelSelect", [
    "All models",
    "gpt-5.4 medium",
    "gpt-5.4 mini low",
    "gpt-5.4 mini medium",
    "gpt-5.5 xfast"
  ]);
  await assertSelectOptions(page, "#usageScopeSelect", ["All scopes", "Users", "Workspace"]);
  const scopeVisible = await page.locator("#usageScopeControl").isVisible();
  if (!scopeVisible) {
    throw new Error("Expected the Scope control to be visible when both scope types are present.");
  }

  await assertSummaryValue(page, "total", 7370);

  await page.locator("#usageScopeSelect").selectOption("workspace");
  await page.waitForFunction(() => {
    const bucket = document.querySelector('#usageDailyTimeline .usage-day-bucket[data-date="2026-04-02"]');
    return bucket?.getAttribute("data-total-tokens") === "0";
  }, null, { timeout: 10000 });
  await assertSummaryValue(page, "total", 5250);

  await page.locator("#usageScopeSelect").selectOption("user");
  await page.waitForFunction(() => {
    const bucket = document.querySelector('#usageDailyTimeline .usage-day-bucket[data-date="2026-04-02"]');
    return bucket?.getAttribute("data-total-tokens") === "2120";
  }, null, { timeout: 10000 });
  const userRows = await page.locator("#usageDailyTimeline .usage-day-bucket").count();
  if (userRows !== 3) {
    throw new Error(`Expected 3 daily buckets after switching to user scope, got ${userRows}`);
  }
  const userMissingDay = await page.locator('#usageDailyTimeline .usage-day-bucket[data-date="2026-04-01"]').getAttribute("data-total-tokens");
  const userActiveDay = await page.locator('#usageDailyTimeline .usage-day-bucket[data-date="2026-04-02"]').getAttribute("data-total-tokens");
  if (userMissingDay !== "0" || userActiveDay !== "2120") {
    throw new Error(`Expected the user scope timeline to keep zero buckets and the Apr 2 total, got ${userMissingDay}, ${userActiveDay}`);
  }
  await assertSummaryValue(page, "total", 2120);
}

async function assertFiltersWork(page) {
  await page.locator("#usageScopeSelect").selectOption("all");
  await page.waitForTimeout(100);
  await page.locator("#usageModelSelect").selectOption("gpt-5.4 medium");
  await page.waitForTimeout(100);
  let rows = await page.locator("#usageDailyTimeline .usage-day-bucket").count();
  if (rows !== 3) {
    throw new Error(`Expected 3 daily buckets after model filter, got ${rows}`);
  }
  await assertSummaryValue(page, "total", 2750);

  await page.getByLabel("End date").fill("2026-04-02");
  await page.waitForFunction(() => {
    const pill = document.querySelector("#usageRangePill");
    return String(pill?.textContent || "").includes("2026-04-02");
  }, null, { timeout: 10000 });
  rows = await page.locator("#usageDailyTimeline .usage-day-bucket").count();
  if (rows !== 2) {
    throw new Error(`Expected 2 daily buckets after date filter, got ${rows}`);
  }
  const zeroBucket = await page.locator('#usageDailyTimeline .usage-day-bucket[data-date="2026-04-02"]').getAttribute("data-total-tokens");
  if (zeroBucket !== "0") {
    throw new Error(`Expected the filtered-out day to remain zero in the continuous timeline, got ${zeroBucket}`);
  }
  await assertSummaryValue(page, "total", 1450);

  await assertSelectOptions(page, "#usageModelSelect", [
    "All models",
    "gpt-5.4 medium",
    "gpt-5.4 mini low",
    "gpt-5.4 mini medium",
    "gpt-5.5 xfast"
  ]);
  await assertSelectOptions(page, "#usageScopeSelect", ["All scopes", "Users", "Workspace"]);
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
