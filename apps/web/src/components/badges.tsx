import type {
  IncidentSeverity,
  IncidentStatus,
  WorkspaceRole,
} from '@flarewatch/contracts';
import { cn } from '@/lib/utils';

const SEVERITY_STYLES: Record<IncidentSeverity, string> = {
  sev1: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  sev2: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  sev3: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  sev4: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
};

const STATUS_STYLES: Record<
  IncidentStatus,
  { badge: string; dot: string; label: string }
> = {
  triggered: {
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
    dot: 'bg-rose-400 animate-pulse',
    label: 'Triggered',
  },
  acknowledged: {
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    dot: 'bg-amber-400',
    label: 'Acknowledged',
  },
  investigating: {
    badge: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
    dot: 'bg-sky-400',
    label: 'Investigating',
  },
  mitigated: {
    badge: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200',
    dot: 'bg-indigo-400',
    label: 'Mitigated',
  },
  resolved: {
    badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    dot: 'bg-emerald-400',
    label: 'Resolved',
  },
};

export function SeverityBadge(props: {
  severity: IncidentSeverity;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide',
        SEVERITY_STYLES[props.severity],
        props.className,
      )}
    >
      {props.severity}
    </span>
  );
}

export function StatusBadge(props: {
  status: IncidentStatus;
  className?: string;
}) {
  const style = STATUS_STYLES[props.status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        style.badge,
        props.className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
      {style.label}
    </span>
  );
}

export function RoleBadge(props: { role: WorkspaceRole }) {
  return (
    <span className="inline-flex items-center rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
      {props.role}
    </span>
  );
}
