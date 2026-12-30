import type { BenchmarkRun } from '../types';
import { extractModelId, type ModelTarget } from './models';

export const batchHeaders = ['Device', 'Model', 'Prompt', 'Requested batch', 'Observed peak', 'Completed per engine', 'Errors per engine', 'Orchard tok/s', 'MLX tok/s', 'Run IDs'];

function positiveCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function known(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.trim().toLowerCase() !== 'unknown';
}

// A dispatch attempt executes both targets serially on one runner. Device
// descriptions alone cannot prove that two runs used the same physical Mac.
export function pairedRows(runs: BenchmarkRun[], models: ModelTarget[]): string[][] {
  type Measurement = { rate: number; id: number };
  type Pair = { labels: string[]; orchard_native?: Measurement; mlx_native?: Measurement };
  const pairs = new Map<string, Pair>();
  for (const run of runs) {
    const attempt = run.metadata.comparison_id;
    if (!known(attempt) || !known(run.metadata.release) || run.evalName !== 'grid_sweep' || run.status !== 'success') continue;
    const model = extractModelId(run, models);
    if (!model || !known(run.device)) continue;
    for (const { targetName, metrics: m } of run.aggregates) {
      if (targetName !== 'orchard_native' && targetName !== 'mlx_native') continue;
      const rate = m.batch_end_to_end_tok_per_sec;
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) continue;
      const { requested_batch_size: requested, observed_concurrency: peak, completed_requests: completed } = m;
      if (!positiveCount(requested) || requested !== m.batch_size || !positiveCount(peak) || peak > requested) continue;
      if (!positiveCount(completed) || !positiveCount(m.repetitions) || completed !== requested * m.repetitions || m.error_count !== 0) continue;
      if (!positiveCount(m.prompt_length) || !positiveCount(m.generated_tokens)) continue;
      if (m.batch_mode !== (requested === 1 ? 'single_stream' : 'native_batch')) continue;
      if (typeof m.workload_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.workload_sha256)) continue;
      const labels = [run.device, model, m.prompt_length, requested, peak, completed, m.error_count].map(String);
      const key = JSON.stringify([attempt, run.metadata.release, run.hostname, ...labels, m.workload_sha256,
        m.generated_tokens, m.repetitions, m.temperature, m.top_p, m.suppress_eos]);
      const pair: Pair = pairs.get(key) ?? { labels };
      pair[targetName] = { rate, id: run.id };
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()].flatMap(({ labels, orchard_native: a, mlx_native: b }) =>
    a && b ? [[...labels, a.rate.toFixed(2), b.rate.toFixed(2), `${a.id} / ${b.id}`]] : []);
}
