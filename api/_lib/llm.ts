import { GROUPS_JSON_SCHEMA, type Grouper } from "./edition.js";

// Measured on 1 Dec 2026, 213 articles, 25k input tokens, effort "low":
// - claude-sonnet-5-5: 3.8k output tokens, no thinking tokens, 21.7 s.
// - claude-haiku-5-5 with thinking left on: 5.4k of 8k tokens went to thinking and the answer was cut off.
// - claude-haiku-5-5 with thinking disabled (see below): 4.8k output tokens (about 23 per article), 18.7 s.
// The feeds hold at most ~275 articles, so the answer stays near 6k tokens. MAX_TOKENS leaves room above that.
// At the measured speed (about 260 tokens/s) a full MAX_TOKENS answer takes ~40 s, under the timeout.
const MAX_TOKENS = 10_000;
const LLM_TIMEOUT_MS = 50_000;
const DEFAULT_MODEL = "claude-haiku-5-5";

type ContentBlock = { type: string; text?: string };
type MessagesResponse = { content?: ContentBlock[]; stop_reason?: string };

/** Calls the Claude Messages API with a JSON schema. The key comes from the environment only. */
export const claudeGrouper: Grouper = async ({ system, user }) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");

  const model = process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2026-10-21", "content-type": "application/json" },
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS,
      system,
      messages: [{ role: "user", content: user }],
      // Grouping is a classification task: low effort. Haiku 5.5 accepts thinking "disabled" at effort
      // "high" or below, and still thinks a lot at "low" otherwise. Other models can return 400 for it.
      // Never send temperature, top_p or top_k: they return 400 with this API version.
      ...(model.startsWith("claude-haiku-5") && { thinking: { type: "disabled" } }),
      output_config: { effort: "low", format: { type: "json_schema", schema: GROUPS_JSON_SCHEMA } },
    }),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);

  const data = (await res.json()) as MessagesResponse;
  if (data.stop_reason === "max_tokens" || data.stop_reason === "refusal") {
    throw new Error(`LLM stopped: ${data.stop_reason}`);
  }
  const text = data.content?.find((b) => b.type === "text")?.text;
  if (typeof text !== "string") throw new Error("LLM returned no text");
  return JSON.parse(text);
};
