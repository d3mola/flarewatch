import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRootRoute,
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from '@tanstack/react-router';
import {
  Activity,
  AlertTriangle,
  Flame,
  LogOut,
  Server,
  Zap,
} from 'lucide-react';
import { RoleBadge } from '@/components/badges';
import { ErrorPanel } from '@/components/error-panel';
import {
  fetchApiHealth,
  fetchMe,
  signOut,
  switchWorkspace,
} from '@/lib/api-client';
import { cn } from '@/lib/utils';

export const Route = createRootRoute({
  component: RootLayout,
});

const PUBLIC_PATHS = new Set(['/login', '/signup']);

function RootLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isPublicRoute = PUBLIC_PATHS.has(location.pathname);

  const authQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchMe,
    staleTime: 60_000,
    retry: false,
  });

  const healthQuery = useQuery({
    queryKey: ['api-health'],
    queryFn: fetchApiHealth,
    retry: false,
    refetchInterval: 30_000,
    enabled: !isPublicRoute,
  });

  const switchWorkspaceMutation = useMutation({
    mutationFn: switchWorkspace,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
  });

  const signOutMutation = useMutation({
    mutationFn: signOut,
    onSuccess: async () => {
      queryClient.setQueryData(['auth', 'me'], null);
      await queryClient.clear();
      await navigate({ to: '/login' });
    },
  });

  if (authQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        <div className="flex items-center gap-3 text-sm">
          <Flame className="h-5 w-5 animate-pulse text-orange-400" />
          <span>Loading Flarewatch…</span>
        </div>
      </div>
    );
  }

  if (authQuery.isError && !isPublicRoute) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="w-full max-w-md">
          <ErrorPanel
            title="Unable to reach Flarewatch API"
            message="Verify the API server is running and try again."
            onRetry={() => void authQuery.refetch()}
          />
        </div>
      </div>
    );
  }

  const session = authQuery.data;

  if (!session && !isPublicRoute) {
    return <Navigate to="/login" />;
  }

  if (session && isPublicRoute) {
    return <Navigate to="/" />;
  }

  if (isPublicRoute || !session) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <Outlet />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="flex items-center gap-2.5 font-semibold tracking-tight text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
                <Flame className="h-4 w-4" />
              </span>
              <span className="text-base font-bold">Flarewatch</span>
            </Link>

            <div className="flex items-center gap-2 border-l border-slate-800 pl-5">
              <select
                aria-label="Active workspace"
                value={session.activeWorkspace.workspaceId}
                disabled={switchWorkspaceMutation.isPending}
                onChange={(event) => {
                  switchWorkspaceMutation.mutate(event.target.value);
                }}
                className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 focus:border-orange-500/60 focus:outline-none"
              >
                {session.workspaces.map((ws) => (
                  <option key={ws.workspaceId} value={ws.workspaceId}>
                    {ws.name}
                  </option>
                ))}
              </select>
              <RoleBadge role={session.activeWorkspace.role} />
            </div>

            <nav className="flex items-center gap-1 text-sm">
              <NavLink to="/" label="Overview" icon={Activity} exact />
              <NavLink
                to="/incidents"
                label="Incidents"
                icon={AlertTriangle}
              />
              <NavLink to="/services" label="Services" icon={Server} />
              <NavLink to="/simulator" label="Simulator" icon={Zap} />
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div
              title={
                healthQuery.isSuccess
                  ? 'API operational'
                  : 'API connection degraded'
              }
              className="hidden items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs text-slate-400 sm:flex"
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  healthQuery.isSuccess
                    ? 'bg-emerald-400'
                    : healthQuery.isLoading
                      ? 'bg-amber-400'
                      : 'bg-rose-500',
                )}
              />
              {healthQuery.isSuccess
                ? 'Operational'
                : healthQuery.isLoading
                  ? 'Connecting'
                  : 'Degraded'}
            </div>

            <div className="flex items-center gap-2 border-l border-slate-800 pl-3">
              <span className="hidden text-xs font-medium text-slate-300 md:inline">
                {session.user.name}
              </span>
              <button
                type="button"
                onClick={() => signOutMutation.mutate()}
                disabled={signOutMutation.isPending}
                title="Sign out"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-7">
        <Outlet />
      </main>
    </div>
  );
}

function NavLink(props: {
  to: '/' | '/incidents' | '/services' | '/simulator';
  label: string;
  icon: typeof Activity;
  exact?: boolean;
}) {
  const Icon = props.icon;
  return (
    <Link
      to={props.to}
      activeOptions={{ exact: props.exact }}
      activeProps={{
        className: 'bg-slate-800/90 text-white',
      }}
      inactiveProps={{
        className: 'text-slate-400 hover:bg-slate-900 hover:text-slate-200',
      }}
      className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
    >
      <Icon className="h-3.5 w-3.5" />
      {props.label}
    </Link>
  );
}
