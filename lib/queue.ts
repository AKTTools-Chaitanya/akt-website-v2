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
export function createSerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    // Run the task after the previous settles, whether it fulfilled or rejected.
    const run = tail.then(task, task);
    // Keep the chain alive: the next task waits on a promise that never rejects.
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}
