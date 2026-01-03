import { v4 as uuid } from "uuid";
import { getRunner } from "./runners/index.js";
const jobs = new Map();
const subs = new Map();
export function createJob(input) {
    const id = uuid();
    const now = Date.now();
    const job = {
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
export function getJob(id) {
    const j = jobs.get(id);
    if (!j)
        throw new Error("Job not found");
    return j;
}
export function subscribe(jobId, fn) {
    const set = subs.get(jobId);
    if (!set)
        throw new Error("Job not found");
    set.add(fn);
    return () => set.delete(fn);
}
export function emit(jobId, evt) {
    const set = subs.get(jobId);
    if (!set)
        return;
    for (const fn of set)
        fn(evt);
}
export async function startJob(jobId, limits) {
    const job = getJob(jobId);
    if (job.status === "running")
        return;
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
        }
        else {
            job.status = "done";
            emit(jobId, { type: "done", data: { message: "Completed" } });
        }
    }
    catch (e) {
        job.status = "error";
        job.error = e?.message || "Unknown error";
        job.updatedAt = Date.now();
        emit(jobId, { type: "error", data: { message: job.error } });
    }
}
export function stopJob(jobId) {
    const job = getJob(jobId);
    job.stopRequested = true;
    job.updatedAt = Date.now();
    emit(jobId, { type: "progress", data: { message: "Stop requested" } });
}
