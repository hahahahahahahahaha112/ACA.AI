import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan antarmuka yang tidak terduga.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ACA.AI ErrorBoundary:', error);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="aca-bg flex min-h-full items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#d2e2f2] bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-lg font-bold text-[#0c264f]">ACA.AI Mengalami Kendala</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5a6d85]">{this.state.message}</p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0067cc] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0058b0]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Pulihkan Tampilan</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-[#c8dcf0] bg-[#f4f9ff] px-4 py-2.5 text-sm font-semibold text-[#0c264f] hover:bg-[#e8f2fc]"
              >
                Muat Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
