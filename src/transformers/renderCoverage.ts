/* eslint-disable no-await-in-loop */
'use strict';

import { basename } from 'node:path';
import { CoverageError } from '../utils/errors.js';
import { matchesGlob } from '../utils/globMatcher.js';
import {
  CoverageFormat,
  LineCoverageFile,
  ProcessResult,
  RenderCoverageOptions,
  TransformCoverageResult,
} from '../utils/types.js';
import { countLines, createHandlers, loadSourceContent, summarizeFile } from './coverageProcessor.js';
import { validateFormats } from './coverageTransformer.js';
import { ReportRenderOptions } from './reportGenerator.js';
import { DEFAULT_OUTPUT_REPORT, finishReports } from './reportOutput.js';

type NormalizedFile = { path: string; name: string; lines: Record<string, number> };

const LINE_NUMBER = /^[1-9]\d*$/;

function invalid(message: string): CoverageError {
  return new CoverageError(message, { code: 'INVALID_LINE_COVERAGE' });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePath(path: string): string {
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

function normalizeFile(file: unknown, index: number): NormalizedFile {
  if (!isRecord(file) || typeof file.path !== 'string' || file.path.trim() === '') {
    throw invalid(`File ${index} needs a non-empty path.`);
  }
  if (file.name !== undefined && typeof file.name !== 'string') {
    throw invalid(`The name of ${file.path} must be a string.`);
  }
  const path = normalizePath(file.path);
  return { path, name: file.name ?? defaultName(path), lines: normalizeLines(file.lines, path) };
}

/** Merge files listed more than once: a line covered in any entry is covered. */
function mergeFiles(files: LineCoverageFile[]): NormalizedFile[] {
  if (!Array.isArray(files)) {
    throw invalid('files must be an array.');
  }
  const merged = new Map<string, NormalizedFile>();
  files.forEach((file, index) => {
    const next = normalizeFile(file, index);
    const existing = merged.get(next.path);
    if (!existing) {
      merged.set(next.path, next);
      return;
    }
    for (const [line, hit] of Object.entries(next.lines)) {
      existing.lines[line] = Math.max(existing.lines[line] ?? 0, hit);
    }
  });
  return [...merged.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Write line coverage that you already have per file (for example Flow element coverage, or
 * coverage from another tool) in any supported format. Unlike {@link transformCoverage}, it reads
 * no Salesforce CLI JSON and needs no `sfdx-project.json`: paths are used as given.
 *
 * @example
 * const { reports } = await renderCoverage({
 *   files: [{ path: 'force-app/main/default/flows/Close_Cases.flow-meta.xml', lines: { 12: 1, 30: 0 } }],
 *   formats: ['sonar', 'markdown'],
 *   label: 'Flow',
 *   write: false,
 * });
 */
export async function renderCoverage(options: RenderCoverageOptions): Promise<TransformCoverageResult> {
  const formats: CoverageFormat[] = options.formats && options.formats.length > 0 ? options.formats : ['sonar'];
  const warnings: string[] = [];

  validateFormats(formats);
  const files = mergeFiles(options.files);

  const handlers = createHandlers(formats);
  const context = { handlers, repoRoot: options.cwd ?? process.cwd(), warnings };
  const excludePatterns = options.excludePatterns;

  const result: ProcessResult = { processed: 0, totalLines: 0, coveredLines: 0, files: [] };
  for (const file of files) {
    if (excludePatterns?.some((pattern) => matchesGlob(file.path, pattern, { matchBase: true }))) continue;

    // Files are processed one at a time, in path order, so reports are deterministic.
    const sourceContent = await loadSourceContent(file.path, context);
    const counts = countLines(file.lines);
    result.totalLines += counts.totalLines;
    result.coveredLines += counts.coveredLines;
    result.files.push(summarizeFile(file.path, file.name, file.lines, counts));
    for (const handler of handlers.values()) {
      handler.processFile(file.path, file.name, file.lines, sourceContent);
    }
  }
  result.processed = result.files.length;

  if (result.processed === 0) {
    warnings.push('None of the given files were processed. The coverage report will be empty.');
  }

  // Undefined values fall back to the generators' defaults.
  const renderOptions: ReportRenderOptions = { maxAnnotations: options.maxAnnotations, label: options.label };

  return finishReports(result, {
    handlers,
    formats,
    outputReport: options.outputReport ?? DEFAULT_OUTPUT_REPORT,
    write: options.write ?? true,
    renderOptions,
    minCoverage: options.minCoverage,
    warnings,
  });
}
