import type { IncidentStatus } from '@flarewatch/contracts';

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const absSeconds = Math.max(0, Math.floor(diffMs / 1000));

  if (absSeconds < 60) {
    return `${absSeconds}s ago`;
  }
  const minutes = Math.floor(absSeconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatDurationBetween(
  startIso: string,
  endIso?: string | null,
): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const totalSeconds = Math.max(0, Math.floor((end - start) / 1000));

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export function formatTimestamp(isoDate: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(isoDate));
}

export function transitionActionLabel(
  from: IncidentStatus,
  to: IncidentStatus,
): string {
  if (from === 'resolved' && to === 'investigating') {
    return 'Reopen Incident';
  }
  switch (to) {
    case 'acknowledged':
      return 'Acknowledge';
    case 'investigating':
      return 'Investigate';
    case 'mitigated':
      return 'Mark Mitigated';
    case 'resolved':
      return 'Resolve';
    default:
      return to;
  }
}
