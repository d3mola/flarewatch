import { hasMinimumRole } from '@flarewatch/contracts';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { ErrorPanel } from '@/components/error-panel';
import {
  ApiClientError,
  createIntegration,
  createService,
  deleteService,
  fetchMe,
  getServiceDetail,
  listServices,
  revokeIntegration,
} from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/services')({
  component: ServicesPage,
});

function ServicesPage() {
  const queryClient = useQueryClient();
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(
    null,
  );
  const [showCreateService, setShowCreateService] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [serviceActionError, setServiceActionError] = useState<string | null>(
    null,
  );

  const authQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchMe,
    staleTime: 60_000,
  });

  const servicesQuery = useQuery({
    queryKey: ['services'],
    queryFn: listServices,
  });

  const services = servicesQuery.data?.items ?? [];
  const activeServiceId = selectedServiceId ?? services[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ['services', 'detail', activeServiceId],
    queryFn: () => getServiceDetail(activeServiceId!),
    enabled: Boolean(activeServiceId),
  });

  const canManage = authQuery.data
    ? hasMinimumRole(authQuery.data.activeWorkspace.role, 'admin')
    : false;

  const createServiceMutation = useMutation({
    mutationFn: createService,
    onSuccess: async (created) => {
      setShowCreateService(false);
      setSelectedServiceId(created.id);
      setServiceActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const deleteServiceMutation = useMutation({
    mutationFn: deleteService,
    onSuccess: async () => {
      setSelectedServiceId(null);
      setRevealedKey(null);
      setServiceActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error) => {
      setServiceActionError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete service.',
      );
    },
  });

  const createIntegrationMutation = useMutation({
    mutationFn: (vars: { serviceId: string; name: string }) =>
      createIntegration(vars.serviceId, { name: vars.name }),
    onSuccess: async (created) => {
      setRevealedKey(created.rawKey);
      setServiceActionError(null);
      await queryClient.invalidateQueries({
        queryKey: ['services', 'detail', activeServiceId],
      });
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (vars: { serviceId: string; integrationId: string }) =>
      revokeIntegration(vars.serviceId, vars.integrationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['services', 'detail', activeServiceId],
      });
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const serviceForm = useForm({
    defaultValues: {
      name: '',
      description: '',
    },
    onSubmit: async ({ value }) => {
      await createServiceMutation.mutateAsync({
        name: value.name,
        description: value.description.trim() || undefined,
      });
      serviceForm.reset();
    },
  });

  const integrationForm = useForm({
    defaultValues: {
      name: '',
    },
    onSubmit: async ({ value }) => {
      if (!activeServiceId) return;
      await createIntegrationMutation.mutateAsync({
        serviceId: activeServiceId,
        name: value.name,
      });
      integrationForm.reset();
    },
  });

  const copyText = (label: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedValue(label);
    setTimeout(() => setCopiedValue(null), 2000);
  };

  const apiOrigin =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api`
      : 'http://localhost:3001';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Services
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Monitored services and scoped inbound webhook integration keys
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreateService((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-orange-400"
          >
            <Plus className="h-4 w-4" />
            New Service
          </button>
        )}
      </div>

      {showCreateService && canManage && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void serviceForm.handleSubmit();
          }}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Register New Service
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateService(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {createServiceMutation.error instanceof ApiClientError && (
            <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {createServiceMutation.error.message}
            </div>
          )}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <serviceForm.Field name="name">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Service Name
                  </label>
                  <input
                    id={field.name}
                    type="text"
                    required
                    minLength={2}
                    placeholder="Billing Worker"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </serviceForm.Field>

            <serviceForm.Field name="description">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Description
                  </label>
                  <input
                    id={field.name}
                    type="text"
                    placeholder="Invoice generation and subscription renewals"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </serviceForm.Field>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={createServiceMutation.isPending}
              className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
            >
              {createServiceMutation.isPending
                ? 'Creating…'
                : 'Create Service'}
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Service Directory */}
        <section className="space-y-2.5 lg:col-span-1">
          {servicesQuery.isLoading ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
              Loading services…
            </div>
          ) : servicesQuery.isError ? (
            <ErrorPanel
              title="Failed to load services"
              message={servicesQuery.error.message}
              onRetry={() => void servicesQuery.refetch()}
            />
          ) : services.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-xs text-slate-400">
              No services registered yet.
            </div>
          ) : (
            services.map((service) => {
              const selected = service.id === activeServiceId;
              const impacted = service.openIncidentCount > 0;
              return (
                <button
                  key={service.id}
                  type="button"
                  onClick={() => {
                    setSelectedServiceId(service.id);
                    setRevealedKey(null);
                    setServiceActionError(null);
                  }}
                  className={cn(
                    'w-full rounded-xl border p-4 text-left transition',
                    selected
                      ? 'border-orange-500/50 bg-slate-900'
                      : 'border-slate-800 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/70',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Server className="h-4 w-4 text-slate-400" />
                      <span className="text-sm font-semibold text-white">
                        {service.name}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        impacted ? 'bg-rose-400' : 'bg-emerald-400',
                      )}
                    />
                  </div>
                  {service.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">
                      {service.description}
                    </p>
                  )}
                  <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="font-mono">{service.slug}</span>
                    <span>·</span>
                    <span>{service.openIncidentCount} open</span>
                    <span>·</span>
                    <span>{service.integrationCount} keys</span>
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* Service Integrations Panel */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 lg:col-span-2">
          {detailQuery.isLoading ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Loading service details…
            </div>
          ) : detailQuery.isError ? (
            <div className="p-6">
              <ErrorPanel
                title="Failed to load service details"
                message={detailQuery.error.message}
                onRetry={() => void detailQuery.refetch()}
              />
            </div>
          ) : !activeServiceId || !detailQuery.data ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Select a service to manage its webhook integration keys.
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-white">
                      {detailQuery.data.service.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {detailQuery.data.service.description ??
                        'Inbound alert webhook integrations'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-300">
                      {detailQuery.data.service.slug}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        disabled={deleteServiceMutation.isPending}
                        onClick={() =>
                          deleteServiceMutation.mutate(
                            detailQuery.data.service.id,
                          )
                        }
                        title="Delete service (only allowed when no incidents exist)"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {serviceActionError && (
                  <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {serviceActionError}
                  </div>
                )}

                {revealedKey && (
                  <div className="mt-4 space-y-3 rounded-lg border border-orange-500/40 bg-orange-500/10 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-orange-200">
                        Integration key generated — copy it now (shown once)
                      </span>
                      <button
                        type="button"
                        onClick={() => setRevealedKey(null)}
                        className="text-orange-300 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 overflow-x-auto rounded bg-slate-950 px-3 py-2 font-mono text-xs text-orange-300">
                        {revealedKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText('key', revealedKey)}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-500/40 bg-slate-950 px-3 py-2 text-xs font-medium text-orange-200 hover:bg-slate-900"
                      >
                        {copiedValue === 'key' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedValue === 'key' ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-300">
                          Test with curl
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              'curl',
                              `curl -X POST ${apiOrigin}/v1/ingest/${revealedKey} \\\n  -H "Content-Type: application/json" \\\n  -d '{"summary":"High error rate","severity":"sev2","dedupKey":"${detailQuery.data.service.slug}-5xx"}'`,
                            )
                          }
                          className="text-[11px] font-medium text-orange-300 hover:underline"
                        >
                          {copiedValue === 'curl' ? 'Copied' : 'Copy snippet'}
                        </button>
                      </div>
                      <pre className="mt-1.5 overflow-x-auto rounded bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                        {`curl -X POST ${apiOrigin}/v1/ingest/${revealedKey} \\\n  -H "Content-Type: application/json" \\\n  -d '{"summary":"High error rate","severity":"sev2","dedupKey":"${detailQuery.data.service.slug}-5xx"}'`}
                      </pre>
                    </div>
                  </div>
                )}
              </div>

              {canManage && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void integrationForm.handleSubmit();
                  }}
                  className="flex flex-wrap items-end gap-3 bg-slate-900/80 p-5"
                >
                  <integrationForm.Field name="name">
                    {(field) => (
                      <div className="min-w-[220px] flex-1">
                        <label
                          htmlFor="integration-name"
                          className="block text-xs font-medium text-slate-300"
                        >
                          New Webhook Integration Key
                        </label>
                        <input
                          id="integration-name"
                          type="text"
                          required
                          minLength={2}
                          placeholder="e.g., Datadog Monitor, Grafana Alerts, Pager Webhook"
                          value={field.state.value}
                          onChange={(e) => field.handleChange(e.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </integrationForm.Field>

                  <button
                    type="submit"
                    disabled={createIntegrationMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-white disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {createIntegrationMutation.isPending
                      ? 'Generating…'
                      : 'Generate Key'}
                  </button>
                </form>
              )}

              <div className="p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Integration Keys ({detailQuery.data.integrations.length})
                </h3>

                {detailQuery.data.integrations.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-400">
                    No webhook keys generated for this service yet.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-800/70">
                    {detailQuery.data.integrations.map((integration) => {
                      const revoked = Boolean(integration.revokedAt);
                      return (
                        <li
                          key={integration.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-slate-100">
                                {integration.name}
                              </span>
                              <code className="rounded bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                                {integration.keyPrefix}…
                              </code>
                              {revoked && (
                                <span className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                                  Revoked
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Created {formatRelativeTime(integration.createdAt)}
                              {integration.lastUsedAt
                                ? ` · last used ${formatRelativeTime(integration.lastUsedAt)}`
                                : ' · never used'}
                            </p>
                          </div>

                          {canManage && !revoked && (
                            <button
                              type="button"
                              disabled={revokeMutation.isPending}
                              onClick={() =>
                                revokeMutation.mutate({
                                  serviceId: detailQuery.data.service.id,
                                  integrationId: integration.id,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Revoke
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
