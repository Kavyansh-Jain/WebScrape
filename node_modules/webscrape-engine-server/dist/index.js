import express from "express";
import cors from "cors";
import { Parser as Json2CsvParser } from "json2csv";
import { z } from "zod";
import { createJob, getJob, startJob, stopJob, subscribe } from "./jobs.js";
const PORT = Number(process.env.PORT || 8787);
const MAX_RESULTS_PER_JOB = Number(process.env.MAX_RESULTS_PER_JOB || 3000);
const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "2mb" }));
const CreateJobSchema = z.object({
    featureId: z.enum(["pin-extract", "dropdown", "buttons", "search", "select", "stateLinks"]),
    url: z.string().min(4),
    config: z.record(z.any()).optional()
});
app.get("/health", (_, res) => res.json({ ok: true }));
app.post("/api/jobs", (req, res) => {
    const parsed = CreateJobSchema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: parsed.error.flatten() });
    const job = createJob(parsed.data);
    res.json({ jobId: job.id });
});
app.post("/api/jobs/:jobId/start", async (req, res) => {
    const jobId = req.params.jobId;
    const maxResults = Math.min(MAX_RESULTS_PER_JOB, Number(req.body?.maxResults || MAX_RESULTS_PER_JOB));
    startJob(jobId, { maxResults }).catch(() => null);
    res.json({ ok: true });
});
app.post("/api/jobs/:jobId/stop", (req, res) => {
    stopJob(req.params.jobId);
    res.json({ ok: true });
});
app.get("/api/jobs/:jobId/results", (req, res) => {
    const job = getJob(req.params.jobId);
    res.json({
        jobId: job.id,
        status: job.status,
        rows: job.rows,
        error: job.error || null
    });
});
app.get("/api/jobs/:jobId.csv", (req, res) => {
    const job = getJob(req.params.jobId);
    const rows = job.rows || [];
    const fields = rows.length ? Object.keys(rows[0]) : ["name", "address", "phone", "website"];
    const parser = new Json2CsvParser({ fields });
    const csv = parser.parse(rows);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=job-${job.id}.csv`);
    res.send(csv);
});
app.get("/api/jobs/:jobId/events", (req, res) => {
    const jobId = req.params.jobId;
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    const send = (evt) => {
        res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };
    try {
        const job = getJob(jobId);
        send({ type: "progress", data: { message: `Connected. Status: ${job.status}` } });
    }
    catch {
        send({ type: "error", data: { message: "Job not found" } });
        res.end();
        return;
    }
    const unsub = subscribe(jobId, (evt) => send(evt));
    req.on("close", () => {
        unsub();
    });
});
app.listen(PORT, () => {
    console.log(`[server] listening on http://localhost:${PORT}`);
});
