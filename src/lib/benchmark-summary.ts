import type { BenchmarkAggregate, BenchmarkRun, BenchmarksTabData } from "../types";
import { summarizeBenchmarkRun } from "./analytics";
import type { ReleaseMarker } from "./chart";
import { titleCase, deriveModelTargets, deriveModelFamilies, splitPerformanceRun, extractRunModelIds, type ModelTarget } from "./models";
export const OVERVIEW_MAX_PROMPT_LENGTH = 512;
export const overview = { batchSize: 1, maxPromptLength: OVERVIEW_MAX_PROMPT_LENGTH };
export const PRIMARY_QUALITY_TARGET = "orchard_native";

export type PerformanceTarget = {
  id: string;
  name: string;
  color: string;
};

export type TargetSummary = {
  run: BenchmarkRun;
  targetName: string;
  aggregates: BenchmarkAggregate[];
  summary: ReturnType<typeof summarizeBenchmarkRun>;
};

export type DeviceCoverage = {
  device: string;
  runCount: number;
  pointCount: number;
  targetCount: number;
  latestTimestamp: string;
};

export const KNOWN_PERFORMANCE_TARGETS: Record<string, Omit<PerformanceTarget, "id">> = {
  orchard_native: { name: "Orchard", color: "#d4a853" },
  llama_cpp_native: { name: "llama.cpp", color: "#818cf8" },
  mlx_native: { name: "MLX", color: "#4ade80" },
  omlx: { name: "oMLX", color: "#38bdf8" },
  aphrodite: { name: "Aphrodite", color: "#f97316" },
  vllm_metal: { name: "vLLM Metal", color: "#a78bfa" },
  vmlx_native: { name: "vMLX", color: "#f472b6" },
  ollama_native: { name: "Ollama", color: "#22c55e" },
  openrouter: { name: "OpenRouter", color: "#facc15" },
};

const PERFORMANCE_TARGET_ORDER = Object.keys(KNOWN_PERFORMANCE_TARGETS);
const AUTO_TARGET_COLORS = ["#06b6d4", "#fb7185", "#84cc16", "#c084fc", "#2dd4bf", "#f59e0b"];

export const EVAL_ORDER = [
  "mmlu_pro",
  "bfcl",
  "ruler",
  "mt_bench_101",
  "json_schema_bench",
  "docvqa",
  "chartqa",
  "refcoco_m",
];

// Evaluations held off the public quality charts, tables, and snapshots while
// their results are rebuilt. Feed rows and labels stay intact for the rebuild.
export const HIDDEN_QUALITY_EVALS: ReadonlySet<string> = new Set(["mcp_bench"]);

const EVAL_LABELS: Record<string, string> = {
  mmlu_pro: "MMLU-Pro",
  bfcl: "BFCL",
  ruler: "RULER",
  mt_bench_101: "MT-Bench-101",
  mcp_bench: "MCP-Bench",
  json_schema_bench: "JSONSchemaBench",
  docvqa: "DocVQA",
  chartqa: "ChartQA",
  refcoco_m: "RefCOCO-m",
  grid_sweep: "Grid Sweep",
};

export function hasPlottableOverviewThroughput(run: BenchmarkRun): boolean {
  return run.evalName === "grid_sweep" && summarizeBenchmarkRun(run, overview).throughput !== null;
}

const DEFAULT_MODEL_BY_FAMILY: Record<string, string> = {
  Gemma: "google/gemma-4-E2B-it",
  Llama: "meta-llama/Llama-3.1-8B-Instruct",
  Qwen: "Qwen/Qwen3.5-4B",
  LFM: "LiquidAI/LFM2.5-8B-A1B",
  Olmo: "allenai/Olmo-Hybrid-Instruct-DPO-7B",
  Trinity: "mlx-community/Trinity-Mini-4bit",
  Granite: "mlx-community/granite-4.1-30b-4bit",
  Nemotron: "nvidia/NVIDIA-Nemotron-3-Nano-4B-BF16",
  "GPT-OSS": "openai/gpt-oss-20b",
  Moondream: "moondream/moondream3-preview",
};

