import fs from 'fs';
import path from 'path';
import { Bloom } from './bloom.js';
// Record header: seq(8le) | klen(4le) | vlen(4le) | tomb(1)
function u64le(n) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; }
export class SsTable {
    dataPath;
    indexPath;
    bloomPath;
    file;
    index = [];
    bloom;
    constructor(basePath) {
        this.dataPath = basePath + ".sst";
        this.indexPath = basePath + ".idx";
        this.bloomPath = basePath + ".blm";
    }
    createFromItems(items, indexStride = 64) {
        // Deduplicate keeping highest sequence per key
        const map = new Map();
        for (const [k, s, v] of items) {
            const key = k.toString('binary');
            const prev = map.get(key);
            if (!prev || s > prev[0])
                map.set(key, [s, v]);
        }
        const final = Array.from(map.entries()).map(([k, [s, v]]) => [Buffer.from(k, 'binary'), s, v])
            .sort((a, b) => a[0].compare(b[0]));
        const bloom = new Bloom(Math.max(8192, final.length * 10), 4);
        fs.mkdirSync(path.dirname(this.dataPath), { recursive: true });
        const df = fs.openSync(this.dataPath, 'w');
        const ix = fs.openSync(this.indexPath, 'w');
        let offset = 0;
        let stride = 0;
        for (const [k, s, v] of final) {
            bloom.add(k);
            const klen = k.length;
            const val = v ?? Buffer.alloc(0);
            const vlen = val.length;
            const tomb = v ? 0 : 1;
            const hdr = Buffer.concat([u64le(s), Buffer.alloc(4), Buffer.alloc(4), Buffer.from([tomb])]);
            hdr.writeUInt32LE(klen, 8);
            hdr.writeUInt32LE(vlen, 12);
            fs.writeSync(df, hdr);
            fs.writeSync(df, k);
            if (vlen)
                fs.writeSync(df, val);
            if (stride % indexStride === 0) {
                const kmeta = Buffer.alloc(8);
                kmeta.writeUInt32LE(klen, 0);
                kmeta.writeUInt32LE(offset, 4);
                fs.writeSync(ix, Buffer.concat([kmeta, k]));
            }
            stride += 1;
            offset += hdr.length + klen + vlen;
        }
        fs.fsyncSync(df);
        fs.closeSync(df);
        fs.fsyncSync(ix);
        fs.closeSync(ix);
        fs.writeFileSync(this.bloomPath, bloom.toBytes());
        this.load();
    }
    load() {
        this.file = fs.openSync(this.dataPath, 'r');
        this.index = [];
        if (fs.existsSync(this.indexPath)) {
            const b = fs.readFileSync(this.indexPath);
            let off = 0;
            while (off + 8 <= b.length) {
                const klen = b.readUInt32LE(off);
                off += 4;
                const pos = b.readUInt32LE(off);
                off += 4;
                const key = b.slice(off, off + klen);
                off += klen;
                this.index.push({ key, offset: pos });
            }
        }
        if (fs.existsSync(this.bloomPath)) {
            this.bloom = Bloom.fromBytes(fs.readFileSync(this.bloomPath));
        }
    }
    close() { if (this.file)
        fs.closeSync(this.file); }
    seekOffsetForKey(key) {
        if (!this.index.length)
            return 0;
        let lo = 0, hi = this.index.length - 1, pos = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const cmp = this.index[mid].key.compare(key);
            if (cmp <= 0) {
                pos = this.index[mid].offset;
                lo = mid + 1;
            }
            else
                hi = mid - 1;
        }
        return pos;
    }
    get(key) {
        if (this.bloom && !this.bloom.mightContain(key))
            return undefined;
        const f = this.file;
        const stat = fs.fstatSync(f);
        let off = this.seekOffsetForKey(key);
        let bestSeq = -1;
        let bestVal = null;
        while (off + 8 + 4 + 4 + 1 <= stat.size) {
            const hdr = Buffer.alloc(8 + 4 + 4 + 1);
            fs.readSync(f, hdr, 0, hdr.length, off);
            off += hdr.length;
            const seq = Number(hdr.readBigUInt64LE(0));
            const klen = hdr.readUInt32LE(8);
            const vlen = hdr.readUInt32LE(12);
            const tomb = hdr.readUInt8(16) === 1;
            const k = Buffer.alloc(klen);
            fs.readSync(f, k, 0, klen, off);
            off += klen;
            const v = Buffer.alloc(vlen);
            if (vlen) {
                fs.readSync(f, v, 0, vlen, off);
                off += vlen;
            }
            const cmp = k.compare(key);
            if (cmp === 0) {
                if (seq > bestSeq) {
                    bestSeq = seq;
                    bestVal = tomb ? null : v;
                }
            }
            else if (cmp > 0 && bestSeq !== -1) {
                break;
            }
        }
        if (bestSeq === -1)
            return undefined;
        return { seq: bestSeq, val: bestVal };
    }
    *iterRange(start, end) {
        const f = this.file;
        const stat = fs.fstatSync(f);
        let off = this.seekOffsetForKey(start);
        while (off + 8 + 4 + 4 + 1 <= stat.size) {
            const hdr = Buffer.alloc(8 + 4 + 4 + 1);
            fs.readSync(f, hdr, 0, hdr.length, off);
            off += hdr.length;
            const seq = Number(hdr.readBigUInt64LE(0));
            const klen = hdr.readUInt32LE(8);
            const vlen = hdr.readUInt32LE(12);
            const tomb = hdr.readUInt8(16) === 1;
            const k = Buffer.alloc(klen);
            fs.readSync(f, k, 0, klen, off);
            off += klen;
            const v = Buffer.alloc(vlen);
            if (vlen) {
                fs.readSync(f, v, 0, vlen, off);
                off += vlen;
            }
            if (k.compare(end) > 0)
                break;
            if (k.compare(start) >= 0) {
                yield [k, seq, tomb ? null : v];
            }
        }
    }
}
