interface RouteMetric {
  count: number;
  errors: number;
  totalDurationMs: number;
  maxDurationMs: number;
}

class MetricsRegistry {
  private startedAt = Date.now();
  private totalRequests = 0;
  private totalErrors = 0;
  private playbackAuthorizations = 0;
  private playbackDenials = 0;
  private replayDetections = 0;
  private jobsCompleted = 0;
  private jobsFailed = 0;
  private routes = new Map<string, RouteMetric>();

  recordRequest(routeKey: string, statusCode: number, durationMs: number) {
    this.totalRequests += 1;
    if (statusCode >= 500) this.totalErrors += 1;
    const existing = this.routes.get(routeKey) ?? {
      count: 0,
      errors: 0,
      totalDurationMs: 0,
      maxDurationMs: 0
    };
    existing.count += 1;
    if (statusCode >= 400) existing.errors += 1;
    existing.totalDurationMs += durationMs;
    existing.maxDurationMs = Math.max(existing.maxDurationMs, durationMs);
    this.routes.set(routeKey, existing);
  }

  incPlaybackAuth(allowed: boolean) {
    if (allowed) this.playbackAuthorizations += 1;
    else this.playbackDenials += 1;
  }

  incReplayDetected() {
    this.replayDetections += 1;
  }

  incJob(completed: boolean) {
    if (completed) this.jobsCompleted += 1;
    else this.jobsFailed += 1;
  }

  snapshot() {
    const routeStats: Record<string, { count: number; errors: number; avgDurationMs: number; maxDurationMs: number }> =
      {};
    for (const [key, val] of this.routes.entries()) {
      routeStats[key] = {
        count: val.count,
        errors: val.errors,
        avgDurationMs: val.count ? Number((val.totalDurationMs / val.count).toFixed(2)) : 0,
        maxDurationMs: Number(val.maxDurationMs.toFixed(2))
      };
    }

    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      totalRequests: this.totalRequests,
      totalErrors: this.totalErrors,
      playbackAuthorizations: this.playbackAuthorizations,
      playbackDenials: this.playbackDenials,
      replayDetections: this.replayDetections,
      jobsCompleted: this.jobsCompleted,
      jobsFailed: this.jobsFailed,
      routes: routeStats
    };
  }
}

export const metrics = new MetricsRegistry();
