---
name: false-positives
description: Confirmed non-findings in Arcade Vault audits (default grants, trigger-blocked anon insert, legacy null user_id scores, settings.local.json tracked)
metadata:
  type: project
---

Confirmed non-findings (first full audit 2026-12-09):

- anon/authenticated have full default table grants (INSERT/UPDATE/DELETE/TRUNCATE) on games/scores/profiles. RLS filters them; not a finding by itself.
  **Why:** Supabase default; RLS + policies verified with real anon-key probes.
  **How to apply:** only escalate if a table loses RLS or gets a permissive policy.
- Anon `POST /rest/v1/scores` without user_id is rejected by the `scores_set_player_name` BEFORE trigger (23514) before RLS runs. To really test RLS, send a real user_id (read from scores, never print it): expect 42501.
- 5 legacy scores have `user_id = null` (pre-SPEC 12). Expected, not a finding.
- `.claude/settings.local.json` and `.mcp.json` are tracked in git; checked 2026-12-09, no secrets inside (mcp.json only has project_ref). Re-check for tokens, don't report as finding otherwise.
- The game `bloque-buster` exists in `games` (no screen yet); not a security issue.

Related: [[security-guardian-audit-notes]]
