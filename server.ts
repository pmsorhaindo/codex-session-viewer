import { join } from "path";

const publicDir = join(process.cwd(), "public");

const server = Bun.serve({
  port: Number(process.env.PORT || 5173),
  fetch(req) {
    const url = new URL(req.url);
    let path = url.pathname;
    if (path === "/") path = "/index.html";

    const filePath = join(publicDir, decodeURIComponent(path));
    try {
      const file = Bun.file(filePath);
      if (file.size > 0 || file.type) {
        return new Response(file, { headers: { "Cache-Control": "no-cache" } });
      }
    } catch {}

    // SPA fallback
    const index = Bun.file(join(publicDir, "index.html"));
    return new Response(index, { headers: { "Cache-Control": "no-cache" } });
  },
});

console.log(`🚀 Serving on http://localhost:${server.port}`);

