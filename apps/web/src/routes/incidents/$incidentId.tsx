import {
  hasMinimumRole,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUS_TRANSITIONS,
  type IncidentDetailResponse,
  type IncidentSeverity,
  type IncidentStatus,
} from '@flarewatch/contracts';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  Clock,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { SeverityBadge, StatusBadge } from '@/components/badges';
import { ErrorPanel } from '@/components/error-panel';
import {
  addIncidentNote,
  ApiClientError,
  fetchMe,
  getIncidentDetail,
  listWorkspaceMembers,
  transitionIncidentStatus,
  updateIncident,
} from '@/lib/api-client';
import {
  formatDurationBetween,
  formatRelativeTime,
  formatTimestamp,
  transitionActionLabel,
} from '@/lib/format';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/incidents/$incidentId')({
  component: IncidentWarRoomPage,
});

function IncidentWarRoomPage() {
  const { incidentId } = Route.useParams();
  const queryClient = useQueryClient();
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const authQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchMe,
    staleTime: 60_000,
  });

  const detailQueryKey = ['incidents', 'detail', incidentId] as const;
  const detailQuery = useQuery({
    queryKey: detailQueryKey,
    queryFn: () => getIncidentDetail(incidentId),
  });

  const membersQuery = useQuery({
    queryKey: ['workspace', 'members'],
    queryFn: listWorkspaceMembers,
  });

  const canRespond = authQuery.data
    ? hasMinimumRole(authQuery.data.activeWorkspace.role, 'responder')
    : false;

  const transitionMutation = useMutation({
    mutationFn: (nextStatus: IncidentStatus) =>
      transitionIncidentStatus(incidentId, { status: nextStatus }),
    onMutate: async (nextStatus) => {
      setActionError(null);
      await queryClient.cancelQueries({ queryKey: detailQueryKey });
      const previous =
        queryClient.getQueryData<IncidentDetailResponse>(detailQueryKey);

      if (previous) {
        queryClient.setQueryData<IncidentDetailResponse>(detailQueryKey, {
          ...previous,
          incident: {
            ...previous.incident,
            status: nextStatus,
          },
          allowedTransitions: [...INCIDENT_STATUS_TRANSITIONS[nextStatus]],
        });
      }

      return { previous };
    },
    onError: (error, _nextStatus, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailQueryKey, context.previous);
      }
      setActionError(
        error instanceof ApiClientError
          ? error.message
          : 'Failed to update status.',
      );
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: detailQueryKey });
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const updateMetaMutation = useMutation({
    mutationFn: (input: {
      severity?: IncidentSeverity;
      assigneeId?: string | null;
    }) => updateIncident(incidentId, input),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: detailQueryKey });
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
    },
    onError: (error) => {
      setActionError(
        error instanceof ApiClientError
          ? error.message
          : 'Failed to update incident.',
      );
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: (message: string) => addIncidentNote(incidentId, { message }),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: detailQueryKey });
    },
    onError: (error) => {
      setActionError(
        error instanceof ApiClientError
          ? error.message
          : 'Failed to post note.',
      );
    },
  });

  const noteForm = useForm({
    defaultValues: {
      message: '',
    },
    onSubmit: async ({ value }) => {
      const trimmed = value.message.trim();
      if (!trimmed) return;
      await addNoteMutation.mutateAsync(trimmed);
      noteForm.reset();
    },
  });

  if (detailQuery.isLoading) {
    return (
      <div className="p-12 text-center text-sm text-slate-400">
        Loading incident war room…
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-4">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Incidents
        </Link>
        <ErrorPanel
          title="Incident unavailable"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Incident could not be loaded.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    );
  }

  const { incident, allowedTransitions, alerts, events } = detailQuery.data;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="space-y-4">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Incidents
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-sm font-bold text-slate-300">
                INC-{incident.incidentNumber}
              </span>
              <SeverityBadge severity={incident.severity} />
              <StatusBadge status={incident.status} />
              <span className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-xs text-slate-300">
                {incident.serviceName}
              </span>
            </div>

            <h1 className="text-xl font-bold tracking-tight text-white">
              {incident.title}
            </h1>

            {incident.description && (
              <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
                {incident.description}
              </p>
            )}
          </div>

          {canRespond && allowedTransitions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {allowedTransitions.map((nextStatus) => (
                <button
                  key={nextStatus}
                  type="button"
                  disabled={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate(nextStatus)}
                  className={cn(
                    'rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50',
                    nextStatus === 'resolved'
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : nextStatus === 'acknowledged'
                        ? 'bg-orange-500 text-slate-950 hover:bg-orange-400'
                        : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700',
                  )}
                >
                  {transitionActionLabel(incident.status, nextStatus)}
                </button>
              ))}
            </div>
          )}
        </div>

        {actionError && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {actionError}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Column: Timeline + Responder Notes */}
        <div className="space-y-6 lg:col-span-2">
          {/* Timeline */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/50">
            <div className="border-b border-slate-800 px-5 py-4">
              <h2 className="text-sm font-semibold text-white">
                Activity Timeline
              </h2>
            </div>

            {events.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No activity recorded yet.
              </div>
            ) : (
              <ol className="divide-y divide-slate-800/70">
                {events.map((event) => (
                  <li key={event.id} className="flex gap-3.5 px-5 py-4">
                    <div
                      className={cn(
                        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs',
                        event.eventType === 'note_added'
                          ? 'border-orange-500/40 bg-orange-500/15 text-orange-300'
                          : event.eventType === 'status_changed'
                            ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                            : event.eventType === 'alert_attached'
                              ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                              : 'border-slate-700 bg-slate-800 text-slate-300',
                      )}
                    >
                      {event.eventType === 'note_added' ? (
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                      ) : event.eventType === 'alert_attached' ? (
                        <Bell className="h-3.5 w-3.5" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-200">
                          {event.actorName ?? 'Flarewatch Automation'}
                        </span>
                        <span
                          title={formatTimestamp(event.createdAt)}
                          className="text-[11px] text-slate-500"
                        >
                          {formatRelativeTime(event.createdAt)}
                        </span>
                      </div>
                      {event.message && (
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                          {event.message}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {canRespond && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void noteForm.handleSubmit();
                }}
                className="border-t border-slate-800 bg-slate-900/80 p-4"
              >
                <noteForm.Field name="message">
                  {(field) => (
                    <div className="space-y-2.5">
                      <textarea
                        rows={2}
                        placeholder="Post an investigation update, root cause note, or mitigation step…"
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={
                            addNoteMutation.isPending ||
                            !field.state.value.trim()
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-white disabled:opacity-40"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {addNoteMutation.isPending
                            ? 'Posting…'
                            : 'Post Update'}
                        </button>
                      </div>
                    </div>
                  )}
                </noteForm.Field>
              </form>
            )}
          </section>

          {/* Attached Alerts */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/50">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h2 className="text-sm font-semibold text-white">
                Attached Alerts ({alerts.length})
              </h2>
              {incident.dedupKey && (
                <span className="font-mono text-xs text-slate-400">
                  dedup_key: {incident.dedupKey}
                </span>
              )}
            </div>

            {alerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Declared manually — no inbound alerts attached.
              </div>
            ) : (
              <ul className="divide-y divide-slate-800/70">
                {alerts.map((alert) => {
                  const expanded = expandedAlertId === alert.id;
                  return (
                    <li key={alert.id} className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAlertId(expanded ? null : alert.id)
                        }
                        className="flex w-full items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <SeverityBadge severity={alert.severity} />
                            <span className="truncate text-sm font-medium text-slate-100">
                              {alert.summary}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {alert.source ?? 'webhook'} · {alert.action} ·{' '}
                            {formatTimestamp(alert.receivedAt)}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-orange-400">
                          {expanded ? 'Hide JSON' : 'Inspect'}
                        </span>
                      </button>

                      {expanded && (
                        <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-300">
                          {JSON.stringify(alert.payload, null, 2)}
                        </pre>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Sidebar: Controls & Telemetry */}
        <aside className="space-y-4">
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Incident Details
            </h2>

            <div>
              <label
                htmlFor="warroom-severity"
                className="block text-xs font-medium text-slate-400"
              >
                Severity
              </label>
              <select
                id="warroom-severity"
                disabled={!canRespond || updateMetaMutation.isPending}
                value={incident.severity}
                onChange={(event) =>
                  updateMetaMutation.mutate({
                    severity: event.target.value as IncidentSeverity,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              >
                {INCIDENT_SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="warroom-assignee"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-400"
              >
                <User className="h-3.5 w-3.5" />
                Incident Commander
              </label>
              <select
                id="warroom-assignee"
                disabled={!canRespond || updateMetaMutation.isPending}
                value={incident.assigneeId ?? ''}
                onChange={(event) =>
                  updateMetaMutation.mutate({
                    assigneeId: event.target.value || null,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              >
                <option value="">Unassigned</option>
                {(membersQuery.data?.items ?? []).map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name} ({member.role})
                  </option>
                ))}
              </select>
            </div>

            <dl className="space-y-2.5 border-t border-slate-800 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  Duration
                </dt>
                <dd className="font-mono font-medium text-slate-200">
                  {formatDurationBetween(
                    incident.triggeredAt,
                    incident.resolvedAt,
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Time to Acknowledge</dt>
                <dd className="font-mono font-medium text-slate-200">
                  {incident.acknowledgedAt
                    ? formatDurationBetween(
                        incident.triggeredAt,
                        incident.acknowledgedAt,
                      )
                    : 'Pending'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Triggered</dt>
                <dd className="text-slate-300">
                  {formatTimestamp(incident.triggeredAt)}
                </dd>
              </div>
              {incident.resolvedAt && (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-400">Resolved</dt>
                  <dd className="text-emerald-300">
                    {formatTimestamp(incident.resolvedAt)}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
