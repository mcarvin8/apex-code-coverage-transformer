/* eslint-disable no-await-in-loop */
'use strict';

import { writeFile } from 'node:fs/promises';
import { getCoverageHandler } from '../handlers/getHandler.js';
import { CoverageFormat, GeneratedReport, ProcessResult, TransformCoverageResult } from '../utils/types.js';
import { generateReportContent, getReportPath, ReportRenderOptions } from './reportGenerator.js';

export const DEFAULT_OUTPUT_REPORT = 'coverage.xml';

type FinishOptions = {
  handlers: Map<string, ReturnType<typeof getCoverageHandler>>;
  formats: CoverageFormat[];
  outputReport: string;
  write: boolean;
  renderOptions?: ReportRenderOptions;
  minCoverage?: number;
  warnings: string[];
};

/**
 * Render every handler's report, optionally write each one, and build the result shared by
 * {@link transformCoverage} and {@link renderCoverage}.
 */
export async function finishReports(
  processResult: ProcessResult,
  options: FinishOptions,
): Promise<TransformCoverageResult> {
  const { handlers, formats, outputReport, write, renderOptions, minCoverage, warnings } = options;
  const lineRate = processResult.totalLines > 0 ? processResult.coveredLines / processResult.totalLines : 0;

  const reports: GeneratedReport[] = [];
  for (const [format, handler] of handlers.entries()) {
    const content = generateReportContent(handler.finalize(), format, renderOptions);
    const report: GeneratedReport = { format: format as CoverageFormat, content };
    if (write) {
      report.path = getReportPath(outputReport, format, formats.length);
      await writeFile(report.path, content);
    }
    reports.push(report);
  }

  return {
    reports,
    summary: {
      lineRate,
      coveredLines: processResult.coveredLines,
      totalLines: processResult.totalLines,
      fileCount: processResult.files.length,
      files: processResult.files,
    },
    warnings,
    passed: minCoverage === undefined || lineRate * 100 >= minCoverage,
  };
}
