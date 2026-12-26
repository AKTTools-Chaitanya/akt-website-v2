/**
 * A serial queue: each enqueued async task runs only after the previous one settles.
 *
 * Cart mutations go through the shared API as add/minus DELTAS, and an absolute-quantity change is
 * implemented as read-current → compute-delta → update. If two such mutations overlap they both read
 * the SAME stale quantity and their deltas compound into a wrong total. Serialising every mutation
 * guarantees each one reads the cart left by the previous mutation, so rapid +/− clicks, overlapping
 * increment/decrement, and duplicate clicks resolve to the correct quantity. A failed task never
 * blocks the next, and the server response stays authoritative (the cart state is always reconciled
 * from it, never from an optimistic guess alone).
 */
/**
 * Self-healing: the chain advances when a task settles OR after `guardMs`, whichever comes first, so
 * a single task that NEVER settles (e.g. a fetch with no timeout that hangs on a dead socket) can no
 * longer wedge the queue permanently and freeze every later cart operation until a page reload. The
 * caller still receives the task's real result via `run` — the guard only releases the *next* task.
 * The guard is a deep backstop: every cart fetch now has its own ~12–15s timeout, so in practice a
 * task settles long before this fires and strict serialisation (the whole point of the queue) is
 * preserved. The guard timer is cleared the instant the task settles, so no timer is ever left
 * dangling in the common path.
 */
const DEFAULT_GUARD_MS = 20_000;

export function createSerialQueue(guardMs: number = DEFAULT_GUARD_MS) {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    // Run the task after the previous link releases, whether it fulfilled, rejected or timed out.
    const run = tail.then(task, task);
    // Advance the chain on settle or on the guard, whichever is first — and never leave a live timer.
    tail = new Promise<void>((resolve) => {
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(release, guardMs);
      run.then(release, release);
    });
    return run;
  };
}
