/** Bounded, read-only central enrichment for the interactive account view. Never pass writes here. */
export function createAccountCentralReadGate({ timeoutMs = 1500, cooldownMs = 15000, maxInFlight = 10, now = Date.now, schedule = setTimeout, cancel = clearTimeout } = {}) {
  const states = new Map();
  const unavailable = (code) => Object.assign(new Error('Central account read unavailable: ' + code), { code });
  return async (key, operation) => {
    let state = states.get(key);
    if (!state) { state = { active: 0, retryAfter: 0 }; states.set(key, state); }
    if (now() < state.retryAfter || state.active >= maxInFlight) throw unavailable('ACCOUNT_CENTRAL_READ_DEFERRED');
    state.active++;
    let timer;
    const pending = Promise.resolve().then(operation).finally(() => { state.active--; });
    const deadline = new Promise((_, reject) => {
      timer = schedule(() => {
        state.retryAfter = now() + cooldownMs;
        reject(unavailable('ACCOUNT_CENTRAL_READ_TIMEOUT'));
      }, timeoutMs);
    });
    try { return await Promise.race([pending, deadline]); }
    finally { cancel(timer); }
  };
}

export const runAccountCentralRead = createAccountCentralReadGate()
