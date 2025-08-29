import fs from 'fs';
import path from 'path';
import { MemTable } from './memtable.js';
import { WriteAheadLog, Op } from './wal.js';
import { SsTable } from './sstable.js';
import { ManifestFile, Manifest } from './manifest.js';

type RangeItem = { key: Buffer; val: Buffer|null };

export class LsmStore {
  private mem = new MemTable();
  private imm: MemTable|null = null;
  private tables: SsTable[] = [];
  private wal: WriteAheadLog;
  private manifest: ManifestFile;
  private seq = 0;
  private flushing = false;
  private compactionRunning = false;

  constructor(private dataDir: string, private memLimit: number, private fsyncAlways: boolean, private compactionMinTables: number, private compactionTargetBytes: number) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.manifest = new ManifestFile(dataDir);
    const m = this.manifest.load();
    this.seq = m.lastSeq;
    for (const base of m.tables) {
      const t = new SsTable(path.join(this.dataDir, base));
      t.load();
      this.tables.push(t);
    }
    this.wal = new WriteAheadLog(path.join(dataDir, 'wal.log'), fsyncAlways);
    for (const e of this.wal.replay()) {
      this.seq = Math.max(this.seq, e.seq);
      if (e.op === Op.Put) this.mem.put(e.key, e.seq, e.val);
      else this.mem.put(e.key, e.seq, null);
    }
    this.maybeFlush();
    setInterval(() => this.maybeCompact(), 15000).unref();
  }

  private nextSeq() { this.seq += 1; return this.seq; }
  private persistManifest() {
    const m: Manifest = { lastSeq: this.seq, tables: this.tables.map(t => path.basename(t.dataPath).slice(0,-4)) };
    this.manifest.store(m);
  }

  async put(key: Buffer, val: Buffer) {
    const seq = this.nextSeq();
    await this.wal.append({ op: Op.Put, seq, key, val });
    this.mem.put(key, seq, val);
    this.maybeFlush();
    return seq;
    }

  async batchPut(items: Array<[Buffer, Buffer]>) {
    let last = 0;
    for (const [k, v] of items) last = await this.put(k, v);
    return last;
  }

  async del(key: Buffer) {
    const seq = this.nextSeq();
    await this.wal.append({ op: Op.Del, seq, key, val: null });
    this.mem.put(key, seq, null);
    this.maybeFlush();
    return seq;
  }

  read(key: Buffer): Buffer|null {
    let bestSeq = -1;
    let best: Buffer|null = null;
    const m = this.mem.get(key);
    if (m && m.seq > bestSeq) { bestSeq = m.seq; best = m.val ?? null; }
    if (this.imm) {
      const im = this.imm.get(key);
      if (im && im.seq > bestSeq) { bestSeq = im.seq; best = im.val ?? null; }
    }
    for (let i = this.tables.length - 1; i >= 0; i--) {
      const r = this.tables[i].get(key);
      if (r && r.seq > bestSeq) { bestSeq = r.seq; best = r.val ?? null; }
    }
    if (bestSeq === -1) return null;
    return best;
  }

  *readRange(start: Buffer, end: Buffer): IterableIterator<RangeItem> {
    // K-way merge on key, choose highest sequence and ignore tombstones
    const iters: IterableIterator<[Buffer, number, Buffer|null]>[] = [];
    iters.push(this.mem.iterRange(start, end));
    if (this.imm) iters.push(this.imm.iterRange(start, end));
    for (let i = this.tables.length - 1; i >= 0; i--) iters.push(this.tables[i].iterRange(start, end));

    const heap: Array<{key: Buffer; seq: number; val: Buffer|null; idx: number}> = [];
    function push(idx: number) {
      const it = iters[idx];
      const nxt = it.next();
      if (!nxt.done) {
        const [k, s, v] = nxt.value;
        heap.push({ key: k, seq: s, val: v, idx });
      }
    }
    for (let i = 0; i < iters.length; i++) push(i);
    heap.sort((a,b)=> a.key.compare(b.key) || a.seq - b.seq);

    let current: Buffer|null = null;
    let bestSeq = -1;
    let bestVal: Buffer|null = null;

    while (heap.length) {
      heap.sort((a,b)=> a.key.compare(b.key) || a.seq - b.seq);
      const top = heap.shift()!;
      if (!current || top.key.compare(current) !== 0) {
        if (current && bestSeq !== -1 && bestVal) yield { key: current, val: bestVal };
        current = top.key;
        bestSeq = top.seq;
        bestVal = top.val;
      } else {
        if (top.seq > bestSeq) { bestSeq = top.seq; bestVal = top.val; }
      }
      // advance that iterator
      const it = iters[top.idx];
      const nxt = it.next();
      if (!nxt.done) {
        const [k, s, v] = nxt.value;
        heap.push({ key: k, seq: s, val: v, idx: top.idx });
      }
    }
    if (current && bestSeq !== -1 && bestVal) yield { key: current, val: bestVal };
  }

  private maybeFlush() {
    if (!this.flushing && this.mem.sizeBytes >= this.memLimit && !this.imm) {
      this.flushing = true;
      this.imm = this.mem;
      this.mem = new MemTable();
      setImmediate(() => this.flushImm().catch(()=>{}));
    }
  }

  private async flushImm() {
    const imm = this.imm!;
    const items = imm.snapshot();
    const base = path.join(this.dataDir, `sst_${Date.now()}_${process.pid}`);
    const t = new SsTable(base);
    t.createFromItems(items);
    this.tables.push(t);
    this.imm = null;
    this.flushing = false;
    this.persistManifest();
  }

  private maybeCompact() {
    if (this.compactionRunning) return;
    if (this.tables.length < this.compactionMinTables) return;
    this.compactionRunning = true;
    setImmediate(() => this.compactOnce().finally(() => { this.compactionRunning = false; }));
  }

  private async compactOnce() {
    // Simple strategy: merge the last N tables into one bigger table
    const n = Math.min(this.compactionMinTables, this.tables.length);
    const sel = this.tables.slice(-n);
    const items: Array<[Buffer, number, Buffer|null]> = [];
    for (const t of sel) {
      for (const [k, s, v] of t.iterRange(Buffer.alloc(0), Buffer.alloc(32, 0xFF))) {
        items.push([k, s, v]);
      }
    }
    const base = path.join(this.dataDir, `sst_${Date.now()}_${process.pid}_cmp`);
    const t = new SsTable(base);
    t.createFromItems(items);
    // replace
    this.tables = [...this.tables.slice(0, -n), t];
    // delete old files
    for (const tt of sel) {
      try { fs.unlinkSync(tt.dataPath); } catch {}
      try { fs.unlinkSync(tt.indexPath); } catch {}
      try { fs.unlinkSync(tt.bloomPath); } catch {}
    }
    this.persistManifest();
  }

  close() { this.wal.close(); for (const t of this.tables) t.close(); }
}
