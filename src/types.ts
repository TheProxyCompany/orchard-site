export type BenchmarkAggregate = {
  name: string;
  targetName: string;
  metrics: Record<string, unknown>;
  metadata: Record<string, unknown>;
};

export type BenchmarkRun = {
  id: number;
  runName: string;
  evalName: string;
  timestamp: string;
  device: string;
  hostname: string;
  targets?: string[];
  systemMetrics: Record<string, unknown>[];
  status: string;
  metadata: Record<string, unknown>;
  aggregates: BenchmarkAggregate[];
};

export type BenchmarkRelease = {
  id: string;
  version: string;
  channel: string;
  createdAt: string;
  artifactName: string;
  downloadUrl: string;
  releaseNotes: string | null;
  sha256: string | null;
};

export type BenchmarksTabData = {
  runs: BenchmarkRun[];
  overviewRuns: BenchmarkRun[];
  releases?: BenchmarkRelease[];
  referenceScores?: {
    checkpoint: string;
    evalName: string;
    reportedScore: number;
    metric?: string | null;
    sourceUrl?: string | null;
    sourceLabel?: string | null;
  }[];
  days: number;
  limit?: number;
  overviewLimit?: number;
};

export type DashboardErrorResponse = {
  error: string;
};
