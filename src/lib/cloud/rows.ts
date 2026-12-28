/** Rows of the database as gzipped lines, one document a line: small to keep, and exact (ids and dates keep their type). */
import { gunzipSync, gzipSync } from 'node:zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;
export type Line = { c: string; d: Record<string, unknown> };
/** Text in one file. Pictures inside a document do not shrink, so this stays below what a store accepts. */
export const PART_TEXT = 7 * 1024 * 1024;

export const pack = (lines: string[]) => gzipSync(lines.join(''));
export const lineOf = (c: string, d: unknown) => `${EJSON.stringify({ c, d }, { relaxed: false })}\n`;
export const unpack = (data: Buffer): Line[] => gunzipSync(data).toString('utf8').split('\n').filter(Boolean).map((line) => EJSON.parse(line) as Line);

/** Cut a stream of documents into files of a safe size, with the ids each file holds. */
export async function* parts(collection: string, docs: AsyncIterable<{ _id: unknown }>): AsyncGenerator<{ data: Buffer; ids: unknown[] }> {
  let lines: string[] = [], ids: unknown[] = [], size = 0;
  for await (const doc of docs) {
    const line = lineOf(collection, doc);
    if (size && size + line.length > PART_TEXT) { yield { data: pack(lines), ids }; lines = []; ids = []; size = 0; }
    lines.push(line); ids.push(doc._id); size += line.length;
  }
  if (lines.length) yield { data: pack(lines), ids };
}
