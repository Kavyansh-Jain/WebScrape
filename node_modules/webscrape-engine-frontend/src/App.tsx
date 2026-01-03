import React, { useMemo, useState, useEffect, useRef, useReducer, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Globe, ChevronDown, Loader2, Code2, LogOut, LayoutTemplate, Plus, Users, Briefcase, Hash, X,
  AlertCircle, CheckCircle2, ArrowRight, PanelLeft, PanelRight, Search, Home, Settings,
  FileText, Database, Webhook, Trash2, HelpCircle, MoreHorizontal, MapPin, MousePointer2,
  ListFilter, Search as SearchIcon, MousePointerClick, Link2, Check, ChevronLeft, ChevronRight,
  RotateCw, Lock, Eye, Zap, Layout, Minus, Download, Mail, Table as TableIcon, Edit2, Globe2
} from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  FeatureId,
  JobEvent,
  createJob,
  startJob,
  stopJob,
  subscribeToEvents,
  csvDownloadUrl,
} from "./lib/scrapeApi";

// --- Utility ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Constants & Config ---
const CONSTANTS = {
  RESTRICT_DOMAIN: "bain.com",
  REQUIRE_SPECIFIC_DOMAIN: true,
  INTER_FONT_STACK:
    "'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  MAX_SCALE: 1.5,
  MIN_SCALE: 0.25,
  SCALE_STEP: 0.1,
  CONTENT_MIN_LENGTH: 500,
  PROXY_TIMEOUT: 8000,
  DEBOUNCE_DELAY: 500,
  TOAST_DURATION: 3000,
  SIDEBAR_MIN_WIDTH: 200,
  SIDEBAR_MAX_WIDTH: 480,
  SIDEBAR_DEFAULT_WIDTH: 240,
  MAX_RESULTS_DEFAULT: 3000,
};

// --- Static Data ---
interface Feature {
  id: FeatureId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ALL_FEATURES: Feature[] = [
  {
    id: "pin-extract",
    label: "Map Pin Extraction",
    desc: "Extract Google Maps results list (website-only mode).",
    icon: MapPin,
  },
  { id: "dropdown", label: "Dropdowns", desc: "Iterate through selection lists.", icon: ListFilter },
  { id: "buttons", label: "Buttons / Tabs", desc: "Click through region tabs or buttons.", icon: MousePointerClick },
  { id: "search", label: "Search Box", desc: "Input ZIPs or Cities into a search field.", icon: SearchIcon },
  { id: "select", label: "Manual Select", desc: "Extract visible location cards.", icon: MousePointer2 },
  { id: "stateLinks", label: "State Links", desc: "Follow links that open pages for each state.", icon: Link2 },
];

// --- Types ---
interface SidebarItemProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  isActive?: boolean;
  onClick?: () => void;
  className?: string;
}

interface SpreadsheetRow {
  id: number;
  [key: string]: string | number | null;
}

// --- Components ---

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_error: any) {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-red-50 p-6 text-center">
          <AlertCircle className="mb-4 h-12 w-12 text-red-500" />
          <h2 className="text-lg font-bold text-red-700">Something went wrong.</h2>
          <p className="text-sm text-red-600">Please refresh the page or try again later.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-neutral-200/80", className)} />;
}

function SuccessState({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, CONSTANTS.TOAST_DURATION);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.95 }}
      role="status"
      aria-live="polite"
      className="fixed bottom-8 right-8 z-50 flex items-center gap-3 rounded-lg border border-[var(--success)]/20 bg-[var(--success)]/10 p-4 shadow-lg backdrop-blur-sm"
    >
      <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-[var(--success)]" />
      <p className="text-sm font-medium text-[var(--success)]">{message}</p>
    </motion.div>
  );
}

function NotionAvatar({ text, className }: { text: string; className?: string }) {
  const { char, colorClass } = useMemo(() => {
    const char = text.charAt(0).toUpperCase();
    const colors = [
      "bg-red-100 text-red-700", "bg-orange-100 text-orange-700", "bg-amber-100 text-amber-700",
      "bg-yellow-100 text-yellow-700", "bg-lime-100 text-lime-700", "bg-green-100 text-green-700",
      "bg-emerald-100 text-emerald-700", "bg-teal-100 text-teal-700", "bg-cyan-100 text-cyan-700",
      "bg-sky-100 text-sky-700", "bg-blue-100 text-blue-700", "bg-indigo-100 text-indigo-700",
      "bg-violet-100 text-violet-700", "bg-purple-100 text-purple-700", "bg-fuchsia-100 text-fuchsia-700",
      "bg-pink-100 text-pink-700", "bg-rose-100 text-rose-700",
    ];
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = text.charCodeAt(i) + ((hash << 5) - hash);
    }
    const colorIndex = Math.abs(hash) % colors.length;
    return { char, colorClass: colors[colorIndex] };
  }, [text]);

  return (
    <div
      className={cn(
        "flex h-5 w-5 items-center justify-center rounded-[4px] text-[10px] font-semibold shadow-sm",
        colorClass,
        className
      )}
      aria-hidden="true"
    >
      {char}
    </div>
  );
}

function SidebarItem({ icon: Icon, label, isActive, onClick, className }: SidebarItemProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "group flex min-h-[28px] w-full items-center gap-2.5 rounded-sm px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
        isActive
          ? "bg-[var(--muted)] text-[var(--foreground)]"
          : "text-[var(--muted-foreground)] hover:bg-[var(--muted)]/60 hover:text-[var(--foreground)]",
        className
      )}
      aria-current={isActive ? "page" : undefined}
    >
      <Icon
        className={cn(
          "h-4 w-4",
          isActive
            ? "text-[var(--foreground)]"
            : "text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]"
        )}
      />
      <span className="truncate">{label}</span>
    </button>
  );
}

