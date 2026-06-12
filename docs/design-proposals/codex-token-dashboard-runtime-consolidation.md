# Codex Token Dashboard Runtime Consolidation

## Proposal

Make `/Users/aremington/codex-workspace/apps/codex-token-dashboard` the only supported working copy for the dashboard runtime.

## Capability Spec

- Launchers and server entrypoints must refuse to start when they are executed from any checkout other than the canonical workspace copy.
- The refusal message must name the canonical checkout path and the current checkout path so the user can see what needs to change.
- The dashboard must continue to default to the session-ledger usage source when no explicit API mode is configured.
- Stale local `.env` state in the OneDrive checkout must not be allowed to keep the dashboard in API mode.

## Implementation Tasks

- Add a canonical-checkout guard to the launcher and server entrypoints.
- Add a regression that proves a copied launcher fails outside the canonical checkout.
- Remove the stale OneDrive `.env` source-of-truth override.
- Verify the canonical checkout with `npm run check` and `npm run smoke:ui:local`.