export function representativeModels(
  targets: ModelTarget[],
  runs: BenchmarkRun[],
  options?: { mode?: "performance" | "quality" },
): ModelTarget[] {
  const mode = options?.mode ?? "performance";
  const latestByModel = new Map<string, string>();
  for (const run of runs) {
    if (HIDDEN_QUALITY_EVALS.has(run.evalName)) continue;
    if ((mode === "performance") !== (run.evalName === "grid_sweep")) continue;
    for (const sample of splitPerformanceRun(run)) {
      if (mode === "performance" && !hasPlottableOverviewThroughput(sample)) continue;
      for (const id of extractRunModelIds(sample)) {
        const prev = latestByModel.get(id);
        if (!prev || sample.timestamp > prev) latestByModel.set(id, sample.timestamp);
      }
    }
  }

  const byFamily = new Map<string, ModelTarget[]>();
  for (const target of targets) {
    if (!latestByModel.has(target.id)) continue;
    const familyTargets = byFamily.get(target.family) ?? [];
    familyTargets.push(target);
    byFamily.set(target.family, familyTargets);
  }

  const representatives: ModelTarget[] = [];
  for (const [family, familyTargets] of byFamily.entries()) {
    const preferredId = DEFAULT_MODEL_BY_FAMILY[family];
    const preferred = familyTargets.find((target) => target.id === preferredId);
    if (preferred) {
      representatives.push(preferred);
      continue;
    }
    const mostRecent = [...familyTargets].sort((a, b) =>
      (latestByModel.get(b.id) ?? "").localeCompare(latestByModel.get(a.id) ?? ""),
    )[0];
    representatives.push(mostRecent);
  }
  return representatives;
}

function runHardwareMetadata(run: BenchmarkRun): Record<string, unknown> {
  const extra = run.metadata.extra_metadata;
  if (extra && typeof extra === "object" && !Array.isArray(extra)) {
    const hardware = (extra as Record<string, unknown>).hardware;
    if (hardware && typeof hardware === "object" && !Array.isArray(hardware)) {
      return hardware as Record<string, unknown>;
    }
  }
  const firstMetric = run.systemMetrics.find((metric) => Object.keys(metric).length > 0);
  if (firstMetric && "metrics" in firstMetric && typeof firstMetric.metrics === "object" && !Array.isArray(firstMetric.metrics)) {
    return firstMetric.metrics as Record<string, unknown>;
  }
  return firstMetric ?? {};
}

function normalizeDeviceLabel(label: string): string {
  const withoutMemory = label
    .replace(/\((Apple [^,()]+),\s*\d+GB\)/, "$1")
    .replace(/,\s*\d+GB\)/, ")")
    .replace(/\s*\(([^)]+)\)/, " $1")
    .replace(/\bApple\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return withoutMemory || "Unknown device";
}

export function deviceLabel(run: BenchmarkRun): string {
  const extra = run.metadata.extra_metadata;
  if (extra && typeof extra === "object" && !Array.isArray(extra)) {
    const label = (extra as Record<string, unknown>).device_label;
    if (typeof label === "string" && label.trim()) return normalizeDeviceLabel(label.trim());
  }

  const hardware = runHardwareMetadata(run);
  const model = typeof hardware.model_name === "string"
    ? hardware.model_name
    : typeof hardware.hardware_model === "string"
      ? hardware.hardware_model
      : null;
  const chip = typeof hardware.chip === "string"
    ? hardware.chip
    : typeof hardware.hardware_chip === "string"
      ? hardware.hardware_chip
      : null;
  if (model && chip) return normalizeDeviceLabel(`${model} ${chip}`);
  return normalizeDeviceLabel(run.device || "Unknown device");
}

export function formatEvalName(evalName: string): string {
  if (EVAL_LABELS[evalName]) return EVAL_LABELS[evalName];
  return evalName
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => (part.length <= 3 ? part.toUpperCase() : `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`))
    .join(" ");
}

