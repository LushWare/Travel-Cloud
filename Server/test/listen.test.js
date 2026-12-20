import { afterEach, describe, expect, it } from 'vitest';
import express from 'express';
import { patchExpressListen } from '../src/listen.js';

const topology = {
  services: [
    { dir: 'lead-service', listenPort: 0, host: '127.0.0.1' },
  ],
};

let restore;
let server;
afterEach(async () => {
  restore?.();
  if (server?.listening) await new Promise((r) => server.close(r));
});

describe('patchExpressListen', () => {
  it('binds a service to the host chosen by the topology, not the one it asks for', async () => {
    // Port 0 lets the OS pick a free port, standing in for the internal port.
    restore = patchExpressListen(express, topology);
    const app = express();
    await new Promise((resolve) => { server = app.listen(0, '0.0.0.0', resolve); });
    expect(server.address().address).toBe('127.0.0.1');
  });

  it('serves the app on the bound port', async () => {
    restore = patchExpressListen(express, topology);
    const app = express();
    app.get('/health', (_req, res) => res.json({ status: 'ok' }));
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    const res = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('reports the service once it is listening', async () => {
    const seen = [];
    restore = patchExpressListen(express, topology, { onListening: (s) => seen.push(s.dir) });
    await new Promise((resolve) => { server = express().listen(0, resolve); });
    expect(seen).toEqual(['lead-service']);
  });

  it('serves the public listener through wrapPublic', async () => {
    const publicTopology = { services: [{ dir: 'gateway', listenPort: 0, host: '127.0.0.1', public: true }] };
    restore = patchExpressListen(express, publicTopology, {
      wrapPublic: (app) => (req, res) => { res.setHeader('x-wrapped', 'yes'); app(req, res); },
    });
    const app = express();
    app.get('/health', (_req, res) => res.json({ status: 'ok' }));
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    const res = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    expect(res.headers.get('x-wrapped')).toBe('yes');
  });

  it('does not wrap an internal service listener', async () => {
    let wrapped = false;
    restore = patchExpressListen(express, topology, { wrapPublic: (app) => { wrapped = true; return app; } });
    await new Promise((resolve) => { server = express().listen(0, resolve); });
    expect(wrapped).toBe(false);
  });

  it('throws when a module listens on a port outside the topology', () => {
    restore = patchExpressListen(express, topology);
    expect(() => express().listen(9999)).toThrow('A module tried to listen on port 9999, which is not in the monolith topology');
  });

  it('restores the original listen', () => {
    const original = express.application.listen;
    patchExpressListen(express, topology)();
    expect(express.application.listen).toBe(original);
  });
});
