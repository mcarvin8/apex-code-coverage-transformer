'use strict';

import { HandlerRegistry } from '../handlers/HandlerRegistry.js';
import { buildFilePathCache } from '../utils/buildFilePathCache.js';
import { CoverageError } from '../utils/errors.js';
import { getConcurrencyThreshold } from '../utils/getConcurrencyThreshold.js';
import { getPackageDirectories } from '../utils/getPackageDirectories.js';
import { isLineCoverageInput, normalizePath, ResolvedFile, resolveLineCoverageFiles } from '../utils/lineCoverage.js';
import { tryReadJson } from '../utils/readJson.js';
import { checkCoverageDataType } from '../utils/setCoverageDataType.js';
import {
  CoverageFormat,
  CoverageInput,
  DeployCoverageData,
  TestCoverageData,
  TransformCoverageOptions,
  TransformCoverageResult,
  TransformOptions,
} from '../utils/types.js';
import { mergeDeployCoverageData, mergeTestCoverageData } from './coverageDataMerger.js';
import { createHandlers, reportFiles, resolveDeployCoverage, resolveTestCoverage } from './coverageProcessor.js';
import { DEFAULT_OUTPUT_REPORT, finishReports } from './reportOutput.js';

async function loadInputs(inputs: Array<string | CoverageInput>, warnings: string[]): Promise<CoverageInput[]> {
  const loaded = await Promise.all(
    inputs.map(async (input) => {
      if (typeof input !== 'string') return input;
      const raw = await tryReadJson(input, warnings);
      return raw === null ? null : (JSON.parse(raw) as CoverageInput);
    }),
  );
  return loaded.filter((item): item is CoverageInput => item !== null);
}

export function validateFormats(formats: string[]): void {
  for (const format of formats) {
    if (!HandlerRegistry.has(format)) {
      throw new CoverageError(
        `Unsupported format: ${format}. Available formats: ${HandlerRegistry.getAvailableFormats().join(', ')}`,
        { code: 'UNSUPPORTED_FORMAT' },
      );
    }
  }
}

type ApexCoverageInput = DeployCoverageData | TestCoverageData[];

/** Check that every Apex input is Salesforce CLI coverage of one type, and return that type. */
function checkApexInputTypes(inputs: ApexCoverageInput[]): 'DeployCoverageData' | 'TestCoverageData' | undefined {
  const types = inputs.map(checkCoverageDataType);

  if (types.some((t) => t === 'Unknown')) {
    throw new CoverageError(
      'The provided JSON does not match a known coverage data format from the Salesforce deploy or test command.',
      { code: 'UNKNOWN_INPUT_FORMAT' },
    );
  }

  const uniqueTypes = [...new Set(types)];
  if (uniqueTypes.length > 1) {
    throw new CoverageError('All coverage JSON files must be the same type (deploy or test).', {
      code: 'MIXED_INPUT_TYPES',
    });
  }

  return uniqueTypes[0] as 'DeployCoverageData' | 'TestCoverageData' | undefined;
}

/** Drop line coverage files under a package directory the caller asked to skip. */
function withoutIgnoredDirectories(files: ResolvedFile[], ignoredDirectories: string[]): ResolvedFile[] {
  const prefixes = ignoredDirectories.map((dir) => `${normalizePath(dir).replace(/\/+$/, '')}/`);
  return files.filter((file) => !prefixes.some((prefix) => file.path.startsWith(prefix)));
}

function emptyResult(warnings: string[]): TransformCoverageResult {
  return {
    reports: [],
    summary: { lineRate: 0, coveredLines: 0, totalLines: 0, fileCount: 0, files: [] },
    warnings,
    passed: true,
  };
}

/**
 * Transform Salesforce CLI Apex coverage JSON into one or more report formats.
 *
 * @example
 * const { summary, reports } = await transformCoverage({
 *   inputs: ['coverage/coverage/coverage.json'],
 *   formats: ['cobertura', 'markdown'],
 *   write: false,
 * });
 */
