import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claudeGrouper } from "./llm.js";

const prompt = { system: "sys", user: "[]" };
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", "test-key"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("claudeGrouper", () => {
  it("sends the key in a header, the schema in output_config and returns the parsed JSON", async () => {
    const fetchMock = reply({
      stop_reason: "end_turn",
      content: [{ type: "thinking" }, { type: "text", text: '{"groups":[{"label":"A","ids":[0]}]}' }],
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(claudeGrouper(prompt)).resolves.toEqual({ groups: [{ label: "A", ids: [0] }] });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
    expect(body.system).toBe("sys");
    expect(body.messages).toEqual([{ role: "user", content: "[]" }]);
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.output_config.effort).toBe("low");
    expect(body.thinking).toEqual({ type: "disabled" });
    for (const forbidden of ["temperature", "top_p", "top_k"]) expect(body).not.toHaveProperty(forbidden);
    expect(init.body).not.toContain("test-key");
  });

  it("uses LLM_MODEL when set", async () => {
    vi.stubEnv("LLM_MODEL", "claude-haiku-5-5");
    const fetchMock = reply({ content: [{ type: "text", text: "{}" }] });
    vi.stubGlobal("fetch", fetchMock);
    await claudeGrouper(prompt);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).model).toBe("claude-haiku-5-5");
  });

  it("sends no thinking parameter to models other than Haiku", async () => {
    vi.stubEnv("LLM_MODEL", "claude-sonnet-5-5");
    const fetchMock = reply({ content: [{ type: "text", text: "{}" }] });
    vi.stubGlobal("fetch", fetchMock);
    await claudeGrouper(prompt);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).not.toHaveProperty("thinking");
  });

  it("fails without a key, without calling the API", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const fetchMock = reply({});
    vi.stubGlobal("fetch", fetchMock);
    await expect(claudeGrouper(prompt)).rejects.toThrow("ANTHROPIC_API_KEY is not set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails on HTTP errors, truncated output, refusals and missing text", async () => {
    vi.stubGlobal("fetch", reply({}, 429));
    await expect(claudeGrouper(prompt)).rejects.toThrow("LLM HTTP 429");
    vi.stubGlobal("fetch", reply({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] }));
    await expect(claudeGrouper(prompt)).rejects.toThrow("max_tokens");
    vi.stubGlobal("fetch", reply({ stop_reason: "refusal", content: [] }));
    await expect(claudeGrouper(prompt)).rejects.toThrow("refusal");
    vi.stubGlobal("fetch", reply({ stop_reason: "end_turn", content: [{ type: "thinking" }] }));
    await expect(claudeGrouper(prompt)).rejects.toThrow("no text");
  });
});
