import crypto from 'crypto';

export class Bloom {
  bits: Buffer;
  numBits: number;
  numHash: number;
  constructor(numBits: number = 8192, numHash: number = 4) {
    this.numBits = numBits;
    this.numHash = numHash;
    this.bits = Buffer.alloc(Math.ceil(numBits/8));
  }
  private hashes(key: Buffer) {
    const h1 = BigInt('0x' + crypto.createHash('sha256').update(key).digest('hex'));
    const h2 = BigInt('0x' + crypto.createHash('md5').update(key).digest('hex'));
    const out: number[] = [];
    for (let i = 0; i < this.numHash; i++) {
      const v = Number((h1 + BigInt(i) * h2) % BigInt(this.numBits));
      out.push(v);
    }
    return out;
  }
  add(key: Buffer) {
    for (const idx of this.hashes(key)) {
      this.bits[Math.floor(idx/8)] |= (1 << (idx % 8));
    }
  }
  mightContain(key: Buffer) {
    for (const idx of this.hashes(key)) {
      if ((this.bits[Math.floor(idx/8)] & (1 << (idx % 8))) === 0) return false;
    }
    return true;
  }
  toBytes(): Buffer {
    const meta = Buffer.alloc(8);
    meta.writeUInt32LE(this.numBits, 0);
    meta.writeUInt32LE(this.numHash, 4);
    return Buffer.concat([meta, this.bits]);
  }
  static fromBytes(b: Buffer): Bloom {
    const numBits = b.readUInt32LE(0);
    const numHash = b.readUInt32LE(4);
    const bl = new Bloom(numBits, numHash);
    bl.bits = b.slice(8);
    return bl;
  }
}
