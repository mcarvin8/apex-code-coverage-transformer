/* eslint-disable no-await-in-loop */
'use strict';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getCoverageHandler } from '../handlers/getHandler.js';
import { findFilePath } from '../utils/findFilePath.js';
import { matchesGlob } from '../utils/globMatcher.js';
import { ResolvedFile } from '../utils/lineCoverage.js';
import { mapLimit } from '../utils/mapLimit.js';
import {
  CoverageProcessingContext,
  DeployCoverageData,
  FileCoverageSummary,
  LineTotals,
  ProcessResult,
  TestCoverageData,
} from '../utils/types.js';

/** What {@link reportFiles} needs: no package directory lookup. */
export type ReportContext = Pick<
  CoverageProcessingContext,
  'handlers' | 'repoRoot' | 'concurrencyLimit' | 'warnings'
> & {
  excludePatterns?: string[];
};

export function createHandlers(formats: string[]): Map<string, ReturnType<typeof getCoverageHandler>> {
  const handlers = new Map<string, ReturnType<typeof getCoverageHandler>>();
  for (const format of formats) {
    handlers.set(format, getCoverageHandler(format));
  }
  return handlers;
}

/**
 * Read a file's source for the HTML report. Returns undefined, without reading, when no HTML
 * report is requested, and adds a warning when the file can't be read.
 */
async function loadSourceContent(path: string, context: ReportContext): Promise<string | undefined> {
  if (!context.handlers.has('html')) {
    return undefined;
  }
  try {
    return await readFile(join(context.repoRoot, path), 'utf-8');
  } catch {
    context.warnings.push(
      `Could not read source file ${path}; the HTML report will show coverage for this file without line contents.`,
    );
    return undefined;
  }
}

export function countLines(lines: Record<string, number>): LineTotals {
  const totalLines = Object.keys(lines).length;
  const coveredLines = Object.values(lines).filter((v) => v === 1).length;
  return { totalLines, coveredLines };
}

function summarizeFile(file: ResolvedFile, counts: LineTotals): FileCoverageSummary {
  // Line numbers are integer-like keys, which JavaScript always enumerates in ascending
  // numeric order, so no explicit sort is needed.
  const uncoveredLines = Object.entries(file.lines)
    .filter(([, hit]) => hit !== 1)
    .map(([line]) => Number(line));
  return {
    path: file.path,
    name: file.name,
    totalLines: counts.totalLines,
    coveredLines: counts.coveredLines,
    lineRate: counts.totalLines > 0 ? counts.coveredLines / counts.totalLines : 0,
    uncoveredLines,
  };
}

/**
 * Merge files that share a path (a line covered in any of them is covered; the first name wins)
 * and sort them by path. Lines of a file listed once are passed through unchanged.
 */
function mergeByPath(files: ResolvedFile[]): ResolvedFile[] {
  const merged = new Map<string, ResolvedFile>();
  for (const file of files) {
    const existing = merged.get(file.path);
    if (!existing) {
      merged.set(file.path, file);
      continue;
    }
    const lines = { ...existing.lines };
    for (const [line, hit] of Object.entries(file.lines)) {
      lines[line] = Math.max(lines[line] ?? 0, hit);
    }
    merged.set(file.path, { ...existing, lines });
  }
  return [...merged.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Pass files to every report handler, in path order, and total their coverage. Files matching an
 * exclude pattern are skipped.
 */
export async function reportFiles(files: ResolvedFile[], context: ReportContext): Promise<ProcessResult> {
  const included = mergeByPath(files).filter(
    (file) => !context.excludePatterns?.some((pattern) => matchesGlob(file.path, pattern, { matchBase: true })),
  );

  const sources = new Map<string, string | undefined>();
  await mapLimit(included, context.concurrencyLimit, async (file) => {
    sources.set(file.path, await loadSourceContent(file.path, context));
  });

  const result: ProcessResult = { processed: included.length, totalLines: 0, coveredLines: 0, files: [] };
  for (const file of included) {
    const counts = countLines(file.lines);
    result.totalLines += counts.totalLines;
    result.coveredLines += counts.coveredLines;
    result.files.push(summarizeFile(file, counts));
    for (const handler of context.handlers.values()) {
      handler.processFile(file.path, file.name, file.lines, sources.get(file.path));
    }
  }
  return result;
}

/** Map Salesforce class and trigger names to files in the package directories. */
function resolveApexFiles<T>(
  items: T[],
  context: Pick<CoverageProcessingContext, 'filePathCache' | 'warnings'>,
  getName: (item: T) => string,
  getLines: (item: T) => Record<string, number>,
): ResolvedFile[] {
  const files: ResolvedFile[] = [];
  for (const item of items) {
    const name = getName(item).replace(/no-map[\\/]+/, '');
    const path = findFilePath(name, context.filePathCache);
    if (!path) {
      context.warnings.push(`The file name ${name} was not found in any package directory.`);
      continue;
    }
    files.push({ path, name, lines: getLines(item) });
  }
  return files;
}

export function resolveDeployCoverage(
  data: DeployCoverageData,
  context: Pick<CoverageProcessingContext, 'filePathCache' | 'warnings'>,
): ResolvedFile[] {
  return resolveApexFiles(
    Object.keys(data),
    context,
    (fileName) => fileName,
    (fileName) => data[fileName].s,
  );
}

export function resolveTestCoverage(
  data: TestCoverageData[],
  context: Pick<CoverageProcessingContext, 'filePathCache' | 'warnings'>,
): ResolvedFile[] {
  return resolveApexFiles(
    data,
    context,
    (entry) => entry.name,
    (entry) => entry.lines,
  );
}

export function processDeployCoverage(
  data: DeployCoverageData,
  context: CoverageProcessingContext,
): Promise<ProcessResult> {
  return reportFiles(resolveDeployCoverage(data, context), context);
}

export function processTestCoverage(
  data: TestCoverageData[],
  context: CoverageProcessingContext,
): Promise<ProcessResult> {
  return reportFiles(resolveTestCoverage(data, context), context);
}
