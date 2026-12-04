import React from 'react';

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
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('BrokersAdda.in ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center px-6">
          <div className="max-w-md w-full border border-[#E8EBEF] bg-[#F7F8FA] p-8 text-center">
            <h1 className="text-xl font-semibold text-[#263B59] mb-2">Something went wrong</h1>
            <p className="text-sm text-[#78818C] mb-6 leading-relaxed">
              We encountered an unexpected display error. Reloading the view usually resolves this immediately.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#263B59] text-white text-sm font-medium hover:bg-[#1d2e47] transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
