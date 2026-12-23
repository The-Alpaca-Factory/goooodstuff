import {
  Component,
  useEffect,
  useRef,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { captureException } from '../services/analytics';
import { useOnline } from '../hooks/useConnectivity';
import { OfflineScreen } from './OfflineScreen';
import { useTranslation } from 'react-i18next';

function PageErrorFallback() {
  const { t } = useTranslation('common');
  const online = useOnline();
  const shownOffline = useRef(false);
  if (!online) shownOffline.current = true;
  useEffect(() => {
    if (online && shownOffline.current) window.location.reload();
  }, [online]);
  // A page chunk that failed to load offline is not cached by the browser; a reload gets it once the phone is back online
  if (!online) {
    return <OfflineScreen onRetry={() => window.location.reload()} />;
  }
  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <TriangleAlert className="h-10 w-10 text-muted-foreground" aria-hidden />
      <h1 className="font-display text-xl font-semibold text-foreground">
        {t('pageError.title')}
      </h1>
      <div className="flex w-full max-w-xs flex-col gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="cursor-pointer rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-foreground"
        >
          {t('update.reload')}
        </button>
        <Link
          to="/discover"
          className="rounded-full border border-border px-5 py-3 text-sm font-semibold text-foreground"
        >
          {t('pageError.discover')}
        </Link>
      </div>
    </div>
  );
}

class Boundary extends Component<
  { children: ReactNode; resetKey: string },
  { failed: boolean; resetKey: string }
> {
  state = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    captureException(error, { componentStack: info.componentStack });
  }

  static getDerivedStateFromProps(
    props: { resetKey: string },
    state: { failed: boolean; resetKey: string },
  ) {
    if (props.resetKey === state.resetKey) return null;
    return { failed: false, resetKey: props.resetKey };
  }

  render() {
    return this.state.failed ? <PageErrorFallback /> : this.props.children;
  }
}

export function PageErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
}
