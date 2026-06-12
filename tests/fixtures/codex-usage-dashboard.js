const fs = require("node:fs");
const path = require("node:path");

const SESSION_FIXTURE_PATH = path.join(__dirname, "codex-session-sample.jsonl");

function codexUsageDashboardSmokeFixture() {
  return fs.readFileSync(SESSION_FIXTURE_PATH, "utf8");
}

function codexUsageDashboardSmokeFixturePath() {
  return SESSION_FIXTURE_PATH;
}

function createCompletedCodexSessionFixture({
  sessionId,
  parentThreadId = sessionId,
  timestamp,
  cwd = "/Users/aremington/codex-workspace",
  originator = "codex-tui",
  cliVersion = "0.139.0",
  threadSource = "subagent",
  model = "gpt-5.4 mini medium",
  completedAt,
  durationMs = 1200,
  timeToFirstTokenMs = 300,
  firstTokens,
  finalTokens,
  firstMessage = "Working on the Codex session tracker.",
  lastMessage = "Working on the Codex session tracker."
}) {
  const resolvedCompletedAt = Number.isFinite(Number(completedAt))
    ? Number(completedAt)
    : (timestamp ? Math.floor(Date.parse(timestamp) / 1000) : Math.floor(Date.now() / 1000));
  const completionIso = timestamp || new Date(resolvedCompletedAt * 1000).toISOString();
  const startTimestamp = new Date((resolvedCompletedAt * 1000) - 7000).toISOString();
  const firstUsage = firstTokens || {
    input_tokens: 1400,
    cached_input_tokens: 120,
    output_tokens: 110,
    total_tokens: 1630
  };
  const finalUsage = finalTokens || {
    input_tokens: 1800,
    cached_input_tokens: 200,
    output_tokens: 220,
    total_tokens: 2220
  };

  return [
    JSON.stringify({
      timestamp: completionIso,
      type: "session_meta",
      payload: {
        id: sessionId,
        parent_thread_id: parentThreadId,
        timestamp: startTimestamp,
        cwd,
        originator,
        cli_version: cliVersion,
        source: { subagent: { other: originator } },
        thread_source: threadSource,
        model_provider: "openai"
      }
    }),
    JSON.stringify({
      timestamp: startTimestamp,
      type: "turn_context",
      payload: {
        turn_id: sessionId,
        cwd,
        workspace_roots: ["/Users/aremington/codex-workspace"],
        current_date: completionIso.slice(0, 10),
        timezone: "America/New_York",
        approval_policy: "never",
        sandbox_policy: { type: "read-only" },
        permission_profile: {
          type: "managed",
          file_system: { type: "restricted", entries: [{ path: { type: "special", value: { kind: "root" } }, access: "read" }] },
          network: "restricted"
        },
        model,
        collaboration_mode_kind: "default",
        model_context_window: 258400,
        originator,
        thread_source: threadSource,
        parent_thread_id: parentThreadId
      }
    }),
    JSON.stringify({
      timestamp: startTimestamp,
      type: "response_item",
      payload: {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: firstMessage }],
        phase: "commentary"
      }
    }),
    JSON.stringify({
      timestamp: new Date((Number(startTimestamp ? Date.parse(startTimestamp) : Date.now()) || Date.now()) + 1000).toISOString(),
      type: "event_msg",
      payload: {
        type: "token_count",
        info: {
          last_token_usage: firstUsage,
          total_token_usage: firstUsage
        },
        rate_limits: { limit_id: "codex" }
      }
    }),
    JSON.stringify({
      timestamp: completionIso,
      type: "event_msg",
      payload: {
        type: "token_count",
        info: {
          last_token_usage: finalUsage,
          total_token_usage: finalUsage
        },
        rate_limits: { limit_id: "codex" }
      }
    }),
    JSON.stringify({
      timestamp: completionIso,
      type: "event_msg",
      payload: {
        type: "task_complete",
        turn_id: sessionId,
        last_agent_message: lastMessage,
        completed_at: resolvedCompletedAt,
        duration_ms: durationMs,
        time_to_first_token_ms: timeToFirstTokenMs
      }
    })
  ].join("\n") + "\n";
}

module.exports = {
  codexUsageDashboardSmokeFixture,
  codexUsageDashboardSmokeFixturePath,
  createCompletedCodexSessionFixture
};
