import fs from 'fs';
import path from 'path';

export type Manifest = {
  lastSeq: number;
  tables: string[];
};

export class ManifestFile {
  private file: string;
  constructor(private dir: string) {
    this.file = path.join(dir, 'MANIFEST.json');
  }
  load(): Manifest {
    try {
      const txt = fs.readFileSync(this.file, 'utf-8');
      return JSON.parse(txt);
    } catch {
      return { lastSeq: 0, tables: [] };
    }
  }
  store(m: Manifest) {
    fs.writeFileSync(this.file, JSON.stringify(m, null, 2));
  }
}
