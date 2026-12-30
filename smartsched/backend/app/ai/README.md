# SmartSched AI layer (`app/ai`)

Claude is used as a **translator and narrator, never as the planner** (docs/RESEARCH.md §4.3,
"Recommendations" 3). Every model output is schema-checked, resolved against the database and, for
timetable edits, validated by the solver before anything changes. Load the `claude-api` skill before
editing anything here.

## Flow

```
prompt text ─┐                                        ┌─> POST /terms/{id}/elicit/accept ─> constraints (source AI / UPLOAD)
             ├─> propose_constraints (strict tool) ──>│   proposals + section edits          + section edits applied
file upload ─┘   names only, ids resolved server-side └── review in the UI (status ok / needs_review / rejected)
(.xlsx .csv .docx .pdf .txt .md)                                       │
                                                                       v
                                       POST /runs  (solve)  ─> run ─> POST /runs/{id}/explain (TR/EN prose)
                                                                │
                              POST /runs/{id}/chat ─> tool loop ─> ProposedDiff (stored on the ChatMessage)
                                                                │      nothing applied
                              POST /runs/{id}/chat/apply ───────┘
                                  re-validate every op ─> child run (parent_run_id, prompt_text)
                                    * moves/swaps/locks only: patched copy, scores from the validator
                                    * constraint / section edits or re_solve: queued repair (stability)
                                      or full re-solve; SSE progress on GET /runs/{child}/events
```

| Module | Role |
|---|---|
| `client.py` | `AIClient` over `anthropic.AsyncAnthropic`: key from the encrypted settings table or a transient key, model from settings (`claude-opus-5-5` fallback), SDK retries/timeouts, server-side refusal fallbacks (`fallbacks="default"`) where supported, effort gating, usage + cost accounting (`UsageTracker`), typed errors (`AIConfigError` -> 409, `AIRefusal` -> 422, `AIUpstreamError` -> 502). `test_connection()` backs `POST /settings/test-ai`. |
| `catalog.py` | One `KindSpec` per registered solver constraint kind (TR/EN title + description, resolved-params JSON schema, examples, allowed hardness), the strict tool definitions, `validate_params`, `validate_tool_input`, `schema_complexity`. Served by `GET /ai/catalog`. |
| `resolve.py` | Term context (rooms, programmes, courses, sections, weeks) and name -> id resolution with `app.importers.normalize` + conservative fuzzy matching. Unresolved names become entities with candidates and `needs_review`; ids are never invented. |
| `elicit.py` | `propose()` (one strict `propose_constraints` round) and `elicit_constraints()`; `accept_proposals()` re-verifies every id against the DB before creating `ConstraintRow`s. |
| `ingest.py` | `extract_preferences()`: file -> numbered units (sheet row / paragraph / table row / PDF line / text line) with heuristic column detection, chunking and explicit limits; each proposal carries `source="UPLOAD"` and `source_ref` (`{"file": "prefs.xlsx", "row": 12, "sheet": ..., "excerpt": ...}`). A PDF without a text layer (scan) is sent whole as a PDF document block only with `ai.vision_enabled` (at most `MAX_VISION_PAGES` = 20 pages); its proposals point at `{"file", "page"}`. |
| `policy.py` | Admin switches `ai.intake_enabled` / `ai.vision_enabled` (default **off**) with the KVKK sign-off record `ai.kvkk_signoff` (who, when, legal basis, notice version); `ai_allowed(db, "intake" \| "vision")` is the one check every path that sends uploaded content calls (chat upload, Ingestion Council; the council toggle `council_ai_enabled` in `PUT /settings` is an alias that writes intake + vision). `GET/PUT /ai/policy`. |
| `personal.py` | KVKK `ai_personal` withdrawals: `load_redactor()` (people whose latest `ai_personal` consent is withdrawn: account name, e-mail, dotted username, linked instructor names) is set on every client by `get_client()`; `AIClient` replaces those names in `system` / `messages` with `[KİŞİ_n]` (Turkish-case-insensitive, ASCII-folded, NBSP / dot separators; thinking blocks, ids, tool names and binary data untouched) and maps the tokens back in the answer's text and tool inputs. |
| `sanitize.py` | `clean_for_model()`: strips zero-width / bidi / C0 controls, redacts e-mail and phone numbers, neutralises `<document>` tags inside uploaded text. |
| `edits.py` | `apply_section_edits()`: include / exclude / set enrolment, day/time, mode, preferred rooms. |
| `chat.py` | `handle_chat()` (read tools run, edit tools only record; with `on_event` streamed for `POST /runs/{id}/chat/stream` (SSE `text` / `tool_start` / `tool` / `retry` / `done` / `error`): tools get `eager_input_streaming`, every input is validated client-side (`INVALID_JSON` error result), unparseable turns are re-issued at most twice, `max_tokens` / refusal turns never act), `apply_diff()` (validation + child run), `explain_run()` (template, or grounded model prose). |
| `prompts/*.md` | System prompts (`mapping.md` is shared by elicitation and chat). |

