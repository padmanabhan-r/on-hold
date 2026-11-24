// THROWAWAY: the stand-in for "a person has answered". Starts the hand-over on a running main.ts
// (run it with --handover manual). Talks only to the local control port, never through the tunnel.
const res = await fetch('http://127.0.0.1:8788/handover', { method: 'POST' });
console.log(res.ok ? 'hand-over started' : `failed: ${res.status}`);
