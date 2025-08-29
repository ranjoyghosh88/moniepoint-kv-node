export type Config = {
  dataDir: string;
  port: number;
  peers: string[];
  memtableLimitBytes: number;
  fsyncAlways: boolean;
  compactionMinTables: number;
  compactionTargetBytes: number;
};

export function parseConfig(argv: string[]): Config {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      const v = argv[i+1] && !argv[i+1].startsWith("--") ? argv[++i] : "true";
      args.set(k, v);
    }
  }
  const peersArg = args.get("peers") || "";
  return {
    dataDir: args.get("dataDir") || "./data",
    port: Number(args.get("port") || "8081"),
    peers: peersArg ? peersArg.split(",").map(s => s.trim()).filter(Boolean) : [],
    memtableLimitBytes: Number(args.get("memtable") || 8*1024*1024),
    fsyncAlways: (args.get("fsyncAlways") || "true") === "true",
    compactionMinTables: Number(args.get("compactionMinTables") || "4"),
    compactionTargetBytes: Number(args.get("compactionTargetBytes") || String(64*1024*1024)),
  };
}
