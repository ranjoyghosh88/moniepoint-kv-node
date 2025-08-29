MoniepointKV (Node JavaScript + React TypeScript)

Goal
Persistent Key Value storage engine with a Log Structured Merge design, network available through a Hyper Text Transfer Protocol server, optional best effort asynchronous replication, a small React TypeScript console, and clear run and test instructions.

Quick start
Backend
1. cd backend
2. npm install
3. npm run build
4. npm start -- --dataDir ./data1 --port 8081 --peers http://127.0.0.1:8082

Second node for replication (optional)
1. cd backend
2. npm start -- --dataDir ./data2 --port 8082 --peers http://127.0.0.1:8081

Frontend
1. cd frontend
2. npm install
3. npm run dev
4. Open the printed local host address and set the backend base uniform resource locator in the top right

Docker (one node + frontend)
1. docker compose up --build

Design summary
Write path
Append to Write Ahead Log, update memory table, acknowledge after durable append. When memory table exceeds a threshold, snapshot and flush into a new immutable Sorted String Table segment.

Read path
Check memory table then immutable snapshot then Sorted String Tables from newest to oldest using a sparse index and a simple bloom filter to cut down unnecessary disk seeks.

Delete path
Write a tombstone record. Compaction later discards shadowed values.

Range scans
Merge iterate across memory and Sorted String Tables that overlap the range.

Compaction
Background worker merges smaller Sorted String Tables into larger ones to keep read amplification bounded.

Replication
Best effort asynchronous forward to peers after local durability. Idempotence through a monotonically increasing sequence number per node.

Limits
No sharding in this version. Replication is best effort and does not provide strict consistency.

Folders
backend  Storage engine and Hyper Text Transfer Protocol server
frontend React TypeScript console
