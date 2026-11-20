// Metro config: aggiunge un proxy di sviluppo /supabase/* -> Supabase locale (127.0.0.1:54321).
// Così il telefono raggiunge Supabase attraverso lo stesso indirizzo di Metro,
// anche in modalità tunnel (`npm run dev:mobile`), senza esporre altre porte del Mac.
const http = require("node:http");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const SUPABASE = { host: "127.0.0.1", port: 54321 };
const PREFIX = "/supabase";

const previous = config.server?.enhanceMiddleware;

config.server = {
  ...config.server,
  enhanceMiddleware: (middleware, server) => {
    const base = previous ? previous(middleware, server) : middleware;
    return (req, res, next) => {
      if (!req.url || !req.url.startsWith(`${PREFIX}/`)) return base(req, res, next);
      const upstream = http.request(
        {
          ...SUPABASE,
          method: req.method,
          path: req.url.slice(PREFIX.length),
          headers: { ...req.headers, host: `${SUPABASE.host}:${SUPABASE.port}` }
        },
        (up) => {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
        }
      );
      upstream.on("error", (err) => {
        res.statusCode = 502;
        res.end(`Supabase locale non raggiungibile: ${err.message}`);
      });
      req.pipe(upstream);
    };
  }
};

module.exports = config;
