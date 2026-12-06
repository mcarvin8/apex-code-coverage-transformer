'use strict';

import { getConcurrencyThreshold } from '../utils/getConcurrencyThreshold.js';
import { resolveLineCoverageFiles } from '../utils/lineCoverage.js';
import { CoverageFormat, RenderCoverageOptions, TransformCoverageResult } from '../utils/types.js';
import { createHandlers, reportFiles } from './coverageProcessor.js';
import { validateFormats } from './coverageTransformer.js';
import { DEFAULT_OUTPUT_REPORT, finishReports } from './reportOutput.js';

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
  const files = resolveLineCoverageFiles(options.files);

  const handlers = createHandlers(formats);
  const result = await reportFiles(files, {
    handlers,
    repoRoot: options.cwd ?? process.cwd(),
    concurrencyLimit: getConcurrencyThreshold(),
    warnings,
    excludePatterns: options.excludePatterns,
  });

  if (result.processed === 0) {
    warnings.push('None of the given files were processed. The coverage report will be empty.');
  }

  return finishReports(result, {
    handlers,
    formats,
    outputReport: options.outputReport ?? DEFAULT_OUTPUT_REPORT,
    write: options.write ?? true,
    // Undefined values fall back to the generators' defaults.
    renderOptions: { maxAnnotations: options.maxAnnotations, label: options.label ?? '' },
    minCoverage: options.minCoverage,
    warnings,
  });
}
