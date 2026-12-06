'use strict';

import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CoverageError, type LineCoverageInput, transformCoverage } from '../../src/index.js';
import { transformCoverageReport } from '../../src/transformers/coverageTransformer.js';
import { baselineClassPath, baselineTriggerPath, deployCoverage, testCoverage } from '../utils/testConstants.js';

const classPath = 'force-app/main/default/classes/AccountProfile.cls';
const flowPath = 'force-app/main/default/flows/Close_Cases.flow-meta.xml';
const packagedFlowPath = 'packaged/flows/Packaged_Flow.flow-meta.xml';

const flowCoverage: LineCoverageInput = {
  files: [
    { path: flowPath, lines: { 3: 1, 5: 2, 8: 0 } },
    { path: packagedFlowPath, lines: { 1: 0 } },
  ],
};

let projectDir: string;

async function createProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'acc-combined-'));
  await mkdir(join(dir, 'force-app/main/default/classes'), { recursive: true });
  await mkdir(join(dir, 'force-app/main/default/flows'), { recursive: true });
  await mkdir(join(dir, 'packaged/triggers'), { recursive: true });
  await copyFile(baselineClassPath, join(dir, classPath));
  await copyFile(baselineTriggerPath, join(dir, 'packaged/triggers/AccountTrigger.trigger'));
  await writeFile(join(dir, flowPath), Array.from({ length: 8 }, (_, i) => `<flowLine${i + 1}/>`).join('\n'));
  await writeFile(join(dir, 'flow-coverage.json'), JSON.stringify(flowCoverage));
  await writeFile(
    join(dir, 'sfdx-project.json'),
    JSON.stringify({ packageDirectories: [{ path: 'force-app', default: true }, { path: 'packaged' }] }),
  );
  return dir;
}

async function captureError(promise: Promise<unknown>): Promise<CoverageError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CoverageError);
    return error as CoverageError;
  }
  throw new Error('Expected promise to reject');
}

