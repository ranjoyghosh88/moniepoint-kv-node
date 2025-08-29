import { request } from 'undici';
import { log } from './logger.js';
export class Replicator {
    peers;
    constructor(peers) {
        this.peers = peers;
    }
    async forward(seq, key, val) {
        if (!this.peers.length)
            return;
        const body = { seq, key: key.toString('base64'), val: val ? val.toString('base64') : null };
        await Promise.allSettled(this.peers.map(async (peer) => {
            try {
                await request(`${peer}/replicate`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
            }
            catch (e) {
                log.warn('replication failed', peer, String(e));
            }
        }));
    }
}
