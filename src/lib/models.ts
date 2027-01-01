import type { BenchmarkAggregate, BenchmarkRun } from "../types";
export type ModelTarget = {
  id: string;
  family: string;
  version: string;
  size: string;
  variant?: string;
  name: string;
  shortName: string;
  color: string;
};

export const KNOWN_MODELS: Record<string, Omit<ModelTarget, "id">> = {
  "google/gemma-3-27b-it": {
    family: "Gemma",
    version: "3",
    size: "27B",
    name: "Gemma 3 27B",
    shortName: "Gemma 3 27B",
    color: "#d4a853",
  },
  "google/gemma-4-E2B-it": {
    family: "Gemma",
    version: "4",
    size: "E2B",
    name: "Gemma 4 E2B",
    shortName: "Gemma 4 E2B",
    color: "#fb923c",
  },
  "google/gemma-4-E4B-it": {
    family: "Gemma",
    version: "4",
    size: "E4B",
    name: "Gemma 4 E4B",
    shortName: "Gemma 4 E4B",
    color: "#f97316",
  },
  "google/gemma-4-26B-A4B-it": {
    family: "Gemma",
    version: "4",
    size: "26B",
    variant: "A4B",
    name: "Gemma 4 26B A4B",
    shortName: "Gemma 4 26B",
    color: "#ec4899",
  },
  "google/gemma-4-31B-it": {
    family: "Gemma",
    version: "4",
    size: "31B",
    name: "Gemma 4 31B",
    shortName: "Gemma 4 31B",
    color: "#14b8a6",
  },
  "meta-llama/Llama-3.1-8B-Instruct": {
    family: "Llama",
    version: "3.1",
    size: "8B",
    name: "Llama 3.1 8B",
    shortName: "Llama 3.1 8B",
    color: "#818cf8",
  },
  "Qwen/Qwen3.5-4B": {
    family: "Qwen",
    version: "3.5",
    size: "4B",
    name: "Qwen 3.5 4B",
    shortName: "Qwen 3.5 4B",
    color: "#c084fc",
  },
  "Qwen/Qwen3.5-27B": {
    family: "Qwen",
    version: "3.5",
    size: "27B",
    name: "Qwen 3.5 27B",
    shortName: "Qwen 3.5 27B",
    color: "#8b5cf6",
  },
  "Qwen/Qwen3.6-35B-A3B": {
    family: "Qwen",
    version: "3.6",
    size: "35B",
    variant: "A3B",
    name: "Qwen 3.6 35B A3B",
    shortName: "Qwen 3.6",
    color: "#a855f7",
  },
  "Qwen/Qwen3.6-35B-A3B-Instruct": {
    family: "Qwen",
    version: "3.6",
    size: "35B",
    variant: "A3B Instruct",
    name: "Qwen 3.6 35B A3B Instruct",
    shortName: "Qwen 3.6",
    color: "#a855f7",
  },
  "Qwen/Qwen3.6-4B": {
    family: "Qwen",
    version: "3.6",
    size: "4B",
    name: "Qwen 3.6 4B",
    shortName: "Qwen 3.6 4B",
    color: "#7c3aed",
  },
  "LiquidAI/LFM2.5-8B-A1B": {
    family: "LFM",
    version: "2.5",
    size: "8B",
    variant: "A1B",
    name: "LFM 2.5 8B A1B",
    shortName: "LFM 2.5 8B",
    color: "#38bdf8",
  },
  "allenai/Olmo-Hybrid-Instruct-DPO-7B": {
    family: "Olmo",
    version: "Hybrid",
    size: "7B",
    variant: "Instruct DPO",
    name: "Olmo Hybrid 7B",
    shortName: "Olmo 7B",
    color: "#34d399",
  },
  "mlx-community/Trinity-Mini-4bit": {
    family: "Trinity",
    version: "Mini",
    size: "4bit",
    name: "Trinity Mini 4bit",
    shortName: "Trinity Mini",
    color: "#f472b6",
  },
  "mlx-community/granite-4.1-30b-4bit": {
    family: "Granite",
    version: "4.1",
    size: "30B",
    variant: "4bit",
    name: "Granite 4.1 30B 4bit",
    shortName: "Granite 4.1",
    color: "#facc15",
  },
  "nvidia/NVIDIA-Nemotron-3-Nano-4B-BF16": {
    family: "Nemotron",
    version: "3",
    size: "4B",
    variant: "Nano BF16",
    name: "Nemotron 3 Nano 4B",
    shortName: "Nemotron 3 4B",
    color: "#22c55e",
  },
  "openai/gpt-oss-20b": {
    family: "GPT-OSS",
    version: "1",
    size: "20B",
    name: "GPT-OSS 20B",
    shortName: "GPT-OSS 20B",
    color: "#60a5fa",
  },
  "moondream/moondream3-preview": {
    family: "Moondream",
    version: "3",
    size: "preview",
    name: "Moondream 3",
    shortName: "Moondream 3",
    color: "#4ade80",
  },
};

const AUTO_COLORS = ["#f97316", "#ec4899", "#14b8a6", "#6366f1", "#f43f5e", "#a855f7", "#06b6d4"];
const KNOWN_MODEL_ORDER = Object.keys(KNOWN_MODELS);
const PREFERRED_FAMILY_ORDER = [
  "Gemma",
  "Llama",
  "Qwen",
  "LFM",
  "Olmo",
  "Trinity",
  "Granite",
  "Nemotron",
  "GPT-OSS",
  "Moondream",
];

