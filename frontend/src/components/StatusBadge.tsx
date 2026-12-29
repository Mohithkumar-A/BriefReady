import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CircleDashed,
  HelpCircle,
  MessageSquareQuote,
  PenLine,
  UserCheck,
} from "lucide-react";
import { EffectiveStatus, Priority, SourceAttribution } from "@/lib/schema";

export function StatusBadge({
  status,
  hasConflict = false,
  compact = false,
}: {
  status: EffectiveStatus;
  hasConflict?: boolean;
  compact?: boolean;
}) {
  if (hasConflict) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${compact ? "py-0" : ""}`}
        style={{
          color: "var(--danger)",
          backgroundColor: "var(--danger-bg)",
          borderColor: "var(--danger-border)",
        }}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        Conflict
      </span>
    );
  }

  if (status === "confirmed") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${compact ? "py-0" : ""}`}
        style={{
          color: "var(--ok)",
          backgroundColor: "var(--ok-bg)",
          borderColor: "var(--ok-border)",
        }}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        Confirmed
      </span>
    );
  }

  if (status === "unclear") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${compact ? "py-0" : ""}`}
        style={{
          color: "var(--warn)",
          backgroundColor: "var(--warn-bg)",
          borderColor: "var(--warn-border)",
        }}
      >
        <HelpCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        Unclear
      </span>
    );
  }

  if (status === "ruled_out") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${compact ? "py-0" : ""}`}
        style={{
          color: "var(--muted-status)",
          backgroundColor: "var(--muted-status-bg)",
          borderColor: "var(--muted-status-border)",
        }}
      >
        <Ban className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        Ruled out
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${compact ? "py-0" : ""}`}
      style={{
        color: "var(--text-sec)",
        backgroundColor: "rgba(166, 168, 173, 0.08)",
        borderColor: "var(--border-strong)",
      }}
    >
      <CircleDashed className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      Missing
    </span>
  );
}

export function SourceBadge({ source }: { source: SourceAttribution }) {
  const Icon =
    source === "Quoted from the request"
      ? MessageSquareQuote
      : source === "Confirmed by the client"
        ? UserCheck
        : PenLine;

  const isClient =
    source === "Quoted from the request" || source === "Confirmed by the client";

  return (
    <span
      className="inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{
        color: isClient ? "var(--text-soft)" : "var(--accent-light)",
        backgroundColor: isClient
          ? "rgba(255, 255, 255, 0.04)"
          : "rgba(198, 166, 100, 0.1)",
        borderColor: isClient ? "var(--border)" : "var(--warn-border)",
      }}
    >
      <Icon className="h-3 w-3 shrink-0" strokeWidth={1.75} />
      {source}
    </span>
  );
}

export function PriorityTag({ priority }: { priority: Priority }) {
  const label =
    priority === "high" ? "High" : priority === "medium" ? "Medium" : "Low";
  const color =
    priority === "high"
      ? "var(--text-soft)"
      : priority === "medium"
        ? "var(--text-sec)"
        : "var(--text-dim)";
  return (
    <span
      className="text-xs font-medium"
      style={{ color }}
      title={`${label} priority decision`}
    >
      {label} priority
    </span>
  );
}
