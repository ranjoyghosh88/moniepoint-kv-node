import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUI from '@fastify/swagger-ui';
import { parseConfig } from './config.js';
import { LsmStore } from './storage/index.js';
import { Replicator } from './replication.js';
import { log } from './logger.js';
const cfg = parseConfig(process.argv.slice(2));
const app = Fastify({ logger: false });
// @ts-ignore
app.register(cors, {
    origin: true,
    methods: ['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
});
const store = new LsmStore(cfg.dataDir, cfg.memtableLimitBytes, cfg.fsyncAlways, cfg.compactionMinTables, cfg.compactionTargetBytes);
const repl = new Replicator(cfg.peers);
// Register Swagger and Swagger UI
app.register(fastifySwagger, {
    swagger: {
        info: {
            title: 'MoniepointKV API',
            description: 'API documentation for MoniepointKV backend',
            version: '1.0.0',
        },
        host: `localhost:${cfg.port}`,
        schemes: ['http'],
        consumes: ['application/json'],
        produces: ['application/json'],
        paths: {
            '/': {
                get: {
                    summary: 'Default route',
                    description: 'Returns a welcome message.',
                    responses: {
                        200: {
                            description: 'Welcome message',
                            content: {
                                'application/json': {
                                    schema: { type: 'object', properties: { message: { type: 'string' } } }
                                }
                            }
                        }
                    }
                }
            },
            '/health': {
                get: {
                    summary: 'Health check',
                    description: 'Returns ok: true if server is healthy.',
                    responses: {
                        200: {
                            description: 'Health status',
                            content: {
                                'application/json': {
                                    schema: { type: 'object', properties: { ok: { type: 'boolean' } } }
                                }
                            }
                        }
                    }
                }
            },
            '/kv': {
                get: {
                    summary: 'Get value by key',
                    parameters: [
                        { name: 'key', in: 'query', required: true, schema: { type: 'string' } }
                    ],
                    responses: {
                        200: { description: 'Value found', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } },
                        400: { description: 'Missing key' },
                        404: { description: 'Not found' }
                    }
                },
                put: {
                    summary: 'Put value by key',
                    parameters: [
                        { name: 'key', in: 'query', required: true, schema: { type: 'string' } },
                        { name: 'value', in: 'query', required: true, schema: { type: 'string' } }
                    ],
                    requestBody: {
                        content: {
                            'application/octet-stream': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        key: { type: 'string', description: 'Key to store. Example: "username"' },
                                        value: { type: 'string', description: 'Base64-encoded value to store. Example: "c2FtcGxl" for "sample"' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { 200: { description: 'Put success', content: { 'application/json': { schema: { type: 'object', properties: { seq: { type: 'number' } } } } } } }
                },
                /*put: {
                  summary: 'Put value by key',
                  parameters: [
                    { name: 'key', in: 'query', required: true, schema: { type: 'string' } },
                    { name: 'value', in: 'query', required: true, schema: { type: 'string' } }
                  ],
                  requestBody: {
                    required: true,
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          required: ['key', 'value'],
                          properties: {
                            key: { type: 'string', description: 'Key to store. Example: "username"' },
                            value: { type: 'string', description: 'Base64-encoded value to store. Example: "c2FtcGxl" for "sample"' }
                          }
                        }
                      }
                    }
                  },
                  responses: {
                    200: {
                      description: 'Put success',
                      content: {
                        'application/json': {
                          schema: {
                            type: 'object',
                            properties: {
                              seq: { type: 'number', description: 'Sequence number. Example: 1' },
                              value: { type: 'string', description: 'Base64-encoded value. Example: "dGVzdFZhbHVl"' }
                            }
                          }
                        }
                      }
                    }
                  }
                },*/
                delete: {
                    summary: 'Delete value by key',
                    parameters: [
                        { name: 'key', in: 'query', required: true, schema: { type: 'string' } }
                    ],
                    responses: { 200: { description: 'Delete success', content: { 'application/json': { schema: { type: 'object', properties: { seq: { type: 'number' } } } } } } }
                }
            },
            '/batch': {
                post: {
                    summary: 'Batch put values',
                    requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'array', items: { type: 'string' } } } } } } } },
                    responses: { 200: { description: 'Batch put success', content: { 'application/json': { schema: { type: 'object', properties: { seq: { type: 'number' }, count: { type: 'number' } } } } } } }
                }
            },
            '/range': {
                get: {
                    summary: 'Get range of key-values',
                    parameters: [
                        { name: 'start', in: 'query', required: false, schema: { type: 'string' } },
                        { name: 'end', in: 'query', required: false, schema: { type: 'string' } }
                    ],
                    responses: { 200: { description: 'Range result', content: { 'application/json': { schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'array', items: { type: 'string' } } } } } } } } }
                }
            },
            '/replicate': {
                post: {
                    summary: 'Replicate data',
                    requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { seq: { type: 'number' }, key: { type: 'string' }, val: { type: 'string' } } } } } },
                    responses: { 200: { description: 'Replication success', content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } } } }
                }
            }
        }
    },
});
app.register(fastifySwaggerUI, {
    routePrefix: '/docs',
    uiConfig: {
        docExpansion: 'full',
        deepLinking: false
    },
});
import { buildRoutes } from './routes.js';
buildRoutes(app, store, repl);
app.listen({ port: cfg.port, host: '0.0.0.0' }).then(addr => {
    log.info('server started', addr, cfg);
    log.info('Swagger docs available at /docs');
});
