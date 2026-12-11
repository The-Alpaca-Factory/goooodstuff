import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';

function PageErrorFallback() {
  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <TriangleAlert className="h-10 w-10 text-muted-foreground" aria-hidden />
      <h1 className="font-display text-xl font-semibold text-foreground">
        Something went wrong loading this page
      </h1>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="cursor-pointer rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-foreground"
        >
          Reload
        </button>
        <Link
          to="/discover"
          className="rounded-full border border-border px-5 py-3 text-sm font-semibold text-foreground"
        >
          Go to Discover
        </Link>
      </div>
    </div>
  );
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    return this.state.failed ? <PageErrorFallback /> : this.props.children;
  }
}

export function PageErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
}
