/**
 * In-memory per-user limits: a sliding one-minute window plus a concurrency cap.
 * Per-process only; a multi-instance deployment needs a shared store.
 */
export class UserLimiter {
  private windows = new Map<string, number[]>();
  private active = new Map<string, number>();

  constructor(
    private readonly perMinute: number,
    private readonly maxConcurrent: number,
  ) {}

  /** Returns a release function, or null when the user is over a limit. */
  acquire(userId: string, now = Date.now()): (() => void) | null {
    const recent = (this.windows.get(userId) ?? []).filter((t) => now - t < 60_000);
    const active = this.active.get(userId) ?? 0;
    if (recent.length >= this.perMinute || active >= this.maxConcurrent) {
      this.windows.set(userId, recent);
      return null;
    }
    recent.push(now);
    this.windows.set(userId, recent);
    this.active.set(userId, active + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const n = (this.active.get(userId) ?? 1) - 1;
      if (n <= 0) this.active.delete(userId);
      else this.active.set(userId, n);
    };
  }
}
