'use strict';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Runs `acc-transformer transform --target-org` against a scratch org with known Apex coverage.
 * Needs a Dev Hub's auth URL in TESTKIT_AUTH_URL. Locally, set it from
 * `sf org auth show-sfdx-auth-url --target-org <dev hub> --json` (`result.sfdxAuthUrl`).
 * Run with `pnpm run test:nuts:org`; `pnpm run test:nuts` leaves these out.
 *
 * The fixture project (test/fixtures/org-project) holds copies of the sample Apex and one test
 * class that covers part of each, so the org has aggregate coverage for all three files.
 */
type JsonSummary = {
  total: { lines: { total: number; covered: number } };
  files: Record<string, { lines: { total: number; covered: number } }>;
};

const EXPECTED_FILES = [
  'force-app/main/default/classes/AccountHandler.cls',
  'force-app/main/default/classes/AccountProfile.cls',
  'force-app/main/default/triggers/AccountTrigger.trigger',
];

describe('acc-transformer transform against a scratch org', () => {
  let session: TestSession;
  let username: string;

  const readReport = async (name: string): Promise<string> => readFile(join(session.project.dir, name), 'utf-8');

  beforeAll(async () => {
    session = await TestSession.create({
      project: { sourceDir: join('test', 'fixtures', 'org-project') },
      devhubAuthStrategy: 'AUTO',
      // One day, so an org a cancelled run leaves behind expires instead of holding a scratch org slot.
      // setDefault also checks that a default org doesn't get in the way of --coverage-json.
      scratchOrgs: [{ config: 'config/project-scratch-def.json', setDefault: true, duration: 1 }],
    });
    username = [...session.orgs.values()][0]?.username as string;
    execCmd('project deploy start --source-dir force-app --wait 30 --json', { ensureExitCode: 0, cli: 'sf' });
    // Running the tests records aggregate coverage in the org and writes the same coverage as JSON.
    execCmd('apex run test --test-level RunLocalTests --code-coverage --output-dir coverage --wait 30 --json', {
      ensureExitCode: 0,
      cli: 'sf',
    });
  });

  afterAll(async () => {
    await session?.clean();
  });

  it('reads aggregate coverage from the org and maps it to the project files', async () => {
    const output = execCmd(
      `acc-transformer transform --target-org ${username} --output-report org.xml --format sonar --format json-summary`,
      { ensureExitCode: 0 },
    ).shellOutput.stdout;

    expect(output).toContain(`Read aggregate coverage for 3 Apex classes and triggers from ${username}.`);
    const summary = JSON.parse(await readReport('org-json-summary.json')) as JsonSummary;
    expect(Object.keys(summary.files).sort()).toEqual(EXPECTED_FILES);
    expect(summary.total.lines.covered).toBeGreaterThan(0);
    expect(summary.total.lines.covered).toBeLessThan(summary.total.lines.total);
  });

  it('writes the same reports from the org as from the test run coverage JSON', async () => {
    // The default org is set, so this also checks --coverage-json doesn't conflict with it.
    execCmd(
      'acc-transformer transform --coverage-json coverage/test-result-codecoverage.json --output-report json.xml --format sonar --format json-summary',
      { ensureExitCode: 0 },
    );

    expect(await readReport('org-sonar.xml')).toBe(await readReport('json-sonar.xml'));
    expect(await readReport('org-json-summary.json')).toBe(await readReport('json-json-summary.json'));
  });

  it('rejects --coverage-json and --target-org together', () => {
    const error = execCmd(
      `acc-transformer transform --target-org ${username} --coverage-json coverage/test-result-codecoverage.json`,
      { ensureExitCode: 2 },
    ).shellOutput.stderr;

    expect(error).toContain('--coverage-json cannot also be provided when using --target-org');
  });
});
