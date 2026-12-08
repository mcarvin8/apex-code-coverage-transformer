'use strict';

import type { Connection } from '@salesforce/core';
import type { TestCoverageData } from '../utils/types.js';

/**
 * Org coverage source for the sf plugin only. Nothing in src/index.ts imports this module,
 * so the dependency-free core package never pulls in @salesforce/core.
 */

const MAX_FETCH = 1_000_000;

const AGGREGATE_QUERY =
  'SELECT ApexClassOrTriggerId, ApexClassOrTrigger.Name, NumLinesCovered, NumLinesUncovered, Coverage ' +
  'FROM ApexCodeCoverageAggregate';

export type AggregateRow = {
  ApexClassOrTriggerId: string;
  ApexClassOrTrigger: { Name: string } | null;
  NumLinesCovered: number | null;
  NumLinesUncovered: number | null;
  Coverage: { coveredLines?: number[]; uncoveredLines?: number[] } | null;
};

/** Convert ApexCodeCoverageAggregate rows to the shape `sf apex run test --code-coverage` writes. */
export function aggregateRowsToTestCoverage(rows: AggregateRow[]): TestCoverageData[] {
  const result: TestCoverageData[] = [];
  for (const row of rows) {
    const name = row.ApexClassOrTrigger?.Name;
    if (!name) continue;
    const covered = row.Coverage?.coveredLines ?? [];
    const uncovered = row.Coverage?.uncoveredLines ?? [];
    const totalLines = covered.length + uncovered.length;
    if (totalLines === 0) continue;

    const lines: Record<string, number> = {};
    for (const line of uncovered) lines[String(line)] = 0;
    for (const line of covered) lines[String(line)] = 1;

    result.push({
      id: row.ApexClassOrTriggerId,
      name,
      totalLines,
      lines,
      totalCovered: covered.length,
      coveredPercent: Math.round((covered.length / totalLines) * 100),
    });
  }
  return result;
}

/** Read the org's aggregate Apex coverage (every test run since coverage was last cleared). */
export async function fetchOrgCoverage(connection: Pick<Connection, 'tooling'>): Promise<TestCoverageData[]> {
  const { records } = await connection.tooling.query<AggregateRow>(AGGREGATE_QUERY, {
    autoFetch: true,
    maxFetch: MAX_FETCH,
  });
  return aggregateRowsToTestCoverage(records);
}