// --- Spreadsheet Result Component ---
function SpreadsheetResult({
  onBack,
  onDownload,
  onEmail,
  data,
}: {
  onBack: () => void;
  onDownload: () => void;
  onEmail: () => void;
  data: SpreadsheetRow[];
}) {
  const [rows, setRows] = useState<SpreadsheetRow[]>(data);

  useEffect(() => {
    setRows(data);
  }, [data]);

  const handleCellEdit = (id: number, field: string, value: string) => {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  };

  const columns = rows.length ? Object.keys(rows[0]).filter((k) => k !== "id") : [];

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-neutral-300 bg-white shadow-2xl">
      {/* Spreadsheet Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-neutral-300 bg-[#f3f4f6] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="rounded-md bg-green-100 p-1.5 text-green-700">
            <TableIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-800">Extraction Results</h3>
            <p className="text-xs text-neutral-500">{rows.length} records found</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onEmail}
            className="flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Email
          </button>
          <button
            onClick={onDownload}
            className="flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download CSV
          </button>
        </div>
      </div>

      {/* Spreadsheet Body */}
      <div className="flex-1 overflow-auto" role="grid" aria-label="Extracted data">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 bg-neutral-50">
            <tr>
              {columns.map((key) => (
                <th
                  key={key}
                  scope="col"
                  className="border-b border-r border-neutral-200 px-4 py-3 text-[10px] font-medium uppercase tracking-wider text-neutral-500 last:border-r-0"
                >
                  {key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((row) => (
              <tr key={row.id} className="group hover:bg-neutral-50/50">
                {columns.map((key) => (
                  <td key={key} className="relative border-r border-neutral-100 p-0 last:border-r-0">
                    <input
                      className="w-full bg-transparent px-4 py-3 text-neutral-700 transition-all focus:bg-blue-50/30 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/20"
                      value={String(row[key] ?? "")}
                      aria-label={`Edit ${key} for row ${row.id}`}
                      onChange={(e) => handleCellEdit(row.id, key, e.target.value)}
                    />
                    <Edit2
                      className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-neutral-300 opacity-0 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {!rows.length && (
          <div className="p-10 text-center text-sm text-neutral-500">No rows yet.</div>
        )}
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center justify-between border-t border-neutral-200 bg-neutral-50 px-4 py-2 text-xs text-neutral-500">
        <span>Autosaved locally</span>
        <button
          onClick={onBack}
          className="underline hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          Start New Extraction
        </button>
      </div>
    </div>
  );
}

// --- Browser Simulation Component ---
// State Reducer for SafariWindow
type SafariState = {
  loading: boolean;
  reloadKey: number;
  renderMode: "live" | "snapshot";
  scale: number;
  iframeSrc: string | null;
  currentUrl: string;
  addressBarValue: string;
  history: string[];
  isInteractionActive: boolean;
  collectedPins: number;
  error: string | null;
};

type SafariAction =
  | { type: "SET_URL"; payload: string }
  | { type: "LOAD_START" }
  | { type: "LOAD_SUCCESS"; payload: { src: string; mode: "live" } }
  | { type: "LOAD_FAILURE"; payload: { error?: string } }
  | { type: "NAVIGATE"; payload: string }
  | { type: "UPDATE_ADDRESS"; payload: string }
  | { type: "SET_SCALE"; payload: number }
  | { type: "SET_RENDER_MODE"; payload: "live" | "snapshot" }
  | { type: "TOGGLE_INTERACTION"; payload: boolean }
  | { type: "ADD_PIN" }
  | { type: "BACK" }
  | { type: "REFRESH" }
  | { type: "RESET_SRC" };

function safariReducer(state: SafariState, action: SafariAction): SafariState {
  switch (action.type) {
    case "SET_URL":
      return { ...state, currentUrl: action.payload, addressBarValue: action.payload };
    case "LOAD_START":
      return { ...state, loading: true, error: null };
    case "LOAD_SUCCESS":
      return { ...state, loading: false, iframeSrc: action.payload.src, renderMode: action.payload.mode, error: null };
    case "LOAD_FAILURE":
      return { ...state, loading: false, renderMode: "snapshot", error: action.payload.error || "Failed to load" };
    case "NAVIGATE":
      return {
        ...state,
        history: [...state.history, state.currentUrl],
        currentUrl: action.payload,
        addressBarValue: action.payload,
      };
    case "UPDATE_ADDRESS":
      return { ...state, addressBarValue: action.payload };
    case "SET_SCALE":
      return {
        ...state,
        scale: Math.min(Math.max(action.payload, CONSTANTS.MIN_SCALE), CONSTANTS.MAX_SCALE),
      };
    case "SET_RENDER_MODE":
      return { ...state, renderMode: action.payload };
    case "TOGGLE_INTERACTION":
      return { ...state, isInteractionActive: action.payload };
    case "ADD_PIN":
      return { ...state, collectedPins: state.collectedPins + 1 };
    case "BACK":
      if (state.history.length === 0) return state;
      const prevUrl = state.history[state.history.length - 1];
      return {
        ...state,
        history: state.history.slice(0, -1),
        currentUrl: prevUrl,
        addressBarValue: prevUrl,
      };
    case "REFRESH":
      return { ...state, loading: true, iframeSrc: null, reloadKey: state.reloadKey + 1 };
    case "RESET_SRC":
      return { ...state, iframeSrc: null };
    default:
      return state;
  }
}

function SafariWindow({
  url,
  featureMode,
  onExtract,
  picker,
  onPickResult,
  onPickCancel,
}: {
  url: string;
  featureMode?: FeatureId;
  onExtract?: () => void;
  picker?: { active: boolean; field: string | null } | null;
  onPickResult?: (res: { field: string; selector: string; preview?: string; tagName?: string }) => void;
  onPickCancel?: () => void;
}) {
  const [state, dispatch] = useReducer(safariReducer, {
    loading: true,
    reloadKey: 0,
    renderMode: "live",
    scale: 1,
    iframeSrc: null,
    currentUrl: url,
    addressBarValue: url,
    history: [],
    isInteractionActive: false,
    collectedPins: 0,
    error: null,
  });

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Initialize URL
  useEffect(() => {
    dispatch({ type: "SET_URL", payload: url });
  }, [url]);

  const normalizeUrl = (input: string) => {
    if (!input) return "";
    let normalized = input.trim();
    if (!normalized.startsWith("http")) {
      normalized = `https://${normalized}`;
    }
    return normalized;
  };

  // Content Fetching Logic (visual only)
  useEffect(() => {
    dispatch({ type: "LOAD_START" });
    dispatch({ type: "RESET_SRC" });

    const oldSrc = state.iframeSrc;
    if (oldSrc && oldSrc.startsWith("blob:")) {
      URL.revokeObjectURL(oldSrc);
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    const timeoutId = setTimeout(() => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort("Timeout");
      }
    }, CONSTANTS.PROXY_TIMEOUT);

    const validUrl = normalizeUrl(state.currentUrl);
    if (!validUrl) {
      clearTimeout(timeoutId);
      dispatch({ type: "LOAD_FAILURE", payload: { error: "Invalid URL" } });
      return;
    }

    const fetchContent = async () => {
      const snapshotHosts = ["google.com", "facebook.com", "twitter.com", "linkedin.com", "instagram.com"];
      if (snapshotHosts.some((host) => validUrl.includes(host))) {
        clearTimeout(timeoutId);
        dispatch({ type: "LOAD_FAILURE", payload: { error: "Security restriction" } });
        return;
      }

      try {
        let content = "";

        // Strategy 1: AllOrigins
        try {
          const response = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(validUrl)}`, { signal });
          if (response.ok) {
            const data = await response.json();
            if (data.contents && data.contents.length > CONSTANTS.CONTENT_MIN_LENGTH) {
              content = data.contents;
            }
          }
        } catch {
          // ignore
        }

        // Strategy 2: CodeTabs
        if (!content && !signal.aborted) {
          try {
            const response = await fetch(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(validUrl)}`, {
              signal,
            });
            if (response.ok) {
              content = await response.text();
            }
          } catch {
            // ignore
          }
        }

        clearTimeout(timeoutId);

        if (content && content.length > CONSTANTS.CONTENT_MIN_LENGTH && !signal.aborted) {
          const parser = new DOMParser();
          const doc = parser.parseFromString(content, "text/html");

          const base = doc.createElement("base");
          base.href = validUrl;
          doc.head ? doc.head.insertBefore(base, doc.head.firstChild) : doc.documentElement.prepend(base);

          const style = doc.createElement("style");
          style.textContent = `
            body { overflow-x: hidden; }
            ::-webkit-scrollbar { width: 8px; }
            ::-webkit-scrollbar-track { background: #f1f1f1; }
            ::-webkit-scrollbar-thumb { background: #888; border-radius: 4px; }
            body.__ws_picker_active * { cursor: crosshair !important; }
            .__ws_picker_highlight { outline: 2px solid #22c55e !important; outline-offset: 2px !important; box-shadow: 0 4px 12px rgba(34, 197, 94, 0.25); }
          `;
          doc.head?.appendChild(style);

          const script = doc.createElement("script");
          script.textContent = `
            (function() {
              let pickerActive = false;
              let pickerField = null;
              let lastEl = null;

              function clearHighlight() {
                if (lastEl) {
                  lastEl.classList.remove('__ws_picker_highlight');
                  lastEl = null;
                }
              }

              function setHighlight(el) {
                if (!el || el === document.documentElement || el === document.body) return;
                if (lastEl && lastEl !== el) lastEl.classList.remove('__ws_picker_highlight');
                lastEl = el;
                el.classList.add('__ws_picker_highlight');
              }

              function buildCssSelector(element) {
                if (!element || element.nodeType !== 1) return '';
                if (element.id) return '#' + CSS.escape(element.id);

                const parts = [];
                let el = element;
                while (el && el.nodeType === 1 && el !== document.body) {
                  let part = el.tagName.toLowerCase();
                  const className = (el.getAttribute('class') || '').trim();
                  if (className) {
                    const classes = className.split(/\s+/).filter(Boolean).slice(0, 3);
                    if (classes.length) part += '.' + classes.map((c) => CSS.escape(c)).join('.');
                  }
                  const parent = el.parentElement;
                  if (parent) {
                    const siblings = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
                    if (siblings.length > 1) {
                      const idx = siblings.indexOf(el) + 1;
                      part += ':nth-of-type(' + idx + ')';
                    }
                  }
                  parts.unshift(part);
                  el = el.parentElement;
                  if (parts.length > 6) break;
                }
                return parts.join(' > ');
              }

              function onMouseMove(e) {
                if (!pickerActive) return;
                const el = document.elementFromPoint(e.clientX, e.clientY);
                if (!el) return;
                setHighlight(el);
              }

              function onClickCapture(e) {
                const link = e.target.closest && e.target.closest('a');
                if (pickerActive) {
                  e.preventDefault();
                  e.stopPropagation();
                  e.stopImmediatePropagation();
                  const el = document.elementFromPoint(e.clientX, e.clientY);
                  if (!el) return;
                  const selector = buildCssSelector(el);
                  const preview = ((el.innerText || el.textContent || '') + '').trim().slice(0, 200);
                  window.parent.postMessage({ type: 'PICK_RESULT', field: pickerField, selector, preview, tagName: el.tagName }, '*');
                  pickerActive = false;
                  pickerField = null;
                  document.body.classList.remove('__ws_picker_active');
                  clearHighlight();
                  return;
                }

                if (link && link.href) {
                  e.preventDefault();
                  window.parent.postMessage({ type: 'BROWSER_NAVIGATE', url: link.href }, '*');
                }
              }

              function onKey(e) {
                if (!pickerActive) return;
                if (e.key === 'Escape') {
                  pickerActive = false;
                  pickerField = null;
                  document.body.classList.remove('__ws_picker_active');
                  clearHighlight();
                  window.parent.postMessage({ type: 'PICK_CANCEL' }, '*');
                }
              }

              window.addEventListener('message', (event) => {
                const data = event && event.data;
                if (!data || data.type !== 'SET_PICKING') return;
                pickerActive = !!data.active;
                pickerField = data.field || null;
                if (pickerActive) {
                  document.body.classList.add('__ws_picker_active');
                } else {
                  document.body.classList.remove('__ws_picker_active');
                  clearHighlight();
                }
              });

              document.addEventListener('mousemove', onMouseMove, true);
              document.addEventListener('click', onClickCapture, true);
              document.addEventListener('keydown', onKey, true);
            })();
          `;
          doc.body.appendChild(script);

          const blob = new Blob([doc.documentElement.outerHTML], { type: "text/html" });
          const blobUrl = URL.createObjectURL(blob);

          if (!signal.aborted) {
            dispatch({ type: "LOAD_SUCCESS", payload: { src: blobUrl, mode: "live" } });
          } else {
            URL.revokeObjectURL(blobUrl);
          }
        } else if (!signal.aborted) {
          throw new Error("Empty or blocked content");
        }
      } catch (err: any) {
        clearTimeout(timeoutId);
        if (err.name !== "AbortError") {
          dispatch({ type: "LOAD_FAILURE", payload: { error: "Load failed" } });
        }
      }
    };

    fetchContent();

    return () => {
      clearTimeout(timeoutId);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.currentUrl, state.reloadKey]);

  useEffect(() => {
    return () => {
      if (state.iframeSrc && state.iframeSrc.startsWith("blob:")) {
        URL.revokeObjectURL(state.iframeSrc);
      }
    };
  }, [state.iframeSrc]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "BROWSER_NAVIGATE" && event.data.url) {
        dispatch({ type: "NAVIGATE", payload: event.data.url });
        return;
      }
      if (event.data && event.data.type === "PICK_RESULT") {
        onPickResult?.({
          field: event.data.field,
          selector: event.data.selector,
          preview: event.data.preview,
          tagName: event.data.tagName,
        });
        return;
      }
      if (event.data && event.data.type === "PICK_CANCEL") {
        onPickCancel?.();
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const postPickerState = useCallback(
    (active: boolean, field: string | null) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage({ type: "SET_PICKING", active, field }, "*");
    },
    []
  );

  useEffect(() => {
    // Keep embedded page in sync with current picker request.
    postPickerState(!!picker?.active, picker?.field ?? null);
  }, [picker?.active, picker?.field, state.iframeSrc, state.renderMode, postPickerState]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const onLoad = () => postPickerState(!!picker?.active, picker?.field ?? null);
    iframe.addEventListener("load", onLoad);
    return () => iframe.removeEventListener("load", onLoad);
  }, [picker?.active, picker?.field, postPickerState]);

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (state.addressBarValue !== state.currentUrl) {
      dispatch({ type: "NAVIGATE", payload: state.addressBarValue });
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className="relative flex w-full flex-1 flex-col overflow-hidden rounded-xl border border-neutral-300 bg-white shadow-2xl"
    >
      {/* Safari Header */}
      <div className="flex shrink-0 items-center gap-4 border-b border-neutral-300 bg-[#f3f4f6] px-4 py-3 z-20">
        <div className="flex gap-2" aria-hidden="true">
          <div className="h-3 w-3 rounded-full border border-[#e0443e] bg-[#ff5f57]"></div>
          <div className="h-3 w-3 rounded-full border border-[#d89e24] bg-[#febc2e]"></div>
          <div className="h-3 w-3 rounded-full border border-[#1aab29] bg-[#28c840]"></div>
        </div>

        <div className="flex gap-4 text-neutral-500">
          <button
            onClick={() => dispatch({ type: "BACK" })}
            disabled={state.history.length === 0}
            aria-label="Back"
            className={cn(
              "transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
              state.history.length === 0 ? "cursor-default opacity-30" : "opacity-100 hover:text-neutral-800"
            )}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button disabled className="cursor-default opacity-30" aria-label="Forward">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 justify-center">
          <form onSubmit={handleAddressSubmit} className="w-full max-w-xl">
            <div className="flex w-full items-center gap-2 rounded-md border border-neutral-200 bg-white px-3 py-1 shadow-sm transition-all focus-within:border-blue-500/50 focus-within:ring-2 focus-within:ring-blue-500/20">
              {state.currentUrl.includes("https") ? (
                <Lock className="h-3 w-3 text-green-600" aria-label="Secure" />
              ) : (
                <Globe2 className="h-3 w-3 text-neutral-400" aria-label="Not Secure" />
              )}
              <input
                className="flex-1 bg-transparent font-mono text-xs font-medium text-neutral-700 placeholder-neutral-400 outline-none"
                value={state.addressBarValue}
                onChange={(e) => dispatch({ type: "UPDATE_ADDRESS", payload: e.target.value })}
                placeholder="Enter URL..."
                autoComplete="url"
              />
              {state.loading ? (
                <Loader2 className="h-3 w-3 animate-spin text-neutral-400" />
              ) : (
                <RotateCw
                  className="h-3 w-3 cursor-pointer text-neutral-400 hover:text-black"
                  onClick={() => dispatch({ type: "REFRESH" })}
                  aria-label="Reload"
                />
              )}
            </div>
          </form>
        </div>

        <div className="mr-2 flex items-center gap-1 rounded-lg bg-gray-200 p-0.5">
          <button
            onClick={() => dispatch({ type: "SET_SCALE", payload: state.scale - CONSTANTS.SCALE_STEP })}
            className="rounded-md p-1.5 text-neutral-500 hover:bg-white/50 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="w-8 text-center text-[10px] font-medium text-neutral-600">
            {Math.round(state.scale * 100)}%
          </span>
          <button
            onClick={() => dispatch({ type: "SET_SCALE", payload: state.scale + CONSTANTS.SCALE_STEP })}
            className="rounded-md p-1.5 text-neutral-500 hover:bg-white/50 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        <div className="flex items-center rounded-lg bg-gray-200 p-0.5">
          <button
            onClick={() => dispatch({ type: "SET_RENDER_MODE", payload: "live" })}
            className={cn(
              "rounded-md p-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
              state.renderMode === "live" ? "bg-white text-neutral-800 shadow-sm" : "text-neutral-500 hover:text-neutral-700"
            )}
            aria-label="Live Mode"
            title="Live Mode"
            disabled={!!state.error && state.renderMode === "snapshot"}
          >
            <Zap className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => dispatch({ type: "SET_RENDER_MODE", payload: "snapshot" })}
            className={cn(
              "rounded-md p-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
              state.renderMode === "snapshot" ? "bg-white text-neutral-800 shadow-sm" : "text-neutral-500 hover:text-neutral-700"
            )}
            aria-label="Snapshot Mode"
            title="Snapshot Mode"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Browser Content */}
      <div className="group relative flex-1 overflow-hidden bg-white">
        {state.loading && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/90 backdrop-blur-sm">
            <div className="flex w-full max-w-2xl flex-col gap-4 p-8">
              <div className="flex items-center gap-4">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
              <Skeleton className="h-64 w-full rounded-xl" />
              <div className="flex gap-4">
                <Skeleton className="h-32 w-1/3 rounded-xl" />
                <Skeleton className="h-32 w-1/3 rounded-xl" />
                <Skeleton className="h-32 w-1/3 rounded-xl" />
              </div>
            </div>
            <div className="absolute flex flex-col items-center gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
              <p className="text-sm font-medium text-neutral-500">Loading…</p>
            </div>
          </div>
        )}


        {state.renderMode === "live" && state.iframeSrc ? (
          <div className="h-full w-full overflow-auto bg-neutral-100">
            <iframe
              ref={iframeRef}
              src={state.iframeSrc}
              style={{
                width: `${100 / state.scale}%`,
                height: `${100 / state.scale}%`,
                transform: `scale(${state.scale})`,
                transformOrigin: "top left",
                border: "none",
              }}
              title="Live Proxy"
              sandbox="allow-scripts allow-forms allow-popups"
            />
          </div>
        ) : (
          <div className="relative h-full w-full overflow-hidden bg-neutral-50">
            <iframe
              src={`https://api.allorigins.win/raw?url=${encodeURIComponent(normalizeUrl(state.currentUrl))}`}
              className={cn("h-full w-full border-0", state.renderMode === "snapshot" ? "block" : "hidden")}
              style={{
                width: `${100 / state.scale}%`,
                height: `${100 / state.scale}%`,
                transform: `scale(${state.scale})`,
                transformOrigin: "top left",
              }}
              title="Snapshot"
            />
            {!state.loading && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="pointer-events-auto max-w-md rounded-xl border border-neutral-200 bg-white/90 p-6 text-center shadow-xl backdrop-blur-sm">
                  <Layout className="mx-auto mb-3 h-10 w-10 text-neutral-400" />
                  <p className="text-base font-semibold text-neutral-800">Visual Rendering Mode</p>
                  <p className="mb-3 mt-1 text-sm text-neutral-500">
                    This site has strict security. Using a proxy snapshot for visual reference.
                  </p>
                  <div className="text-xs text-neutral-400">Current Zoom: {Math.round(state.scale * 100)}%</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// --- Generic Workflow Component ---
function FeatureWorkflow({
  title,
  description,
  features,
  icon: MainIcon,
  userEmail,
  onRunningChange,
  registerControls,
}: {
  title: string;
  description: string;
  icon: any;
  features: Feature[];
  userEmail: string;
  onRunningChange?: (running: boolean) => void;
  registerControls?: (c: { stop: () => void; reset: () => void }) => void;
}) {
  const [step, setStep] = useState<"select" | "input" | "browser" | "processing" | "results">("select");
  const [selectedFeature, setSelectedFeature] = useState<FeatureId | null>(null);
  const [url, setUrl] = useState("");
  const [toast, setToast] = useState<{ message: string; visible: boolean }>({ message: "", visible: false });

  // Per-feature configuration collected via the embedded browser picker
  const [featureConfigs, setFeatureConfigs] = useState<Record<string, any>>({});
  const [picker, setPicker] = useState<{ active: boolean; field: string | null; mode?: "set" | "append" } | null>(null);

  // backend job state
  const [jobId, setJobId] = useState<string | null>(null);

  const isRunning = step === "processing";

  useEffect(() => {
    onRunningChange?.(isRunning);
  }, [isRunning, onRunningChange]);
  const [rows, setRows] = useState<SpreadsheetRow[]>([]);
  const [progressMsg, setProgressMsg] = useState<string>("Preparing…");
  const [progressPct, setProgressPct] = useState<number | undefined>(undefined);
  const [runError, setRunError] = useState<string | null>(null);
  const unsubscribeRef = useRef<null | (() => void)>(null);

  const showToast = (message: string) => setToast({ message, visible: true });

  const currentConfig = selectedFeature ? featureConfigs[selectedFeature] || {} : {};
  const updateCurrentConfig = useCallback(
    (patch: Record<string, any>) => {
      if (!selectedFeature) return;
      setFeatureConfigs((prev) => ({
        ...prev,
        [selectedFeature]: { ...(prev[selectedFeature] || {}), ...patch },
      }));
    },
    [selectedFeature]
  );

  const clearCurrentConfig = useCallback(() => {
    if (!selectedFeature) return;
    setFeatureConfigs((prev) => ({ ...prev, [selectedFeature]: selectedFeature === "search" ? { queries: [] } : {} }));
  }, [selectedFeature]);

  const resetRunState = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    if (jobId) {
      // best-effort stop (if running)
      stopJob(jobId).catch(() => null);
    }
    setJobId(null);
    setRows([]);
    setProgressMsg("Preparing…");
    setProgressPct(undefined);
    setRunError(null);
  }, [jobId]);

  const handleFeatureSelect = (id: FeatureId) => {
    resetRunState();
    setPicker(null);
    setFeatureConfigs((prev) => {
      if (prev[id]) return prev;
      const defaults: Record<string, any> =
        id === "search" ? { queries: [] } : {};
      return { ...prev, [id]: defaults };
    });
    setSelectedFeature(id);
    setStep("input");
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim()) {
      setStep("browser");
    }
  };

  const startPick = (field: string, mode: "set" | "append" = "set") => {
    setPicker({ active: true, field, mode });
  };

  const cancelPick = () => setPicker(null);

  const handlePickCancel = useCallback(() => setPicker(null), []);

  const handlePickResult = useCallback(
    (res: { field: string; selector: string; preview?: string; tagName?: string }) => {
      if (!res?.selector) return;
      const field = res.field;
      if (!field) return;

      if (picker?.mode === "append" && field === "buttonSelectors") {
        const existing = Array.isArray(currentConfig.buttonSelectors) ? currentConfig.buttonSelectors : [];
        updateCurrentConfig({ buttonSelectors: [...existing, res.selector] });
      } else {
        updateCurrentConfig({ [field]: res.selector });
      }
      setPicker(null);
    },
    [picker?.mode, currentConfig.buttonSelectors, updateCurrentConfig]
  );

  const handleStartExtraction = async () => {
    if (!selectedFeature) return;
    setRunError(null);
    setProgressMsg("Creating job…");
    setProgressPct(5);

    try {
      const { jobId } = await createJob({
        featureId: selectedFeature,
        url,
        config: currentConfig,
      });
      setJobId(jobId);
      setRows([]);
      setStep("processing");

      // subscribe to SSE
      unsubscribeRef.current = subscribeToEvents(jobId, (evt: JobEvent) => {
        if (evt.type === "progress") {
          setProgressMsg(evt.data.message);
          setProgressPct(evt.data.pct);
        }
        if (evt.type === "log") {
          setProgressMsg(evt.data.message);
        }
        if (evt.type === "row") {
          setRows((prev) => {
            const id = prev.length + 1;
            return [...prev, { id, ...(evt.data as any) }];
          });
        }
        if (evt.type === "error") {
          setRunError(evt.data.message);
          setStep("browser");
        }
        if (evt.type === "done") {
          setStep("results");
        }
      });

      await startJob(jobId, { maxResults: CONSTANTS.MAX_RESULTS_DEFAULT });
    } catch (e: any) {
      setRunError(e?.message || "Failed to start job");
      setStep("browser");
    }
  };

  const handleRestart = () => {
    resetRunState();
    setStep("select");
    setUrl("");
    setSelectedFeature(null);
  };

  useEffect(() => {
    if (!registerControls) return;
    registerControls({
      stop: () => {
        // best-effort stop (async) then reset UI
        handleCancel().finally(() => {
          handleRestart();
        });
      },
      reset: () => {
        handleRestart();
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registerControls, jobId]);

  const handleCancel = async () => {
    if (jobId) {
      await stopJob(jobId).catch(() => null);
      showToast("Stop requested.");
    }
  };

  const downloadCsv = () => {
    if (!jobId) return;
    window.open(csvDownloadUrl(jobId), "_blank");
    showToast("CSV download started.");
  };

  const emailCsv = () => {
    // email endpoint not implemented in backend starter
    showToast("Email action not wired yet (backend endpoint pending).");
  };

  const SelectorInput = ({
    label,
    field,
    placeholder,
    helper,
    optional = false,
    pickMode = "set",
  }: {
    label: string;
    field: string;
    placeholder?: string;
    helper?: string;
    optional?: boolean;
    pickMode?: "set" | "append";
  }) => (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <label className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
          {label} {optional ? <span className="normal-case text-[10px]">(optional)</span> : null}
        </label>
        <button
          type="button"
          onClick={() => startPick(field, pickMode)}
          className="rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
        >
          Pick
        </button>
      </div>
      <input
        value={currentConfig[field] || ""}
        onChange={(e) => updateCurrentConfig({ [field]: e.target.value })}
        placeholder={placeholder || "e.g. #results > div.card"}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 px-3 py-2 text-sm placeholder-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/10"
      />
      {helper ? <p className="text-xs text-[var(--muted-foreground)]">{helper}</p> : null}
    </div>
  );

  return (
    <div
      className={cn(
        "mx-auto transition-all duration-300",
        step === "browser" || step === "results" ? "flex h-full w-full flex-col p-4" : "max-w-5xl px-8 py-12"
      )}
    >
      <AnimatePresence>
        {toast.visible && (
          <SuccessState message={toast.message} onDismiss={() => setToast((prev) => ({ ...prev, visible: false }))} />
        )}
      </AnimatePresence>

      {step !== "browser" && step !== "results" && step !== "processing" && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-10">
          <div className="mb-5 grid h-14 w-14 place-items-center rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-sm">
            <MainIcon className="h-7 w-7" />
          </div>
          <h2 className="mb-2 text-3xl font-bold tracking-tight text-[var(--foreground)]">{title}</h2>
          <p className="text-[var(--muted-foreground)]">{description}</p>
        </motion.div>
      )}

      {/* STEP 1: SELECT FEATURE */}
      {step === "select" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <motion.button
              key={f.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              onClick={() => handleFeatureSelect(f.id)}
              className="group flex flex-col items-start rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 text-left transition-all hover:border-[var(--primary)]/30 hover:bg-[var(--muted)]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--muted)] text-[var(--muted-foreground)] transition-colors group-hover:bg-[var(--primary)]/10 group-hover:text-[var(--primary)]">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mb-1 font-semibold text-[var(--foreground)]">{f.label}</h3>
              <p className="text-sm text-[var(--muted-foreground)]">{f.desc}</p>
            </motion.button>
          ))}
        </div>
      )}

      {/* STEP 2: INPUT URL */}
      {step === "input" && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto w-full max-w-xl">
          <button
            className="mb-6 flex items-center gap-2 text-sm text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded"
            onClick={() => setStep("select")}
          >
            <ChevronLeft className="h-4 w-4" />
            Back to selection
          </button>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-lg">
            <h3 className="mb-6 text-xl font-semibold text-[var(--foreground)]">What do you want to scrape?</h3>
            <form onSubmit={handleUrlSubmit} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="url-input" className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                  Website URL
                </label>
                <input
                  id="url-input"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://www.google.com/maps/..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 px-4 py-3 text-base placeholder-[var(--muted-foreground)] transition-all focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/10"
                  autoFocus
                  autoComplete="url"
                />
              </div>
              <button
                type="submit"
                disabled={!url.trim()}
                className="w-full rounded-lg bg-[var(--primary)] py-3 font-semibold text-[var(--primary-foreground)] shadow-md transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                Start Scraping
              </button>
            </form>
          </div>
        </motion.div>
      )}

      {/* STEP 3: BROWSER INTERACTION (visual + start extraction) */}
      {step === "browser" && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex h-full flex-1 flex-col">
          <div className="mb-4 flex shrink-0 items-center justify-between">
            <button
              onClick={() => setStep("input")}
              className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded"
            >
              <ChevronLeft className="h-4 w-4" />
              Change Target
            </button>

            <div className="flex items-center gap-2">
              <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-2 py-1 text-xs font-medium text-[var(--muted-foreground)]">
                Mode: {features.find((f) => f.id === selectedFeature)?.label}
              </span>

              {selectedFeature && (
                <button
                  onClick={handleStartExtraction}
                  disabled={!!picker?.active}
                  className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                >
                  Run Extraction
                </button>
              )}
            </div>
          </div>

          {runError && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4" />
              {runError}
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
            <div className="flex min-h-0 flex-1 flex-col">
              <ErrorBoundary>
                <SafariWindow
                  url={url}
                  featureMode={selectedFeature || undefined}
                  onExtract={handleStartExtraction}
                  picker={picker ? { active: picker.active, field: picker.field } : null}
                  onPickResult={handlePickResult}
                  onPickCancel={handlePickCancel}
                />
              </ErrorBoundary>
            </div>

            <div className="w-full shrink-0 md:w-[380px]">
              <div className="sticky top-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-base font-semibold text-[var(--foreground)]">Setup</h3>
                  {picker?.active ? (
                    <button
                      type="button"
                      onClick={cancelPick}
                      className="rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                    >
                      Cancel pick
                    </button>
                  ) : null}
                </div>

                <p className="mb-4 text-sm text-[var(--muted-foreground)]">
                  Click <b>Pick</b>, then hover elements in the embedded page to see a green outline. Click to select. Press <b>Esc</b> to cancel.
                </p>

                {selectedFeature === "dropdown" && (
                  <div className="space-y-4">
                    <SelectorInput
                      label="Dropdown <select> selector"
                      field="dropdownSelector"
                      placeholder="e.g. select#state"
                      helper="Pick the dropdown you want to iterate over. Leave blank to auto-detect."
                      optional
                    />
                    <SelectorInput
                      label="Apply / Search button selector"
                      field="applyButtonSelector"
                      placeholder="e.g. button:has-text('Search')"
                      helper="If the page needs an extra click after changing the dropdown, pick that button."
                      optional
                    />
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                        Max options (optional)
                      </label>
                      <input
                        type="number"
                        value={currentConfig.maxOptions || ""}
                        onChange={(e) => updateCurrentConfig({ maxOptions: e.target.value ? Number(e.target.value) : undefined })}
                        placeholder="e.g. 50"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 px-3 py-2 text-sm placeholder-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/10"
                      />
                    </div>
                  </div>
                )}

                {selectedFeature === "buttons" && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <label className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">Button/tab selectors</label>
                        <button
                          type="button"
                          onClick={() => startPick("buttonSelectors", "append")}
                          className="rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                        >
                          Add via Pick
                        </button>
                      </div>
                      {(Array.isArray(currentConfig.buttonSelectors) ? currentConfig.buttonSelectors : []).length === 0 ? (
                        <p className="text-sm text-[var(--muted-foreground)]">No selectors added yet. Use “Add via Pick” or leave blank for auto-detect.</p>
                      ) : (
                        <div className="space-y-2">
                          {(currentConfig.buttonSelectors as string[]).map((s: string, idx: number) => (
                            <div key={idx} className="flex items-center gap-2">
                              <code className="flex-1 rounded-md bg-[var(--muted)]/50 px-2 py-1 text-xs text-[var(--foreground)]">{s}</code>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCurrentConfig({
                                    buttonSelectors: (currentConfig.buttonSelectors as string[]).filter((_: string, i: number) => i !== idx),
                                  })
                                }
                                className="rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {selectedFeature === "search" && (
                  <div className="space-y-4">
                    <SelectorInput
                      label="Search input selector"
                      field="searchInputSelector"
                      placeholder="e.g. input[name='q']"
                      helper="Pick the search input. Leave blank to auto-detect."
                      optional
                    />
                    <SelectorInput
                      label="Submit button selector"
                      field="submitButtonSelector"
                      placeholder="e.g. button[type='submit']"
                      helper="Optional: pick a submit button if Enter doesn't work on the site."
                      optional
                    />

                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <label className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">Queries (one per line)</label>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentConfig({
                              queries: [
                                "Alabama",
                                "Alaska",
                                "Arizona",
                                "Arkansas",
                                "California",
                                "Colorado",
                                "Connecticut",
                                "Delaware",
                                "Florida",
                                "Georgia",
                                "Hawaii",
                                "Idaho",
                                "Illinois",
                                "Indiana",
                                "Iowa",
                                "Kansas",
                                "Kentucky",
                                "Louisiana",
                                "Maine",
                                "Maryland",
                                "Massachusetts",
                                "Michigan",
                                "Minnesota",
                                "Mississippi",
                                "Missouri",
                                "Montana",
                                "Nebraska",
                                "Nevada",
                                "New Hampshire",
                                "New Jersey",
                                "New Mexico",
                                "New York",
                                "North Carolina",
                                "North Dakota",
                                "Ohio",
                                "Oklahoma",
                                "Oregon",
                                "Pennsylvania",
                                "Rhode Island",
                                "South Carolina",
                                "South Dakota",
                                "Tennessee",
                                "Texas",
                                "Utah",
                                "Vermont",
                                "Virginia",
                                "Washington",
                                "West Virginia",
                                "Wisconsin",
                                "Wyoming",
                              ],
                            })
                          }
                          className="rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                        >
                          Use US states
                        </button>
                      </div>
                      <textarea
                        value={(Array.isArray(currentConfig.queries) ? currentConfig.queries : []).join("\n")}
                        onChange={(e) =>
                          updateCurrentConfig({
                            queries: e.target.value
                              .split(/\r?\n/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="pizza near me\ncoffee\n..."
                        className="h-28 w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 px-3 py-2 text-sm placeholder-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/10"
                      />
                    </div>
                  </div>
                )}

                {selectedFeature === "select" && (
                  <div className="space-y-4">
                    <SelectorInput
                      label="Container selector"
                      field="containerSelector"
                      placeholder="e.g. div[role='feed']"
                      helper="Pick the container holding the repeating cards/rows to extract. Leave blank to auto-detect."
                      optional
                    />
                  </div>
                )}

                {selectedFeature === "state-links" && (
                  <div className="space-y-4">
                    <SelectorInput
                      label="State link selector"
                      field="stateLinkSelector"
                      placeholder="e.g. a.state-link"
                      helper="Pick a link element that leads to a state page. Leave blank to auto-detect."
                      optional
                    />
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">Allowed states (optional, one per line)</label>
                      <textarea
                        value={(Array.isArray(currentConfig.allowedStates) ? currentConfig.allowedStates : []).join("\n")}
                        onChange={(e) =>
                          updateCurrentConfig({
                            allowedStates: e.target.value
                              .split(/\r?\n/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="California\nTexas\n..."
                        className="h-24 w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 px-3 py-2 text-sm placeholder-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/10"
                      />
                    </div>
                  </div>
                )}

                {selectedFeature === "pin-extract" && (
                  <div className="space-y-2">
                    <p className="text-sm text-[var(--muted-foreground)]">
                      Map pin extraction is fully automated. Navigate/zoom the map to the area you want, then click <b>Run Extraction</b>.
                    </p>
                  </div>
                )}

                <div className="mt-6 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartExtraction}
                    disabled={!!picker?.active}
                    className="flex-1 rounded-lg bg-[var(--primary)] py-2 text-sm font-semibold text-white shadow-md transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Run Extraction
                  </button>
                  <button
                    type="button"
                    onClick={clearCurrentConfig}
                    className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* STEP 4: PROCESSING */}
      {step === "processing" && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex min-h-[400px] flex-1 flex-col items-center justify-center">
          <div className="relative">
            <div className="h-16 w-16 animate-spin rounded-full border-4 border-neutral-100 border-t-[var(--primary)]"></div>
            <div className="absolute inset-0 flex items-center justify-center">
              <Database className="h-6 w-6 text-[var(--primary)]" />
            </div>
          </div>
          <h3 className="mt-6 text-xl font-bold text-[var(--foreground)]">Extracting Data...</h3>
          <p className="mt-2 text-[var(--muted-foreground)]">{progressMsg}</p>
          {typeof progressPct === "number" && <p className="mt-1 text-xs text-[var(--muted-foreground)]">{progressPct}%</p>}

          <div className="mt-6 flex items-center gap-2">
            <button
              onClick={handleCancel}
              className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Stop
            </button>
            <button
              onClick={() => setStep("results")}
              className="rounded-md bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-white hover:brightness-110"
            >
              View Partial Results
            </button>
          </div>
        </motion.div>
      )}

      {/* STEP 5: RESULTS (SPREADSHEET) */}
      {step === "results" && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex h-full flex-1 flex-col">
          <div className="mb-4 flex shrink-0 items-center justify-between">
            <button
              onClick={handleRestart}
              className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded"
            >
              <ChevronLeft className="h-4 w-4" />
              Start New Extraction
            </button>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 rounded-md border border-green-200 bg-green-50 px-2 py-1 text-xs font-medium text-green-600">
                <CheckCircle2 className="h-3 w-3" />
                Extraction Complete
              </span>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <SpreadsheetResult
              data={rows}
              onBack={handleRestart}
              onDownload={downloadCsv}
              onEmail={() => {
                emailCsv();
                showToast("Email action triggered for " + (typeof userEmail === "string" ? userEmail : "your email") + ".");
              }}
            />
          </div>
        </motion.div>
      )}
    </div>
  );
}

// --- Unified Dashboard View ---
function UnifiedScraperView({ userEmail, onRunningChange, registerControls }: { userEmail: string; onRunningChange?: (running: boolean) => void; registerControls?: (c: any) => void }) {
  return (
    <FeatureWorkflow
      title="Web Scraper Tools"
      description="Select a scraping method to begin data extraction."
      icon={Database}
      features={ALL_FEATURES}
      userEmail={userEmail}
      onRunningChange={onRunningChange}
      registerControls={registerControls}
    />
  );
}

// 1. Dashboard Container
function Dashboard({
  userEmail,
  projectName,
  members = [],
  onLogout,
  onNewProject,
}: {
  userEmail: string;
  projectName: string;
  members: string[];
  onLogout: () => void;
  onNewProject: () => void;
}) {
  const [sidebarPosition, setSidebarPosition] = useState<"left" | "right">("left");
  const [activeSection, setActiveSection] = useState<"home" | "scraper">("home");
  const [sidebarWidth, setSidebarWidth] = useState(CONSTANTS.SIDEBAR_DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const [scraperRunning, setScraperRunning] = useState(false);
  const scraperControlsRef = useRef<{ stop: () => void; reset: () => void } | null>(null);
  const [showLeaveModal, setShowLeaveModal] = useState<null | { target: "home" | "newProject" }>(null);

  const startResizing = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
  }, []);

  const resize = useCallback(
    (mouseMoveEvent: MouseEvent) => {
      if (isResizing) {
        let newWidth = mouseMoveEvent.clientX;
        if (sidebarPosition === "right") {
          newWidth = window.innerWidth - mouseMoveEvent.clientX;
        }

        if (newWidth < CONSTANTS.SIDEBAR_MIN_WIDTH) newWidth = CONSTANTS.SIDEBAR_MIN_WIDTH;
        if (newWidth > CONSTANTS.SIDEBAR_MAX_WIDTH) newWidth = CONSTANTS.SIDEBAR_MAX_WIDTH;

        setSidebarWidth(newWidth);
      }
    },
    [isResizing, sidebarPosition]
  );

  useEffect(() => {
    if (isResizing) {
      window.addEventListener("mousemove", resize);
      window.addEventListener("mouseup", stopResizing);
    }
    return () => {
      window.removeEventListener("mousemove", resize);
      window.removeEventListener("mouseup", stopResizing);
    };
  }, [isResizing, resize, stopResizing]);

  return (
    <div
      className={cn("flex h-screen bg-[var(--background)] text-[var(--foreground)]", sidebarPosition === "right" && "flex-row-reverse")}
      style={{ fontFamily: CONSTANTS.INTER_FONT_STACK }}
    >
      <aside
        className={cn(
          "hidden flex-col border-[var(--border)] bg-[#f7f7f5] md:flex relative group",
          sidebarPosition === "left" ? "border-r" : "border-l",
          !isResizing && "transition-all duration-300"
        )}
        style={{ width: sidebarWidth }}
      >
        {/* User / Workspace Switcher */}
        <div className="p-3">
          <button className="group flex w-full items-center gap-2 rounded-sm p-1 text-left transition-colors hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]">
            <NotionAvatar text={userEmail} className="h-5 w-5 rounded-[3px]" />
            <span className="flex-1 truncate text-sm font-medium text-[var(--foreground)]">{projectName}</span>
            <div className="flex items-center text-[var(--muted-foreground)]">
              <ChevronDown className="h-3 w-3 group-hover:text-[var(--foreground)]" />
            </div>
          </button>
        </div>

        {/* Quick Actions */}
        <div className="flex-1 space-y-6 overflow-y-auto px-2 py-1 scrollbar-hide">
          <div className="space-y-1">
            <button
              onClick={() => {
                if (scraperRunning) {
                  setShowLeaveModal({ target: "newProject" });
                  return;
                }
                onNewProject();
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium",
                "bg-[var(--primary)] text-white hover:opacity-95",
                "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2"
              )}
            >
              <span className="flex items-center gap-2">
                <Plus className="h-4 w-4" />
                New Project
              </span>
            </button>

            <SidebarItem icon={Search} label="Search" />
            <SidebarItem
              icon={Home}
              label="Home"
              isActive={activeSection === "home"}
              onClick={() => {
                if (scraperRunning) {
                  setShowLeaveModal({ target: "home" });
                  return;
                }
                setActiveSection("home");
              }}
            />
          </div>

          {/* Workspace Section */}
          <div className="space-y-0.5">
            <div className="px-3 py-1 text-[11px] font-semibold text-[var(--muted-foreground)]">Workspace</div>
            <SidebarItem icon={Database} label="Web Scraper" isActive={activeSection === "scraper"} onClick={() => setActiveSection("scraper")} />
            <SidebarItem icon={FileText} label="Data Exports" />
            <SidebarItem icon={Webhook} label="Integrations" />
            <SidebarItem icon={Settings} label="Settings & Members" />
          </div>

          {/* Private Section */}
          <div className="space-y-0.5">
            <div className="px-3 py-1 text-[11px] font-semibold text-[var(--muted-foreground)]">Private</div>
            <SidebarItem icon={LayoutTemplate} label="Templates" />
            <SidebarItem icon={Code2} label="My Drafts" />
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="space-y-0.5 border-t border-[var(--border)] p-2">
          <SidebarItem icon={Trash2} label="Trash" />
          <SidebarItem icon={HelpCircle} label="Help & Support" />

          <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-2">
            <button
              onClick={onLogout}
              className="flex flex-1 items-center gap-2 rounded-sm px-2 py-1 text-xs text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
            <button
              onClick={() => setSidebarPosition((prev) => (prev === "left" ? "right" : "left"))}
              className="rounded-sm p-1 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              title={sidebarPosition === "left" ? "Move to right" : "Move to left"}
              aria-label={sidebarPosition === "left" ? "Move sidebar to right" : "Move sidebar to left"}
            >
              {sidebarPosition === "left" ? <PanelRight className="h-3.5 w-3.5" /> : <PanelLeft className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Resize Handle */}
        <div
          className={cn(
            "absolute top-0 bottom-0 w-1 cursor-col-resize hover:bg-[var(--primary)] active:bg-[var(--primary)] transition-colors z-50 opacity-0 hover:opacity-100 active:opacity-100",
            sidebarPosition === "left" ? "-right-0.5" : "-left-0.5",
            isResizing && "bg-[var(--primary)] opacity-100"
          )}
          onMouseDown={startResizing}
        />
      </aside>

      <main className="relative flex h-screen flex-1 flex-col overflow-y-auto bg-[var(--background)]">
        <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--background)]/80 px-8 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="text-sm text-[var(--muted-foreground)]">Workspace</span>
            <span className="text-[var(--muted-foreground)]">/</span>
            <h1 className="text-sm font-medium text-[var(--foreground)]">{activeSection === "scraper" && "Web Scraper Tools"}</h1>
          </div>

          {/* Team Avatars & Actions */}
          <div className="flex items-center gap-4">
            {members.length > 0 && (
              <div className="flex items-center -space-x-2">
                {members.map((member, i) => (
                  <div className="relative" key={i}>
                    <motion.div
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: i * 0.1 }}
                      className="z-10 rounded-full ring-2 ring-[var(--background)]"
                    >
                      <NotionAvatar text={member} className="h-7 w-7 rounded-full text-[10px]" />
                    </motion.div>
                    <span className="absolute bottom-0 right-0 block h-2 w-2 animate-pulse rounded-full bg-green-500 ring-2 ring-white" />
                  </div>
                ))}
              </div>
            )}

            <div className="h-4 w-px bg-[var(--border)]"></div>

            <button className="text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* Home landing */}
          {activeSection === "home" && (
            <div className="p-6">
              <div className="max-w-3xl">
                <h1 className="text-2xl font-semibold text-[var(--foreground)]">Dashboard</h1>
                <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                  Choose a tool to start. You can keep extractions running in the background.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <button
                    onClick={() => setActiveSection("scraper")}
                    className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-sm hover:bg-[var(--muted)]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Database className="h-4 w-4" /> Web Scraper Tools
                      {scraperRunning && <span className="ml-2 inline-flex items-center rounded-full bg-[var(--muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">Running</span>}
                    </div>
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">
                      Extract data using dropdowns, search, buttons, state links, manual select, and more.
                    </div>
                  </button>

                  <div className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <FileText className="h-4 w-4" /> Data Exports
                    </div>
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">Coming soon.</div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Webhook className="h-4 w-4" /> Integrations
                    </div>
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">Coming soon.</div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Settings className="h-4 w-4" /> Settings & Members
                    </div>
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">Coming soon.</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/*
            Mount the scraper only when needed:
            - when user is on the scraper section
            - OR when an extraction is running (so it can continue in the background)

            This prevents a blank screen if the scraper view throws during initial mount
            before the user has configured anything.
          */}
          {(activeSection === "scraper" || scraperRunning) && (
            <div className={cn(activeSection === "scraper" ? "flex flex-1 flex-col" : "hidden")}>
              <UnifiedScraperView
                userEmail={userEmail}
                onRunningChange={setScraperRunning}
                registerControls={(c) => {
                  scraperControlsRef.current = c;
                }}
              />
            </div>
          )}


        </div>
      
        {/* Leave page modal */}
        {showLeaveModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 text-[var(--primary)]" />
                <div className="flex-1">
                  <div className="text-sm font-semibold text-[var(--foreground)]">Extraction in progress</div>
                  <div className="mt-1 text-sm text-[var(--muted-foreground)]">
                    Do you want to keep it running in the background or stop and exit?
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  onClick={() => setShowLeaveModal(null)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--muted)]/60"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const target = showLeaveModal.target;
                    setShowLeaveModal(null);
                    if (target === "home") {
                      setActiveSection("home");
                    } else {
                      onNewProject();
                    }
                  }}
                  className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--muted)]/40"
                >
                  Run in background
                </button>
                <button
                  onClick={() => {
                    const target = showLeaveModal.target;
                    setShowLeaveModal(null);
                    scraperControlsRef.current?.stop();
                    setScraperRunning(false);
                    if (target === "home") {
                      setActiveSection("home");
                    } else {
                      onNewProject();
                    }
                  }}
                  className="rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-medium text-white hover:opacity-95"
                >
                  Exit
                </button>
              </div>
            </div>
          </div>
        )}
