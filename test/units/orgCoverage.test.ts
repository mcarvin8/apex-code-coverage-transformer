'use strict';

import { describe, expect, it, vi } from 'vitest';

import { type AggregateRow, aggregateRowsToTestCoverage, fetchOrgCoverage } from '../../src/org/orgCoverage.js';

const row = (overrides: Partial<AggregateRow> = {}): AggregateRow => ({
  ApexClassOrTriggerId: '01p000000000001AAA',
  ApexClassOrTrigger: { Name: 'AccountHandler' },
  NumLinesCovered: 2,
  NumLinesUncovered: 1,
  Coverage: { coveredLines: [3, 5], uncoveredLines: [9] },
  ...overrides,
});

describe('aggregateRowsToTestCoverage', () => {
  it('maps covered lines to 1 and uncovered lines to 0', () => {
    expect(aggregateRowsToTestCoverage([row()])).toEqual([
      {
        id: '01p000000000001AAA',
        name: 'AccountHandler',
        totalLines: 3,
        lines: { '3': 1, '5': 1, '9': 0 },
        totalCovered: 2,
        coveredPercent: 67,
      },
    ]);
  });

  it('skips rows without a class name or without coverable lines', () => {
    expect(
      aggregateRowsToTestCoverage([
        row({ ApexClassOrTrigger: null }),
        row({ Coverage: null }),
        row({ Coverage: { coveredLines: [], uncoveredLines: [] } }),
      ]),
    ).toEqual([]);
  });

  it('counts a line listed as both covered and uncovered as covered', () => {
    const [entry] = aggregateRowsToTestCoverage([row({ Coverage: { coveredLines: [4], uncoveredLines: [] } })]);
    expect(entry.lines).toEqual({ '4': 1 });
    expect(entry.coveredPercent).toBe(100);
  });
});

describe('fetchOrgCoverage', () => {
  it('queries ApexCodeCoverageAggregate through the Tooling API, fetching every page', async () => {
    const query = vi.fn().mockResolvedValue({ records: [row()] });
    const result = await fetchOrgCoverage({ tooling: { query } } as never);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM ApexCodeCoverageAggregate'), {
      autoFetch: true,
      maxFetch: 1_000_000,
    });
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('AccountHandler');
  });
});
