'use strict';

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COVERAGE_FORMATS, CoverageError, type LineCoverageFile, renderCoverage } from '../../src/index.js';

const flowPath = 'force-app/main/default/flows/Close_Cases.flow-meta.xml';
const otherPath = 'force-app/main/default/flows/Account_After_Save.flow-meta.xml';

const files: LineCoverageFile[] = [
  { path: flowPath, lines: { 12: 1, 20: 3, 30: 0 } },
  { path: otherPath, name: 'Account After Save', lines: { 5: 0 } },
];

let workDir: string;

async function captureError(promise: Promise<unknown>): Promise<CoverageError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CoverageError);
    return error as CoverageError;
  }
  throw new Error('Expected promise to reject');
}

describe('renderCoverage', () => {
  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'acc-render-'));
    await mkdir(join(workDir, 'force-app/main/default/flows'), { recursive: true });
    await writeFile(join(workDir, flowPath), Array.from({ length: 30 }, (_, i) => `<line${i + 1}/>`).join('\n'));
  });

  afterAll(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it('renders every format without an sfdx-project.json', async () => {
    const result = await renderCoverage({ files, formats: [...COVERAGE_FORMATS], write: false, cwd: workDir });

    expect(result.reports.map((r) => r.format)).toEqual([...COVERAGE_FORMATS]);
    for (const report of result.reports) {
      expect(report.path).toBeUndefined();
      expect(report.content).toContain('Close_Cases');
    }
    // Only the html format reads source files, and only Close_Cases exists on disk.
    expect(result.warnings).toHaveLength(1);
  });

  it('summarizes files in path order and treats any hit count above 0 as covered', async () => {
    const { summary, passed } = await renderCoverage({ files, write: false, cwd: workDir });

    expect(summary).toEqual({
      lineRate: 2 / 4,
      coveredLines: 2,
      totalLines: 4,
      fileCount: 2,
      files: [
        {
          path: otherPath,
          name: 'Account After Save',
          totalLines: 1,
          coveredLines: 0,
          lineRate: 0,
          uncoveredLines: [5],
        },
        { path: flowPath, name: 'Close_Cases', totalLines: 3, coveredLines: 2, lineRate: 2 / 3, uncoveredLines: [30] },
      ],
    });
    expect(passed).toBe(true);
  });

  it('writes each path as given in the sonar report', async () => {
    const { reports } = await renderCoverage({ files: [files[0]], write: false });

    expect(reports[0].content).toContain(`<file path="${flowPath}">`);
    expect(reports[0].content).toContain('<lineToCover lineNumber="20" covered="true"/>');
    expect(reports[0].content).toContain('<lineToCover lineNumber="30" covered="false"/>');
  });

  it('unions covered lines for a path listed more than once and normalizes path separators', async () => {
    const { summary } = await renderCoverage({
      files: [
        { path: 'flows\\A.flow-meta.xml', lines: { 1: 0, 2: 1 } },
        { path: '././flows/A.flow-meta.xml', lines: { 1: 2, 2: 0, 3: 0, 4: 1 } },
      ],
      write: false,
    });

    expect(summary.files).toEqual([
      {
        path: 'flows/A.flow-meta.xml',
        name: 'A',
        totalLines: 4,
        coveredLines: 3,
        lineRate: 3 / 4,
        uncoveredLines: [3],
      },
    ]);
  });

  it('only strips ./ from the start of a path', async () => {
    const { summary } = await renderCoverage({ files: [{ path: 'flows/./A.cls', lines: { 1: 1 } }], write: false });
    expect(summary.files[0].path).toBe('flows/./A.cls');
  });

  it('defaults to the sonar format when formats is empty', async () => {
    const { reports } = await renderCoverage({ files, formats: [], write: false });
    expect(reports.map((r) => r.format)).toEqual(['sonar']);
  });

  it('keeps a file name that starts with a dot as the default name', async () => {
    const { summary } = await renderCoverage({ files: [{ path: 'dir/.hidden', lines: { 1: 1 } }], write: false });
    expect(summary.files[0].name).toBe('.hidden');
  });

  it('uses the label in Markdown and GitHub Actions titles', async () => {
    const { reports } = await renderCoverage({
      files,
      formats: ['markdown', 'github-actions'],
      label: 'Flow',
      write: false,
    });

    expect(reports[0].content.startsWith('# Flow Code Coverage Report')).toBe(true);
    expect(reports[1].content).toContain('::notice title=Flow Code Coverage::Overall coverage 50.00%');
    expect(reports[1].content).toContain(`::warning file=${flowPath},line=30,title=Uncovered Flow line::`);
  });

  it('leaves the label out by default and respects maxAnnotations', async () => {
    const { reports } = await renderCoverage({
      files,
      formats: ['markdown', 'github-actions'],
      maxAnnotations: 1,
      write: false,
    });

    expect(reports[0].content.startsWith('# Code Coverage Report')).toBe(true);
    expect(reports[1].content).toContain('::notice title=Code Coverage::Overall coverage');
    expect(reports[1].content).toContain('title=Uncovered line::');
    expect(reports[1].content.match(/::warning/g)).toHaveLength(1);
    expect(reports[1].content).toContain('1 additional uncovered line not shown');
  });

  it('reads source for the html format from cwd and warns when a file is missing', async () => {
    const { reports, warnings } = await renderCoverage({ files, formats: ['html'], write: false, cwd: workDir });

    expect(reports[0].content).toContain('&lt;line12/&gt;');
    expect(warnings).toEqual([
      `Could not read source file ${otherPath}; the HTML report will show coverage for this file without line contents.`,
    ]);
  });

  it('skips files matching an exclude pattern', async () => {
    const { summary } = await renderCoverage({ files, excludePatterns: ['no-match', 'Account_*'], write: false });
    expect(summary.files.map((f) => f.path)).toEqual([flowPath]);
  });

  it('warns when no file is left to report', async () => {
    const result = await renderCoverage({ files, excludePatterns: ['**'], write: false });

    expect(result.summary.fileCount).toBe(0);
    expect(result.summary.lineRate).toBe(0);
    expect(result.reports).toHaveLength(1);
    expect(result.warnings).toEqual(['None of the given files were processed. The coverage report will be empty.']);
  });

  it('sets passed to false below minCoverage', async () => {
    expect((await renderCoverage({ files, minCoverage: 51, write: false })).passed).toBe(false);
    expect((await renderCoverage({ files, minCoverage: 50, write: false })).passed).toBe(true);
  });

  it('writes reports with a format suffix when there are several formats', async () => {
    const outputReport = join(workDir, 'flow-coverage.xml');
    const result = await renderCoverage({ files, formats: ['sonar', 'lcovonly'], outputReport });

    expect(result.reports.map((r) => r.path)).toEqual([
      join(workDir, 'flow-coverage-sonar.xml'),
      join(workDir, 'flow-coverage-lcovonly.info'),
    ]);
    for (const report of result.reports) {
      expect(await readFile(report.path as string, 'utf-8')).toBe(report.content);
    }
  });

  it('rejects an unsupported format', async () => {
    const error = await captureError(renderCoverage({ files, formats: ['nope' as never], write: false }));
    expect(error.code).toBe('UNSUPPORTED_FORMAT');
  });

  it.each([
    ['files is not an array', { files: 'x' }, 'files must be an array.'],
    ['a file is not an object', { files: [null] }, 'File 0 needs a non-empty path.'],
    ['a path is missing', { files: [{ lines: {} }] }, 'File 0 needs a non-empty path.'],
    ['a path is blank', { files: [{ path: ' ', lines: {} }] }, 'File 0 needs a non-empty path.'],
    ['a file is a string', { files: ['a.cls'] }, 'File 0 needs a non-empty path.'],
    [
      'lines is a number',
      { files: [{ path: 'a.cls', lines: 5 }] },
      'Line coverage for a.cls must be an object of line numbers to hit counts.',
    ],
    [
      'lines is missing',
      { files: [{ path: 'a.cls' }] },
      'Line coverage for a.cls must be an object of line numbers to hit counts.',
    ],
    [
      'a name is not a string',
      { files: [{ path: 'a.cls', name: 1, lines: {} }] },
      'The name of a.cls must be a string.',
    ],
    [
      'lines is not an object',
      { files: [{ path: 'a.cls', lines: [1] }] },
      'Line coverage for a.cls must be an object of line numbers to hit counts.',
    ],
    [
      'a line number is 0',
      { files: [{ path: 'a.cls', lines: { 0: 1 } }] },
      'Line coverage for a.cls has an invalid line number: 0. Line numbers start at 1.',
    ],
    [
      'a line number is not an integer',
      { files: [{ path: 'a.cls', lines: { '1.5': 1 } }] },
      'Line coverage for a.cls has an invalid line number: 1.5. Line numbers start at 1.',
    ],
    [
      'a hit count is negative',
      { files: [{ path: 'a.cls', lines: { 1: -1 } }] },
      'Line 1 of a.cls has an invalid hit count: -1. Use 0 or more.',
    ],
    [
      'a hit count is not a number',
      { files: [{ path: 'a.cls', lines: { 1: '1' } }] },
      'Line 1 of a.cls has an invalid hit count: 1. Use 0 or more.',
    ],
    [
      'a hit count is infinite',
      { files: [{ path: 'a.cls', lines: { 1: Number.POSITIVE_INFINITY } }] },
      'Line 1 of a.cls has an invalid hit count: Infinity. Use 0 or more.',
    ],
  ])('throws INVALID_LINE_COVERAGE when %s', async (_case, options, message) => {
    const error = await captureError(renderCoverage({ ...(options as object), write: false } as never));
    expect(error.code).toBe('INVALID_LINE_COVERAGE');
    expect(error.message).toBe(message);
  });
});
