import { request } from 'undici';
async function main() {
    const base = process.env.BASE || 'http://127.0.0.1:8081';
    const n = Number(process.env.N || 1000);
    const start = Date.now();
    for (let i = 0; i < n; i++) {
        const key = `k${i}`;
        const val = `v${i}`;
        await request(`${base}/kv?key=${encodeURIComponent(key)}`, { method: 'PUT', body: val });
    }
    const dur = Date.now() - start;
    console.log(`wrote ${n} items in ${dur} milliseconds rate ${(n * 1000 / dur).toFixed(1)} per second`);
}
main().catch(e => { console.error(e); process.exit(1); });