describe('transformCoverage with line coverage inputs', () => {
  beforeAll(async () => {
    projectDir = await createProject();
  });

  afterAll(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  it.each([
    ['deploy', deployCoverage],
    ['test', testCoverage],
  ])('combines %s Apex coverage and line coverage into one report', async (_type, apexInput) => {
    const apexOnly = await transformCoverage({ inputs: [apexInput], write: false, cwd: projectDir });
    const combined = await transformCoverage({
      inputs: [apexInput, flowCoverage],
      write: false,
      cwd: projectDir,
    });

    const flowFiles = [
      { path: flowPath, name: 'Close_Cases', totalLines: 3, coveredLines: 2, lineRate: 2 / 3, uncoveredLines: [8] },
      {
        path: packagedFlowPath,
        name: 'Packaged_Flow',
        totalLines: 1,
        coveredLines: 0,
        lineRate: 0,
        uncoveredLines: [1],
      },
    ];
    const files = [...apexOnly.summary.files, ...flowFiles].sort((a, b) => a.path.localeCompare(b.path));
    const totalLines = apexOnly.summary.totalLines + 4;
    const coveredLines = apexOnly.summary.coveredLines + 2;

    expect(combined.summary).toEqual({
      lineRate: coveredLines / totalLines,
      coveredLines,
      totalLines,
      fileCount: apexOnly.summary.fileCount + 2,
      files,
    });
    expect(combined.reports[0].content).toContain(`<file path="${flowPath}">`);
    expect(combined.reports[0].content).toContain(`<file path="${classPath}">`);
    expect(combined.warnings).toEqual(apexOnly.warnings);
  });

  it('reads line coverage JSON from a file path', async () => {
    const { summary } = await transformCoverage({
      inputs: [deployCoverage, join(projectDir, 'flow-coverage.json')],
      write: false,
      cwd: projectDir,
    });
    expect(summary.files.map((f) => f.path)).toContain(flowPath);
  });

  it('accepts line coverage without any Apex input', async () => {
    const { summary, warnings } = await transformCoverage({ inputs: [flowCoverage], write: false, cwd: projectDir });

    expect(summary.files.map((f) => f.path)).toEqual([flowPath, packagedFlowPath]);
    expect(warnings).toEqual([]);
  });

  it('leaves the label out by default when any input is line coverage', async () => {
    const { reports } = await transformCoverage({
      inputs: [deployCoverage, flowCoverage],
      formats: ['markdown', 'github-actions'],
      write: false,
      cwd: projectDir,
    });

    expect(reports[0].content.startsWith('# Code Coverage Report')).toBe(true);
    expect(reports[1].content).toContain('::notice title=Code Coverage::');
    expect(reports[1].content).toContain('title=Uncovered line::');
  });

  it('keeps the Apex label for Apex-only input and uses a given label', async () => {
    const apexOnly = await transformCoverage({
      inputs: [deployCoverage],
      formats: ['markdown'],
      write: false,
      cwd: projectDir,
    });
    const labeled = await transformCoverage({
      inputs: [deployCoverage, flowCoverage],
      formats: ['markdown'],
      label: 'Apex and Flow',
      write: false,
      cwd: projectDir,
    });

    expect(apexOnly.reports[0].content.startsWith('# Apex Code Coverage Report')).toBe(true);
    expect(labeled.reports[0].content.startsWith('# Apex and Flow Code Coverage Report')).toBe(true);
  });

  it('unions covered lines when line coverage lists an Apex file', async () => {
    const apexOnly = await transformCoverage({ inputs: [deployCoverage], write: false, cwd: projectDir });
    const apexFile = apexOnly.summary.files.find((f) => f.path === classPath);
    const [firstUncovered, ...restUncovered] = apexFile?.uncoveredLines ?? [];
    expect(firstUncovered).toBeDefined();

    const { summary } = await transformCoverage({
      inputs: [deployCoverage, { files: [{ path: classPath, lines: { [firstUncovered]: 1 } }] }],
      write: false,
      cwd: projectDir,
    });

    expect(summary.files.find((f) => f.path === classPath)).toEqual({
      ...apexFile,
      coveredLines: (apexFile?.coveredLines ?? 0) + 1,
      lineRate: ((apexFile?.coveredLines ?? 0) + 1) / (apexFile?.totalLines ?? 1),
      uncoveredLines: restUncovered,
    });
  });

  it.each([['packaged'], ['./packaged/'], ['packaged\\']])(
    'skips line coverage files under an ignored package directory (%s)',
    async (ignored) => {
      const { summary } = await transformCoverage({
        inputs: [flowCoverage],
        ignorePackageDirectories: [ignored],
        write: false,
        cwd: projectDir,
      });
      expect(summary.files.map((f) => f.path)).toEqual([flowPath]);
    },
  );

  it('skips line coverage files under a nested ignored directory', async () => {
    const { summary } = await transformCoverage({
      inputs: [flowCoverage],
      ignorePackageDirectories: ['packaged/flows/'],
      write: false,
      cwd: projectDir,
    });
    expect(summary.files.map((f) => f.path)).toEqual([flowPath]);
  });

  it('does not skip a line coverage file whose path only starts with an ignored directory name', async () => {
    const { summary } = await transformCoverage({
      inputs: [{ files: [{ path: 'packaged-extra/A.cls', lines: { 1: 1 } }] }],
      ignorePackageDirectories: ['packaged'],
      write: false,
      cwd: projectDir,
    });
    expect(summary.files.map((f) => f.path)).toEqual(['packaged-extra/A.cls']);
  });

  it('applies exclude patterns to line coverage files', async () => {
    const { summary } = await transformCoverage({
      inputs: [deployCoverage, flowCoverage],
      excludePatterns: ['**/*.flow-meta.xml'],
      write: false,
      cwd: projectDir,
    });
    expect(summary.files.some((f) => f.path.endsWith('.flow-meta.xml'))).toBe(false);
  });

  it('reads html source for line coverage files from the project root, not cwd', async () => {
    const { reports, warnings } = await transformCoverage({
      inputs: [{ files: [flowCoverage.files[0]] }],
      formats: ['html'],
      write: false,
      cwd: join(projectDir, 'force-app'),
    });

    expect(warnings).toEqual([]);
    expect(reports[0].content).toContain('&lt;flowLine5/&gt;');
  });

  it('warns when no file is left to report', async () => {
    const { warnings } = await transformCoverage({
      inputs: [flowCoverage],
      excludePatterns: ['**'],
      write: false,
      cwd: projectDir,
    });
    expect(warnings).toEqual([
      'None of the files listed in the coverage JSON were processed. The coverage report will be empty.',
    ]);
  });

  it('rejects malformed line coverage', async () => {
    const error = await captureError(
      transformCoverage({ inputs: [{ files: [{ path: 'a.cls', lines: { 0: 1 } }] }], write: false, cwd: projectDir }),
    );
    expect(error.code).toBe('INVALID_LINE_COVERAGE');
  });

  it('still rejects unknown JSON next to line coverage', async () => {
    const error = await captureError(
      transformCoverage({ inputs: [{ nope: true } as never, flowCoverage], write: false, cwd: projectDir }),
    );
    expect(error.code).toBe('UNKNOWN_INPUT_FORMAT');
  });

  it('still rejects deploy and test Apex coverage together', async () => {
    const error = await captureError(
      transformCoverage({ inputs: [deployCoverage, testCoverage, flowCoverage], write: false, cwd: projectDir }),
    );
    expect(error.code).toBe('MIXED_INPUT_TYPES');
  });

  it('passes the label through the positional wrapper', async () => {
    const outputReport = join(projectDir, 'wrapper.md');
    // The wrapper takes no cwd; it finds sfdx-project.json from process.cwd().
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
    const result = await transformCoverageReport(
      [join(projectDir, 'flow-coverage.json')],
      outputReport,
      ['markdown'],
      [],
      { label: 'Flow' },
    );
    vi.restoreAllMocks();

    expect(result.finalPaths).toEqual([outputReport]);
    expect(result.lineRate).toBe(2 / 4);
    expect((await readFile(outputReport, 'utf-8')).startsWith('# Flow Code Coverage Report')).toBe(true);
  });
});
