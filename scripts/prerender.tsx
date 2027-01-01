import { readFile, writeFile } from "node:fs/promises";
import { render } from "preact-render-to-string";
import App from "../src/App";
import { summarizeBenchmarkRun } from "../src/lib/analytics";
import { HIDDEN_QUALITY_EVALS, buildBenchmarkSnapshotSummary, deviceLabel, formatEvalName, formatQualityScore, normalizePercentScore, overview } from "../src/lib/benchmark-summary";
import { extractModelId } from "../src/lib/models";
import type { BenchmarksTabData } from "../src/types";

const feed = "https://api.theproxycompany.com/v1/benchmarks?days=30&limit=250&overviewLimit=180";
const override = process.env.ORCHARD_PRERENDER_API_URL?.trim();
const response = await fetch(override && !override.startsWith("/") ? override : feed, { signal: AbortSignal.timeout(30000) });
if (!response.ok) throw new Error(`Benchmark feed returned ${response.status}`);
const data: BenchmarksTabData = await response.json();
if (!data.runs?.length) throw new Error("Empty benchmark feed");
const timestamp = new Date().toISOString();
const { models, targetSummaries, performanceTargets, qualityData, qualityEvals, releaseMarkers } = buildBenchmarkSnapshotSummary(data);
const performance = new Map<string, string[]>();
for (const { run, targetName, aggregates } of targetSummaries) {
  if (run.evalName !== "grid_sweep") continue;
  const id = extractModelId(run, models);
  const model = models.find(m => m.id === id);
  const engine = performanceTargets.find(t => t.id === targetName);
  const { throughput, ttftMs } = summarizeBenchmarkRun({ ...run, aggregates }, overview);
  if (!model || !engine || throughput === null || ttftMs === null) continue;
  const device = deviceLabel(run);
  performance.set(JSON.stringify([device, model.id, targetName]),
    [device, model.name, engine.name, throughput.toFixed(1), ttftMs.toFixed(0), run.timestamp.slice(0, 10)]);
}
if (!performance.size) throw new Error("No usable benchmark measurements");
const quality: string[][] = [];
for (const evaluation of qualityEvals) {
  const scores = qualityData.get(evaluation);
  if (!scores) continue;
  const entries = [...scores.entries()]
    .map(([id, points]) => ({ name: models.find(m => m.id === id)!.name, latest: points.at(-1)! }))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const { name, latest } of entries) {
    const dateShort = latest.timestamp ? latest.timestamp.slice(0, 10) : "unknown date";
    quality.push([
      formatEvalName(evaluation),
      name,
      "Measured (Orchard smoke check)",
      formatQualityScore(evaluation, latest),
      `Run ${latest.runId} (${dateShort})`,
    ]);
  }
}
for (const ref of data.referenceScores ?? []) {
  if (HIDDEN_QUALITY_EVALS.has(ref.evalName)) continue;
  const modelName = models.find(m => m.id === ref.checkpoint)?.name ?? ref.checkpoint;
  const score = `${Math.round(normalizePercentScore(ref.reportedScore))}%${ref.metric ? ` (${ref.metric})` : ""}`;
  const reference = ref.sourceLabel || ref.sourceUrl || "Vendor report";
  quality.push([formatEvalName(ref.evalName), modelName, "Vendor reported", score, reference]);
}
const tables = [
  { caption: "Single-request smoke checks: mean at batch size 1, prompts up to 512 tokens",
    headers: ["Device", "Model", "Engine", "Decode (tokens/s)", "Time to first token (ms)", "Measured on"],
    rows: [...performance.values()].sort((a, b) => a.join().localeCompare(b.join())) },
  { caption: "Accuracy and structured output smoke checks (small test: 5 to 100 samples per eval; not enough to rank engines or models)",
    headers: ["Evaluation", "Model", "Source", "Result", "Reference"],
    rows: quality },
].filter(table => table.rows.length);
const releases = `Stable PIE releases: ${releaseMarkers.map(marker => marker.label).join(", ")}`;
const snapshot = render(<>
  <p>Snapshot: <time dateTime={timestamp}>{timestamp}</time> · <a href={feed}>Benchmark source</a></p>
  <p>Small test. Current rows reflect single-request (batch size 1) nightly CI smoke checks (5 to 100 samples per eval) and are not enough to rank engines or models.</p>
  {releaseMarkers.length > 0 && <p>{releases}</p>}
  {tables.map(({ caption, headers, rows }) => <div style={{ overflowX: "auto" }}>
    <table><caption>{caption}</caption>
      <thead><tr>{headers.map(label => <th scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr>{row.map(cell => <td>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>)}
</>);
const metadata = { "@context": "https://schema.org", "@graph": [
  { "@type": "SoftwareApplication", name: "Orchard", operatingSystem: "macOS", applicationCategory: "DeveloperApplication", url: "https://orchard.md/", author: { "@type": "Organization", name: "The Proxy Company", url: "https://theproxycompany.com/" } },
  { "@type": "Dataset", name: "Orchard Benchmarks", description: "Single-request speed and small-sample quality smoke checks for Orchard on Apple Silicon.", dateModified: timestamp, url: "https://orchard.md/#benchmarks", isBasedOn: feed },
] };
const template = await readFile("dist/index.html", "utf8");
if (!template.includes('<div id="app"></div>')) throw new Error("Expected a fresh Vite build");
const jsonLd = JSON.stringify(metadata).replaceAll("<", "\\u003c");
const html = template
  .replace("</head>", () => `<script type="application/ld+json">${jsonLd}</script></head>`)
  .replace('<div id="app"></div>', () => `<div id="app">${render(<App snapshot={snapshot} />)}</div>`);
if (!html.includes("<table>")) throw new Error("Missing benchmark tables");
await writeFile("dist/index.html", html);
const markdownTable = (headers: string[], rows: string[][]) => [
  `| ${headers.join(" | ")} |`,
  `| ${headers.map(() => "---").join(" | ")} |`,
  ...rows.map(row => `| ${row.join(" | ")} |`),
].join("\n");
await writeFile("dist/llms.txt", [
  "# Orchard",
  "> Local C++ and Metal inference engine by The Proxy Company, with open-source Apache-2.0 Python (`pypi:orchard`, `TheProxyCompany/orchard-py`), Rust (`orchard-rs`), and Swift (`orchard-swift`) client SDKs.",
  "https://orchard.md/",
  [
    "## Official Surfaces",
    "",
    "- [Orchard](https://orchard.md/): Architecture overview and live Apple Silicon benchmark feed.",
    "- [Orchard Documentation](https://docs.theproxycompany.com/orchard/): Python (`pip install orchard`) and Rust (`orchard-rs`) integration guides.",
    "- [What Runs Locally on Your Mac](https://theproxycompany.com/mac/): Plain-English Apple Silicon memory guide and time-to-first-word numbers inside Proxy.",
    "- [The Proxy Company](https://theproxycompany.com/): Personal software powered locally on your Mac by Orchard.",
    "- [GitHub Organization](https://github.com/TheProxyCompany): Public SDK and tooling repositories.",
    "",
    "Not affiliated with unrelated virtual-machine, container, or cluster tools named Orchard.",
  ].join("\n"),
  `Snapshot: ${timestamp}`,
  "Note: Small test. Current rows reflect single-request (batch size 1) nightly CI smoke checks (5 to 100 samples per eval) and are not enough to rank engines or models.",
  feed,
  releaseMarkers.length ? releases : null,
  ...tables.map(t => `## ${t.caption}\n\n${markdownTable(t.headers, t.rows)}`),
].filter(Boolean).join("\n\n") + "\n");
console.log(timestamp, performance.size, "performance rows,", quality.length, "quality rows");
