/**
 * THE SCHEMA THE USER DEFINES: what one row is, its fields with their types and units, and which fields make a row's key.
 * Everything downstream (the instruction to the model, the check of what it hands back, the table rows are saved in, the
 * exports) is built from this one object. A schema is plain JSON; see schemas/ for starters.
 */
import { createHash } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const FIELD_TYPES = ["text", "number", "integer", "boolean", "date", "email", "enum"] as const;

/** A name used as a column or table name: lower case letters, digits and underscores, starting with a letter. */
const NAME = z
  .string()
  .regex(
    /^[a-z][a-z0-9_]{0,47}$/,
    "a name is lower case letters, digits and underscores, starting with a letter (48 at most)",
  );

const FIELD = z
  .object({
    name: NAME,
    type: z.enum(FIELD_TYPES),
    /** Said to the model: what the field holds, in the user's own words. */
    description: z.string().max(400).optional(),
    /** A number's unit as stored. A value printed in another unit of the same measure is converted (units.ts). */
    unit: z.string().min(1).max(48).optional(),
    /** Other units a number may be stored in as stated, with no conversion (a price per each or per kilogram). */
    units: z.array(z.string().min(1).max(48)).optional(),
    /** A text field whose value is its printed words, exactly: stored from "raw", however the model shortened it. For keys. */
    verbatim: z.literal(true).optional(),
    /** An enum's values. */
    values: z.array(z.string().min(1)).min(1).optional(),
  })
  .strict()
  .refine((f) => f.type !== "enum" || !!f.values, { message: "an enum field needs its values" })
  .refine((f) => !f.verbatim || f.type === "text", { message: "only a text field can be verbatim" })
  .refine((f) => (!f.unit && !f.units) || f.type === "number" || f.type === "integer", {
    message: "only a number carries a unit",
  });
export type Field = z.infer<typeof FIELD>;

const SCHEMA = z
  .object({
    name: NAME,
    description: z.string().max(400).optional(),
    /** What one row is, said to the model ("one priced item", "one invoice line"). */
    row: z.string().min(1).max(200),
    /** The fields that together say two rows are the same thing. Used to find the same row twice, in one file or across files. */
    key: z.array(NAME).min(1),
    fields: z.array(FIELD).min(1).max(80),
    /** The kinds of source a file can be, most trusted first. Two files of the same day that disagree: the more trusted shows. */
    sources: z.array(NAME).optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const names = s.fields.map((f) => f.name);
    if (new Set(names).size !== names.length)
      ctx.addIssue({ code: "custom", message: "two fields have the same name" });
    for (const k of s.key)
      if (!names.includes(k)) ctx.addIssue({ code: "custom", message: `the key names "${k}", which is no field` });
  });
export type Schema = z.infer<typeof SCHEMA>;

/** A schema checked, or a plain sentence for each thing wrong with it. */
export function parseSchema(input: unknown): Schema {
  const got = SCHEMA.safeParse(input);
  if (got.success) return got.data;
  throw new Error(
    `This schema cannot be used: ${got.error.issues.map((i) => `${i.path.join(".") || "schema"}: ${i.message}`).join("; ")}.`,
  );
}

/** The version of the hand-back shape: a parser kept for another version is not used. */
const HANDBACK_VERSION = 1;

/** A schema's hash: a parser is kept for one layout AND one schema, so a changed schema writes its parsers again. */
export function schemaHash(s: Schema): string {
  return createHash("sha256")
    .update(JSON.stringify({ v: HANDBACK_VERSION, key: s.key, fields: s.fields }))
    .digest("hex")
    .slice(0, 16);
}

const STARTERS = join(dirname(fileURLToPath(import.meta.url)), "..", "schemas");

/** The starter schemas that ship with the tool, by name. */
export function starterSchemas(): string[] {
  return existsSync(STARTERS)
    ? readdirSync(STARTERS)
        .filter((f) => f.endsWith(".json"))
        .map((f) => f.slice(0, -5))
        .sort()
    : [];
}

/** A schema by a starter's name or by the path of a JSON file. */
export function loadSchema(nameOrPath: string): Schema {
  const starter = join(STARTERS, `${nameOrPath}.json`);
  const path = /^[a-z][a-z0-9_]*$/.test(nameOrPath) && existsSync(starter) ? starter : resolve(nameOrPath);
  if (!existsSync(path))
    throw new Error(
      `No schema "${nameOrPath}". Starters: ${starterSchemas().join(", ")}. Or give the path of a JSON file.`,
    );
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(`${path} is not whole JSON.`, { cause: e });
  }
  return parseSchema(json);
}
