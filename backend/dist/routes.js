export function buildRoutes(app, store, repl) {
    app.get('/', {
        schema: {
            description: 'Default route',
            response: {
                200: {
                    type: 'object',
                    properties: { message: { type: 'string' } }
                }
            }
        }
    }, async () => ({ message: 'Welcome to MoniepointKV API' }));
    app.get('/health', {
        schema: {
            description: 'Health check',
            response: {
                200: {
                    type: 'object',
                    properties: { ok: { type: 'boolean' } }
                }
            }
        }
    }, async () => ({ ok: true }));
    app.get('/kv', {
        schema: {
            description: 'Get value by key',
            query: {
                type: 'object',
                properties: {
                    key: { type: 'string', description: 'Key to fetch' }
                },
                required: ['key']
            },
            response: {
                200: {
                    type: 'object',
                    properties: {
                        value: { type: 'string', description: 'Base64-encoded value' }
                    }
                },
                400: { type: 'object', properties: { error: { type: 'string' } } },
                404: { type: 'object', properties: { error: { type: 'string' } } }
            }
        }
    }, async (req, reply) => {
        const key = Buffer.from(String((req.query || {}).key || ''), 'utf-8');
        if (!key.length) {
            reply.code(400);
            return { error: 'missing key' };
        }
        const v = store.read(key);
        if (v === null) {
            reply.code(404);
            return { error: 'not found' };
        }
        return { value: v.toString('base64') };
    });
    app.put('/kv', {
        schema: {
            description: 'Put value by key',
            body: {
                type: 'object',
                required: ['key', 'value'],
                properties: {
                    key: { type: 'string', minLength: 1, description: 'Key to store. Example: "username"' },
                    value: { type: 'string', minLength: 1, description: 'Base64-encoded value to store. Example: "c2FtcGxl" for "sample"' }
                }
            },
            response: {
                200: {
                    type: 'object',
                    properties: {
                        seq: { type: 'number', description: 'Sequence number. Example: 1' },
                        value: { type: 'string', description: 'Base64-encoded value. Example: "dGVzdFZhbHVl"' }
                    }
                },
                400: { type: 'object', properties: { error: { type: 'string' } } },
                404: { type: 'object', properties: { error: { type: 'string' } } }
            }
        }
    }, async (req, reply) => {
        const body = req.body;
        if (!body.key || !body.value) {
            reply.code(400);
            return { error: 'Missing key or value' };
        }
        const keyBuf = Buffer.from(body.key, 'utf-8');
        const valBuf = Buffer.from(body.value, 'base64');
        const seq = await store.put(keyBuf, valBuf);
        await repl.forward(seq, keyBuf, valBuf);
        return { seq, value: body.value };
    });
    app.delete('/kv', {
        schema: {
            description: 'Delete value by key',
            query: {
                type: 'object',
                properties: {
                    key: { type: 'string', description: 'Key to delete' }
                },
                required: ['key']
            },
            response: {
                200: { type: 'object', properties: { seq: { type: 'number' } } }
            }
        }
    }, async (req, reply) => {
        // @ts-ignore
        const key = Buffer.from(String(req.query.key || ''), 'utf-8');
        const seq = await store.del(key);
        await repl.forward(seq, key, null);
        return { seq };
    });
    app.post('/batch', {
        schema: {
            description: 'Batch put values',
            body: {
                type: 'object',
                properties: {
                    items: {
                        type: 'array',
                        items: { type: 'array', items: { type: 'string' } }
                    }
                }
            },
            response: {
                200: { type: 'object', properties: { seq: { type: 'number' }, count: { type: 'number' } } }
            }
        }
    }, async (req, reply) => {
        const body = req.body || {};
        const items = (body.items || []).map(([k, v]) => [Buffer.from(k), Buffer.from(v)]);
        const last = await store.batchPut(items);
        for (const [k, v] of items)
            await repl.forward(last, k, v);
        return { seq: last, count: items.length };
    });
    app.get('/range', {
        schema: {
            description: 'Get range of key-values',
            query: {
                type: 'object',
                properties: {
                    start: { type: 'string', description: 'Start key' },
                    end: { type: 'string', description: 'End key' }
                }
            },
            response: {
                200: {
                    type: 'object',
                    properties: {
                        items: {
                            type: 'array',
                            items: { type: 'array', items: { type: 'string' } }
                        }
                    }
                }
            }
        }
    }, async (req, reply) => {
        // @ts-ignore
        const start = Buffer.from(String(req.query.start || ''), 'utf-8');
        // @ts-ignore
        const end = Buffer.from(String(req.query.end || 'ÿ'), 'utf-8');
        const out = [];
        for (const { key, val } of store.readRange(start, end)) {
            if (val)
                out.push([key.toString('utf-8'), val.toString('utf-8')]);
        }
        return { items: out };
    });
    app.post('/replicate', {
        schema: {
            description: 'Replicate data',
            body: {
                type: 'object',
                properties: {
                    seq: { type: 'number' },
                    key: { type: 'string' },
                    val: { type: 'string', nullable: true }
                }
            },
            response: {
                200: { type: 'object', properties: { ok: { type: 'boolean' } } }
            }
        }
    }, async (req, reply) => {
        const body = req.body || {};
        const seq = Number(body.seq);
        const key = Buffer.from(String(body.key || ''), 'base64');
        const val = body.val ? Buffer.from(String(body.val), 'base64') : null;
        // Idempotence by ignoring if our local sequence is already ahead handled by store
        if (val)
            await store.put(key, val);
        else
            await store.del(key);
        return { ok: true };
    });
}
