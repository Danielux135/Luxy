// Only the signaling transport is substituted. SDP signatures, RTP/SCTP and both
// application endpoints run normally in their own Chromium renderers.
async function local(path, body) {
  const response = await globalThis.fetch('/fixture/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error('El transporte local rechazó ' + path + '.');
  return response.json();
}

export class GatewaySignalingTransport {
  async open(sid) {
    await local('open', { sid });
    let active = true,
      timer;
    const listeners = new Set();
    const poll = async () => {
      if (!active) return;
      try {
        for (const message of await local('poll', { sid }))
          for (const listener of listeners) listener(message);
      } finally {
        if (active) timer = globalThis.setTimeout(poll, 30);
      }
    };
    return {
      authorizationRemainingMs: () => (active ? 60000 : 0),
      get closed() {
        return !active;
      },
      subscribe(listener) {
        listeners.add(listener);
        if (listeners.size === 1) void poll();
        return () => listeners.delete(listener);
      },
      send: (message) => local('send', { message }),
      close: async () => {
        if (!active) return;
        active = false;
        globalThis.clearTimeout(timer);
        await local('close', { sid });
      },
    };
  }
  async sendRequest(message) {
    await local('request', { message });
  }
}
