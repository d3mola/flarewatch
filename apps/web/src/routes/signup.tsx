import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Flame } from 'lucide-react';
import { ApiClientError, signUp } from '@/lib/api-client';

export const Route = createFileRoute('/signup')({
  component: SignUpPage,
});

function SignUpPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const signupMutation = useMutation({
    mutationFn: signUp,
    onSuccess: async (session) => {
      queryClient.setQueryData(['auth', 'me'], session);
      await navigate({ to: '/' });
    },
  });

  const form = useForm({
    defaultValues: {
      name: '',
      email: '',
      password: '',
      workspaceName: '',
    },
    onSubmit: async ({ value }) => {
      await signupMutation.mutateAsync({
        name: value.name,
        email: value.email,
        password: value.password,
        workspaceName: value.workspaceName.trim() || undefined,
      });
    },
  });

  const errorMessage =
    signupMutation.error instanceof ApiClientError
      ? signupMutation.error.message
      : signupMutation.error
        ? 'Unable to create account. Please try again.'
        : null;

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Flame className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Create your Flarewatch workspace
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Start routing alerts and coordinating incidents in minutes
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
          {errorMessage && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
              {errorMessage}
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void form.handleSubmit();
            }}
            className="space-y-4"
          >
            <form.Field name="name">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Full name
                  </label>
                  <input
                    id={field.name}
                    type="text"
                    required
                    minLength={2}
                    placeholder="Alex Rivera"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <form.Field name="email">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Work email
                  </label>
                  <input
                    id={field.name}
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="alex@company.com"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <form.Field name="password">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Password
                  </label>
                  <input
                    id={field.name}
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <form.Field name="workspaceName">
              {(field) => (
                <div>
                  <label
                    htmlFor={field.name}
                    className="block text-xs font-medium text-slate-300"
                  >
                    Workspace name
                  </label>
                  <input
                    id={field.name}
                    type="text"
                    placeholder="Acme Engineering"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </form.Field>

            <button
              type="submit"
              disabled={signupMutation.isPending}
              className="w-full rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
            >
              {signupMutation.isPending
                ? 'Creating workspace…'
                : 'Create workspace'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-slate-400">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-medium text-orange-400 hover:text-orange-300"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
