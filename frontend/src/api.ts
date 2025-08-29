export let BASE = localStorage.getItem('base') || 'http://127.0.0.1:8081';
export function setBase(u: string) { BASE = u; localStorage.setItem('base', u); }

export async function put(key: string, val: string) {
  const body = JSON.stringify({ key, value: btoa(val) });
  const r = await fetch(`${BASE}/kv`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body
  });
  return r.json();
}
export async function get(key: string) {
  const r = await fetch(`${BASE}/kv?key=${encodeURIComponent(key)}`);
  if (r.status === 404) return null;
  const data = await r.json();
  if (!data.value) return null;
  // decode base64 to string
  return atob(data.value);
}
export async function del(key: string) {
  const r = await fetch(`${BASE}/kv?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
  return r.json();
}
export async function range(start: string, end: string) {
  const r = await fetch(`${BASE}/range?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`);
  return r.json();
}
