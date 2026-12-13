import { Loader2 } from 'lucide-react';

export function LoadingScreen({ message }: { message: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center"
    >
      <Loader2
        size={24}
        className="animate-spin text-muted-foreground"
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-muted-foreground">{message}</p>
    </div>
  );
}
