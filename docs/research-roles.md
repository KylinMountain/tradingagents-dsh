# Native DSH trading research roles (synthetic only)

The catalog records seven default analysts and eight subsequent research, proposal and risk roles from legacy main `63b25eda`. The one analyst of a study organised by horizon (`desk_analyst`) is new here and has no legacy counterpart; every study is opened with it, in any flow, and it alone of the analysts has a preset. The seven analysts by desk remain in the catalog so that studies admitted with them are still read and shown as they ran; no new study uses them. The coordinator is a new orchestration preset, not an extra legacy role. The scaffold does not implement production evidence retrieval, market orders, scheduling or custom agent/session loops.

## Compose, do not simulate delegation

`composeTradingTeam(tradingRoles, defaultAnalystIds)` produces Cordis patch rows for a profile that already provides the native preset registry and in-process `spawn` backend. For every selected role the coordinator receives a fixed `ta_delegate_<role-id>` tool mapped to that role's independent native preset. Leaving `allowedAgentPresets` unset prevents the model from overriding the target preset; omit unselected analysts rather than faking successful results. Each child preset declares no live data/action tools here. Data tool names in role specs document evidence provenance expected from the domain boundary, not model-callable live tools.

The coordinator supplies each fresh child a standalone task from `renderRoleAssignment`: include the same synthetic evidence digest, only its projected fields, and no unrelated role outputs. Do not use `fork`, which can copy the parent's finished transcript. Later roles see approved upstream fields per their role declarations, not the whole transcript. Projection accepts own fields and declared dotted leaves; a trailing `?` marks optional input. A dotted field can be provided flat or nested, never both; the rendered record uses the canonical dotted key. The caller must still prepare safe, synthetic, minimal records inside any whitelisted whole object. The field projection and role prompt are not permissions. Keep unsafe tools out of global scope; if you compose with another profile, independently verify what it exposes to each child before real workloads.

## Verification

Run `node --test tests/research/*.test.mts` at the repository root for deterministic catalog and role behavior tests. For testing the installed package on a fresh DSH Web profile, see the [terminal setup and verification guide](setup.md).
