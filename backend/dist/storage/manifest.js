import fs from 'fs';
import path from 'path';
export class ManifestFile {
    dir;
    file;
    constructor(dir) {
        this.dir = dir;
        this.file = path.join(dir, 'MANIFEST.json');
    }
    load() {
        try {
            const txt = fs.readFileSync(this.file, 'utf-8');
            return JSON.parse(txt);
        }
        catch {
            return { lastSeq: 0, tables: [] };
        }
    }
    store(m) {
        fs.writeFileSync(this.file, JSON.stringify(m, null, 2));
    }
}
