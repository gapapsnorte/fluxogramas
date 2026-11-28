/* Versão web (iPhone, Android, computador): faz no navegador o que no APK é feito pelo Android (Ponte.kt).
   Guarda os fluxogramas no próprio aparelho, grava pelo microfone, transcreve no aparelho (transcrever.js) e
   entrega arquivos pela folha de compartilhar do sistema. Nada é enviado para servidor nenhum. */
(function () {
  "use strict";
  if (window.Android) return;
  var P = "fb:", fluxo = null, gravador = null, pedacos = [], cancelado = false;
  function evento(t, v) { if (window.appEvento) window.appEvento(t, v); }

  /* ---------- gravação ---------- */
  function iniciar() {
    cancelado = false; pedacos = [];
    if (!navigator.mediaDevices || !window.MediaRecorder) { evento("transcricao_erro", "este navegador não grava áudio"); return ""; }
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true } }).then(function (s) {
      if (cancelado) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      fluxo = s; gravador = new MediaRecorder(s);
      gravador.ondataavailable = function (e) { if (e.data && e.data.size) pedacos.push(e.data); };
      gravador.start(1000);
    }, function () { evento("transcricao_erro", "o microfone não foi autorizado. Autorize nas configurações do navegador e tente de novo"); });
    return "";
  }
  function soltar() { if (fluxo) fluxo.getTracks().forEach(function (t) { t.stop(); }); fluxo = null; }
  function parar() {
    if (!gravador) { evento("transcricao_erro", "a gravação não chegou a começar"); return; }
    var g = gravador; gravador = null;
    g.onstop = function () {
      soltar();
      var blob = new Blob(pedacos, { type: g.mimeType || "audio/mp4" }); pedacos = [];
      blob.arrayBuffer().then(amostras16k).then(transcrever).then(function (t) { evento("transcricao_fim", t); },
        function (e) { console.error(e); evento("transcricao_erro", (e && e.message) || String(e)); });
    };
    g.stop();
  }
  function cancelar() { cancelado = true; if (gravador) { try { gravador.onstop = null; gravador.stop(); } catch (e) { } gravador = null; } soltar(); }

  /* qualquer áudio que o navegador saiba abrir -> 16 kHz, mono, de -1 a 1 */
  function amostras16k(buf) {
    var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
    return new Promise(function (ok, falha) { ctx.decodeAudioData(buf, ok, falha); }).then(function (audio) {
      ctx.close();
      var off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.max(1, Math.ceil(audio.duration * 16000)), 16000);
      var fonte = off.createBufferSource(); fonte.buffer = audio; fonte.connect(off.destination); fonte.start();
      return off.startRendering();
    }).then(function (r) { return r.getChannelData(0); });
  }
  var modulo = null;
  function transcrever(amostras) {
    if (amostras.length < 8000) throw new Error("gravação curta demais");
    modulo = modulo || import("./transcrever.js");
    return modulo.then(function (m) { return m.transcrever(amostras, function (pct) { evento("transcricao_progresso", pct); }); });
  }

  /* ---------- arquivos ---------- */
  function arquivo(nome, mime, b64) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new File([u8], nome, { type: mime });
  }
  function baixar(f) {
    var a = document.createElement("a"), url = URL.createObjectURL(f);
    a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  /* O navegador só deixa abrir a folha de compartilhar em resposta direta a um toque; como montar o PDF leva um instante,
     o arquivo fica pronto e um botão próprio faz o envio. */
  function enviar(nome, mime, b64, modo) {
    var f = arquivo(nome, mime, b64);
    window.__ultimoEnvio = { nome: nome, mime: mime, tamanho: b64.length, modo: modo };
    var podeCompartilhar = modo === "compartilhar" && navigator.canShare && navigator.canShare({ files: [f] });
    if (!podeCompartilhar) { baixar(f); if (modo === "compartilhar") evento("aviso", "Este navegador não compartilha arquivos; o arquivo foi baixado."); return; }
    var v = document.createElement("div");
    v.style.cssText = "position:fixed;inset:0;z-index:70;background:rgba(74,63,85,.35);display:flex;align-items:flex-end";
    v.innerHTML = "<div style='background:#fff;width:100%;border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:10px'>" +
      "<b style='font-size:19px'>O arquivo está pronto</b><button class='forte' data-a='env'>Escolher para onde enviar</button><button data-a='baixar'>Só baixar</button><button class='fino' data-a='fechar'>Cancelar</button></div>";
    v.addEventListener("click", function (e) {
      var a = e.target.getAttribute && e.target.getAttribute("data-a");
      if (e.target === v || a === "fechar") v.remove();
      else if (a === "baixar") { baixar(f); v.remove(); }
      else if (a === "env") navigator.share({ files: [f], title: nome }).then(function () { v.remove(); }, function (er) { if (er && er.name !== "AbortError") { baixar(f); } v.remove(); });
    });
    document.body.appendChild(v);
  }

  window.PonteWeb = {
    web: true,
    guardar: function (k, v) { try { localStorage.setItem(P + k, v); } catch (e) { evento("aviso", "Sem espaço para guardar no aparelho."); } },
    obter: function (k) { return localStorage.getItem(P + k) || ""; },
    remover: function (k) { localStorage.removeItem(P + k); },
    chaves: function () { var o = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(P) === 0) o.push(k.slice(P.length)); } return JSON.stringify(o); },
    gravarIniciar: iniciar, gravarParar: parar, gravarCancelar: cancelar, enviar: enviar,
    versao: function () { return window.VERSAO_SITE || "web"; },
    _transcreverArquivo: function (buf) { return amostras16k(buf).then(transcrever); }
  };

  /* ---------- funcionar sem internet e com várias linhas de processamento ----------
     O sw.js guarda os arquivos no aparelho e põe os cabeçalhos de isolamento que o navegador exige para a transcrição usar
     mais de um núcleo. Na primeira visita a página recarrega uma vez para passar a ser servida por ele. */
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").then(function () {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      navigator.serviceWorker.ready.then(function () {
        if (!navigator.serviceWorker.controller && !sessionStorage.getItem("fb_recarregou")) { sessionStorage.setItem("fb_recarregou", "1"); location.reload(); }
      });
    }, function (e) { console.warn("sem funcionamento offline:", e); });
  }
})();
