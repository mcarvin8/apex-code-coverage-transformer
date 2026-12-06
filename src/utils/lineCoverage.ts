'use strict';

import { basename } from 'node:path';
import { CoverageError } from './errors.js';
import { LineCoverageInput } from './types.js';

/** A file with its path, display name and line hits, ready for the report handlers. */
export type ResolvedFile = { path: string; name: string; lines: Record<string, number> };

const LINE_NUMBER = /^[1-9]\d*$/;

function invalid(message: string): CoverageError {
  return new CoverageError(message, { code: 'INVALID_LINE_COVERAGE' });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True for `{ files: [...] }`, the line coverage input shape. Salesforce CLI JSON never has it. */
export function isLineCoverageInput(data: unknown): data is LineCoverageInput {
  return isRecord(data) && Array.isArray(data.files);
}

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
}

/** `AccountTrigger.trigger` gives `AccountTrigger`; `Close_Cases.flow-meta.xml` gives `Close_Cases`. */
function defaultName(path: string): string {
  const base = basename(path);
  const dot = base.indexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

function normalizeLines(lines: unknown, path: string): Record<string, number> {
  if (!isRecord(lines)) {
    throw invalid(`Line coverage for ${path} must be an object of line numbers to hit counts.`);
  }
  const normalized: Record<string, number> = {};
  for (const [line, hits] of Object.entries(lines)) {
    if (!LINE_NUMBER.test(line)) {
      throw invalid(`Line coverage for ${path} has an invalid line number: ${line}. Line numbers start at 1.`);
    }
    // Number.isFinite is false for anything that isn't a number.
    if (!Number.isFinite(hits) || (hits as number) < 0) {
      throw invalid(`Line ${line} of ${path} has an invalid hit count: ${String(hits)}. Use 0 or more.`);
    }
    normalized[line] = (hits as number) > 0 ? 1 : 0;
  }
  return normalized;
}

function normalizeFile(file: unknown, index: number): ResolvedFile {
  if (!isRecord(file) || typeof file.path !== 'string' || file.path.trim() === '') {
    throw invalid(`File ${index} needs a non-empty path.`);
  }
  if (file.name !== undefined && typeof file.name !== 'string') {
    throw invalid(`The name of ${file.path} must be a string.`);
  }
  const path = normalizePath(file.path);
  return { path, name: file.name ?? defaultName(path), lines: normalizeLines(file.lines, path) };
}

/**
 * Validate line coverage files and convert them for the report handlers: paths use forward
 * slashes, names default to the file name, and hit counts become 1 (covered) or 0 (uncovered).
 *
 * @throws CoverageError with code `INVALID_LINE_COVERAGE` when the input is malformed.
 */
export function resolveLineCoverageFiles(files: unknown): ResolvedFile[] {
  if (!Array.isArray(files)) {
    throw invalid('files must be an array.');
  }
  return files.map((file: unknown, index) => normalizeFile(file, index));
}
