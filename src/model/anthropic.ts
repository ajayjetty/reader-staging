/**
 * THE REAL MODEL: Claude, through Anthropic's API. One vendor; this is the only file that talks to it.
 *  - sandbox: the file, its text and a kept parser go into Claude's code sandbox (Files API + the code execution tool); one
 *    streamed call; the files its code leaves in $OUTPUT_DIR come back by id and are downloaded.
 *  - page: one page's text, its JSON lines back (no sandbox).
 * The key is read from ANTHROPIC_API_KEY (the project's .env, loaded by env.ts). Nothing else is sent anywhere.
 */
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { roundsCap, type Model, type SandboxFile } from "../extract";
import { FIX_ROUNDS_MOST, fixMinutesMost } from "../prompt";
import { extOf, MIME } from "../text";
import { addUsage, capUsd, estimateUsd, noUsage, overCap, type Usage } from "./prices";
import { explainModelError, maxRetries, ModelError } from "./errors";
import { log } from "../log";
import { settings } from "../settings";

/** The model, the effort, and how long a silent stream is taken as stuck. All may be set in .env. */
const modelId = settings.model;
const effort = settings.effort;
const stuckMs = settings.stuckMs;
/** Each upload asks the provider to expire the copy after this long; we also delete it ourselves when the read ends. */
const EXPIRES_SECONDS = 86_400;

/** The ids of the files a code run left in its output folder, from a reply's own blocks, in the order written. Pure. */
function fileIdsWritten(content: unknown): string[] {
  const ids: string[] = [];
  for (const b of Array.isArray(content)
    ? (content as Array<{ type?: string; content?: { content?: Array<{ file_id?: unknown }> } }>)
    : []) {
    if (!String(b?.type ?? "").endsWith("code_execution_tool_result")) continue;
    for (const f of Array.isArray(b.content?.content) ? b.content!.content! : [])
      if (typeof f?.file_id === "string" && f.file_id) ids.push(f.file_id);
  }
  return ids;
}

/** The most the model may write in one message: while it writes and fixes a parser, and when it reads one page. */
const PARSER_TOKENS_MOST = 64_000;
export const PAGE_TOKENS_MOST = 32_000;
const ENDED_WHOLE = ["end_turn", "stop_sequence", "tool_use", "pause_turn"];

/**
 * How a message of the model's ended, when it did not end whole: null when it did. A refusal is reported as a refusal, and
 * no other model is tried in its place (which model reads a file is the user's choice). A message cut off at the size
 * limit, or ended for a reason this code does not know, is never taken for a whole one. Pure.
 */
export function endedShort(stopReason: string | null, tokensMost: number): { said: string; refused: boolean } | null {
  if (stopReason === null || ENDED_WHOLE.includes(stopReason)) return null;
  if (stopReason === "refusal") return { said: "the model declined to read this file", refused: true };
  if (stopReason === "max_tokens")
    return {
      said: `the model's message was cut off at the most it may write at once (${tokensMost.toLocaleString("en-US")} tokens)`,
      refused: false,
    };
  return { said: `the model's message ended early (the vendor's reason: ${stopReason})`, refused: false };
}

/**
 * The real model. `transport` is for tests only: a stand-in for the network, so that this file's own behaviour (what it
 * sends, how it ends a stuck call) can be exercised with no key and no call. The vendor's client is still the real one.
 */
