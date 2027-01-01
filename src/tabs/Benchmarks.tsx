import { batchHeaders, pairedRows } from "../lib/batched";
import { useState, useEffect, useMemo } from "preact/hooks";
import type { ChartData, ChartOptions } from "chart.js";
import ChartCard from "../components/ChartCard";
import { summarizeBenchmarkRun } from "../lib/analytics";
import { createBaseChartOptions, releaseMarkersPlugin, type ReleaseMarker } from "../lib/chart";
import { clamp, formatMonthDayTime, formatPercent, cx } from "../lib/format";
import type { BenchmarkRun, BenchmarksTabData } from "../types";
import { extractModelId, modelMatchesFilters } from "../lib/models";
import { type PerformanceTarget, buildBenchmarkSnapshotSummary, derivePerformanceDeviceCoverage, derivePerformanceTargets, deviceLabel,
  formatEvalName, isPrimaryQualityRun, representativeModels, OVERVIEW_MAX_PROMPT_LENGTH } from "../lib/benchmark-summary";

const RELEASE_CHART_PLUGINS = [releaseMarkersPlugin];
function getScoreSurfaceStyle(score: number) {
  const hue = clamp(score, 0, 100) * 1.2;
  return {
    backgroundColor: `hsla(${hue}, 78%, 46%, 0.16)`,
    borderColor: `hsla(${hue}, 82%, 60%, 0.42)`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.04), 0 16px 40px hsla(${hue}, 60%, 14%, 0.18)`,
  };
}

function getScoreValueStyle(score: number) {
  const hue = clamp(score, 0, 100) * 1.2;
  return { color: `hsla(${hue}, 90%, 80%, 1)` };
}

function withReleaseMarkers(
  options: ChartOptions<"line">,
  timestamps: string[],
  markers: ReleaseMarker[],
  showLabels = false,
): ChartOptions<"line"> {
  if (markers.length === 0 || timestamps.length === 0) return options;
  return {
    ...options,
    plugins: {
      ...options.plugins,
      releaseMarkers: {
        markers,
        timestamps,
        showLabels,
      },
    },
  };
}

function withoutChartLegend(options: ChartOptions<"line">): ChartOptions<"line"> {
  return {
    ...options,
    plugins: {
      ...options.plugins,
      legend: {
        ...options.plugins?.legend,
        display: false,
      },
    },
  };
}

export default function Benchmarks({ data }: { data: BenchmarksTabData }) {
  const { chronologicalRuns, models: MODEL_TARGETS, modelFamilies, releaseMarkers, targetSummaries,
    performanceTargets: overviewTargets, qualityData, qualityEvals } = useMemo(() => buildBenchmarkSnapshotSummary(data), [data]);
  const releaseChartPlugins = releaseMarkers.length > 0 ? RELEASE_CHART_PLUGINS : undefined;
  const performanceTargetIds = new Set(overviewTargets.map(target => target.id));
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [selectedPerformanceDevice, setSelectedPerformanceDevice] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] = useState<"performance" | "quality">("performance");
  const [selectedQualityEval, setSelectedQualityEval] = useState<string | null>(null);
  const [selectedBatchSize, setSelectedBatchSize] = useState<number>(1);
  const [selectedPromptLength, setSelectedPromptLength] = useState<number | null>(null);

  const selectedFamilyFilters = {
    family: selectedFamily,
    version: selectedVersion,
    size: selectedSize,
    variant: selectedVariant,
  };
  const hasSpecificModelSelection = selectedFamily !== null && selectedVersion !== null && selectedSize !== null;
  const matchingModels = selectedFamily === null ? MODEL_TARGETS
    : MODEL_TARGETS.filter((model) => modelMatchesFilters(model, selectedFamilyFilters));
  const matchingGrid = chronologicalRuns.filter(run =>
    run.evalName === "grid_sweep" && extractModelId(run, matchingModels) !== null,
  );
  const performanceDeviceCoverage = derivePerformanceDeviceCoverage(targetSummaries, new Set(matchingGrid), performanceTargetIds);
  const performanceDeviceOptions = [...new Set([
    ...performanceDeviceCoverage.map(item => item.device),
    ...matchingGrid.map(deviceLabel),
  ])];
  const defaultPerformanceDevice = performanceDeviceOptions[0] ?? null;
  const effectivePerformanceDevice = selectedPerformanceDevice && performanceDeviceOptions.includes(selectedPerformanceDevice)
    ? selectedPerformanceDevice
    : defaultPerformanceDevice;
  const familyModels = selectedFamily ? MODEL_TARGETS.filter((model) => model.family === selectedFamily) : MODEL_TARGETS;
  const versionOptions = Array.from(new Set(familyModels.map((model) => model.version))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const sizeOptions = Array.from(new Set(familyModels.filter((model) => !selectedVersion || model.version === selectedVersion).map((model) => model.size)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const variantOptions = Array.from(new Set(familyModels
    .filter((model) => (!selectedVersion || model.version === selectedVersion) && (!selectedSize || model.size === selectedSize))
    .map((model) => model.variant ?? "Base")))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const validSelectedEval = selectedQualityEval && qualityEvals.includes(selectedQualityEval) ? selectedQualityEval : null;

  const matchingRuns = matchingGrid.filter(run => !effectivePerformanceDevice || deviceLabel(run) === effectivePerformanceDevice);
  const lengthsByBatch = new Map<number, Set<number>>();
  for (const run of matchingRuns) {
    for (const { metrics } of run.aggregates) {
      const size = Number(metrics.batch_size);
      const length = Number(metrics.prompt_length);
      if (!Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(length) || length < 1) continue;
      const lengths = lengthsByBatch.get(size) ?? new Set<number>();
      lengths.add(length);
      lengthsByBatch.set(size, lengths);
    }
  }
  const sortedBatchSizes = [...lengthsByBatch.keys()].sort((a, b) => a - b);
  const effectiveBatchSize = lengthsByBatch.has(selectedBatchSize) ? selectedBatchSize : sortedBatchSizes[0] ?? 1;
  const sortedPromptLengths = [...(lengthsByBatch.get(effectiveBatchSize) ?? [])].sort((a, b) => a - b);
  const effectivePromptLength = selectedPromptLength !== null && sortedPromptLengths.includes(selectedPromptLength)
    ? selectedPromptLength : null;
  const selection = {
    batchSize: effectiveBatchSize,
    promptLength: effectivePromptLength,
    maxPromptLength: effectivePromptLength === null ? OVERVIEW_MAX_PROMPT_LENGTH : null,
  };

  const visibleModels = selectedFamily === null
    ? representativeModels(MODEL_TARGETS, selectedMode === "performance" ? matchingRuns : chronologicalRuns, { mode: selectedMode, selection })
    : matchingModels;
  const visibleModelIds = new Set(visibleModels.map((model) => model.id));
  const visibleRuns = chronologicalRuns.filter((run) => {
    const model = extractModelId(run, MODEL_TARGETS);
    return !model || visibleModelIds.has(model);
  });
  const qualityRuns = visibleRuns.filter(isPrimaryQualityRun);
  const qualityRunIds = new Set(qualityRuns.map((run) => run.id));
  const performanceRuns = visibleRuns.filter((run) =>
    !effectivePerformanceDevice || deviceLabel(run) === effectivePerformanceDevice,
  );
  const performanceRunSet = new Set(performanceRuns);
  const visibleOverviewRuns = performanceRuns;

  useEffect(() => {
    if (selectedVersion && !versionOptions.includes(selectedVersion)) setSelectedVersion(null);
  }, [selectedFamily, selectedVersion, versionOptions.join("|")]);

  useEffect(() => {
    if (selectedSize && !sizeOptions.includes(selectedSize)) setSelectedSize(null);
  }, [selectedFamily, selectedVersion, selectedSize, sizeOptions.join("|")]);

  useEffect(() => {
    if (selectedVariant && !variantOptions.includes(selectedVariant)) setSelectedVariant(null);
  }, [selectedFamily, selectedVersion, selectedSize, selectedVariant, variantOptions.join("|")]);

  useEffect(() => {
    if (selectedPerformanceDevice && !performanceDeviceOptions.includes(selectedPerformanceDevice)) {
      setSelectedPerformanceDevice(null);
    }
  }, [selectedPerformanceDevice, performanceDeviceOptions.join("|")]);

  const renderQualityChart = () => {
    const options: ChartOptions<"line"> = createBaseChartOptions();
    if (options.scales?.y) {
      options.scales.y.min = 0;
      options.scales.y.max = 100;
    }
    const selectedLabel = selectedFamily
      ? [selectedFamily, selectedVersion, selectedSize, selectedVariant].filter(Boolean).join(" ")
      : "All Models";

    if (validSelectedEval) {
      const evalRuns = qualityRuns.filter((run) => run.evalName === validSelectedEval);
      const evalTimestamps = evalRuns.map((run) => run.timestamp);
      const chartData: ChartData<"line"> = {
        labels: evalRuns.map((run) => formatMonthDayTime(run.timestamp)),
        datasets: visibleModels.map((target) => {
          const scoresByRunId = new Map<number, number>();
          const points = qualityData.get(validSelectedEval)?.get(target.id) ?? [];
          for (const point of points) {
            if (qualityRunIds.has(point.runId)) scoresByRunId.set(point.runId, point.score);
          }
          return {
            label: target.name,
            data: evalRuns.map((run) => scoresByRunId.get(run.id) ?? null),
            borderColor: target.color,
            backgroundColor: target.color,
            fill: false,
            tension: 0.28,
            spanGaps: true,
          };
        }),
      };
      const chartOptions = withReleaseMarkers(options, evalTimestamps, releaseMarkers, true);

      return (
        <div className="flex flex-col gap-4 h-full">
          <button
            onClick={() => setSelectedQualityEval(null)}
            className="flex items-center gap-2 text-[0.85rem] font-medium text-muted hover:text-zinc-200 transition-colors w-fit px-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Back to Overview
          </button>
          <ChartCard
            title={`${formatEvalName(validSelectedEval)} Trend`}
            subtext={`Historical scores for ${selectedLabel} on ${formatEvalName(validSelectedEval)}.`}
            type="line"
            data={chartData}
            options={chartOptions}
            plugins={releaseChartPlugins}
            className="flex-1"
            heightClassName="h-[24rem] lg:h-[38rem]"
          />
        </div>
      );
    }

    const evalsWithData = qualityEvals.filter((evalName) =>
      visibleModels.some((target) =>
        (qualityData.get(evalName)?.get(target.id) ?? []).some((point) => qualityRunIds.has(point.runId)),
      ),
    );

    return (
      <div>
        <div className="mb-6 px-1 flex flex-col gap-3">
          <div>
            <h3 className="text-[1.1rem] font-semibold text-zinc-100">{selectedLabel} Overview</h3>
            <p className="text-sm text-muted mt-1">Select an evaluation below to view detailed historical performance.</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {visibleModels.map((target) => (
              <div key={target.id} className="flex items-center gap-2 text-[0.85rem] text-muted">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: target.color }} />
                {target.name}
              </div>
            ))}
            {releaseMarkers.length > 0 ? (
              <div className="flex items-center gap-2 text-[0.85rem] text-muted">
                <span className="w-5 border-t border-dashed" style={{ borderColor: "rgba(218, 208, 175, 0.68)" }} />
                Stable PIE releases
              </div>
            ) : null}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6">
          {evalsWithData.map((evalName, idx) => {
            const evalRuns = qualityRuns.filter((run) => run.evalName === evalName);
            const latestScores = visibleModels
              .map((target) => (qualityData.get(evalName)?.get(target.id) ?? [])
                .filter((point) => qualityRunIds.has(point.runId))
                .at(-1)?.score ?? null)
              .filter((score): score is number => score !== null);
            const latestScore = latestScores.length > 0
              ? latestScores.reduce((sum, score) => sum + score, 0) / latestScores.length
              : null;

            const sparklineData: ChartData<"line"> = {
              labels: evalRuns.map((run) => formatMonthDayTime(run.timestamp)),
              datasets: visibleModels.map((target) => {
                const scoresByRunId = new Map<number, number>();
                const points = qualityData.get(evalName)?.get(target.id) ?? [];
                for (const point of points) {
                  if (qualityRunIds.has(point.runId)) scoresByRunId.set(point.runId, point.score);
                }
                return {
                  label: target.name,
                  data: evalRuns.map((run) => scoresByRunId.get(run.id) ?? null),
                  borderColor: target.color,
                  backgroundColor: target.color,
                  fill: false,
                  tension: 0.28,
                  spanGaps: true,
                  pointRadius: 2,
                  pointHoverRadius: 4,
                  borderWidth: 2,
                };
              }),
            };

            const sparklineOptions: ChartOptions<"line"> = {
              ...createBaseChartOptions(),
              plugins: {
                ...createBaseChartOptions().plugins,
                legend: { display: false },
              },
              scales: {
                ...createBaseChartOptions().scales,
                y: { min: 0, max: 100 },
              },
              maintainAspectRatio: false,
            };
            const sparklineOptionsWithMarkers = withReleaseMarkers(
              sparklineOptions,
              evalRuns.map((run) => run.timestamp),
              releaseMarkers,
            );

            const actions = latestScore !== null ? (
              <div
                className="min-w-[3.6rem] px-2 py-1.5 rounded-lg border text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                style={getScoreSurfaceStyle(latestScore)}
              >
                <div className="text-[0.85rem] leading-none font-bold" style={getScoreValueStyle(latestScore)}>
                  {formatPercent(latestScore, 1)}
                </div>
              </div>
            ) : null;

            return (
              <div
                key={evalName}
                onClick={() => setSelectedQualityEval(evalName)}
                className="cursor-pointer text-left outline-none group transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-[0_0_24px_rgba(255,255,255,0.06)] rounded-[1.25rem] ring-1 ring-transparent hover:ring-white/10"
              >
                <ChartCard
                  title={formatEvalName(evalName)}
                  actions={actions}
                  type="line"
                  data={sparklineData}
                  options={sparklineOptionsWithMarkers}
                  plugins={releaseChartPlugins}
                  className="h-full bg-white/[0.015] group-hover:border-white/10 transition-colors pointer-events-none"
                  heightClassName="h-36"
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const selectedSummaries = targetSummaries
    .filter(item => item.run.evalName === "grid_sweep" && performanceRunSet.has(item.run))
    .map(item => ({ ...item, summary: summarizeBenchmarkRun({ ...item.run, aggregates: item.aggregates }, selection) }));
  const performanceTargets = derivePerformanceTargets(selectedSummaries);
  const performanceData = new Map<string, Map<BenchmarkRun, { throughput: number | null; ttft: number | null }>>();
  for (const { targetName, run, summary } of selectedSummaries) {
    const points = performanceData.get(targetName) ?? new Map();
    points.set(run, { throughput: summary.throughput, ttft: summary.ttftMs });
    performanceData.set(targetName, points);
  }

  const gridSweepRuns = performanceRuns.filter((run) => run.evalName === "grid_sweep");

  const perfLabels = gridSweepRuns.map((r) => formatMonthDayTime(r.timestamp));

  let throughputDatasets: ChartData<"line">["datasets"] = [];
  let ttftDatasets: ChartData<"line">["datasets"] = [];

  if (selectedFamily) {
    for (const target of performanceTargets) {
      const throughput = gridSweepRuns.map((r) => performanceData.get(target.id)?.get(r)?.throughput ?? null);
      const ttft = gridSweepRuns.map((r) => performanceData.get(target.id)?.get(r)?.ttft ?? null);
      if (!throughput.some((v) => v !== null) && !ttft.some((v) => v !== null)) continue;
      const color = target.color;
      throughputDatasets.push({
        label: target.name,
        data: throughput,
        borderColor: color,
        backgroundColor: color,
        fill: false,
        tension: 0.28,
        spanGaps: true,
      });
      ttftDatasets.push({
        label: target.name,
        data: ttft,
        borderColor: color,
        backgroundColor: color,
        fill: false,
        tension: 0.28,
        spanGaps: true,
      });
    }
  }

  const throughputData: ChartData<"line"> = {
    labels: perfLabels,
    datasets: throughputDatasets,
  };

  const ttftData: ChartData<"line"> = {
    labels: perfLabels,
    datasets: ttftDatasets,
  };

  const currentModelName = hasSpecificModelSelection
    ? [selectedFamily, selectedVersion, selectedSize, selectedVariant].filter(Boolean).join(" ")
    : selectedFamily ?? "All models";
  const gridSweepTimestamps = gridSweepRuns.map((run) => run.timestamp);
  const throughputOptions = withoutChartLegend(withReleaseMarkers(
    createBaseChartOptions(),
    gridSweepTimestamps,
    releaseMarkers,
    true,
  ));
  const ttftOptions = withoutChartLegend(withReleaseMarkers(
    createBaseChartOptions(),
    gridSweepTimestamps,
    releaseMarkers,
    true,
  ));

  const activePerformanceTargets = performanceTargets.filter((target) =>
    gridSweepRuns.some((run) => {
      const point = performanceData.get(target.id)?.get(run);
      return point ? point.throughput !== null || point.ttft !== null : false;
    }),
  );

  const comparisonDeviceControl = performanceDeviceOptions.length > 0 ? (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <span className="shrink-0 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-muted">Device</span>
      <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-white/5 bg-white/[0.025] p-0.5">
        {performanceDeviceOptions.map((device) => (
          <button
            key={device}
            onClick={() => setSelectedPerformanceDevice(device)}
            className={cx(
              "shrink-0 px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all whitespace-nowrap",
              effectivePerformanceDevice === device
                ? "bg-white/10 text-white shadow-sm"
                : "text-muted hover:text-zinc-300 hover:bg-white/5",
            )}
          >
            {device}
          </button>
        ))}
      </div>
    </div>
  ) : null;

  const engineLegend = (targets: PerformanceTarget[]) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {targets.map((engine) => (
        <div key={engine.id} className="flex items-center gap-2 text-[0.78rem] text-muted">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: engine.color }} />
          {engine.name}
        </div>
      ))}
      {releaseMarkers.length > 0 ? (
        <div className="flex items-center gap-2 text-[0.78rem] text-muted">
          <span className="w-5 border-t border-dashed" style={{ borderColor: "rgba(218, 208, 175, 0.68)" }} />
          Stable PIE releases
        </div>
      ) : null}
    </div>
  );

  const paired = pairedRows(chronologicalRuns, matchingModels, { ...selection, deviceLabel: effectivePerformanceDevice });
  const rateLabel = effectiveBatchSize === 1 ? "Decode" : "End-to-end";
  const filterActions = (
    <div className="flex flex-wrap items-center justify-center gap-4 mt-4 px-1">
      {selectedFamily && versionOptions.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-[0.75rem] text-muted font-medium">Version</span>
          <div className="flex flex-wrap p-0.5 bg-white/[0.02] border border-white/5 rounded-lg">
            <button
              onClick={() => setSelectedVersion(null)}
              className={cx(
                "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                selectedVersion === null
                  ? "bg-white/10 text-white shadow-sm"
                  : "text-muted hover:text-zinc-300 hover:bg-white/5",
              )}
            >
              All
            </button>
            {versionOptions.map((version) => (
              <button
                key={version}
                onClick={() => {
                  setSelectedVersion(version);
                  setSelectedSize(null);
                  setSelectedVariant(null);
                }}
                className={cx(
                  "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                  selectedVersion === version
                    ? "bg-white/10 text-white shadow-sm"
                    : "text-muted hover:text-zinc-300 hover:bg-white/5",
                )}
              >
                {version}
              </button>
            ))}
          </div>
        </div>
      )}
      {selectedFamily && sizeOptions.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-[0.75rem] text-muted font-medium">Size</span>
          <div className="flex flex-wrap p-0.5 bg-white/[0.02] border border-white/5 rounded-lg">
            <button
              onClick={() => {
                setSelectedSize(null);
                setSelectedVariant(null);
              }}
              className={cx(
                "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                selectedSize === null
                  ? "bg-white/10 text-white shadow-sm"
                  : "text-muted hover:text-zinc-300 hover:bg-white/5",
              )}
            >
              All
            </button>
            {sizeOptions.map((size) => (
              <button
                key={size}
                onClick={() => {
                  setSelectedSize(size);
                  setSelectedVariant(null);
                }}
                className={cx(
                  "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                  selectedSize === size
                    ? "bg-white/10 text-white shadow-sm"
                    : "text-muted hover:text-zinc-300 hover:bg-white/5",
                )}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      )}
      {selectedFamily && variantOptions.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-[0.75rem] text-muted font-medium">Variant</span>
          <div className="flex flex-wrap p-0.5 bg-white/[0.02] border border-white/5 rounded-lg">
            <button
              onClick={() => setSelectedVariant(null)}
              className={cx(
                "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                selectedVariant === null
                  ? "bg-white/10 text-white shadow-sm"
                  : "text-muted hover:text-zinc-300 hover:bg-white/5",
              )}
            >
              All
            </button>
            {variantOptions.map((variant) => (
              <button
                key={variant}
                onClick={() => setSelectedVariant(variant)}
                className={cx(
                  "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                  selectedVariant === variant
                    ? "bg-white/10 text-white shadow-sm"
                    : "text-muted hover:text-zinc-300 hover:bg-white/5",
                )}
              >
                {variant}
              </button>
            ))}
          </div>
        </div>
      )}
      {sortedBatchSizes.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-[0.75rem] text-muted font-medium">Batch</span>
          <div className="flex flex-wrap p-0.5 bg-white/[0.02] border border-white/5 rounded-lg">
            {sortedBatchSizes.map((bs) => (
              <button
                key={bs}
                onClick={() => setSelectedBatchSize(bs)}
                className={cx(
                  "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                  effectiveBatchSize === bs
                    ? "bg-white/10 text-white shadow-sm"
                    : "text-muted hover:text-zinc-300 hover:bg-white/5",
                )}
              >
                {bs}
              </button>
            ))}
          </div>
        </div>
      )}
      {sortedPromptLengths.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-[0.75rem] text-muted font-medium">Prompt</span>
          <div className="flex flex-wrap p-0.5 bg-white/[0.02] border border-white/5 rounded-lg">
            <button
              onClick={() => setSelectedPromptLength(null)}
              className={cx(
                "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                effectivePromptLength === null
                  ? "bg-white/10 text-white shadow-sm"
                  : "text-muted hover:text-zinc-300 hover:bg-white/5",
              )}
            >
              Overview
            </button>
            {sortedPromptLengths.map((pl) => (
              <button
                key={pl}
                onClick={() => setSelectedPromptLength(pl)}
                className={cx(
                  "px-2.5 py-1 text-[0.75rem] font-medium rounded-[0.35rem] transition-all",
                  effectivePromptLength === pl
                    ? "bg-white/10 text-white shadow-sm"
                    : "text-muted hover:text-zinc-300 hover:bg-white/5",
                )}
              >
                {pl}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="pb-12">
      <section>
        <div className="flex flex-wrap max-w-full p-1 bg-white/[0.02] border border-white/5 rounded-xl w-fit mb-8">
          {[null, ...modelFamilies].map((family) => (
            <button
              key={family || "all"}
              onClick={() => {
                setSelectedFamily(family);
                setSelectedVersion(null);
                setSelectedSize(null);
                setSelectedVariant(null);
                setSelectedQualityEval(null);
              }}
              className={cx(
                "px-5 py-2 text-[0.85rem] font-medium rounded-[0.5rem] transition-all min-w-[6rem]",
                selectedFamily === family
                  ? "bg-white/10 text-white shadow-sm"
                  : "text-muted hover:text-zinc-300 hover:bg-white/5"
              )}
            >
              {family ?? "All"}
            </button>
          ))}
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          <div className="w-full md:w-[220px] shrink-0">
            <div className="flex flex-col border border-white/5 rounded-xl bg-white/[0.02] overflow-hidden">
              <button
                onClick={() => setSelectedMode("performance")}
                className={cx(
                  "flex items-center gap-3 px-4 py-3 text-left transition-colors",
                  selectedMode === "performance"
                    ? "bg-white/5 text-accent"
                    : "text-muted hover:bg-white/5 hover:text-zinc-200"
                )}
              >
                <svg className="w-4 h-4 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 17l6-6 4 4 8-9M15 6h6v6" />
                </svg>
                <div className="font-medium text-[0.85rem]">Performance</div>
              </button>
              
              <div className="h-px bg-white/5" />
              
              <button
                onClick={() => setSelectedMode("quality")}
                className={cx(
                  "flex items-center gap-3 px-4 py-3 text-left transition-colors",
                  selectedMode === "quality"
                    ? "bg-white/5 text-accent"
                    : "text-muted hover:bg-white/5 hover:text-zinc-200"
                )}
              >
                <svg className="w-4 h-4 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                </svg>
                <div className="font-medium text-[0.85rem]">Quality</div>
              </button>
            </div>
          </div>

          <div className="flex-1 min-w-0">
            {selectedMode === "performance" && <>
              {filterActions}
              <section className="my-6 rounded-xl border border-white/10 p-4">
                <h3 className="font-semibold">Batched Throughput</h3>
                <p className="my-2 text-sm text-muted">Each pair uses the same Mac and workload. Peak counts overlapping requests or active output streams. Completed decode requests and errors cover all repetitions per engine. Rates include prompt processing.</p>
                {paired.length ? <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums">
                  <thead><tr>{batchHeaders.map(label => <th key={label} className="p-2 text-left">{label}</th>)}</tr></thead>
                  <tbody>{paired.map(row => <tr key={JSON.stringify(row)} className="border-t border-white/10">
                    {row.map((value, i) => <td key={i} className="p-2 whitespace-nowrap">{value}</td>)}
                  </tr>)}</tbody>
                </table></div> : <p className="text-sm">No matched Orchard and MLX runs for this selection yet.</p>}
              </section>
            </>}
            {selectedMode === "performance" ? (
              !hasSpecificModelSelection ? (
                <div>
                  <div className="mb-6 px-1 flex flex-col gap-3">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                      <div>
                        <h3 className="text-[1.1rem] font-semibold text-zinc-100">
                          {selectedFamily ? `${selectedFamily} Performance` : "All Models Performance"}
                        </h3>
                        <p className="text-sm text-muted mt-1">Select a model below to view detailed engine comparison.</p>
                      </div>
                      {comparisonDeviceControl}
                    </div>
                    {engineLegend(activePerformanceTargets)}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6">
                    {visibleModels.map((model) => {
                      const modelGridSweepRuns = visibleOverviewRuns.filter((run) =>
                        run.evalName === "grid_sweep" && extractModelId(run, MODEL_TARGETS) === model.id
                      );
                      if (modelGridSweepRuns.length === 0) return null;

                      const sparkLabels = modelGridSweepRuns.map(r => formatMonthDayTime(r.timestamp));
                      const sparkTimestamps = modelGridSweepRuns.map(r => r.timestamp);

                      const sparklineData: ChartData<"line"> = {
                        labels: sparkLabels,
                        datasets: performanceTargets.map((engine) => ({
                          label: engine.name,
                          data: modelGridSweepRuns.map(r => performanceData.get(engine.id)?.get(r)?.throughput ?? null),
                          borderColor: engine.color,
                          backgroundColor: engine.color,
                          fill: false,
                          tension: 0.28,
                          spanGaps: true,
                          pointRadius: 2,
                          pointHoverRadius: 4,
                          borderWidth: 2,
                        })),
                      };

                      const sparklineOptions: ChartOptions<"line"> = {
                        ...createBaseChartOptions(),
                        plugins: {
                          ...createBaseChartOptions().plugins,
                          legend: { display: false },
                        },
                        scales: {
                          ...createBaseChartOptions().scales,
                          y: { min: 0 },
                        },
                        maintainAspectRatio: false,
                      };
                      const sparklineOptionsWithMarkers = withReleaseMarkers(
                        sparklineOptions,
                        sparkTimestamps,
                        releaseMarkers,
                      );

                      return (
                        <div
                          key={model.id}
                          onClick={() => {
                            setSelectedFamily(model.family);
                            setSelectedVersion(model.version);
                            setSelectedSize(model.size);
                            setSelectedVariant(model.variant ?? "Base");
                            setSelectedQualityEval(null);
                          }}
                          className="cursor-pointer text-left outline-none group transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-[0_0_24px_rgba(255,255,255,0.06)] rounded-[1.25rem] ring-1 ring-transparent hover:ring-white/10"
                        >
                          <ChartCard
                            title={model.name}
                            subtext={`${rateLabel} (tok/s) · Batch ${effectiveBatchSize}`}
                            type="line"
                            data={sparklineData}
                            options={sparklineOptionsWithMarkers}
                            plugins={releaseChartPlugins}
                            className="h-full bg-white/[0.015] group-hover:border-white/10 transition-colors pointer-events-none"
                            heightClassName="h-36"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4 h-full">
                  <button
                    onClick={() => {
                      setSelectedVersion(null);
                      setSelectedSize(null);
                      setSelectedVariant(null);
                    }}
                    className="flex items-center gap-2 text-[0.85rem] font-medium text-muted hover:text-zinc-200 transition-colors w-fit px-1 mb-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                    </svg>
                    Back to Overview
                  </button>
                  {gridSweepRuns.length === 0 ? (
                    <div className="p-8 text-center border border-white/10 rounded-2xl bg-white/[0.02]">
                      <p className="text-muted">No grid sweep performance data was found for this model.</p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col gap-3 rounded-lg border border-white/5 bg-white/[0.018] px-3 py-3 lg:flex-row lg:items-start lg:justify-between">
                        {comparisonDeviceControl}
                        {engineLegend(activePerformanceTargets)}
                      </div>
                      <div className="grid gap-6 xl:grid-cols-2 flex-1">
                        <ChartCard
                          title={`${rateLabel} throughput · Batch ${effectiveBatchSize}`}
                          subtext={`Tokens per second over time. ${currentModelName}. Higher is better.`}
                          type="line"
                          data={throughputData}
                          options={throughputOptions}
                          plugins={releaseChartPlugins}
                        />
                        <ChartCard
                          title="Time to First Token"
                          subtext={`TTFT in milliseconds. ${currentModelName}. Lower is better.`}
                          type="line"
                          data={ttftData}
                          options={ttftOptions}
                          plugins={releaseChartPlugins}
                        />
                      </div>
                    </>
                  )}
                </div>
              )
            ) : (
              <div>
                {qualityEvals.length === 0 ? (
                  <div className="p-8 text-center border border-white/10 rounded-2xl bg-white/[0.02]">
                    <p className="text-muted">No score-based benchmark evals found in this window.</p>
                  </div>
                ) : (
                  renderQualityChart()
                )}
              </div>
            )}
          </div>
        </div>
      </section>

    </div>
  );
}
