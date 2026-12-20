import http from 'node:http';

/**
 * Every copied service still ends its index.js with `app.listen(PORT, ...)`,
 * exactly as in Services/. Its scoped PORT is its internal port, so the call
 * identifies the service. This patch binds that port on the host the topology
 * chose: loopback for services, MONOLITH_HOST for the gateway. Any host argument
 * the service passes is ignored, so no internal service is ever exposed.
 *
 * `wrapPublic(app)`, if given, returns the request handler used for the public
 * (gateway) listener in place of the app itself: the monolith's CORS guard.
 *
 * Returns a function that restores the original `listen`.
 */
export function patchExpressListen(express, topology, { onListening, wrapPublic } = {}) {
  const byPort = new Map(topology.services.map((s) => [s.listenPort, s]));
  const original = express.application.listen;

  express.application.listen = function monolithListen(...args) {
    const service = byPort.get(Number(args[0]));
    if (!service) {
      throw new Error(`A module tried to listen on port ${args[0]}, which is not in the monolith topology`);
    }
    const callback = args.find((a) => typeof a === 'function');
    const handler = service.public && wrapPublic ? wrapPublic(this) : this;
    const server = http.createServer(handler);
    server.listen(service.listenPort, service.host, () => {
      onListening?.(service, server);
      callback?.();
    });
    return server;
  };

  return () => { express.application.listen = original; };
}
