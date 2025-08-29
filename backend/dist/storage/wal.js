import fs from 'fs';
import path from 'path';
import { crc32 } from './crc32.js';
const MAGIC = Buffer.from("MPKV1\0\0", "binary"); // 8 bytes
// Header layout: MAGIC(8) | op(1) | seq(8 le) | klen(4 le) | vlen(4 le) | crc32(4 le)
export var Op;
(function (Op) {
    Op[Op["Put"] = 1] = "Put";
    Op[Op["Del"] = 2] = "Del";
})(Op || (Op = {}));
function u64le(n) {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(n));
    return b;
}
function u32le(n) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n >>> 0);
    return b;
}
export class WriteAheadLog {
    file;
    fsyncAlways;
    fd;
    lock = Promise.resolve();
    constructor(file, fsyncAlways) {
        this.file = file;
        this.fsyncAlways = fsyncAlways;
        fs.mkdirSync(path.dirname(file), { recursive: true });
        this.fd = fs.openSync(file, 'a+');
    }
    async append(e) {
        const klen = e.key.length;
        const v = e.val ?? Buffer.alloc(0);
        const vlen = v.length;
        const payload = Buffer.concat([Buffer.from([e.op]), u64le(e.seq), u32le(klen), u32le(vlen), e.key, v]);
        const hdr = Buffer.concat([MAGIC, Buffer.from([e.op]), u64le(e.seq), u32le(klen), u32le(vlen), u32le(crc32(payload))]);
        await this.queue(async () => {
            fs.writeSync(this.fd, hdr);
            fs.writeSync(this.fd, e.key);
            if (vlen)
                fs.writeSync(this.fd, v);
            if (this.fsyncAlways) {
                fs.fsyncSync(this.fd);
            }
        });
    }
    async queue(fn) {
        const prev = this.lock;
        let resolve;
        this.lock = new Promise(r => resolve = r);
        await prev;
        try {
            await fn();
        }
        finally {
            resolve();
        }
    }
    close() { try {
        fs.fsyncSync(this.fd);
    }
    catch { } fs.closeSync(this.fd); }
    replay() {
        const out = [];
        const f = fs.openSync(this.file, 'r');
        const stat = fs.fstatSync(f);
        let off = 0;
        while (off + 8 + 1 + 8 + 4 + 4 + 4 <= stat.size) {
            const hdr = Buffer.alloc(8 + 1 + 8 + 4 + 4 + 4);
            fs.readSync(f, hdr, 0, hdr.length, off);
            off += hdr.length;
            if (!hdr.slice(0, 8).equals(MAGIC))
                break;
            const op = hdr.readUInt8(8);
            const seq = Number(hdr.readBigUInt64LE(9));
            const klen = hdr.readUInt32LE(17);
            const vlen = hdr.readUInt32LE(21);
            const crc = hdr.readUInt32LE(25);
            const key = Buffer.alloc(klen);
            fs.readSync(f, key, 0, klen, off);
            off += klen;
            const val = Buffer.alloc(vlen);
            if (vlen) {
                fs.readSync(f, val, 0, vlen, off);
                off += vlen;
            }
            const payload = Buffer.concat([Buffer.from([op]), Buffer.alloc(8)]); // dummy
            const p = Buffer.concat([Buffer.from([op]), Buffer.alloc(8)]);
            const pay = Buffer.concat([Buffer.from([op]), Buffer.alloc(8)]); // unused
            const calc = (() => {
                const tmp = Buffer.concat([Buffer.from([op]), Buffer.alloc(8), Buffer.alloc(4), Buffer.alloc(4), key, val]);
                tmp.writeBigUInt64LE(BigInt(seq), 1);
                tmp.writeUInt32LE(klen, 9);
                tmp.writeUInt32LE(vlen, 13);
                return crc32(tmp);
            })();
            if (calc !== crc)
                break;
            out.push({ op, seq, key, val: vlen ? val : null });
        }
        fs.closeSync(f);
        return out;
    }
}
