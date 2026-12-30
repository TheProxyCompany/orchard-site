import type { BenchmarkRun } from '../types';
import { extractModelId, type ModelTarget } from './models';

export const batchHeaders = ['Device', 'Model', 'Prompt', 'Batch', 'Concurrency', 'Orchard tok/s', 'MLX tok/s', 'Run IDs'];

// A dispatch attempt executes both targets serially on one runner. Device
// descriptions alone cannot prove that two runs used the same physical Mac.
export function pairedRows(runs: BenchmarkRun[], models: ModelTarget[]): string[][] {
  type Measurement = { rate: number; id: number };
  type Pair = { labels: string[]; orchard_native?: Measurement; mlx_native?: Measurement };
  const pairs = new Map<string, Pair>();
  for (const run of runs) {
    const attempt = run.metadata.comparison_id;
    if (typeof attempt !== 'string' || !attempt || run.evalName !== 'grid_sweep' || run.status !== 'success') continue;
    const model = extractModelId(run, models);
    if (!model || !run.device || run.device === 'unknown') continue;
    for (const { targetName, metrics: m } of run.aggregates) {
      if (targetName !== 'orchard_native' && targetName !== 'mlx_native') continue;
      const rate = m.batch_end_to_end_tok_per_sec;
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) continue;
      if (![m.batch_size, m.prompt_length, m.generated_tokens, m.repetitions].every(n => typeof n === 'number' && Number.isInteger(n) && n > 0)) continue;
      if (m.concurrency !== 1 || m.batch_mode !== (m.batch_size === 1 ? 'single_stream' : 'native_batch')) continue;
      const labels = [run.device, model, m.prompt_length, m.batch_size, m.concurrency].map(String);
      const key = JSON.stringify([attempt, run.metadata.release, ...labels, m.generated_tokens, m.repetitions, m.temperature, m.top_p, m.suppress_eos]);
      const pair: Pair = pairs.get(key) ?? { labels };
      pair[targetName] = { rate, id: run.id };
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()].flatMap(({ labels, orchard_native: a, mlx_native: b }) =>
    a && b ? [[...labels, a.rate.toFixed(2), b.rate.toFixed(2), `${a.id} / ${b.id}`]] : []);
}
