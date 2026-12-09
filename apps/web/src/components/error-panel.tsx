import { AlertCircle, RefreshCw } from 'lucide-react';

export function ErrorPanel(props: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/5 p-8 text-center">
      <AlertCircle className="h-7 w-7 text-rose-400" />
      <p className="mt-2.5 text-sm font-semibold text-rose-100">
        {props.title ?? 'Something went wrong'}
      </p>
      <p className="mt-1 max-w-md text-xs text-rose-200/80">{props.message}</p>
      {props.onRetry && (
        <button
          type="button"
          onClick={props.onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
