import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register global Google Maps auth/quota handlers before React render
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Prevent opaque cross-origin third-party "Script error." events
// (e.g., blocked checkout or map scripts inside preview iframes) from breaking the app
window.addEventListener(
  'error',
  (event) => {
    if (event.message === 'Script error.' && !event.filename) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep app recoverable without crashing to a blank screen
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-canvas text-ink flex items-center justify-center p-6">
          <div className="w-full max-w-sm rounded-xl bg-card border border-hairline p-6 text-center flex flex-col gap-4">
            <h1 className="text-[18px] font-bold text-ink">Corridora hit a snag</h1>
            <p className="text-[13px] text-muted">
              Your saved passes and wallet balance are safe. Reload to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-4 rounded-lg bg-cta text-cta-fg text-[14px] font-semibold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
