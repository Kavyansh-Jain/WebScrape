export type FeatureId = "pin-extract" | "dropdown" | "buttons" | "search" | "select" | "stateLinks";

export type JobEvent =
  | { type: "progress"; data: { message: string; pct?: number } }
  | { type: "row"; data: Record<string, any> }
  | { type: "log"; data: { message: string } }
  | { type: "done"; data?: { message?: string } }
  | { type: "error"; data: { message: string } };

const API_BASE = (import.meta as any).env?.VITE_SCRAPE_API_BASE || "http://localhost:8787";

export async function createJob(input: { featureId: FeatureId; url: string; config?: Record<string, any> }) {
  const res = await fetch(`${API_BASE}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`createJob failed: ${res.status}`);
  return (await res.json()) as { jobId: string };
}

export async function startJob(jobId: string, opts?: { maxResults?: number }) {
  const res = await fetch(`${API_BASE}/api/jobs/${jobId}/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts || {}),
  });
  if (!res.ok) throw new Error(`startJob failed: ${res.status}`);
}

export async function stopJob(jobId: string) {
  await fetch(`${API_BASE}/api/jobs/${jobId}/stop`, { method: "POST" });
}

export function subscribeToEvents(jobId: string, onEvent: (evt: JobEvent) => void) {
  const es = new EventSource(`${API_BASE}/api/jobs/${jobId}/events`);
  es.onmessage = (m) => {
    try {
      const evt = JSON.parse(m.data);
      onEvent(evt);
    } catch {}
  };
  es.onerror = () => {
    // SSE auto-retries. If you want to stop, call close() from the returned function.
  };
  return () => es.close();
}

export function csvDownloadUrl(jobId: string) {
  return `${API_BASE}/api/jobs/${jobId}.csv`;
}
