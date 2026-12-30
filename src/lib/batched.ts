import type { CellSelection } from "./analytics";
import type { BenchmarkRun } from '../types';
import { deviceLabel } from './benchmark-summary';
import { known, extractRawModelId, type ModelTarget } from './models';

export const batchHeaders = ['Device', 'Model', 'Prompt', 'Requested batch', 'Observed peak', 'Completed per engine', 'Errors per engine', 'Orchard tok/s', 'MLX tok/s', 'Run IDs'];

function positiveCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// A dispatch attempt executes both targets serially on one runner. Device
// descriptions alone cannot prove that two runs used the same physical Mac.
export function pairedRows(runs: BenchmarkRun[], models: ModelTarget[], selection: CellSelection = {}): string[][] {
  type Measurement = { rate: number; id: number };
  type Pair = { signature: string; labels: string[]; orchard_native?: Measurement; mlx_native?: Measurement };
  type Runner = { host: string; device: string; label: string };
  const runners = new Map<string, Runner | null>();
  const allowed = new Set(models.map(model => model.id));
  const pairs = new Map<string, (Pair & { attempt: string; prompt: number; batch: number }) | null>();
  for (const run of runs) {
    if (run.evalName !== 'grid_sweep' || !known(run.metadata.comparison_id)) continue;
    const attempt = run.metadata.comparison_id.trim();
    const runner = runners.get(attempt);
    if (runner === null) continue;
    const label = deviceLabel(run);
    if (!known(run.device) || !known(label) || !known(run.hostname)) {
      runners.set(attempt, null);
      continue;
    }
    const host = run.hostname.trim();
    const device = run.device.trim();
    if (runner && (runner.host !== host || runner.device !== device || runner.label !== label)) {
      runners.set(attempt, null);
      continue;
    }
    if (!runner) runners.set(attempt, { host, device, label });
    const model = extractRawModelId(run);
    if (!known(model)) continue;
    for (const { targetName, metrics: m } of run.aggregates) {
      if (targetName !== 'orchard_native' && targetName !== 'mlx_native') continue;
      const { requested_batch_size: requested, observed_concurrency: peak, completed_requests: completed } = m;
      if (!positiveCount(requested) || !positiveCount(m.prompt_length)) continue;
      // An attempt has one measurement per engine and cell. Never pick a winner among retries.
      const key = JSON.stringify([attempt, model, m.prompt_length, requested]);
      const pair = pairs.get(key);
      if (pair === null) continue;
      pairs.set(key, null);
      if (pair?.[targetName] || !known(run.metadata.release) || run.status !== 'success') continue;
      const rate = m.batch_end_to_end_tok_per_sec;
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) continue;
      if (requested !== m.batch_size || !positiveCount(peak) || peak > requested) continue;
      if (!positiveCount(completed) || !positiveCount(m.repetitions) || completed !== requested * m.repetitions || m.error_count !== 0) continue;
      if (!positiveCount(m.generated_tokens) || typeof m.suppress_eos !== 'boolean') continue;
      if (typeof m.temperature !== 'number' || !Number.isFinite(m.temperature) || m.temperature < 0) continue;
      if (typeof m.top_p !== 'number' || !Number.isFinite(m.top_p) || m.top_p < 0 || m.top_p > 1) continue;
      if (m.batch_mode !== (requested === 1 ? 'single_stream' : 'native_batch')) continue;
      if (typeof m.workload_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.workload_sha256)) continue;
      const labels = [label, model, m.prompt_length, requested, peak, completed, m.error_count].map(String);
      const signature = JSON.stringify([run.metadata.release, device, ...labels, m.workload_sha256,
        m.generated_tokens, m.repetitions, m.temperature, m.top_p, m.suppress_eos]);
      if (pair && pair.signature !== signature) continue;
      pairs.set(key, { ...pair, attempt, prompt: m.prompt_length, batch: requested, signature, labels, [targetName]: { rate, id: run.id } });
    }
  }
  const rows: string[][] = [];
  for (const pair of pairs.values()) {
    if (!pair?.orchard_native || !pair.mlx_native) continue;
    const { attempt, prompt, batch, labels, orchard_native: a, mlx_native: b } = pair;
    const runner = runners.get(attempt);
    if (!runner || !allowed.has(labels[1])) continue;
    if (selection.device != null && selection.device !== runner.device) continue;
    if (selection.deviceLabel != null && selection.deviceLabel !== runner.label) continue;
    if (selection.batchSize != null && batch !== selection.batchSize) continue;
    if (selection.promptLength != null && prompt !== selection.promptLength) continue;
    if (selection.maxPromptLength != null && prompt > selection.maxPromptLength) continue;
    rows.push([...labels, a.rate.toFixed(2), b.rate.toFixed(2), `${a.id} / ${b.id}`]);
  }
  return rows;
}
