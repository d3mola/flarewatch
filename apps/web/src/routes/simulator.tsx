import {
  ALERT_EVENT_ACTIONS,
  INCIDENT_SEVERITIES,
  type AlertEventAction,
  type IncidentSeverity,
  type IngestAlertResponse,
} from '@flarewatch/contracts';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, Layers, Send, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  ApiClientError,
  ingestWebhookAlert,
  listServices,
  simulateAlerts,
} from '@/lib/api-client';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/simulator')({
  component: SimulatorPage,
});

interface AlertPreset {
  label: string;
  summary: string;
  severity: IncidentSeverity;
  dedupKey: string;
  action: AlertEventAction;
  payload: Record<string, unknown>;
}

const PRESETS: readonly AlertPreset[] = [
  {
    label: 'Checkout 5xx Spike',
    summary: 'HTTP 5xx rate exceeded 12% on /v2/checkout/confirm',
    severity: 'sev1',
    dedupKey: 'checkout-5xx-burst',
    action: 'trigger',
    payload: {
      region: 'us-east-1',
      errorRatePct: 12.4,
      endpoint: '/v2/checkout/confirm',
      cluster: 'prod-eks-01',
    },
  },
  {
    label: 'DB Pool Exhausted',
    summary: 'PostgreSQL primary connection pool saturated (98/100 active)',
    severity: 'sev2',
    dedupKey: 'pg-primary-pool-exhausted',
    action: 'trigger',
    payload: {
      database: 'orders-primary',
      activeConnections: 98,
      maxConnections: 100,
      waitingQueries: 34,
    },
  },
  {
    label: 'Edge Latency Degradation',
    summary: 'Auth Gateway p99 latency breached 1500ms SLA',
    severity: 'sev3',
    dedupKey: 'auth-edge-p99-sla',
    action: 'trigger',
    payload: {
      region: 'eu-west-1',
      p99Ms: 1640,
      thresholdMs: 1500,
    },
  },
  {
    label: 'Resolve Checkout Burst',
    summary: 'HTTP 5xx error rate recovered below 0.5% baseline',
    severity: 'sev1',
    dedupKey: 'checkout-5xx-burst',
    action: 'resolve',
    payload: {
      region: 'us-east-1',
      errorRatePct: 0.2,
    },
  },
];

