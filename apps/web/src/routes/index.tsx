import { hasMinimumRole } from '@flarewatch/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Flame,
  Server,
  Zap,
} from 'lucide-react';
import { SeverityBadge, StatusBadge } from '@/components/badges';
import { ErrorPanel } from '@/components/error-panel';
import {
  fetchMe,
  listIncidents,
  listServices,
  transitionIncidentStatus,
} from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/')({
  component: OverviewPage,
});

function OverviewPage() {
  const queryClient = useQueryClient();

  const authQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchMe,
    staleTime: 60_000,
  });

  const incidentsQuery = useQuery({
    queryKey: ['incidents', { page: 1, pageSize: 50 }],
    queryFn: () => listIncidents({ page: 1, pageSize: 50 }),
  });

  const servicesQuery = useQuery({
    queryKey: ['services'],
    queryFn: listServices,
  });

  const quickAckMutation = useMutation({
    mutationFn: (incidentId: string) =>
      transitionIncidentStatus(incidentId, { status: 'acknowledged' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const canRespond = authQuery.data
    ? hasMinimumRole(authQuery.data.activeWorkspace.role, 'responder')
    : false;

  const allIncidents = incidentsQuery.data?.items ?? [];
  const activeIncidents = allIncidents.filter((i) => i.status !== 'resolved');
  const triggeredCount = activeIncidents.filter(
    (i) => i.status === 'triggered',
  ).length;
  const sev1Count = activeIncidents.filter((i) => i.severity === 'sev1').length;
  const servicesList = servicesQuery.data?.items ?? [];
  const impactedServiceCount = servicesList.filter(
    (s) => s.openIncidentCount > 0,
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Operations Overview
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Real-time incident status across{' '}
            <span className="text-slate-200">
              {authQuery.data?.activeWorkspace.name}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/simulator"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            <Zap className="h-3.5 w-3.5 text-orange-400" />
            Trigger Test Alert
          </Link>
          <Link
            to="/incidents"
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-orange-400"
          >
            View All Incidents
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Triggered (Unacknowledged)"
          value={triggeredCount}
          icon={Bell}
          tone={triggeredCount > 0 ? 'danger' : 'neutral'}
        />
        <MetricCard
          label="Active Incidents"
          value={activeIncidents.length}
          icon={AlertTriangle}
          tone={activeIncidents.length > 0 ? 'warning' : 'success'}
        />
        <MetricCard
          label="Open SEV1 Critical"
          value={sev1Count}
          icon={Flame}
          tone={sev1Count > 0 ? 'danger' : 'neutral'}
        />
        <MetricCard
          label="Monitored Services"
          value={servicesList.length}
          sublabel={
            impactedServiceCount > 0
              ? `${impactedServiceCount} impacted`
              : 'All operational'
          }
          icon={Server}
          tone={impactedServiceCount > 0 ? 'warning' : 'success'}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Active Incidents Queue */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="text-sm font-semibold text-white">
              Active Incidents
            </h2>
            <Link
              to="/incidents"
              className="text-xs font-medium text-orange-400 hover:text-orange-300"
            >
              Open queue →
            </Link>
          </div>

          {incidentsQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-slate-400">
              Loading incidents…
            </div>
          ) : incidentsQuery.isError ? (
            <div className="p-5">
              <ErrorPanel
                title="Failed to load incidents"
                message={incidentsQuery.error.message}
                onRetry={() => void incidentsQuery.refetch()}
              />
            </div>
          ) : activeIncidents.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <p className="mt-3 text-sm font-medium text-white">
                All clear — no open incidents
              </p>
              <p className="mt-1 text-xs text-slate-400">
                All monitored services are operating normally.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {activeIncidents.slice(0, 8).map((incident) => (
                <li
                  key={incident.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-slate-900/80"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-400">
                        INC-{incident.incidentNumber}
                      </span>
                      <SeverityBadge severity={incident.severity} />
                      <StatusBadge status={incident.status} />
                      {incident.alertCount > 1 && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                          {incident.alertCount} alerts
                        </span>
                      )}
                    </div>
                    <Link
                      to="/incidents/$incidentId"
                      params={{ incidentId: incident.id }}
                      className="block truncate text-sm font-medium text-white hover:text-orange-400"
                    >
                      {incident.title}
                    </Link>
                    <p className="text-xs text-slate-400">
                      {incident.serviceName} · triggered{' '}
                      {formatRelativeTime(incident.triggeredAt)}
                      {incident.assigneeName
                        ? ` · assigned to ${incident.assigneeName}`
                        : ' · unassigned'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {canRespond && incident.status === 'triggered' && (
                      <button
                        type="button"
                        disabled={quickAckMutation.isPending}
                        onClick={() => quickAckMutation.mutate(incident.id)}
                        className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/25"
                      >
                        Acknowledge
                      </button>
                    )}
                    <Link
                      to="/incidents/$incidentId"
                      params={{ incidentId: incident.id }}
                      className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                    >
                      War Room
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Service Health */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="text-sm font-semibold text-white">Service Health</h2>
            <Link
              to="/services"
              className="text-xs font-medium text-orange-400 hover:text-orange-300"
            >
              Manage →
            </Link>
          </div>

          {servicesQuery.isLoading ? (
            <div className="p-6 text-center text-sm text-slate-400">
              Loading services…
            </div>
          ) : servicesQuery.isError ? (
            <div className="p-5">
              <ErrorPanel
                title="Failed to load services"
                message={servicesQuery.error.message}
                onRetry={() => void servicesQuery.refetch()}
              />
            </div>
          ) : servicesList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No services registered yet.{' '}
              <Link
                to="/services"
                className="font-medium text-orange-400 hover:underline"
              >
                Add a service
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {servicesList.map((service) => {
                const impacted = service.openIncidentCount > 0;
                return (
                  <li
                    key={service.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <Link
                        to="/incidents"
                        search={{ serviceId: service.id }}
                        className="block truncate text-sm font-medium text-slate-100 hover:text-orange-400"
                      >
                        {service.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {service.integrationCount}{' '}
                        {service.integrationCount === 1
                          ? 'integration'
                          : 'integrations'}
                      </p>
                    </div>

                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                        impacted
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          impacted ? 'bg-rose-400' : 'bg-emerald-400',
                        )}
                      />
                      {impacted
                        ? `${service.openIncidentCount} open`
                        : 'Operational'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function MetricCard(props: {
  label: string;
  value: number;
  sublabel?: string;
  icon: typeof Bell;
  tone: 'danger' | 'warning' | 'success' | 'neutral';
}) {
  const Icon = props.icon;
  const iconStyle = {
    danger: 'bg-rose-500/15 text-rose-400 ring-rose-500/30',
    warning: 'bg-amber-500/15 text-amber-400 ring-amber-500/30',
    success: 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30',
    neutral: 'bg-slate-800 text-slate-300 ring-slate-700',
  }[props.tone];

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">
          {props.label}
        </span>
        <span
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-lg ring-1',
            iconStyle,
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight text-white">
          {props.value}
        </span>
        {props.sublabel && (
          <span className="text-xs text-slate-400">{props.sublabel}</span>
        )}
      </div>
    </div>
  );
}
