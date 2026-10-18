/**
 * Synchronous single-flight gate used by the Clara chat hook.
 *
 * `tryEnter()` flips the flag synchronously, so a rapid double-click or a
 * held-down Enter cannot start a second request while the first is still in
 * flight. React state (`thinking`) lags behind the event, so a ref-based gate
 * is required to reliably prevent duplicate user + assistant messages.
 *
 * Pure and dependency-free so it can be unit-tested in plain Node.
 */
export function createSubmitGate() {
  let busy = false;
  return {
    isBusy() {
      return busy;
    },
    tryEnter() {
      if (busy) return false;
      busy = true;
      return true;
    },
    release() {
      busy = false;
    },
  };
}
