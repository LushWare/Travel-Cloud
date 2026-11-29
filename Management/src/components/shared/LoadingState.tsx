import { Loader } from 'lucide-react';

interface LoadingStateProps {
  message: string;
}

export default function LoadingState({ message }: LoadingStateProps) {
  return (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-12">
      <Loader className="size-8 animate-spin text-primary" aria-hidden="true" />
      <p className="text-muted-foreground">{message}</p>
    </div>
  );
}