</main>
    </div>
  );
}

// 2. Project Setup Component (same as your original)
function ProjectSetup({ userEmail, onComplete }: { userEmail: string; onComplete: (name: string, code: string, members: string[]) => void }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSolo, setIsSolo] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [memberError, setMemberError] = useState<string | null>(null);

  const firstName = useMemo(() => {
    if (!userEmail) return "User";
    const part = userEmail.split("@")[0];
    const n = part.split(/[._]/)[0];
    return n.charAt(0).toUpperCase() + n.slice(1);
  }, [userEmail]);

  const handleSubmit = async () => {
    setIsLoading(true);
    await new Promise((r) => setTimeout(r, 800));
    onComplete(name || "Untitled Project", code, isSolo ? [] : members);
  };

  const addMember = () => {
    const emailTrimmed = newMemberEmail.trim().toLowerCase();
    const currentUserEmail = userEmail.trim().toLowerCase();

    if (!emailTrimmed) {
      setMemberError("Please enter an email.");
      return;
    }

    const isValidSyntax = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed);
    if (!isValidSyntax) {
      setMemberError("Invalid email format.");
      return;
    }

    if (CONSTANTS.REQUIRE_SPECIFIC_DOMAIN) {
      if (!emailTrimmed.endsWith("@bain.com") && !emailTrimmed.endsWith("@bain.co")) {
        setMemberError("Please use a @bain.com or @bain.co email.");
        return;
      }
    }

    if (emailTrimmed === currentUserEmail) {
      setMemberError("You are already the workspace owner.");
      return;
    }

    if (members.includes(emailTrimmed)) {
      setMemberError("Member already added.");
      return;
    }

    setMembers([...members, emailTrimmed]);
    setNewMemberEmail("");
    setMemberError(null);
    setIsAddingMember(false);
  };

  const isFormComplete = name.trim() && code.trim() && (isSolo || members.length > 0);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: "spring", damping: 20, stiffness: 300 }}
      className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-xl"
    >
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="mb-8">
        <h1 className="mb-1 text-lg text-[var(--muted-foreground)]" style={{ fontFamily: "Domine, serif", fontWeight: 500 }}>
          Welcome, {firstName}
        </h1>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">Create your workspace</h2>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">Set up your project and invite your team.</p>
      </motion.div>

      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="flex w-full gap-4">
          <div className="flex-[2] space-y-2">
            <label htmlFor="project-name" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
              Project Name
            </label>
            <input
              id="project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Project Specter"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm placeholder-[var(--muted-foreground)] outline-none transition-all duration-200 ease-out focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/10"
              autoFocus
              autoComplete="off"
            />
          </div>

          <div className="flex-1 space-y-2">
            <label htmlFor="case-code" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              <Hash className="h-3.5 w-3.5 text-violet-600" />
              Case Code
            </label>
            <input
              id="case-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. KJ09"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm placeholder-[var(--muted-foreground)] outline-none transition-all duration-200 ease-out focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/10"
              autoComplete="off"
            />
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              <Users className="h-3.5 w-3.5 text-indigo-600" />
              Team Members
            </span>

            <motion.label whileHover={{ scale: 1.05 }} className="flex cursor-pointer select-none items-center gap-2 text-xs text-[var(--muted-foreground)] transition-all duration-200 ease-out hover:text-[var(--foreground)]">
              <div
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-[4px] border transition-all duration-200 ease-out",
                  isSolo ? "bg-[var(--primary)] border-[var(--primary)]" : "border-[var(--muted-foreground)] hover:border-[var(--primary)]/50"
                )}
              >
                {isSolo && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
              </div>
              <input
                type="checkbox"
                checked={isSolo}
                onChange={(e) => {
                  setIsSolo(e.target.checked);
                  if (e.target.checked) {
                    setIsAddingMember(false);
                    setMembers([]);
                  }
                }}
                className="sr-only"
              />
              Individual
            </motion.label>
          </div>

          {!isSolo && members.length > 0 && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap gap-2">
              {members.map((member) => (
                <motion.div
                  key={member}
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--card)] py-1 pl-1 pr-2 text-xs font-medium text-[var(--foreground)] shadow-sm"
                >
                  <NotionAvatar text={member} className="h-5 w-5 rounded-full" />
                  <span>
                    {member
                      .split("@")[0]
                      .split(/[._]/)
                      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                      .join(" ")}
                  </span>
                  <motion.button whileHover={{ scale: 1.2 }} onClick={() => setMembers(members.filter((m) => m !== member))} className="ml-1 text-[var(--muted-foreground)] hover:text-red-500" aria-label={`Remove ${member}`}>
                    <X className="h-3.5 w-3.5" />
                  </motion.button>
                </motion.div>
              ))}
            </motion.div>
          )}

          {!isSolo && (
            <div className="space-y-2">
              {!isAddingMember ? (
                <motion.button whileHover={{ x: 4 }} onClick={() => setIsAddingMember(true)} className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 transition-all duration-200 ease-out hover:text-indigo-700">
                  <Plus className="h-3.5 w-3.5" />
                  Add Team Member
                </motion.button>
              ) : (
                <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm">
                  <input
                    value={newMemberEmail}
                    onChange={(e) => {
                      setNewMemberEmail(e.target.value);
                      if (memberError) setMemberError(null);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && addMember()}
                    placeholder="e.g. kavyansh.jain@bain.com"
                    className="w-full bg-transparent text-sm placeholder-[var(--muted-foreground)] focus:outline-none"
                    autoFocus
                    autoComplete="email"
                  />
                  {memberError && (
                    <motion.p initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-1 text-xs text-red-600">
                      <AlertCircle className="h-3 w-3" />
                      {memberError}
                    </motion.p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <motion.button whileHover={{ scale: 1.05 }} onClick={addMember} className="flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--primary-foreground)] transition-all duration-200 ease-out hover:brightness-110">
                      <Plus className="h-3 w-3" />
                      Add
                    </motion.button>
                    <button
                      onClick={() => {
                        setIsAddingMember(false);
                        setNewMemberEmail("");
                        setMemberError(null);
                      }}
                      className="text-xs text-[var(--muted-foreground)] transition-all duration-200 ease-out hover:text-[var(--foreground)]"
                    >
                      Cancel
                    </button>
                  </div>
                </motion.div>
              )}
            </div>
          )}
        </motion.div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleSubmit}
          disabled={!isFormComplete || isLoading}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className={cn(
            "inline-flex w-full items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2",
            !isFormComplete || isLoading
              ? "cursor-not-allowed bg-[var(--muted)] text-[var(--muted-foreground)]"
              : "bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm hover:brightness-110 hover:shadow"
          )}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Creating...
            </>
          ) : (
            <>
              Create Project
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </motion.button>
      </div>
    </motion.div>
  );
}

