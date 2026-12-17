// Route-level error boundary: delegates to ErrorScreen. Retry is Next's `retry()`
// (refetches server data), not `reset()`; see ErrorScreen for why.
"use client";

import { ErrorScreen } from "@/components/ui/error-screen";

export default function ErrorPage({ error, retry }: Readonly<{ error: Error & { digest?: string }; retry: () => void }>) {
  return <ErrorScreen digest={error.digest} onRetry={() => retry()} />;
}