export function anthropicModel(transport?: { fetch: typeof fetch; apiKey: string }): Model {
  const client = new Anthropic({ maxRetries: maxRetries(), ...(transport ?? {}) });
  const download = async (id: string): Promise<SandboxFile> => {
    const meta = await client.beta.files.retrieveMetadata(id);
    const got = await client.beta.files.download(id);
    return { name: String(meta.filename ?? ""), text: Buffer.from(await got.arrayBuffer()).toString("utf8") };
  };
  const nameOf = async (id: string) => String((await client.beta.files.retrieveMetadata(id)).filename ?? "");
  const used = (m: {
    usage?: {
      input_tokens?: number | null;
      output_tokens?: number | null;
      cache_read_input_tokens?: number | null;
      cache_creation_input_tokens?: number | null;
    };
  }): Partial<Usage> => ({
    calls: 1,
    inputTokens: m.usage?.input_tokens ?? 0,
    outputTokens: m.usage?.output_tokens ?? 0,
    cacheReadTokens: m.usage?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: m.usage?.cache_creation_input_tokens ?? 0,
  });

  return {
    name: modelId(),

    async sandbox({ instruction, file, extra, signal, onStep }) {
      const uploaded: string[] = [];
      // What the read should be told about the call itself. The same list is on every result returned below.
      const notes: string[] = [];
      const put = async (bytes: Buffer, name: string, type: string) => {
        const f = await client.beta.files.upload({
          file: await toFile(bytes, name, { type }),
          expires_in_seconds: EXPIRES_SECONDS,
        });
        uploaded.push(f.id);
        return f.id;
      };
      const ctl = new AbortController();
      if (signal.aborted) ctl.abort();
      else signal.addEventListener("abort", () => ctl.abort(), { once: true });
      const cap = roundsCap({
        name: nameOf,
        download,
        abort: (why) => ctl.abort(why),
        roundsMost: FIX_ROUNDS_MOST,
        minutesMs: fixMinutesMost() * 60_000,
        log: (line) => log("warn", "parser_loop", { said: line }),
      });
      // THE STUCK-CONNECTION TIMEOUT: the call is ended only when the stream has said nothing for stuckMs.
      let quiet: ReturnType<typeof setTimeout> | undefined;
      // Set when the timer below gives the call up, so that the failure says that, and not only that the read stopped.
      let stuck: string | null = null;
      const alive = () => {
        if (quiet) clearTimeout(quiet);
        quiet = setTimeout(() => {
          stuck = `the model's connection said nothing for ${Math.round(stuckMs() / 1000)} s and the call was given up as stuck (READER_STUCK_MS sets how long to wait)`;
          ctl.abort(new Error(stuck));
        }, stuckMs());
        quiet.unref?.();
      };
      const t0 = Date.now();
      try {
        const content: Anthropic.Beta.BetaContentBlockParam[] = [
          { type: "text", text: instruction },
          {
            type: "container_upload",
            file_id: await put(file.bytes, file.sandboxName, MIME[extOf(file.name)] ?? "application/octet-stream"),
          },
        ];
        for (const f of extra)
          content.push({
            type: "container_upload",
            file_id: await put(Buffer.from(f.text, "utf8"), f.name, "text/plain"),
          });
        const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
        const written: string[] = [];
        let usage = noUsage(modelId());
        let spent = false;
        // What the call in progress has reported so far, so that a call that fails is not recorded as having cost nothing.
        let liveIn = 0,
          liveOut = 0;
        alive();
        try {
          // A long turn in the sandbox may pause; it is resumed with what it has said so far, a few times at most.
          for (let turn = 0; turn < 8; turn++) {
            let sinceRun = "";
            const stream = client.beta.messages.stream(
              {
                model: modelId(),
                max_tokens: PARSER_TOKENS_MOST,
                output_config: { effort: effort() },
                tools: [{ type: "code_execution_20260521", name: "code_execution" }],
                messages,
              },
              { signal: ctl.signal },
            );
            stream.on("text", (piece: string) => {
              sinceRun += piece;
              alive();
            });
            stream.on("streamEvent", (event: unknown) => {
              alive();
              const e = event as {
                type?: string;
                content_block?: unknown;
                usage?: { input_tokens?: number | null; output_tokens?: number | null };
                message?: { usage?: { input_tokens?: number | null; output_tokens?: number | null } };
              };
              if (e.type === "message_start") {
                liveIn = e.message?.usage?.input_tokens ?? 0;
                liveOut = e.message?.usage?.output_tokens ?? 0;
              }
              if (e.type === "message_delta") {
                liveIn = e.usage?.input_tokens ?? liveIn;
                liveOut = e.usage?.output_tokens ?? liveOut;
              }
              // THE SPENDING CAP, WATCHED AS THE CALL RUNS: the stream reports its tokens so far; at the cap the call is ended.
              if (
                e.type === "message_delta" &&
                e.usage &&
                overCap(
                  addUsage(usage, {
                    calls: 0,
                    inputTokens: e.usage.input_tokens ?? 0,
                    outputTokens: e.usage.output_tokens ?? 0,
                  }),
                  capUsd(),
                )
              ) {
                spent = true;
                ctl.abort(new Error(`the spending cap of $${capUsd()} for one read was reached`));
              }
              if (e.type !== "content_block_start") return;
              const ids = fileIdsWritten([e.content_block]);
              if (!ids.length) return;
              const line = sinceRun
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
                .pop();
              if (line) onStep(line.slice(0, 140));
              sinceRun = "";
              cap.onResult(ids);
            });
            const message = await stream.finalMessage();
            usage = addUsage(usage, used(message));
            liveIn = liveOut = 0;
            const short = endedShort(message.stop_reason, PARSER_TOKENS_MOST);
            if (short?.refused) throw new Error(short.said);
            written.push(...fileIdsWritten(message.content));
            // A message cut off part way may still have written its files in an earlier round. They go through the same
            // check as any hand-back, and the read says the model was cut off.
            if (short) notes.push(`${short.said}; the files it had written by then were checked as usual`);
            if (message.stop_reason !== "pause_turn") break;
            if (overCap(usage, capUsd()))
              throw new Error(
                `the spending cap of $${capUsd()} for one read was reached (about $${estimateUsd(usage)}) while the model was still working; nothing was saved`,
              );
            messages.push({ role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
          }
        } catch (e) {
          // The call was ended before it reported its use: what is on file is what the stream had said, marked as short.
          usage = addUsage(usage, { calls: 1, inputTokens: liveIn, outputTokens: liveOut, complete: false });
          if (spent)
            throw new ModelError(
              {
                said: `the spending cap of $${capUsd()} for one read was reached while the model was still working; nothing was saved. Raise READER_MAX_USD_PER_READ or unset it`,
                tryAgain: false,
              },
              e,
              usage,
            );
          if (stuck) throw new ModelError({ said: stuck, tryAgain: true }, e, usage);
          const hit = cap.hit;
          if (!hit) throw new ModelError(explainModelError(e), e, usage);
          if (hit.by === "no-round") return { files: [], callMs: Date.now() - t0, capped: hit, usage, notes };
          const files = await cap.handBack();
          if (!files.length)
            throw new ModelError(
              {
                said: `the loop's cap (${hit.by}) ended the parser call after ${hit.rounds} round${hit.rounds === 1 ? "" : "s"}, before it wrote any file`,
                tryAgain: false,
              },
              e,
              usage,
            );
          return { files, callMs: Date.now() - t0, capped: hit, usage, notes };
        }
        const files: SandboxFile[] = [];
        for (const id of written) files.push(await download(id));
        return { files, callMs: Date.now() - t0, usage, notes };
      } finally {
        if (quiet) clearTimeout(quiet);
        cap.stop();
        // The copies we sent are deleted now. A delete that fails is SAID (on the read, and on the error stream if the read itself
        // failed): the copy is then left to the expiry asked for at upload, a day after it was sent.
        for (const id of uploaded) {
          try {
            await client.beta.files.delete(id);
          } catch (e) {
            const said = `a copy of the file sent to the model vendor (${id}) could not be deleted (${explainModelError(e).said}). It was uploaded with a request to expire a day after it was sent; if that matters, check it in the vendor's console`;
            notes.push(said);
            log("warn", "vendor_copy_not_deleted", { file: id });
          }
        }
      }
    },

    async page({ instruction, signal }) {
      const stream = client.beta.messages.stream(
        {
          model: modelId(),
          max_tokens: PAGE_TOKENS_MOST,
          output_config: { effort: "low" },
          messages: [{ role: "user", content: instruction }],
        },
        { signal },
      );
      const message = await stream.finalMessage().catch((e: unknown) => {
        throw new ModelError(explainModelError(e), e);
      });
      // A page's answer is its rows as lines. One that was cut off could pass for a whole one with fewer rows, so it is
      // not used at all: the page is reported as not read.
      const short = endedShort(message.stop_reason, PAGE_TOKENS_MOST);
      if (short) throw new Error(short.refused ? short.said : `${short.said}, so none of it was used`);
      return { text: message.content.map((b) => (b.type === "text" ? b.text : "")).join(""), usage: used(message) };
    },
  };
}

/**
 * The two questions the doctor asks of the vendor, both free of charge: does it know this model for this key, and does its
 * files service answer. One short try each, no retries: the doctor reports what it found, it does not wait.
 */
export function vendorQuestions(): { model: (id: string) => Promise<unknown>; files: () => Promise<unknown> } {
  const client = new Anthropic({ maxRetries: 0, timeout: 20_000 });
  return { model: (id) => client.models.retrieve(id), files: () => client.beta.files.list({ limit: 1 }) };
}
