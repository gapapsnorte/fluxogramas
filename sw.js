/* Guarda o app no aparelho para funcionar sem internet e põe os cabeçalhos de isolamento (COOP/COEP) que o navegador
   exige para a transcrição usar mais de um núcleo. A linha VERSAO é trocada por montar_site.py a cada publicação. */
const VERSAO = "20261129-1352";
const LEVE = "fb-app-" + VERSAO;      // tela, conversor, editor: busca a versão nova quando há internet
const PESADO = "fb-voz-1";            // modelo de voz e biblioteca de transcrição (uns 100 MB): baixa uma vez só
const ehPesado = url => /\/(modelos|vendor\/ort|vendor\/tjs)\//.test(url.pathname);

self.addEventListener("install", e => { self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== LEVE && k !== PESADO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function isolar(r) {
  if (!r || r.status === 0) return r;
  const h = new Headers(r.headers);
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Embedder-Policy", "require-corp");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    if (ehPesado(url)) {
      const c = await caches.open(PESADO), g = await c.match(e.request);
      if (g) return isolar(g);
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return isolar(r);
    }
    const c = await caches.open(LEVE);
    try {
      const r = await fetch(e.request, { cache: "no-cache" });
      if (r.ok) c.put(e.request, r.clone());
      return isolar(r);
    } catch (erro) {
      const g = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === "navigate" ? await c.match("index.html") : null);
      if (g) return isolar(g);
      throw erro;
    }
  })());
});
