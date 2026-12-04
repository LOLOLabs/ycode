import type {
  AgentProvider,
  ProviderStreamEvent,
  ProviderStreamOptions,
} from '../types';

export type MockTurn =
  | ProviderStreamEvent[]
  | ((options: ProviderStreamOptions, turnIndex: number) => ProviderStreamEvent[]);

/**
 * Deterministic mock provider for offline development, demos, and automated tests.
 */
export function createMockProvider(turns: MockTurn[]): AgentProvider {
  let callIndex = 0;

  return {
    id: 'mock',
    async *streamMessage(options: ProviderStreamOptions): AsyncIterable<ProviderStreamEvent> {
      const turn = turns[Math.min(callIndex, turns.length - 1)];
      const events = typeof turn === 'function' ? turn(options, callIndex) : turn;
      callIndex += 1;

      for (const event of events) {
        yield event;
      }
    },
  };
}