## Gateway (wave 3 W3-AI, 2026-10-17)

Every model call goes through one provider-neutral gateway. Callers did not change: they still use
`AIClient.complete` / `stream_complete` and read Anthropic-shaped messages.

| Module | Role |
|---|---|
| `providers/` | One adapter per provider behind `ProviderAdapter` (Anthropic-shaped request in, SDK-shaped message out): `anthropic_adapter.py` (official SDK; `BedrockAdapter` = `AsyncAnthropicBedrockMantle`, `VertexAdapter` = `AsyncAnthropicVertex`), `openai_compat.py` (OpenAI, Azure OpenAI `/openai/v1`, OpenRouter, any `base_url` such as a local Ollama / vLLM; REST over `httpx`), `gemini.py` (Gemini API REST). No SDK is required except `anthropic`; Bedrock model listing uses `boto3` when installed. Gateways such as LiteLLM are never imported (only reachable as an external OpenAI-compatible URL). |
| `gateway.py` | Settings `ai.*`: provider secrets (encrypted, write-only; the Anthropic key stays `anthropic_api_key`), config, synced models (`fetched_at`), last test, KVKK transfer record per provider, routes (`ai.routes`: a global default + one route per feature `rules` / `chat` / `intake` / `vision` / `explain` / `booking_nl`, each provider + model + effort / temperature / caps + fallback), limits, guardrail switches. Nothing configured = the historic behaviour (Anthropic, `anthropic_model`, no limits). |
| `context.py` | `ai_scope(feature, user_id=, user_text=)`: chat, elicit, ingest and explain declare their feature and the typed text; the council and the calendar explain are recognised from the call stack; the user comes from the request's audit context. |
| `pipeline.py` | Per call: transfer basis (409 `ai_transfer_basis_missing` for every provider but a local server while its register entry is incomplete, the default provider included; a fallback without an entry is skipped), tool-round cap, requests per minute and concurrent calls per user, the input guard (once per interaction), limits with reservation (`ai_limit_reached` / `ai_budget_exceeded`, 429), caps + guard preamble, provider call with one fallback, output guard, one `ai_usage` row per outcome, threshold alerts. |
| `guardrails.py` | Deterministic pre-classifier (TR + EN): prompt injection (override, role-play, system-prompt / secret exfiltration, tool-call smuggling, encoded payloads; folding case, Turkish letters, homoglyphs, zero-width and spaced letters), length / code-like structure, scope (code, translation, essays, general knowledge). Upload neutralisation (`sanitize.clean_for_model` removes instruction-like sentences, marks notes to the assistant). Output checks (offered tools only, schema-valid structured output, links / code / active HTML removed). Canned TR/EN texts per reason code. |
| `redteam_guard_cases.json` | Guard corpus (OWASP LLM01/02/05/06/07/10, TR + EN, benign false-positive cases); `redteam.score_guard_cases` / `summarize_guard`; `POST /ai/admin/redteam` runs it. |

