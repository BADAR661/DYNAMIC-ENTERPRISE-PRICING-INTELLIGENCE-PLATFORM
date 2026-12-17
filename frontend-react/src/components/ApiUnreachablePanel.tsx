import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, RefreshCw, Unplug } from 'lucide-react';
import { API_BASE_URL } from '../api/client';
import { formatTimestamp, useConnection } from '../context/ConnectionContext';

interface ApiUnreachablePanelProps {
  onRetry: () => void;
  retrying?: boolean;
}

const localPort = import.meta.env.DEV && API_BASE_URL === '/api'
  ? import.meta.env.LOCAL_API_PORT
  : API_BASE_URL.match(/^http:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/?$/)?.[1];
const START_COMMAND = `python -m uvicorn backend.main:app --host 127.0.0.1 --port ${localPort}`;

export function ApiUnreachablePanel({
  onRetry,
  retrying = false,
}: ApiUnreachablePanelProps) {
  const navigate = useNavigate();
  const { lastUpdated } = useConnection();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(START_COMMAND);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

  return (
    <section
      aria-live="polite"
      className="bg-panel border border-border border-l-[3px] border-l-danger rounded p-10"
    >
      <div className="max-w-[620px]">
        <Unplug className="w-7 h-7 text-danger mb-4" strokeWidth={1.5} />

        <h2 className="text-[20px] leading-[28px] font-semibold text-ink">
          Can&apos;t reach the pricing API
        </h2>

        <p className="mt-2 text-[14px] leading-[22px] text-ink">
          The dashboard could not connect to{' '}
          <span className="font-mono text-[13px]">{API_BASE_URL}</span>.
          Check that the backend is running on the configured port, then try again.
        </p>

        {localPort && <div className="api-retry-command mt-5 flex flex-wrap items-center justify-between gap-3 bg-page border border-border rounded px-3.5 py-2.5">
          <code className="font-mono text-[13px] text-ink select-all">
            {START_COMMAND}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy backend start command"
            className="shrink-0 inline-flex items-center gap-1.5 text-[12px] text-ink-2 hover:text-ink px-2 py-1 rounded hover:bg-black/[0.04] transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-positive" strokeWidth={1.75} />
                <span className="text-positive font-medium">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="h-10 px-4 rounded bg-accent text-white text-[14px] font-medium inline-flex items-center gap-2 hover:bg-accent/90 disabled:opacity-70 transition-colors"
          >
            <RefreshCw
              className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            <span>{retrying ? 'Retrying...' : 'Retry connection'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/health')}
            className="h-10 px-4 rounded bg-panel border border-input-border text-ink text-[14px] font-medium hover:bg-page transition-colors"
          >
            Open System Health
          </button>
        </div>

        {lastUpdated && <p className="mt-5 text-[12px] leading-[16px] text-ink-3 tabular-nums">
          Last successful update: {formatTimestamp(lastUpdated)}
        </p>}
      </div>
    </section>
  );
}
