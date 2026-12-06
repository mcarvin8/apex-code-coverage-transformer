import { writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { HandlerRegistry } from '../handlers/HandlerRegistry.js';
import { builderOptions, XML_HEADER_CONFIG } from '../utils/constants.js';
import {
  AnyCoverageObject,
  GitHubActionsCoverageObject,
  HtmlCoverageObject,
  LcovCoverageObject,
  MarkdownCoverageObject,
  XmlReportFormat,
} from '../utils/types.js';
import { XmlBuilder } from '../utils/xmlBuilder.js';
import { generateGitHubActions } from './generators/generateGitHubActions.js';
import { generateHtml } from './generators/generateHtml.js';
import { generateMarkdown } from './generators/generateMarkdown.js';

export type ReportRenderOptions = {
  maxAnnotations?: number;
  /**
   * What the coverage measures, used in Markdown and GitHub Actions titles. Defaults to `Apex`;
   * an empty string leaves it out ("Code Coverage Report").
   */
  label?: string;
};

function isXmlReportFormat(format: string): format is XmlReportFormat {
  return format in XML_HEADER_CONFIG;
}

/**
 * Dispatch table for formats whose final content is plain text or JSON.
 *
 * The format string is validated at the CLI flag level via the
 * `HandlerRegistry`, and each handler emits the matching coverage object
 * shape, so a runtime cast is safe here. Centralising the dispatch keeps
 * `generateReportContent` to a single decision point and avoids a long
 * chain of `format === ... && isXObject(...)` guards.
 */
const STRING_FORMAT_RENDERERS: Record<string, (obj: AnyCoverageObject, opts?: ReportRenderOptions) => string> = {
  lcovonly: (obj) => generateLcov(obj as LcovCoverageObject),
  html: (obj) => generateHtml(obj as HtmlCoverageObject),
  markdown: (obj, opts) => generateMarkdown(obj as MarkdownCoverageObject, opts?.label),
  'github-actions': (obj, opts) =>
    generateGitHubActions(obj as GitHubActionsCoverageObject, opts?.maxAnnotations, opts?.label),
  json: (obj) => JSON.stringify(obj, null, 2),
  'json-summary': (obj) => JSON.stringify(obj, null, 2),
  simplecov: (obj) => JSON.stringify(obj, null, 2),
};

export async function generateAndWriteReport(
  outputPath: string,
  coverageObj: AnyCoverageObject,
  format: string,
  formatAmount: number,
  options?: ReportRenderOptions,
): Promise<string> {
  const content = generateReportContent(coverageObj, format, options);
  const filePath = getReportPath(outputPath, format, formatAmount);
  await writeFile(filePath, content);
  return filePath;
}

export function getReportPath(outputPath: string, format: string, formatAmount: number): string {
  const extension = HandlerRegistry.getExtension(format);
  const base = basename(outputPath, extname(outputPath)); // e.g., 'coverage'
  const dir = dirname(outputPath);
  const suffix = formatAmount > 1 ? `-${format}` : '';
  return join(dir, `${base}${suffix}${extension}`);
}

export function generateReportContent(
  coverageObj: AnyCoverageObject,
  format: string,
  options?: ReportRenderOptions,
): string {
  const renderer = STRING_FORMAT_RENDERERS[format];
  return renderer ? renderer(coverageObj, options) : generateXmlContent(coverageObj, format);
}

function generateXmlContent(coverageObj: AnyCoverageObject, format: string): string {
  // XmlBuilder never emits an XML declaration, so the format's header is simply prepended.
  const xml = new XmlBuilder(builderOptions).build(coverageObj);
  return prependXmlHeader(xml, format).trimEnd();
}

function generateLcov(coverageObj: LcovCoverageObject): string {
  return coverageObj.files
    .map((file) => {
      const lineData = file.lines.map((line) => `DA:${line.lineNumber},${line.hitCount}`).join('\n');
      return [
        'TN:',
        `SF:${file.sourceFile}`,
        'FNF:0',
        'FNH:0',
        lineData,
        `LF:${file.totalLines}`,
        `LH:${file.coveredLines}`,
        'BRF:0',
        'BRH:0',
        'end_of_record',
      ].join('\n');
    })
    .join('\n');
}

function prependXmlHeader(xml: string, format: string): string {
  const config = isXmlReportFormat(format) ? XML_HEADER_CONFIG[format] : undefined;
  return [config?.xmlDecl ?? '<?xml version="1.0"?>', config?.doctype, xml].filter(Boolean).join('\n');
}

export function getExtensionForFormat(format: string): string {
  return HandlerRegistry.getExtension(format);
}