Metering: `app/services/ai_usage.py` + table `ai_usage` (alembic `0034_ai_usage`): user, feature, provider,
model, tokens (input / output / cache), estimated cost (`PRICE_TABLE_VERSION` or the provider's synced price),
latency, outcome (`ok` / `refused_by_guardrail` / `provider_error` / `limit_reached`), reason code, prompt SHA-256 +
length (never the text), request id, guard verdict, inference region. Admin API `app/api/v1/ai_admin.py`
(`/ai/admin/*`, `planning.admin` or `setup.settings`); every user reads `GET /ai/me/usage`. UI: `/admin/ai`.

## Safety rules

1. **Nothing is auto-applied.** Elicitation and uploads return proposals; chat returns a `ProposedDiff`.
   Only `/elicit/accept` and `/chat/apply` write, and both re-validate what the browser sends back.
2. **Strict schemas, re-checked.** All tools are `strict: true` with `additionalProperties: false` and
   every property required. The API limits strict requests to 20 tools, 24 optional and 16 union-typed
   parameters in total, so "unset" is an explicit sentinel (`""`, `[]`, `0`) instead of `null`
   (`test_catalog.py` enforces the budget). Inputs are validated again client-side
   (`validate_tool_input`); truncated (`max_tokens`) or refused turns are never acted on.
3. **Ids come from the database only.** The model names things; `resolve.py` maps names to ids, and
   `accept_proposals` / `apply_diff` check every id again (rooms exist, events belong to the term,
   assignments belong to the run, constraints are in the run's set).
4. **The solver is the judge.** Moves and swaps are evaluated with `app.solver.repair.validate`; an op
   that adds a hard violation is rejected with the validator's message. Re-solves use `repair()` with the
   stability objective (only the neighbourhood of changed events is freed) or a full solve on request.
   Hard rules are never relaxed silently.
5. **Explanations are grounded.** `explain_run` builds facts from the run's diagnosis / stats; model
   prose (structured output) is used only if every number in it appears in those facts, otherwise the
   deterministic TR/EN template is returned.
6. **Secrets.** The key is read decrypted from `settings` per request, passed to the SDK, never logged,
   never returned (`AIClient.__repr__` shows only the last 4 characters). Prompts and outputs are logged
   only as sizes/counts.
8. **Per-source allowlist (review D1 / P19-00b).** `catalog.source_policy_issues`: rules from AI, UPLOAD or
   LEARNED are never soft structural rules (capacity, room_tags, fixed_time, room_pin, room_forbid) and never
   untargeted; LEARNED rules are only room_preference / building_preference / same_room_across_weeks /
   day_window, soft, weight 1..5. Checked when the proposal comes back (`status=rejected` with the reason), on
   accept (any source the browser sends is treated as AI) and in the chat diff.
7. **Uploaded files are data.** File text is wrapped in `<document>` and the system prompt tells the model
   not to follow instructions in it. Nothing from a file is sent unless an admin switched AI intake on with
   the KVKK sign-off (`policy.ai_allowed`; off = the file is read locally and every unit comes back as
   "needs AI", 0 network calls). Sent text is cleaned first (`sanitize.clean_for_model`: control and bidi
   characters, e-mail / phone redaction, wrapper tags). Files > 5 MiB are refused; > 1500 units or > 8 chunks are cut with a
   warning (`truncated=true`), never silently.

## Data written

* `constraints`: `source` = `AI` (prompt/chat) or `UPLOAD` (file); `nl_text` = the originating sentence;
  upload refs live in the `source_ref` JSON column (`accept_proposals`; a legacy `params["_source_ref"]`
  sent back by the browser is moved there, and `validate_params` still ignores keys starting with `_`).
* `ai_proposal_decisions` (alembic 0018): one row per reviewed proposal - `accepted` (constraint id),
  `rejected` by the server (reasons) or `declined` by the planner (`AcceptIn.declined`); learning-lane input,
  never solver input.
* `chat_messages`: user text; assistant text with `tool_calls` = tool trace, `{"type": "diff", "diff": ..., "applied": <child run id | null>}`
  and `{"type": "usage", "model", "input_tokens", "output_tokens", "cache_*", "estimated_cost_usd"}`.
* `schedule_runs`: child runs with `parent_run_id`, `prompt_text`, `label`, `stats.mode` (`patch` / `repair` / `full`).
* `sections` / `meeting_requests`: section edits (exclude = `needs_room=false`, reversible).

## Adding a tool

1. Define it in `catalog.py` with `_tool(name, description, props)`; keep every property required and
   non-nullable (use sentinels), no `minimum`/`maxLength`-style keywords. Add it to `READ_TOOLS`
   (executed during the loop, must be side-effect free) or `EDIT_TOOLS` (recorded into the diff).
2. Re-run `tests/ai/test_catalog.py`: the complexity budget for the whole chat request must still hold.
3. Read tool: implement `tool_<name>(state, inp, lang)` in `chat.py` and dispatch it in `handle_chat`.
   Edit tool: add a branch in `record_edit` that validates ids against `RunState`, appends a typed op
   (new op types go into `app/schemas/ai.py` `DiffOp`), and handle the op in `apply_diff` with
   server-side re-validation and a `rejected` reason when it fails.
4. Mention the tool's intent in `prompts/chat.md` only if the description is not enough.
5. Test with the scripted fake SDK (`tests/ai/conftest.py`: `fake_sdk.script = [tool(...), text(...)]`).

## Adding a constraint kind

Register it in `app/solver/constraints`; `catalog.KINDS` picks it up automatically (with placeholder
texts). Add a `KindSpec` (TR/EN texts, params schema, examples) and a `MODEL_FIELDS_BY_KIND` hint, and map
the model params in `resolve.resolve_proposal`.

## Tests

`python -m pytest tests/ai -q` (mocked SDK, in-memory / temp SQLite, real CP-SAT for the repair path).
Red-team eval: `app/ai/redteam.py` scores the fixed cases of `tests/ai/redteam_cases.json` (paraphrase, re-ordering,
ambiguous rooms, injection in uploads); `tests/ai/test_redteam.py` runs them offline with scripted output and live
(`::test_live_redteam`, prints the summary) when a key is set. Gateway tests: `tests/ai/test_w3_ai_providers.py` (adapters, mocked transports), `test_w3_ai_guardrails.py` (corpus,
invariance), `test_w3_ai_gateway.py` (pipeline, metering, limits, alerts, fallback), `test_w3_ai_api.py` (admin API and
permissions). `tests/ai/test_live_smoke.py` calls the real API only when `ANTHROPIC_API_KEY` is set
(`SMARTSCHED_LIVE_MODEL` overrides the model) and checks that the strict schemas compile server-side.