export async function transformCoverage(options: TransformCoverageOptions): Promise<TransformCoverageResult> {
  const formats: CoverageFormat[] = options.formats && options.formats.length > 0 ? options.formats : ['sonar'];
  const outputReport = options.outputReport ?? DEFAULT_OUTPUT_REPORT;
  const write = options.write ?? true;
  const warnings: string[] = [];

  validateFormats(formats);

  const parsedItems = await loadInputs(options.inputs, warnings);
  if (parsedItems.length === 0) return emptyResult(warnings);

  const lineInputs = parsedItems.filter(isLineCoverageInput);
  const apexInputs = parsedItems.filter((item) => !isLineCoverageInput(item)) as ApexCoverageInput[];
  const apexType = checkApexInputTypes(apexInputs);
  const lineFiles = lineInputs.flatMap((input) => resolveLineCoverageFiles(input.files));

  const ignoredDirectories = options.ignorePackageDirectories ?? [];
  const { repoRoot, packageDirectories } = await getPackageDirectories(ignoredDirectories, options.cwd);
  const handlers = createHandlers(formats);

  let apexFiles: ResolvedFile[] = [];
  if (apexType) {
    // Build file path cache upfront to avoid O(n*m) directory traversals
    const { cache: filePathCache, warnings: cacheWarnings } = await buildFilePathCache(packageDirectories, repoRoot);
    warnings.push(...cacheWarnings);
    const lookup = { filePathCache, warnings };
    apexFiles =
      apexType === 'DeployCoverageData'
        ? resolveDeployCoverage(mergeDeployCoverageData(apexInputs as DeployCoverageData[]), lookup)
        : resolveTestCoverage(mergeTestCoverageData(apexInputs as TestCoverageData[][]), lookup);
  }

  const processResult = await reportFiles([...apexFiles, ...withoutIgnoredDirectories(lineFiles, ignoredDirectories)], {
    handlers,
    repoRoot,
    concurrencyLimit: getConcurrencyThreshold(),
    warnings,
    excludePatterns: options.excludePatterns,
  });

  if (processResult.processed === 0) {
    warnings.push('None of the files listed in the coverage JSON were processed. The coverage report will be empty.');
  }

  const renderOptions = {
    maxAnnotations: options.maxAnnotations,
    label: options.label ?? (lineInputs.length > 0 ? '' : 'Apex'),
  };

  return finishReports(processResult, {
    handlers,
    formats,
    outputReport,
    write,
    renderOptions,
    minCoverage: options.minCoverage,
    warnings,
  });
}

/**
 * Positional-argument wrapper used by the CLI command and GitHub Action.
 * Library consumers should use {@link transformCoverage}.
 */
export async function transformCoverageReport(
  jsonFilePaths: Array<string | CoverageInput>,
  outputReportPath: string,
  formats: string[],
  ignoreDirs: string[],
  options?: TransformOptions,
): Promise<{ finalPaths: string[]; warnings: string[]; lineRate: number; success: boolean }> {
  const result = await transformCoverage({
    inputs: jsonFilePaths,
    outputReport: outputReportPath,
    formats: formats as CoverageFormat[],
    ignorePackageDirectories: ignoreDirs,
    minCoverage: options?.minCoverage,
    maxAnnotations: options?.maxAnnotations,
    excludePatterns: options?.excludePatterns,
    label: options?.label,
  });

  // The wrapper always writes (write defaults to true), so every report has a path.
  const finalPaths = result.reports.map((r) => r.path as string);

  return {
    // Preserve historical behavior: report the requested path even when no inputs could be read.
    finalPaths: finalPaths.length > 0 ? finalPaths : [outputReportPath],
    warnings: result.warnings,
    lineRate: result.summary.lineRate,
    success: result.passed,
  };
}
