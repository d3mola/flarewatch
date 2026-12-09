import {
  hasMinimumRole,
  INCIDENT_SEVERITIES,
  INCIDENT_SORT_FIELDS,
  INCIDENT_STATUSES,
  ListIncidentsQuerySchema,
  type IncidentSeverity,
  type IncidentSortField,
  type IncidentStatus,
  type IncidentSummary,
  type ListIncidentsResponse,
} from '@flarewatch/contracts';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { SeverityBadge, StatusBadge } from '@/components/badges';
import { ErrorPanel } from '@/components/error-panel';
import {
  ApiClientError,
  createIncident,
  fetchMe,
  listIncidents,
  listServices,
  transitionIncidentStatus,
} from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/format';

export const Route = createFileRoute('/incidents/')({
  validateSearch: ListIncidentsQuerySchema,
  component: IncidentsQueuePage,
});

const incidentTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<
  typeof incidentTableFeatures,
  IncidentSummary
>();

const SORT_FIELD_LABELS: Record<IncidentSortField, string> = {
  triggeredAt: 'Triggered time',
  severity: 'Severity',
  status: 'Status',
  incidentNumber: 'Incident #',
  alertCount: 'Alert count',
};

function IncidentsQueuePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const rootNavigate = useNavigate();
  const queryClient = useQueryClient();
  const [declareOpen, setDeclareOpen] = useState(false);

  const authQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchMe,
    staleTime: 60_000,
  });

  const servicesQuery = useQuery({
    queryKey: ['services'],
    queryFn: listServices,
  });

  const incidentsQueryKey = ['incidents', search] as const;
  const incidentsQuery = useQuery({
    queryKey: incidentsQueryKey,
    queryFn: () => listIncidents(search),
  });

  const canRespond = authQuery.data
    ? hasMinimumRole(authQuery.data.activeWorkspace.role, 'responder')
    : false;

  const { mutate: quickTransition } = useMutation({
    mutationFn: (vars: { incidentId: string; status: IncidentStatus }) =>
      transitionIncidentStatus(vars.incidentId, { status: vars.status }),
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: incidentsQueryKey });
      const previous =
        queryClient.getQueryData<ListIncidentsResponse>(incidentsQueryKey);

      if (previous) {
        queryClient.setQueryData<ListIncidentsResponse>(incidentsQueryKey, {
          ...previous,
          items: previous.items.map((item) =>
            item.id === vars.incidentId
              ? { ...item, status: vars.status }
              : item,
          ),
        });
      }

      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(incidentsQueryKey, context.previous);
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const columns = useMemo(
    () => [
      columnHelper.accessor('incidentNumber', {
        header: 'Incident',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-400">
                  INC-{row.incidentNumber}
                </span>
                <Link
                  to="/incidents/$incidentId"
                  params={{ incidentId: row.id }}
                  className="truncate font-medium text-white hover:text-orange-400"
                >
                  {row.title}
                </Link>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                <span>{row.serviceName}</span>
                {row.dedupKey && (
                  <span className="truncate font-mono text-[11px] text-slate-500">
                    key:{row.dedupKey}
                  </span>
                )}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor('severity', {
        header: 'Severity',
        cell: (info) => <SeverityBadge severity={info.getValue()} />,
      }),
      columnHelper.accessor('status', {
        header: 'Status',
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.accessor('alertCount', {
        header: 'Alerts',
        cell: (info) => (
          <span className="font-mono text-xs text-slate-300">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('assigneeName', {
        header: 'Assignee',
        cell: (info) => (
          <span className="text-xs text-slate-300">
            {info.getValue() ?? (
              <span className="text-slate-500">Unassigned</span>
            )}
          </span>
        ),
      }),
      columnHelper.accessor('triggeredAt', {
        header: 'Triggered',
        cell: (info) => (
          <span className="text-xs text-slate-400">
            {formatRelativeTime(info.getValue())}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex items-center justify-end gap-1.5">
              {canRespond && row.status === 'triggered' && (
                <button
                  type="button"
                  onClick={() =>
                    quickTransition({
                      incidentId: row.id,
                      status: 'acknowledged',
                    })
                  }
                  className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-300 transition hover:bg-amber-500/25"
                >
                  Ack
                </button>
              )}
              {canRespond && row.status !== 'resolved' && (
                <button
                  type="button"
                  onClick={() =>
                    quickTransition({
                      incidentId: row.id,
                      status: 'resolved',
                    })
                  }
                  className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  Resolve
                </button>
              )}
              <Link
                to="/incidents/$incidentId"
                params={{ incidentId: row.id }}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
              >
                Open
              </Link>
            </div>
          );
        },
      }),
    ],
    [canRespond, quickTransition],
  );

  const items = incidentsQuery.data?.items ?? [];
  const total = incidentsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / search.pageSize));

  const table = useTable({
    features: incidentTableFeatures,
    columns: columnHelper.columns(columns),
    data: items,
  });

  const hasFilters = Boolean(
    search.status ||
      search.severity ||
      search.serviceId ||
      search.search ||
      search.sortBy !== 'triggeredAt' ||
      search.sortDir !== 'desc',
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Incidents
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">
            {total} {total === 1 ? 'incident' : 'incidents'} matching current
            filters
          </p>
        </div>

        {canRespond && (
          <button
            type="button"
            onClick={() => setDeclareOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-orange-400"
          >
            <Plus className="h-4 w-4" />
            Declare Incident
          </button>
        )}
      </div>

      {/* Filter & Sort Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            aria-label="Search incidents"
            placeholder="Search by title, service, or dedup key…"
            value={search.search ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              void navigate({
                search: (prev) => ({
                  ...prev,
                  page: 1,
                  search: value || undefined,
                }),
              });
            }}
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-orange-500/60 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={search.status ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            void navigate({
              search: (prev) => ({
                ...prev,
                page: 1,
                status: value ? (value as IncidentStatus) : undefined,
              }),
            });
          }}
          className="rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-orange-500/60 focus:outline-none"
        >
          <option value="">All statuses</option>
          {INCIDENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by severity"
          value={search.severity ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            void navigate({
              search: (prev) => ({
                ...prev,
                page: 1,
                severity: value ? (value as IncidentSeverity) : undefined,
              }),
            });
          }}
          className="rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-orange-500/60 focus:outline-none"
        >
          <option value="">All severities</option>
          {INCIDENT_SEVERITIES.map((severity) => (
            <option key={severity} value={severity}>
              {severity.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by service"
          value={search.serviceId ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            void navigate({
              search: (prev) => ({
                ...prev,
                page: 1,
                serviceId: value || undefined,
              }),
            });
          }}
          className="rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-orange-500/60 focus:outline-none"
        >
          <option value="">All services</option>
          {(servicesQuery.data?.items ?? []).map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1">
          <select
            aria-label="Sort incidents by"
            value={search.sortBy}
            onChange={(event) => {
              const value = event.target.value as IncidentSortField;
              void navigate({
                search: (prev) => ({
                  ...prev,
                  page: 1,
                  sortBy: value,
                }),
              });
            }}
            className="rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-orange-500/60 focus:outline-none"
          >
            {INCIDENT_SORT_FIELDS.map((field) => (
              <option key={field} value={field}>
                Sort: {SORT_FIELD_LABELS[field]}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label="Toggle sort direction"
            title={search.sortDir === 'asc' ? 'Ascending' : 'Descending'}
            onClick={() => {
              void navigate({
                search: (prev) => ({
                  ...prev,
                  page: 1,
                  sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc',
                }),
              });
            }}
            className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950 p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            {search.sortDir === 'asc' ? (
              <ArrowUp className="h-3.5 w-3.5" />
            ) : (
              <ArrowDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              void navigate({
                search: {
                  page: 1,
                  pageSize: search.pageSize,
                  sortBy: 'triggeredAt',
                  sortDir: 'desc',
                },
              });
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* TanStack Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
        {incidentsQuery.isLoading ? (
          <div className="p-12 text-center text-sm text-slate-400">
            Loading incidents…
          </div>
        ) : incidentsQuery.isError ? (
          <div className="p-6">
            <ErrorPanel
              title="Failed to load incident queue"
              message={incidentsQuery.error.message}
              onRetry={() => void incidentsQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <AlertTriangle className="h-8 w-8 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-white">
              No incidents found
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {hasFilters
                ? 'Try clearing or adjusting your active filters.'
                : 'Declare an incident manually or send a webhook via the Alert Simulator.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    {headerGroup.headers.map((header) => (
                      <th key={header.id} className="px-4 py-3">
                        {header.isPlaceholder ? null : (
                          <table.FlexRender header={header} />
                        )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition hover:bg-slate-800/35"
                  >
                    {row.getAllCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3.5 align-middle">
                        <table.FlexRender cell={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
            <span>
              Page {search.page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={search.page <= 1}
                onClick={() =>
                  void navigate({
                    search: (prev) => ({ ...prev, page: prev.page - 1 }),
                  })
                }
                className="rounded border border-slate-700 px-2.5 py-1 text-slate-200 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={search.page >= totalPages}
                onClick={() =>
                  void navigate({
                    search: (prev) => ({ ...prev, page: prev.page + 1 }),
                  })
                }
                className="rounded border border-slate-700 px-2.5 py-1 text-slate-200 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {declareOpen && (
        <DeclareIncidentModal
          services={servicesQuery.data?.items ?? []}
          onClose={() => setDeclareOpen(false)}
          onCreated={async (created) => {
            setDeclareOpen(false);
            await queryClient.invalidateQueries({ queryKey: ['incidents'] });
            await queryClient.invalidateQueries({ queryKey: ['services'] });
            await rootNavigate({
              to: '/incidents/$incidentId',
              params: { incidentId: created.id },
            });
          }}
        />
      )}
    </div>
  );
}

function DeclareIncidentModal(props: {
  services: Array<{ id: string; name: string }>;
  onClose: () => void;
  onCreated: (incident: IncidentSummary) => Promise<void>;
}) {
  const createMutation = useMutation({
    mutationFn: createIncident,
    onSuccess: async (created) => {
      await props.onCreated(created);
    },
  });

  const form = useForm({
    defaultValues: {
      serviceId: props.services[0]?.id ?? '',
      title: '',
      description: '',
      severity: 'sev2' as IncidentSeverity,
      dedupKey: '',
    },
    onSubmit: async ({ value }) => {
      await createMutation.mutateAsync({
        serviceId: value.serviceId,
        title: value.title,
        description: value.description.trim() || undefined,
        severity: value.severity,
        dedupKey: value.dedupKey.trim() || undefined,
      });
    },
  });

  const errorMessage =
    createMutation.error instanceof ApiClientError
      ? createMutation.error.message
      : createMutation.error
        ? 'Failed to declare incident.'
        : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Declare Incident</h2>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorMessage}
          </div>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void form.handleSubmit();
          }}
          className="mt-4 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field name="serviceId">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Affected Service
                  </label>
                  <select
                    id={field.name}
                    required
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
                  >
                    {props.services.map((svc) => (
                      <option key={svc.id} value={svc.id}>
                        {svc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </form.Field>

            <form.Field name="severity">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Severity
                  </label>
                  <select
                    id={field.name}
                    value={field.state.value}
                    onChange={(e) =>
                      field.handleChange(e.target.value as IncidentSeverity)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
                  >
                    {INCIDENT_SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </form.Field>
          </div>

          <form.Field name="title">
            {(field) => (
              <div>
                <label
                  htmlFor={field.name}
                  className="block text-xs font-medium text-slate-300"
                >
                  Title
                </label>
                <input
                  id={field.name}
                  type="text"
                  required
                  minLength={3}
                  placeholder="Elevated checkout latency in us-east-1"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            )}
          </form.Field>

          <form.Field name="description">
            {(field) => (
              <div>
                <label
                  htmlFor={field.name}
                  className="block text-xs font-medium text-slate-300"
                >
                  Impact Summary
                </label>
                <textarea
                  id={field.name}
                  rows={3}
                  placeholder="Observed customer impact, initial metrics, or suspected cause…"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            )}
          </form.Field>

          <form.Field name="dedupKey">
            {(field) => (
              <div>
                <label
                  htmlFor={field.name}
                  className="block text-xs font-medium text-slate-300"
                >
                  Deduplication Key (optional)
                </label>
                <input
                  id={field.name}
                  type="text"
                  placeholder="checkout-latency-us-east-1"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            )}
          </form.Field>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending || props.services.length === 0}
              className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
            >
              {createMutation.isPending ? 'Declaring…' : 'Declare Incident'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
