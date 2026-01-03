export type FeatureId =
  | "pin-extract"
  | "dropdown"
  | "buttons"
  | "search"
  | "select"
  | "stateLinks";

export type JobStatus = "created" | "running" | "done" | "error" | "stopped";

export type JobEvent =
  | { type: "progress"; data: { message: string; pct?: number } }
  | { type: "row"; data: Record<string, string | number | null> }
  | { type: "log"; data: { message: string } }
  | { type: "done"; data?: { message?: string } }
  | { type: "error"; data: { message: string } };

export type RunnerContext = {
  jobId: string;
  featureId: FeatureId;
  url: string;
  config?: Record<string, any>;
  emit: (evt: JobEvent) => void;
  shouldStop: () => boolean;
  limits: {
    maxResults: number;
  };
};

export interface FeatureRunner {
  id: FeatureId;
  label?: string;
  description?: string;
  run(ctx: RunnerContext): Promise<void>;
}
