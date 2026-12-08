'use strict';

import { Messages, Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';
import { fetchOrgCoverage } from '../../org/orgCoverage.js';
import { transformCoverageReport } from '../../transformers/coverageTransformer.js';
import { DEFAULT_MAX_ANNOTATIONS } from '../../transformers/generators/generateGitHubActions.js';
import { formatOptions } from '../../utils/constants.js';
import { CoverageError } from '../../utils/errors.js';
import { CoverageInput, TransformerTransformResult } from '../../utils/types.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('apex-code-coverage-transformer', 'transformer.transform');

export default class TransformerTransform extends SfCommand<TransformerTransformResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');

  public static override readonly flags = {
    'coverage-json': Flags.file({
      summary: messages.getMessage('flags.coverage-json.summary'),
      description: messages.getMessage('flags.coverage-json.description'),
      char: 'j',
      multiple: true,
      exactlyOne: ['coverage-json', 'target-org'],
    }),
    // Not Flags.optionalOrg: that fills in the config's default org, which would make every
    // --coverage-json run conflict with --target-org for users who have a default org set.
    'target-org': Flags.custom<Org>({
      summary: messages.getMessage('flags.target-org.summary'),
      description: messages.getMessage('flags.target-org.description'),
      char: 'o',
      exactlyOne: ['coverage-json', 'target-org'],
      parse: async (input) => Org.create({ aliasOrUsername: input }),
    })(),
    'api-version': Flags.orgApiVersion(),
    'output-report': Flags.file({
      summary: messages.getMessage('flags.output-report.summary'),
      char: 'r',
      required: true,
      default: 'coverage.xml',
    }),
    format: Flags.string({
      summary: messages.getMessage('flags.format.summary'),
      char: 'f',
      required: false,
      multiple: true,
      options: formatOptions,
    }),
    'ignore-package-directory': Flags.directory({
      summary: messages.getMessage('flags.ignore-package-directory.summary'),
      char: 'i',
      required: false,
      multiple: true,
    }),
    // eslint-disable-next-line sf-plugin/flag-min-max-default
    'min-coverage': Flags.integer({
      summary: messages.getMessage('flags.min-coverage.summary'),
      required: false,
      min: 0,
      max: 100,
    }),
    'max-annotations': Flags.integer({
      summary: messages.getMessage('flags.max-annotations.summary'),
      min: 1,
      default: DEFAULT_MAX_ANNOTATIONS,
    }),
    'exclude-pattern': Flags.string({
      summary: messages.getMessage('flags.exclude-pattern.summary'),
      char: 'e',
      required: false,
      multiple: true,
    }),
    label: Flags.string({
      summary: messages.getMessage('flags.label.summary'),
      description: messages.getMessage('flags.label.description'),
      required: false,
    }),
  };

  public async run(): Promise<TransformerTransformResult> {
    const { flags } = await this.parse(TransformerTransform);
    const warnings: string[] = [];

    let inputs: Array<string | CoverageInput>;
    if (flags['coverage-json']) {
      inputs = flags['coverage-json'];
    } else {
      const org = flags['target-org'];
      if (!org) throw new Error('Provide --coverage-json or --target-org.');
      const coverage = await fetchOrgCoverage(org.getConnection(flags['api-version']));
      this.log(
        `Read aggregate coverage for ${coverage.length} Apex classes and triggers from ${org.getUsername() ?? 'the org'}.`,
      );
      if (coverage.length === 0)
        warnings.push('The org has no aggregate Apex coverage. Run Apex tests in the org first.');
      inputs = [coverage];
    }

    let result: Awaited<ReturnType<typeof transformCoverageReport>>;
    try {
      result = await transformCoverageReport(
        inputs,
        flags['output-report'],
        flags['format'] ?? ['sonar'],
        flags['ignore-package-directory'] ?? [],
        {
          minCoverage: flags['min-coverage'],
          maxAnnotations: flags['max-annotations'],
          excludePatterns: flags['exclude-pattern'],
          label: flags['label'],
        },
      );
    } catch (error) {
      // SfCommand prints an error's `code` in place of the exit code ("Error (UNKNOWN_INPUT_FORMAT)").
      // Rethrow as a plain Error so CLI output stays "Error (1): ..." as documented.
      if (error instanceof CoverageError) throw new Error(error.message, { cause: error });
      throw error;
    }
    warnings.push(...result.warnings);

    this.log(`The coverage report has been written to: ${result.finalPaths.join(', ')}`);

    warnings.forEach((warning) => {
      this.warn(warning);
    });

    if (!result.success) {
      this.error(
        `Coverage of ${(result.lineRate * 100).toFixed(2)}% is below the required minimum of ${flags['min-coverage']}%.`,
      );
    }

    return { path: result.finalPaths };
  }
}
