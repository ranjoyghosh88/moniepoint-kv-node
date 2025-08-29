import crypto from 'crypto';
export class Bloom {
    bits;
    numBits;
    numHash;
    constructor(numBits = 8192, numHash = 4) {
        this.numBits = numBits;
        this.numHash = numHash;
        this.bits = Buffer.alloc(Math.ceil(numBits / 8));
    }
    hashes(key) {
        const h1 = BigInt('0x' + crypto.createHash('sha256').update(key).digest('hex'));
        const h2 = BigInt('0x' + crypto.createHash('md5').update(key).digest('hex'));
        const out = [];
        for (let i = 0; i < this.numHash; i++) {
            const v = Number((h1 + BigInt(i) * h2) % BigInt(this.numBits));
            out.push(v);
        }
        return out;
    }
    add(key) {
        for (const idx of this.hashes(key)) {
            this.bits[Math.floor(idx / 8)] |= (1 << (idx % 8));
        }
    }
    mightContain(key) {
        for (const idx of this.hashes(key)) {
            if ((this.bits[Math.floor(idx / 8)] & (1 << (idx % 8))) === 0)
                return false;
        }
        return true;
    }
    toBytes() {
        const meta = Buffer.alloc(8);
        meta.writeUInt32LE(this.numBits, 0);
        meta.writeUInt32LE(this.numHash, 4);
        return Buffer.concat([meta, this.bits]);
    }
    static fromBytes(b) {
        const numBits = b.readUInt32LE(0);
        const numHash = b.readUInt32LE(4);
        const bl = new Bloom(numBits, numHash);
        bl.bits = b.slice(8);
        return bl;
    }
}
