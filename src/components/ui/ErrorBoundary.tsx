import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  details: string | null;
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      details: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected application error occurred.';
    let details: string | null = null;

    try {
      const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (parsed && parsed.operationType && parsed.error) {
        message = `Cloud sync permission or validation error during ${parsed.operationType}.`;
        details = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      }
    } catch {
      // Standard non-JSON Error
    }

    return {
      hasError: true,
      message,
      details,
    };
  }

  componentDidCatch(error: Error): void {
    console.error('PawOps ErrorBoundary caught error:', error);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, message: '', details: null });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0D1117] p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#161B22] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-lg space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Something interrupted PawOps
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {this.state.message}
              </p>
              {this.state.details && (
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-words pt-1">
                  {this.state.details}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-sm font-bold spring-press"
            >
              <RotateCcw className="w-4 h-4" />
              Resume App
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-bold spring-press"
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