function SimulatorPage() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'service' | 'webhook'>('service');
  const [results, setResults] = useState<IngestAlertResponse[]>([]);
  const [payloadError, setPayloadError] = useState<string | null>(null);

  const servicesQuery = useQuery({
    queryKey: ['services'],
    queryFn: listServices,
  });

  const services = servicesQuery.data?.items ?? [];

  const fireMutation = useMutation({
    mutationFn: async (vars: {
      mode: 'service' | 'webhook';
      serviceId: string;
      integrationKey: string;
      count: number;
      action: AlertEventAction;
      severity: IncidentSeverity;
      summary: string;
      dedupKey: string;
      payload: Record<string, unknown>;
    }) => {
      if (vars.mode === 'webhook') {
        const list: IngestAlertResponse[] = [];
        for (let i = 0; i < vars.count; i += 1) {
          const res = await ingestWebhookAlert(vars.integrationKey.trim(), {
            action: vars.action,
            severity: vars.severity,
            summary: vars.summary,
            dedupKey: vars.dedupKey.trim() || undefined,
            source: 'webhook-tester',
            payload: { ...vars.payload, sequence: i + 1 },
          });
          list.push(res);
        }
        return list;
      }

      const response = await simulateAlerts({
        serviceId: vars.serviceId,
        count: vars.count,
        alert: {
          action: vars.action,
          severity: vars.severity,
          summary: vars.summary,
          dedupKey: vars.dedupKey.trim() || undefined,
          source: 'alert-simulator',
          payload: vars.payload,
        },
      });
      return response.results;
    },
    onSuccess: async (fired) => {
      setResults(fired);
      await queryClient.invalidateQueries({ queryKey: ['incidents'] });
      await queryClient.invalidateQueries({ queryKey: ['services'] });
    },
  });

  const form = useForm({
    defaultValues: {
      serviceId: '',
      integrationKey: '',
      action: 'trigger' as AlertEventAction,
      severity: 'sev1' as IncidentSeverity,
      summary: PRESETS[0]!.summary,
      dedupKey: PRESETS[0]!.dedupKey,
      payloadJson: JSON.stringify(PRESETS[0]!.payload, null, 2),
    },
    onSubmit: async () => {
      // Submitted via explicit Single / Burst actions
    },
  });

  const triggerFire = async (count: number) => {
    setPayloadError(null);
    const values = form.state.values;
    let parsedPayload: Record<string, unknown>;
    try {
      const candidate: unknown = JSON.parse(values.payloadJson || '{}');
      if (
        typeof candidate !== 'object' ||
        candidate === null ||
        Array.isArray(candidate)
      ) {
        setPayloadError('JSON payload must be a valid JSON object.');
        return;
      }
      parsedPayload = candidate as Record<string, unknown>;
    } catch {
      setPayloadError('Invalid JSON payload syntax.');
      return;
    }

    const effectiveServiceId = values.serviceId || services[0]?.id || '';
    if (mode === 'service' && !effectiveServiceId) {
      setPayloadError('Create or select a service first.');
      return;
    }
    if (mode === 'webhook' && !values.integrationKey.trim()) {
      setPayloadError('Paste a valid integration key (e.g. flw_live_...).');
      return;
    }

    await fireMutation.mutateAsync({
      mode,
      serviceId: effectiveServiceId,
      integrationKey: values.integrationKey,
      count,
      action: values.action,
      severity: values.severity,
      summary: values.summary,
      dedupKey: values.dedupKey,
      payload: parsedPayload,
    });
  };

  const applyPreset = (preset: AlertPreset) => {
    form.setFieldValue('summary', preset.summary);
    form.setFieldValue('severity', preset.severity);
    form.setFieldValue('dedupKey', preset.dedupKey);
    form.setFieldValue('action', preset.action);
    form.setFieldValue('payloadJson', JSON.stringify(preset.payload, null, 2));
    setPayloadError(null);
  };

  const errorMessage =
    payloadError ??
    (fireMutation.error instanceof ApiClientError
      ? fireMutation.error.message
      : fireMutation.error
        ? 'Alert delivery failed.'
        : null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Alert Simulator
        </h1>
        <p className="mt-0.5 text-sm text-slate-400">
          Send realistic alerts or deduplication bursts to verify routing,
          grouping, and auto-resolution
        </p>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-400">Presets:</span>
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => applyPreset(preset)}
            className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-orange-500/50 hover:text-orange-300"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 lg:col-span-2">
          {/* Target Mode Toggle */}
          <div className="mb-5 inline-flex rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode('service')}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition',
                mode === 'service'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200',
              )}
            >
              Workspace Service
            </button>
            <button
              type="button"
              onClick={() => setMode('webhook')}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition',
                mode === 'webhook'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200',
              )}
            >
              Raw Webhook Key
            </button>
          </div>

          {errorMessage && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {errorMessage}
            </div>
          )}

          <div className="space-y-4">
            {mode === 'service' ? (
              <form.Field name="serviceId">
                {(field) => (
                  <div>
                    <label
                      htmlFor="sim-service"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Target Service
                    </label>
                    <select
                      id="sim-service"
                      value={field.state.value || services[0]?.id || ''}
                      onChange={(e) => field.handleChange(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
                    >
                      {services.length === 0 ? (
                        <option value="">No services available</option>
                      ) : (
                        services.map((svc) => (
                          <option key={svc.id} value={svc.id}>
                            {svc.name} ({svc.slug})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}
              </form.Field>
            ) : (
              <form.Field name="integrationKey">
                {(field) => (
                  <div>
                    <label
                      htmlFor="sim-key"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Integration Key (POST /v1/ingest/:integrationKey)
                    </label>
                    <input
                      id="sim-key"
                      type="text"
                      placeholder="flw_live_... or flw_dev_checkout_0000000000000001"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                )}
              </form.Field>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <form.Field name="action">
                {(field) => (
                  <div>
                    <label
                      htmlFor="sim-action"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Event Action
                    </label>
                    <select
                      id="sim-action"
                      value={field.state.value}
                      onChange={(e) =>
                        field.handleChange(e.target.value as AlertEventAction)
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
                    >
                      {ALERT_EVENT_ACTIONS.map((action) => (
                        <option key={action} value={action}>
                          {action}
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
                      htmlFor="sim-severity"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Severity
                    </label>
                    <select
                      id="sim-severity"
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

              <form.Field name="dedupKey">
                {(field) => (
                  <div>
                    <label
                      htmlFor="sim-dedup"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Deduplication Key
                    </label>
                    <input
                      id="sim-dedup"
                      type="text"
                      placeholder="optional-grouping-key"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                )}
              </form.Field>
            </div>

            <form.Field name="summary">
              {(field) => (
                <div>
                  <label
                    htmlFor="sim-summary"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Alert Summary
                  </label>
                  <input
                    id="sim-summary"
                    type="text"
                    required
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <form.Field name="payloadJson">
              {(field) => (
                <div>
                  <label
                    htmlFor="sim-payload"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Structured JSON Payload
                  </label>
                  <textarea
                    id="sim-payload"
                    rows={5}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={fireMutation.isPending}
                onClick={() => void triggerFire(1)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {fireMutation.isPending ? 'Sending…' : 'Send Single Alert'}
              </button>

              <button
                type="button"
                disabled={fireMutation.isPending}
                onClick={() => void triggerFire(5)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
              >
                <Layers className="h-3.5 w-3.5 text-orange-400" />
                Send 5x Burst (Test Deduplication)
              </button>
            </div>
          </div>
        </div>

        {/* Live Delivery Log */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-orange-400" />
            <h2 className="text-sm font-semibold text-white">
              Delivery Results
            </h2>
          </div>

          {results.length === 0 ? (
            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              Trigger an alert or 5x burst to inspect how Flarewatch creates,
              deduplicates, or resolves incidents in real time.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {results.map((res, idx) => (
                <li
                  key={`${res.alertId ?? idx}-${idx}`}
                  className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase',
                        res.outcome === 'created'
                          ? 'bg-rose-500/20 text-rose-300'
                          : res.outcome === 'deduplicated'
                            ? 'bg-amber-500/20 text-amber-300'
                            : res.outcome === 'resolved'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-slate-400',
                      )}
                    >
                      {res.outcome}
                    </span>
                    {res.incidentNumber && (
                      <span className="font-mono text-slate-300">
                        INC-{res.incidentNumber}
                      </span>
                    )}
                  </div>

                  {res.incidentId ? (
                    <Link
                      to="/incidents/$incidentId"
                      params={{ incidentId: res.incidentId }}
                      className="mt-2 inline-flex items-center gap-1 font-medium text-orange-400 hover:underline"
                    >
                      Open War Room
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : (
                    <p className="mt-1.5 text-slate-400">
                      No matching open incident to resolve.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
