import type { BenchmarkRun } from "../types";

function average(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function parseMetricNumber(value: unknown): number | null {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstMetricNumber(
  metrics: Record<string, unknown>,
  keys: readonly string[],
): number | null {
  for (const key of keys) {
    const value = parseMetricNumber(metrics[key]);
    if (value !== null) {
      return value;
    }
  }

  return null;
}

// Every slot in a repetition is accounted for: the requested size must equal
// the reported batch size, and a reported completion total must cover exactly
// that many slots. Legacy batch-1 rows that predate these fields carry none.
function validAccounting(metrics: Record<string, unknown>, size: number): boolean {
  if (metrics.requested_batch_size !== undefined && parseMetricNumber(metrics.requested_batch_size) !== size) return false;
  if (metrics.error_count !== undefined && parseMetricNumber(metrics.error_count) !== 0) return false;
  const legacy = size === 1 && metrics.completed_requests === undefined;
  if (metrics.repetitions === undefined) return legacy;
  const repetitions = parseMetricNumber(metrics.repetitions);
  if (repetitions === null || !Number.isSafeInteger(repetitions) || repetitions < 1) return false;
  if (legacy) return true;
  const completed = parseMetricNumber(metrics.completed_requests);
  return Number.isSafeInteger(completed) && completed === size * repetitions;
}

export type CellSelection = {
  device?: string | null;
  batchSize?: number | null;
  promptLength?: number | null;
  maxPromptLength?: number | null;
};

export function summarizeBenchmarkRun(
  run: BenchmarkRun,
  options?: CellSelection,
): {
  score: number | null;
  throughput: number | null;
  ttftMs: number | null;
} {
  const scoreValues: number[] = [];
  const throughputValues: number[] = [];
  const ttftValues: number[] = [];

  for (const aggregate of run.aggregates) {
    if (options?.batchSize !== undefined && options.batchSize !== null) {
      const bs = firstMetricNumber(aggregate.metrics, ["batch_size"]);
      if (bs !== options.batchSize) continue;
    }

    const pl = firstMetricNumber(aggregate.metrics, ["prompt_length"]);
    if (options?.promptLength !== undefined && options.promptLength !== null) {
      if (pl !== options.promptLength) continue;
    } else if (options?.maxPromptLength !== undefined && options.maxPromptLength !== null) {
      if (pl === null || pl <= 0 || pl > options.maxPromptLength) continue;
    }

    const score = firstMetricNumber(aggregate.metrics, ["score"]);
    if (score !== null) scoreValues.push(score);

    const m = aggregate.metrics;
    const size = parseMetricNumber(m.batch_size);
    if (size === null || !Number.isSafeInteger(size) || size < 1) continue;
    if (!validAccounting(m, size)) continue;
    const peak = m.observed_concurrency ?? m.concurrency;
    const concurrency = peak == null && size === 1 ? 1 : parseMetricNumber(peak);
    if (concurrency === null || !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > size) continue;
    const throughput = size > 1
      ? options?.batchSize ? parseMetricNumber(m.batch_end_to_end_tok_per_sec) : null
      : "batch_decode_tok_per_sec" in m ? parseMetricNumber(m.batch_decode_tok_per_sec)
      : firstMetricNumber(m, ["tok_per_sec_avg", "tokens_per_second", "tok_per_sec"]);
    const ttftMs = firstMetricNumber(aggregate.metrics, ["ttft_avg_ms", "ttft_ms"]);
    const ttftSeconds = firstMetricNumber(aggregate.metrics, ["ttft_avg_s", "ttft_s"]);

    if (throughput !== null && throughput > 0) {
      throughputValues.push(throughput);
    }

    if (ttftMs !== null) {
      ttftValues.push(ttftMs);
    } else if (ttftSeconds !== null) {
      ttftValues.push(ttftSeconds * 1000);
    }
  }

  return {
    score: average(scoreValues),
    throughput: average(throughputValues),
    ttftMs: average(ttftValues),
  };
}