// 3. Main Login Page
export default function App() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectMembers, setProjectMembers] = useState<string[]>([]);
  const [currentView, setCurrentView] = useState<"login" | "setup" | "dashboard">("login");

  const emailTrimmed = email.trim();
  const hasEmail = emailTrimmed.length > 0;

  const validationError = useMemo(() => {
    if (!hasEmail) return null;
    const isValidSyntax = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed);
    if (!isValidSyntax) return "That email doesn't look valid.";
    const lower = emailTrimmed.toLowerCase();
    if (CONSTANTS.REQUIRE_SPECIFIC_DOMAIN) {
      if (!lower.endsWith("@bain.com") && !lower.endsWith("@bain.co")) {
        return "Please use your @bain.com or @bain.co email address.";
      }
    }
    return null;
  }, [emailTrimmed, hasEmail]);

  const emailOk = hasEmail && !validationError;

  async function handleContinue() {
    if (!hasEmail) {
      setError("Please enter your email.");
      return;
    }
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    try {
      setBusy(true);
      await new Promise((r) => setTimeout(r, 600));
      setCurrentView("setup");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (error) setError(null);
  }, [email]);

  if (currentView === "dashboard") {
    return (
      <>
        <style>{`
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Domine:wght@500&display=swap');
          :root {
            --background: #ffffff;
            --foreground: #252525;
            --card: #ffffff;
            --card-foreground: #252525;
            --primary: #4f46e5;
            --primary-foreground: #ffffff;
            --secondary: #f8fafc;
            --secondary-foreground: #334155;
            --muted: #f7f7f5;
            --muted-foreground: #737373;
            --accent: #d97706;
            --accent-foreground: #ffffff;
            --destructive: #ef4444;
            --destructive-foreground: #ffffff;
            --border: #e9e9e8;
            --input: #e9e9e8;
            --ring: #4f46e5;
            --success: #16a34a;
            --success-foreground: #ffffff;
          }
        `}</style>
        <Dashboard
          userEmail={email}
          projectName={projectName}
          members={projectMembers}
          onLogout={() => {
            setCurrentView("login");
            setEmail("");
            setProjectMembers([]);
            setProjectName("");
          }}
          onNewProject={() => {
            setCurrentView("setup");
            setProjectName("");
            setProjectMembers([]);
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]" style={{ fontFamily: CONSTANTS.INTER_FONT_STACK }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Domine:wght@500&display=swap');
        :root {
          --background: #ffffff;
          --foreground: #252525;
          --card: #ffffff;
          --card-foreground: #252525;
          --primary: #4f46e5;
          --primary-foreground: #ffffff;
          --secondary: #f8fafc;
          --secondary-foreground: #334155;
          --muted: #f7f7f5;
          --muted-foreground: #737373;
          --accent: #d97706;
          --accent-foreground: #ffffff;
          --destructive: #ef4444;
          --destructive-foreground: #ffffff;
          --border: #e9e9e8;
          --input: #e9e9e8;
          --ring: #4f46e5;
          --success: #16a34a;
          --success-foreground: #ffffff;
        }
      `}</style>

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-6">
        <header className="py-8">
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-lg font-bold text-[var(--foreground)]">WebScrape</span>
            </div>

            <motion.button
              whileHover={{ scale: 1.05 }}
              className="group inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[var(--muted-foreground)] transition-all duration-200 ease-out hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <Globe className="h-4 w-4" />
              <span>English (US)</span>
              <ChevronDown className="h-3 w-3 opacity-50 transition-opacity group-hover:opacity-100" />
            </motion.button>
          </motion.div>
        </header>

        <main className="flex flex-1 items-center justify-center pb-16">
          <AnimatePresence mode="wait">
            {currentView === "login" ? (
              <motion.div
                key="login"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                className="w-full max-w-md"
              >
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="mb-8">
                  <h1 className="mb-2 text-5xl font-bold tracking-tight text-[var(--foreground)]">Your scraping workspace.</h1>
                  <p className="text-xl text-[var(--muted-foreground)]">Log in to your scraper account</p>
                </motion.div>

                <div className="mb-8 h-px w-full bg-gradient-to-r from-transparent via-[var(--border)] to-transparent" />

                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="space-y-6">
                  <div className="space-y-2">
                    <label htmlFor="email" className="text-sm font-semibold text-[var(--foreground)]">Email</label>
                    <input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleContinue()}
                      placeholder="Enter your Bain email address"
                      autoComplete="email"
                      className={cn(
                        "w-full rounded-lg border bg-[var(--card)] px-4 py-3 text-sm placeholder-[var(--muted-foreground)] transition-all duration-200 ease-out focus:outline-none",
                        error
                          ? "border-[var(--destructive)] focus:ring-2 focus:ring-[var(--destructive)]/20"
                          : "border-[var(--border)] focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20"
                      )}
                    />
                    <p className="text-xs text-[var(--muted-foreground)]">Use your organization email to collaborate with teammates</p>
                  </div>

                  <AnimatePresence>
                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex items-center gap-3 rounded-lg border border-[var(--destructive)]/20 bg-[var(--destructive)]/10 px-4 py-3"
                      >
                        <AlertCircle className="h-4 w-4 flex-shrink-0 text-[var(--destructive)]" />
                        <p className="text-sm font-medium text-[var(--destructive)]">{error}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <motion.button
                    whileHover={{ scale: emailOk ? 1.02 : 1 }}
                    whileTap={{ scale: emailOk ? 0.98 : 1 }}
                    onClick={handleContinue}
                    disabled={busy || !emailOk}
                    className={cn(
                      "inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                      !emailOk || busy
                        ? "cursor-not-allowed bg-[var(--muted)] text-[var(--muted-foreground)]"
                        : "bg-[var(--primary)] text-[var(--primary-foreground)] shadow-lg hover:brightness-110 hover:shadow-xl"
                    )}
                  >
                    {busy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Continuing...
                      </>
                    ) : (
                      <>
                        Continue
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </motion.button>
                </motion.div>

                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-10 text-center text-xs leading-relaxed text-[var(--muted-foreground)]">
                  <span>By continuing, you acknowledge that you understand</span>
                  <br />
                  <span>
                    and agree to the{" "}
                    <a className="text-[var(--primary)] hover:underline" href="#">
                      Terms & Conditions
                    </a>{" "}
                    and{" "}
                    <a className="text-[var(--primary)] hover:underline" href="#">
                      Privacy Policy
                    </a>
                    .
                  </span>
                </motion.p>

                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-12 text-center text-xs text-[var(--muted-foreground)]">
                  © 2026 WebScrape
                </motion.div>
              </motion.div>
            ) : (
              <ProjectSetup
                key="setup"
                userEmail={email}
                onComplete={(name, code, members) => {
                  const displayName = code ? `${name}_${code}` : name;
                  setProjectName(displayName);
                  setProjectMembers(members);
                  setCurrentView("dashboard");
                }}
              />
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
