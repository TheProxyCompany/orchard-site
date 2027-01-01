import type { BenchmarkRun } from "../types";

function average(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function parseMetricNumber(value: unknown): number | null {
  const parsed = Number(value ?? NaN);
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

export function summarizeBenchmarkRun(
  run: BenchmarkRun,
  options?: {
    batchSize?: number | null;
    promptLength?: number | null;
    maxPromptLength?: number | null;
  },
): {
  score: number | null;
  numSamples: number | null;
  correctCount: number | null;
  throughput: number | null;
  ttftMs: number | null;
} {
  const scoreValues: number[] = [];
  const sampleValues: number[] = [];
  const correctValues: number[] = [];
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
    const throughput = firstMetricNumber(aggregate.metrics, [
      "tok_per_sec_avg",
      "tokens_per_second",
      "tok_per_sec",
    ]);
    const ttftMs = firstMetricNumber(aggregate.metrics, ["ttft_avg_ms", "ttft_ms"]);
    const ttftSeconds = firstMetricNumber(aggregate.metrics, ["ttft_avg_s", "ttft_s"]);

    if (score !== null) {
      scoreValues.push(score);
      const ns = firstMetricNumber(aggregate.metrics, ["num_samples", "total_tasks", "applicable_tasks"]);
      if (ns !== null && ns > 0) {
        sampleValues.push(ns);
        const cc = firstMetricNumber(aggregate.metrics, ["correct", "passed_cases"]);
        correctValues.push(cc !== null ? cc : Math.round((score / 100) * ns));
      }
    }

    if (throughput !== null) {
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
    numSamples: sampleValues.length > 0 ? Math.round(sampleValues.reduce((a, b) => a + b, 0) / sampleValues.length) : null,
    correctCount: correctValues.length > 0 ? Math.round(correctValues.reduce((a, b) => a + b, 0) / correctValues.length) : null,
    throughput: average(throughputValues),
    ttftMs: average(ttftValues),
  };
}