function runTargets(run: BenchmarkRun): string[] {
  if (run.targets && run.targets.length > 0) return run.targets;
  const metricTargets = run.systemMetrics
    .map((metric) => metric.target_name)
    .filter((target): target is string => typeof target === "string" && target.length > 0);
  if (metricTargets.length > 0) return metricTargets;
  const match = run.runName.match(/_on_([A-Za-z0-9_]+)$/);
  return match ? [match[1]] : [];
}

export function isPrimaryQualityRun(run: BenchmarkRun): boolean {
  return runTargets(run).includes(PRIMARY_QUALITY_TARGET);
}

function formatTargetName(targetName: string): string {
  return titleCase(targetName.replace(/_native$/, "").replace(/_/g, " "));
}

export function derivePerformanceTargets(targetSummaries: TargetSummary[]): PerformanceTarget[] {
  const targetIds = new Set<string>();
  for (const item of targetSummaries) {
    if (item.run.evalName !== "grid_sweep") continue;
    if (item.summary.throughput === null && item.summary.ttftMs === null) continue;
    targetIds.add(item.targetName);
  }

  return Array.from(targetIds)
    .sort((a, b) => {
      const ai = PERFORMANCE_TARGET_ORDER.indexOf(a);
      const bi = PERFORMANCE_TARGET_ORDER.indexOf(b);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.localeCompare(b);
    })
    .map((id, index) => {
      const known = KNOWN_PERFORMANCE_TARGETS[id];
      return {
        id,
        name: known?.name ?? formatTargetName(id),
        color: known?.color ?? AUTO_TARGET_COLORS[index % AUTO_TARGET_COLORS.length],
      };
    });
}

