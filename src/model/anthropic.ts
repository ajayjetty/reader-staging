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
import { addUsage, affordableOutput, capUsd, estimateUsd, noUsage, overCap, projectedUsd, type Usage } from "./prices";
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

const LOST = "the connection to the model was lost before it finished";
/** A stream that broke: an error of the connection's, not an answer of the vendor's (those carry a status). */
const lostConnection = (e: unknown): boolean =>
  !(e instanceof ModelError) && !(e instanceof Anthropic.APIError && e.status !== undefined) && e instanceof Error;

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
      // This timer is deliberately not unref'd. While a call is pending it keeps the process alive, so a call left with
      // nothing else holding Node open cannot end the process in silence: it is given up here, with where it stood.
      let quiet: ReturnType<typeof setTimeout> | undefined;
      // Set when the timer below gives the call up, so that the failure says that, and not only that the read stopped.
      let stuck: string | null = null;
      let stage = "uploading the file",
        events = 0,
        lastEvent = "none";
      let giveUp: (e: Error) => void = () => undefined;
      const gaveUp = new Promise<never>((_, no) => {
        giveUp = no;
      });
      gaveUp.catch(() => undefined);
      /** The answer of a call, or the stuck timer's failure, whichever comes first: an abort alone may never settle it. */
      const watched = <T>(p: Promise<T>) => Promise.race([p, gaveUp]);
      const alive = () => {
        if (quiet) clearTimeout(quiet);
        quiet = setTimeout(() => {
          stuck = `the model's connection said nothing for ${Math.round(stuckMs() / 1000)} s and the call was given up as stuck, at the stage "${stage}", after ${events} stream event${events === 1 ? "" : "s"}, the last ${lastEvent} (READER_STUCK_MS sets how long to wait)`;
          const why = new Error(stuck);
          ctl.abort(why);
          giveUp(why);
        }, stuckMs());
      };
      alive();
      const t0 = Date.now();
      try {
        const content: Anthropic.Beta.BetaContentBlockParam[] = [
          { type: "text", text: instruction },
          {
            type: "container_upload",
            file_id: await watched(
              put(file.bytes, file.sandboxName, MIME[extOf(file.name)] ?? "application/octet-stream"),
            ),
          },
        ];
        for (const f of extra)
          content.push({
            type: "container_upload",
            file_id: await watched(put(Buffer.from(f.text, "utf8"), f.name, "text/plain")),
          });
        const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
        const written: string[] = [];
        let usage = noUsage(modelId());
        let spent = false;
        let drops = 0;
        // What the call in progress has reported so far, so that a call that fails is not recorded as having cost nothing.
        let liveIn = 0,
          liveOut = 0;
        // What the stream has shown of this call, for looking ahead to what it will cost.
        let nextInput = (instruction.length + extra.reduce((n, f) => n + f.text.length, 0)) / 3;
        let firstInput = 0,
          writtenChars = 0,
          resultChars = 0,
          steps = 0,
          billedInput = 0;
        stage = "waiting for the model";
        alive();
        try {
          // A long turn in the sandbox may pause; it is resumed with what it has said so far, a few times at most.
          for (let turn = 0; turn < 8; turn++) {
            let sinceRun = "";
            // What this turn will read: the instruction and the text files at first; on a resume, the whole conversation so far.
            const most = affordableOutput(
              modelId(),
              capUsd(),
              estimateUsd(usage) ?? 0,
              Math.ceil(nextInput),
              PARSER_TOKENS_MOST,
            );
            if (most === 0) {
              spent = true;
              throw new Error(`the spending cap of $${capUsd()} for one read leaves nothing for the next call`);
            }
            const stream = client.beta.messages.stream(
              {
                model: modelId(),
                max_tokens: most,
                // The sandbox loop re-reads the whole conversation at every step; this lets each step read it from the cache.
                cache_control: { type: "ephemeral" },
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
              // Once the cap has ended the call, what is still in the pipe is not counted as spent by this read's look-ahead.
              if (spent) return;
              alive();
              events++;
              const e = event as {
                type?: string;
                content_block?: unknown;
                usage?: { input_tokens?: number | null; output_tokens?: number | null };
                message?: {
                  usage?: {
                    input_tokens?: number | null;
                    output_tokens?: number | null;
                    cache_read_input_tokens?: number | null;
                    cache_creation_input_tokens?: number | null;
                  };
                };
                delta?: { stop_reason?: string | null; text?: string; partial_json?: string; type?: string };
              };
              lastEvent = e.type ?? "unnamed";
              if (e.type === "message_start") {
                const u = e.message?.usage;
                firstInput =
                  (u?.input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0);
                billedInput = 0;
                writtenChars = resultChars = steps = 0;
                liveIn = e.message?.usage?.input_tokens ?? 0;
                liveOut = e.message?.usage?.output_tokens ?? 0;
              }
              if (e.type === "message_delta") {
                liveIn = e.usage?.input_tokens ?? liveIn;
                liveOut = e.usage?.output_tokens ?? liveOut;
              }
              if (e.type === "content_block_delta")
                writtenChars += (e.delta?.text?.length ?? 0) + (e.delta?.partial_json?.length ?? 0);
              if (
                e.type === "content_block_start" &&
                String((e.content_block as { type?: string })?.type).endsWith("_tool_result")
              ) {
                billedInput += firstInput + (writtenChars + resultChars) / 3;
                resultChars += JSON.stringify(e.content_block).length;
                steps++;
              }
              // THE SPENDING CAP, LOOKING AHEAD: the call is ended before a step that would take it past the cap. A delta that
              // carries a stop reason is the end of a call already finished and paid for: its answer is kept, never thrown away.
              const limit = capUsd();
              const ahead =
                limit == null
                  ? null
                  : projectedUsd({
                      model: modelId(),
                      spentUsd: estimateUsd(usage) ?? 0,
                      firstInput,
                      writtenChars,
                      resultChars,
                      steps,
                      billedInput,
                    });
              const finished = e.type === "message_delta" && e.delta?.stop_reason != null;
              if (!finished && limit != null && ahead != null && ahead >= limit && !spent) {
                spent = true;
                ctl.abort(new Error(`the spending cap of $${limit} for one read would be passed by the next step`));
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
            let message: Anthropic.Beta.BetaMessage;
            try {
              message = await watched(stream.finalMessage());
            } catch (e) {
              // A connection lost part way: not the vendor's answer, not the cap, not the stuck watch. It is tried again, within
              // the retries set and the cap, and said; what it had used is counted.
              if (spent || stuck || cap.hit || ctl.signal.aborted || !lostConnection(e)) throw e;
              usage = addUsage(usage, {
                calls: 1,
                inputTokens: Math.max(liveIn, Math.ceil(billedInput || firstInput)),
                outputTokens: Math.max(liveOut, Math.ceil(writtenChars / 3)),
                complete: false,
              });
              liveIn = liveOut = firstInput = billedInput = writtenChars = resultChars = 0;
              if (drops >= maxRetries()) throw new ModelError({ said: LOST, tryAgain: true }, e, usage);
              drops++;
              notes.push(`${LOST}; it was tried again (${drops} of ${maxRetries()})`);
              alive();
              continue;
            }
            usage = addUsage(usage, used(message));
            liveIn = liveOut = 0;
            nextInput = firstInput + (writtenChars + resultChars) / 3;
            const short = endedShort(message.stop_reason, PARSER_TOKENS_MOST);
            if (short?.refused) throw new Error(short.said);
            written.push(...fileIdsWritten(message.content));
            // A message cut off part way may still have written its files in an earlier round. They go through the same
            // check as any hand-back, and the read says the model was cut off.
            if (short) notes.push(`${short.said}; the files it had written by then were checked as usual`);
            if (message.stop_reason !== "pause_turn") {
              if (overCap(usage, capUsd()))
                notes.push(
                  `this read cost about $${estimateUsd(usage)}, past the spending cap of $${capUsd()}: the vendor reports a call's use only as it ends. The finished answer was kept`,
                );
              break;
            }
            if (overCap(usage, capUsd()))
              throw new Error(
                `the spending cap of $${capUsd()} for one read was reached (about $${estimateUsd(usage)}) while the model was still working; nothing was saved`,
              );
            messages.push({ role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
          }
        } catch (e) {
          if (e instanceof ModelError) throw e;
          // The call was ended before it reported its use: what is on file is what the stream had said, marked as short.
          usage = addUsage(usage, {
            calls: 1,
            // The stream's own figure, or the look-ahead's count of the steps it saw, whichever is larger.
            inputTokens: Math.max(liveIn, Math.ceil(billedInput || firstInput)),
            outputTokens: Math.max(liveOut, Math.ceil(writtenChars / 3)),
            complete: false,
          });
          if (spent)
            throw new ModelError(
              {
                said: `the next step would have passed the spending cap of $${capUsd()} for one read, so the call was ended; nothing was saved. Raise READER_MAX_USD_PER_READ or unset it`,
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
        stage = "fetching the files it wrote";
        alive();
        for (const id of written) {
          files.push(await watched(download(id)));
          alive();
        }
        return { files, callMs: Date.now() - t0, usage, notes };
      } finally {
        cap.stop();
        // The copies we sent are deleted now. A delete that fails is SAID (on the read, and on the error stream if the read itself
        // failed): the copy is then left to the expiry asked for at upload, a day after it was sent.
        for (const id of uploaded) {
          try {
            // Its own short limit: this runs after a stuck call too, when the watch above has already fired.
            let limit: ReturnType<typeof setTimeout> | undefined;
            await Promise.race([
              client.beta.files.delete(id),
              new Promise((_, no) => {
                limit = setTimeout(() => no(new Error("the delete did not answer in 20 s")), 20_000);
              }),
            ]).finally(() => clearTimeout(limit));
          } catch (e) {
            const said = `a copy of the file sent to the model vendor (${id}) could not be deleted (${explainModelError(e).said}). It was uploaded with a request to expire a day after it was sent; if that matters, check it in the vendor's console`;
            notes.push(said);
            log("warn", "vendor_copy_not_deleted", { file: id });
          }
        }
        if (quiet) clearTimeout(quiet);
      }
    },

    /** The request's size in tokens, measured by the vendor's free counting endpoint. Nothing is generated. */
    async count({ instruction, texts }) {
      const r = await client.beta.messages.countTokens({
        model: modelId(),
        tools: [{ type: "code_execution_20260521", name: "code_execution" }],
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: instruction }, ...texts.map((text) => ({ type: "text" as const, text }))],
          },
        ],
      });
      return r.input_tokens;
    },

    async page({ instruction, signal, budgetUsd }) {
      const most =
        budgetUsd == null
          ? PAGE_TOKENS_MOST
          : affordableOutput(modelId(), budgetUsd, 0, Math.ceil(instruction.length / 3), PAGE_TOKENS_MOST);
      if (most === 0)
        throw new ModelError(
          { said: `what is left of the spending cap ($${budgetUsd}) cannot pay for this page`, tryAgain: false },
          null,
        );
      const stream = client.beta.messages.stream(
        {
          model: modelId(),
          max_tokens: most,
          output_config: { effort: "low" },
          messages: [{ role: "user", content: instruction }],
        },
        { signal },
      );
      // The same watch as the parser call: silence ends the call, and a pending call cannot end the process.
      let quiet: ReturnType<typeof setTimeout> | undefined;
      const silent = new Promise<never>((_, no) => {
        const arm = () => {
          if (quiet) clearTimeout(quiet);
          quiet = setTimeout(() => {
            stream.abort();
            no(
              new Error(
                `the model's connection said nothing for ${Math.round(stuckMs() / 1000)} s while reading a page`,
              ),
            );
          }, stuckMs());
        };
        arm();
        stream.on("streamEvent", arm);
      });
      silent.catch(() => undefined);
      const message = await Promise.race([stream.finalMessage(), silent])
        .catch((e: unknown) => {
          throw new ModelError(explainModelError(e), e);
        })
        .finally(() => clearTimeout(quiet));
      // A page's answer is its rows as lines. One that was cut off could pass for a whole one with fewer rows, so it is
      // not used at all: the page is reported as not read.
      const short = endedShort(message.stop_reason, most);
      // The answer is not used, but it was paid for: what it cost goes with the failure, so the cap still counts it.
      if (short)
        throw new ModelError(
          { said: short.refused ? short.said : `${short.said}, so none of it was used`, tryAgain: false },
          null,
          addUsage(noUsage(modelId()), used(message)),
        );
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
