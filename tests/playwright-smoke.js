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

  const startDate = await page.locator("#usageStartDate").inputValue();
  if (startDate !== "2026-04-01") {
    throw new Error(`Expected the dashboard to start at 2026-04-01, got ${startDate}`);
  }

  const rows = await page.locator("#usageDailyList .usage-day-row").count();
  const modelRows = await page.locator("#usageModelRows .usage-model-row").count();
  if (rows !== 3) throw new Error(`Expected 3 daily rows, got ${rows}`);
  if (modelRows !== 2) throw new Error(`Expected 2 model rows, got ${modelRows}`);

  await assertSummaryValue(page, "total", 7160);
}

async function assertFiltersWork(page) {
  await page.locator("#usageModelSelect").selectOption("gpt-5.4");
  await page.waitForTimeout(100);
  let rows = await page.locator("#usageDailyList .usage-day-row").count();
  if (rows !== 3) {
    throw new Error(`Expected 3 daily rows after model filter, got ${rows}`);
  }
  await assertSummaryValue(page, "total", 5730);

  await page.getByLabel("End date").fill("2026-04-02");
  await page.waitForTimeout(200);
  rows = await page.locator("#usageDailyList .usage-day-row").count();
  if (rows !== 2) {
    throw new Error(`Expected 2 daily rows after date filter, got ${rows}`);
  }
  await assertSummaryValue(page, "total", 4200);
}

async function assertSummaryValue(page, key, expected) {
  const text = await page.locator(`[data-summary-key="${key}"] .summary-value`).textContent();
  const actual = Number(String(text || "").replace(/[^\d]/g, ""));
  if (actual !== expected) {
    throw new Error(`Expected summary ${key} to be ${expected}, got ${text}`);
  }
}
