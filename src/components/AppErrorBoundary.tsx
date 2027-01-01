import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { isDynamicImportError, reloadOnceForChunkError } from '../utils/lazyWithRetry.ts';

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string | null;
  isChunkError: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: null, isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const chunkErr = isDynamicImportError(error);
    return {
      hasError: true,
      isChunkError: chunkErr,
      message: chunkErr
        ? 'This module was just updated or temporarily disconnected. Reloading restores the latest version automatically.'
        : error instanceof Error
          ? error.message
          : 'Unexpected interface rendering error.',
    };
  }

  override componentDidCatch(error: unknown) {
    console.error('Qubrix UI boundary caught error:', error);
    if (isDynamicImportError(error)) {
      reloadOnceForChunkError();
    }
  }

  handleRecover = () => {
    if (this.state.isChunkError) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, message: null, isChunkError: false });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#06090F] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0B1019] p-6 space-y-4 text-center shadow-2xl">
            <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-50">
                {this.state.isChunkError ? 'Module Update Detected' : 'Terminal Display Recovered'}
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                {this.state.message || 'A transient rendering issue occurred.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={this.handleRecover}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {this.state.isChunkError ? 'Reload Latest' : 'Retry View'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] transition-colors"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
