Backend

Run
npm install
npm run build
npm start -- --dataDir ./data1 --port 8081 --peers http://127.0.0.1:8082

Endpoints
PUT /kv?key=yourKey    body is value as bytes
GET /kv?key=yourKey
DELETE /kv?key=yourKey
POST /batch            body {"items":[["k1","v1"],["k2","v2"]]}
GET /range?start=a&end=z
GET /health

Environment options
--dataDir storage path
--port server port
--peers comma separated peer uniform resource locators
--memtable memory threshold in bytes to trigger flush
--fsyncAlways true or false
--compactionMinTables minimum count to trigger compaction
--compactionTargetBytes target segment size
