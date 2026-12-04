/**
 * A PRETEND NETWORK UNDER THE VENDOR'S REAL CLIENT. `src/model/anthropic.ts` is driven for real, with no key and no call
 * out: this answers the requests it makes. It shows what Reader sends and what Reader does with an answer. It does not
 * show what the real model or the real service does; only a run with a key can.
 *
 * The answers are written in the shape the vendor documents for its Messages API (server-sent events) and Files API.
 */
export type Sent = { method: string; host: string; path: string; body: Record<string, unknown> | null };
export type Answer =
  /** The model's message: its text, how it ended, and what it says it used. */
  | { text: string; stop: string; inputTokens?: number; outputTokens?: number }
  /** The stream opens and then says nothing, until the caller gives up. */
  | "silent"
  /** The stream starts, says what the call took in, and then the connection is lost. */
  | { dropAfterStart: number }
  /** The stream starts and then neither ends nor answers to being aborted, with nothing holding the process open. */
  | { neverEnds: number }
  /** A sandbox loop: `steps` code runs, each with a result of `resultChars`. It ends unless the caller stops it first. */
  | { steps: number; resultChars: number; inputTokens: number; finalInput: number; finalOutput: number; stop?: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "request-id": "made-up" },
  });

/** One message as the events the vendor's stream sends, in order. */
function events(a: { text: string; stop: string; inputTokens?: number; outputTokens?: number }): string {
  const ev = (type: string, data: Record<string, unknown>) =>
    `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  return [
    ev("message_start", {
      message: {
        id: "msg_made_up",
        type: "message",
        role: "assistant",
        model: "made-up-model",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: a.inputTokens ?? 0, output_tokens: 1 },
      },
    }),
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: a.text } }),
    ev("content_block_stop", { index: 0 }),
    ev("message_delta", {
      delta: { stop_reason: a.stop, stop_sequence: null },
      usage: { output_tokens: a.outputTokens ?? 0 },
    }),
    ev("message_stop", {}),
  ].join("");
}

/**
 * The pretend network. `answers` are given to the model calls in order. `deleteFails` makes the files service refuse a
 * delete. Everything sent is pushed onto `sent`.
 */
export function fakeVendor(sent: Sent[], answers: Answer[], opts: { deleteFails?: boolean } = {}): typeof fetch {
  let files = 0;
  return async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    // The vendor's client asks fetch for an empty data: address once, to see what this runtime supports. Not a call out.
    if (url.startsWith("data:")) return fetch(input, init);
    const method = init?.method ?? "GET";
    const { pathname: path, host } = new URL(url);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    sent.push({ method, host, path, body });
    if (method === "POST" && path === "/v1/files")
      return json({
        id: `file_made_up_${++files}`,
        type: "file",
        filename: "made-up",
        mime_type: "text/plain",
        size_bytes: 1,
        created_at: "2026-11-21T00:00:00Z",
        downloadable: false,
      });
    if (method === "DELETE")
      return opts.deleteFails
        ? json({ type: "error", error: { type: "api_error", message: "made-up failure of the files service" } }, 500)
        : json({ id: path.split("/").pop(), type: "file_deleted" });
    if (method === "POST" && path === "/v1/messages/count_tokens") return json({ input_tokens: 2345 });
    if (method === "POST" && path === "/v1/messages") {
      const answer = answers.shift();
      if (!answer) throw new Error("the test gave the pretend vendor no answer for this call");
      if (answer === "silent") {
        const signal = init?.signal;
        return new Response(
          new ReadableStream({
            start(c) {
              signal?.addEventListener("abort", () => c.error(signal.reason ?? new Error("aborted")), { once: true });
            },
          }),
          { status: 200, headers: { "content-type": "text/event-stream", "request-id": "made-up" } },
        );
      }
      if ("steps" in answer) {
        const say = (type: string, data: Record<string, unknown>) =>
          `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
        const out = [
          say("message_start", {
            message: {
              id: "msg_made_up",
              type: "message",
              role: "assistant",
              model: "made-up-model",
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: answer.inputTokens, output_tokens: 1 },
            },
          }),
        ];
        let at = 0;
        for (let k = 0; k < answer.steps; k++) {
          out.push(say("content_block_start", { index: at, content_block: { type: "text", text: "" } }));
          out.push(say("content_block_delta", { index: at, delta: { type: "text_delta", text: "x".repeat(300) } }));
          out.push(say("content_block_stop", { index: at++ }));
          out.push(
            say("content_block_start", {
              index: at,
              content_block: { type: "server_tool_use", id: `srv${k}`, name: "code_execution", input: {} },
            }),
          );
          out.push(say("content_block_stop", { index: at++ }));
          out.push(
            say("content_block_start", {
              index: at,
              content_block: {
                type: "bash_code_execution_tool_result",
                tool_use_id: `srv${k}`,
                content: {
                  type: "bash_code_execution_result",
                  stdout: "y".repeat(answer.resultChars),
                  stderr: "",
                  return_code: 0,
                  content: [],
                },
              },
            }),
          );
          out.push(say("content_block_stop", { index: at++ }));
        }
        out.push(
          say("message_delta", {
            delta: { stop_reason: answer.stop ?? "end_turn", stop_sequence: null },
            usage: { input_tokens: answer.finalInput, output_tokens: answer.finalOutput },
          }),
        );
        out.push(say("message_stop", {}));
        return new Response(out.join(""), {
          status: 200,
          headers: { "content-type": "text/event-stream", "request-id": "made-up" },
        });
      }
      if ("neverEnds" in answer) {
        const start = events({ text: "", stop: "end_turn", inputTokens: answer.neverEnds }).split("\n\n")[0];
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new TextEncoder().encode(`${start}\n\n`));
            },
          }),
          { status: 200, headers: { "content-type": "text/event-stream", "request-id": "made-up" } },
        );
      }
      if ("dropAfterStart" in answer) {
        const start = events({ text: "", stop: "end_turn", inputTokens: answer.dropAfterStart }).split("\n\n")[0];
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new TextEncoder().encode(`${start}\n\n`));
              setTimeout(() => c.error(new Error("the connection was lost")), 10);
            },
          }),
          { status: 200, headers: { "content-type": "text/event-stream", "request-id": "made-up" } },
        );
      }
      return new Response(events(answer), {
        status: 200,
        headers: { "content-type": "text/event-stream", "request-id": "made-up" },
      });
    }
    return json(
      { type: "error", error: { type: "not_found_error", message: `the pretend vendor has no ${method} ${path}` } },
      404,
    );
  };
}