const RUN_NAME_PREFIX_RE = /^\d{8}_\d{6}_/;
const RUN_NAME_SUFFIX_RE = /_on_([A-Za-z0-9_]+)$/;

export function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
    .join(" ");
}

export function known(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && !/^unknown(?: device)?$/i.test(value.trim());
}

function metadataModelId(run: BenchmarkRun): string | null {
  const model = run.metadata?.model;
  if (known(model)) return model.trim();
  const benchmarkName = run.metadata?.benchmark_name;
  if (typeof benchmarkName === "string") {
    for (const segment of benchmarkName.split(" - ")) {
      const trimmed = segment.trim();
      if (trimmed.includes("/")) return trimmed;
    }
  }

  return null;
}

export function extractRawModelId(run: BenchmarkRun): string | null {
  const explicit = run.aggregates.find(({ targetName }) => targetName.includes("/"));
  if (explicit) return explicit.targetName;
  const metadataId = metadataModelId(run);
  if (metadataId) return metadataId;
  // Only legacy runs lack both fields. PES run names collapse slashes into underscores.
  if (run.metadata?.comparison_id != null || run.metadata?.model != null) return null;
  if (run.runName && run.evalName) {
    const withoutTimestamp = run.runName.replace(RUN_NAME_PREFIX_RE, "");
    const evalPrefix = `${run.evalName}_`;
    if (withoutTimestamp.startsWith(evalPrefix)) {
      const rest = withoutTimestamp.slice(evalPrefix.length);
      if (RUN_NAME_SUFFIX_RE.test(rest)) {
        const body = rest.replace(RUN_NAME_SUFFIX_RE, "").trim();
        if (!known(body)) return null;
        if (body.includes("/")) return body;
        const matches = KNOWN_MODEL_ORDER.filter(id => id.replaceAll("/", "_") === body);
        return matches.length === 1 ? matches[0] : body;
      }
    }
  }

  return null;
}

function deriveUnknownModel(id: string, autoColorIdx: number): ModelTarget {
  const tail = id.split("/").pop() ?? id;
  const family = titleCase(tail.split("-")[0] ?? tail);
  return {
    id,
    family,
    version: "unknown",
    size: "unknown",
    name: tail,
    shortName: family,
    color: AUTO_COLORS[autoColorIdx % AUTO_COLORS.length],
  };
}

export function extractRunModelIds(run: BenchmarkRun): string[] {
  const ids = new Set<string>();

  for (const aggregate of run.aggregates) {
    if (aggregate.targetName.includes("/")) ids.add(aggregate.targetName);
  }
  const metadataId = metadataModelId(run);
  if (metadataId) ids.add(metadataId);
  if (ids.size) return Array.from(ids).sort();
  const inferred = extractRawModelId(run);
  return inferred ? [inferred] : [];
}

export function deriveModelTargets(runs: BenchmarkRun[]): ModelTarget[] {
  const seen = new Set<string>();
  for (const run of runs) {
    for (const id of extractRunModelIds(run)) {
      seen.add(id);
    }
  }

  const targets: ModelTarget[] = [];
  let autoColorIdx = 0;
  for (const id of seen) {
    const known = KNOWN_MODELS[id];
    targets.push(known ? { id, ...known } : deriveUnknownModel(id, autoColorIdx++));
  }

  targets.sort((a, b) => {
    const ai = KNOWN_MODEL_ORDER.indexOf(a.id);
    const bi = KNOWN_MODEL_ORDER.indexOf(b.id);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.id.localeCompare(b.id);
  });
  return targets;
}

export function deriveModelFamilies(targets: ModelTarget[]): string[] {
  return Array.from(new Set(targets.map((model) => model.family))).sort((a, b) => {
    const ai = PREFERRED_FAMILY_ORDER.indexOf(a);
    const bi = PREFERRED_FAMILY_ORDER.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
}

export function modelMatchesFilters(
  model: ModelTarget,
  filters: { family: string | null; version: string | null; size: string | null; variant: string | null },
): boolean {
  if (filters.family && model.family !== filters.family) return false;
  if (filters.version && model.version !== filters.version) return false;
  if (filters.size && model.size !== filters.size) return false;
  if (filters.variant && (model.variant ?? "Base") !== filters.variant) return false;
  return true;
}

export function extractModelId(run: BenchmarkRun, targets: ModelTarget[]): string | null {
  const raw = extractRawModelId(run);
  if (raw && targets.some((target) => target.id === raw)) return raw;

  const benchmarkName = run.metadata?.benchmark_name;
  if (typeof benchmarkName === "string") {
    for (const part of benchmarkName.split(" - ").map((segment) => segment.trim())) {
      if (targets.some((target) => target.id === part)) return part;
    }
  }
  return null;
}

export function splitPerformanceRun(run: BenchmarkRun): BenchmarkRun[] {
  if (run.evalName !== "grid_sweep") return [run];
  const ids = extractRunModelIds(run);
  if (ids.length < 2) return [run];
  const metadataId = metadataModelId(run);
  const groups = new Map<string, BenchmarkAggregate[]>();
  for (const aggregate of run.aggregates) {
    const key = aggregate.targetName.includes("/") ? aggregate.targetName : metadataId;
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(aggregate);
    groups.set(key, group);
  }
  return [...groups].map(([id, aggregates]) => ({
    ...run, aggregates, metadata: { ...run.metadata, benchmark_name: id, model: id },
  }));
}
