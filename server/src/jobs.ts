import { v4 as uuid } from "uuid";
import { FeatureId, JobEvent, JobStatus } from "./runners/types.js";
import { getRunner } from "./runners/index.js";

export type Job = {
  id: string;
  featureId: FeatureId;
  url: string;
  config?: Record<string, any>;
  status: JobStatus;
  createdAt: number;
  updatedAt: number;
  rows: Record<string, any>[];
  error?: string | null;
  stopRequested: boolean;
};

export type JobSubscriber = (evt: JobEvent) => void;

const jobs = new Map<string, Job>();
const subs = new Map<string, Set<JobSubscriber>>();

export function createJob(input: { featureId: FeatureId; url: string; config?: Record<string, any> }): Job {
  const id = uuid();
  const now = Date.now();
  const job: Job = {
    id,
    featureId: input.featureId,
    url: input.url,
    config: input.config,
    status: "created",
    createdAt: now,
    updatedAt: now,
    rows: [],
    error: null,
    stopRequested: false
  };
  jobs.set(id, job);
  subs.set(id, new Set());
  return job;
}

export function getJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new Error("Job not found");
  return j;
}

export function subscribe(jobId: string, fn: JobSubscriber) {
  const set = subs.get(jobId);
  if (!set) throw new Error("Job not found");
  set.add(fn);
  return () => set.delete(fn);
}

export function emit(jobId: string, evt: JobEvent) {
  const set = subs.get(jobId);
  if (!set) return;
  for (const fn of set) fn(evt);
}

export async function startJob(jobId: string, limits: { maxResults: number }) {
  const job = getJob(jobId);
  if (job.status === "running") return;

  job.status = "running";
  job.updatedAt = Date.now();
  emit(jobId, { type: "progress", data: { message: "Job started", pct: 1 } });

  const runner = getRunner(job.featureId);
  const shouldStop = () => job.stopRequested;

  try {
    await runner.run({
      jobId: job.id,
      featureId: job.featureId,
      url: job.url,
      config: job.config,
      limits,
      shouldStop,
      emit: (evt) => {
        if (evt.type === "row") {
          job.rows.push(evt.data);
          if (job.rows.length >= limits.maxResults) {
            job.stopRequested = true;
          }
        }
        emit(jobId, evt);
      }
    });

    job.updatedAt = Date.now();
    if (job.stopRequested && job.status === "running") {
      job.status = "stopped";
      emit(jobId, { type: "done", data: { message: "Stopped" } });
    } else {
      job.status = "done";
      emit(jobId, { type: "done", data: { message: "Completed" } });
    }
  } catch (e: any) {
    job.status = "error";
    job.error = e?.message || "Unknown error";
    job.updatedAt = Date.now();
    emit(jobId, { type: "error", data: { message: job.error } });
  }
}

export function stopJob(jobId: string) {
  const job = getJob(jobId);
  job.stopRequested = true;
  job.updatedAt = Date.now();
  emit(jobId, { type: "progress", data: { message: "Stop requested" } });
}
