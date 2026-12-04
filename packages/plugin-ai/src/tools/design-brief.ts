import { z } from 'zod';
import type { YcodeAgentToolDefinition } from '@lololabs/ycode-core';

export const DESIGN_BRIEF_NAME = 'design_brief';

/**
 * Plan-first creative direction tool for blank pages and greenfield sites.
 * Encourages committing to palette, typography, and signature composition before generating layers.
 */
export const DESIGN_BRIEF_TOOL: YcodeAgentToolDefinition = {
  name: DESIGN_BRIEF_NAME,
  description:
    'Record a concise creative direction brief BEFORE building a fresh page/layout from scratch. '
    + 'Commits palette (concrete hex colors), typography pairing, signature motif, and asymmetric section composition.',
  group: 'core',
  inputSchema: {
    personality: z
      .string()
      .describe('One-line personality, e.g. "warm editorial", "quiet luxury", "bold brutalist"'),
    palette: z
      .string()
      .describe('Concrete hex palette: background, ink/text, primary accent, and surface color'),
    typography: z
      .string()
      .describe('Display + body font pairing and hero scale, e.g. "Cormorant Garamond 64px / Inter 16px"'),
    signature_move: z
      .string()
      .describe('ONE recurring distinctive device used across sections (e.g. hairline rules, asymmetric split, arch frames)'),
    composition: z
      .string()
      .describe('How at least two sections break standard centered boxes (e.g. 60/40 hero split, offset feature band)'),
    sections: z.array(z.string()).optional().describe('Planned page sections in order'),
  },
  execute: async (args) => ({
    content: [
      {
        type: 'text',
        text: `Design brief recorded: ${String(args.personality ?? 'custom')} — proceed to build sections faithfully to this direction.`,
      },
    ],
  }),
};
