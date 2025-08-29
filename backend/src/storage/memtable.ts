import { SeqVal } from './types.js';

export class MemTable {
  private map = new Map<string, SeqVal>();
  sizeBytes = 0;

  put(key: Buffer, seq: number, val: Buffer|null) {
    const k = key.toString('binary');
    const prev = this.map.get(k);
    this.map.set(k, { seq, val });
    if (!prev) {
      this.sizeBytes += key.length + (val ? val.length : 0) + 24;
    } else {
      this.sizeBytes += (val ? val.length : 0) - (prev.val ? prev.val.length : 0);
    }
  }
  get(key: Buffer): SeqVal|undefined {
    const k = key.toString('binary');
    return this.map.get(k);
  }
  snapshot(): [Buffer, number, Buffer|null][] {
    const out: [Buffer, number, Buffer|null][] = [];
    for (const [k, {seq, val}] of this.map.entries()) {
      out.push([Buffer.from(k, 'binary'), seq, val ?? null]);
    }
    out.sort((a,b) => a[0].compare(b[0]));
    return out;
  }
  *iterRange(start: Buffer, end: Buffer): IterableIterator<[Buffer, number, Buffer|null]> {
    const s = this.snapshot();
    for (const [k, seq, v] of s) {
      if (k.compare(start) < 0) continue;
      if (k.compare(end) > 0) break;
      yield [k, seq, v];
    }
  }
  clear() { this.map.clear(); this.sizeBytes = 0; }
}