function timestampMs(timestamp: string): number {
  const parsed = Date.parse(timestamp);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function derivePerformanceDeviceCoverage(
  targetSummaries: TargetSummary[],
  eligibleRuns: Set<BenchmarkRun>,
  performanceTargetIds: Set<string>,
): DeviceCoverage[] {
  const coverage = new Map<string, {
    runIds: Set<number>;
    pointCount: number;
    targetIds: Set<string>;
    latestTimestamp: string;
  }>();

  for (const item of targetSummaries) {
    if (!eligibleRuns.has(item.run)) continue;
    if (item.run.evalName !== "grid_sweep") continue;
    if (!performanceTargetIds.has(item.targetName)) continue;
    if (item.summary.throughput === null && item.summary.ttftMs === null) continue;

    const device = deviceLabel(item.run);
    const current = coverage.get(device) ?? {
      runIds: new Set<number>(),
      pointCount: 0,
      targetIds: new Set<string>(),
      latestTimestamp: item.run.timestamp,
    };
    current.runIds.add(item.run.id);
    current.pointCount += 1;
    current.targetIds.add(item.targetName);
    if (timestampMs(item.run.timestamp) > timestampMs(current.latestTimestamp)) {
      current.latestTimestamp = item.run.timestamp;
    }
    coverage.set(device, current);
  }

  return Array.from(coverage.entries())
    .map(([device, value]) => ({
      device,
      runCount: value.runIds.size,
      pointCount: value.pointCount,
      targetCount: value.targetIds.size,
      latestTimestamp: value.latestTimestamp,
    }))
    .sort((a, b) =>
      b.targetCount - a.targetCount ||
      b.runCount - a.runCount ||
      b.pointCount - a.pointCount ||
      timestampMs(b.latestTimestamp) - timestampMs(a.latestTimestamp) ||
      a.device.localeCompare(b.device),
    );
}

function releaseLabel(version: string, channel: string): string {
  return channel === "stable" ? version : `${version} ${channel}`;
}

function isStablePieRelease(release: NonNullable<BenchmarksTabData["releases"]>[number]): boolean {
  const channel = (release.channel || "stable").toLowerCase();
  return channel === "stable" && release.artifactName.startsWith("pie-v");
}

export function releaseMarkersForData(data: BenchmarksTabData): ReleaseMarker[] {
  return (data.releases ?? [])
    .filter(isStablePieRelease)
    .map((release) => ({
      timestamp: release.createdAt,
      label: releaseLabel(release.version, release.channel),
      channel: release.channel,
    }));
}

export function buildTargetSummaries(runs: BenchmarkRun[]): TargetSummary[] {
  const summaries: TargetSummary[] = [];
  for (const run of runs) {
    const aggregatesByTarget = new Map<string, BenchmarkAggregate[]>();
    for (const aggregate of run.aggregates) {
      const existing = aggregatesByTarget.get(aggregate.targetName) ?? [];
      existing.push(aggregate);
      aggregatesByTarget.set(aggregate.targetName, existing);
    }
    for (const [targetName, aggregates] of aggregatesByTarget.entries()) {
      summaries.push({
        run,
        targetName,
        aggregates,
        summary: summarizeBenchmarkRun({ ...run, aggregates }),
      });
    }
  }
  return summaries;
}

export type QualityPoint = {
  runId: number;
  score: number;
  numSamples: number | null;
  correctCount: number | null;
  timestamp: string;
};

export function formatQualityScore(
  evalName: string,
  point: { score: number; numSamples: number | null; correctCount: number | null },
): string {
  const pct = `${Math.round(point.score)}%`;
  if (point.numSamples !== null && point.correctCount !== null) {
    const noun = evalName === "json_schema_bench" ? "valid" : "correct";
    return `${point.correctCount} of ${point.numSamples} ${noun} (${pct})`;
  }
  return pct;
}

export function buildQualityDataIndex(
  targetSummaries: TargetSummary[],
  targets: ModelTarget[],
): Map<string, Map<string, QualityPoint[]>> {
  const modelIds = new Set(targets.map((target) => target.id));
  const qualityData = new Map<string, Map<string, QualityPoint[]>>();
  for (const item of targetSummaries) {
    if (item.summary.score === null || !isPrimaryQualityRun(item.run) || !modelIds.has(item.targetName)) continue;
    if (HIDDEN_QUALITY_EVALS.has(item.run.evalName)) continue;
    let evalMap = qualityData.get(item.run.evalName);
    if (!evalMap) {
      evalMap = new Map();
      qualityData.set(item.run.evalName, evalMap);
    }
    let points = evalMap.get(item.targetName);
    if (!points) {
      points = [];
      evalMap.set(item.targetName, points);
    }
    points.push({
      runId: item.run.id,
      score: item.summary.score,
      numSamples: item.summary.numSamples,
      correctCount: item.summary.correctCount,
      timestamp: item.run.timestamp,
    });
  }
  return qualityData;
}

export function sortQualityEvals(evalNames: Iterable<string>): string[] {
  return Array.from(evalNames).filter((evalName) => !HIDDEN_QUALITY_EVALS.has(evalName)).sort((a, b) => {
    const idxA = EVAL_ORDER.indexOf(a);
    const idxB = EVAL_ORDER.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return formatEvalName(a).localeCompare(formatEvalName(b));
  });
}

export function buildBenchmarkSnapshotSummary(data: BenchmarksTabData) {
  // Drop hidden evals before deriving models, families, and representatives so a
  // hidden row cannot pick a family representative or leak a hidden-only model.
  const runs = new Map([...data.overviewRuns ?? [], ...data.runs]
    .filter((run) => !HIDDEN_QUALITY_EVALS.has(run.evalName))
    .map(run => [run.id, run]));
  const chronologicalRuns = [...runs.values()].flatMap(splitPerformanceRun)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const models = deriveModelTargets(chronologicalRuns);
  const targetSummaries = buildTargetSummaries(chronologicalRuns);
  const qualityData = buildQualityDataIndex(targetSummaries, models);
  return {
    chronologicalRuns, models, targetSummaries, qualityData,
    modelFamilies: deriveModelFamilies(models),
    qualityEvals: sortQualityEvals(qualityData.keys()),
    performanceTargets: derivePerformanceTargets(targetSummaries),
    releaseMarkers: releaseMarkersForData(data),
  };
}

export function normalizePercentScore(score: number): number {
  return score > 0 && score <= 1 ? score * 100 : score;
}
