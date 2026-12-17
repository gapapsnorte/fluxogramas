/* Só no site: conta quantas vezes a ferramenta é aberta, para mensurar o uso. Manda data/hora, um número de aparelho
   sorteado aqui (não identifica a pessoa) e, só se a pessoa quiser dizer, a lotação e o nome. Nenhum texto, áudio ou
   fluxograma sai do aparelho. Endereço da planilha (Apps Script) em USO_URL; vazio = não manda nada. */
(function () {
  "use strict";
  var USO_URL = "https://script.google.com/macros/s/AKfycbxA-ngXXgVXZxdeAR31Qqc7H7EAb9Lj1EVPmhktUfAvcyMfZ0eYsR9uNc4NWPBN6FiX/exec";   // planilha "Fluxogramas – contagem de uso do site" (Drive mfc.rebeca)
  var K = "fb:uso", PRODUCAO = location.hostname === "gapapsnorte.github.io";
  var url = window.USO_URL_TESTE || (PRODUCAO ? USO_URL : "");
  var EXT = "Externo à SES";

  function ler() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }
  function gravar(u) { try { localStorage.setItem(K, JSON.stringify(u)); } catch (e) { } }
  var u = ler();
  if (!u.id) { u.id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); gravar(u); }

  function enviar(tipo) {
    if (!url) return;
    var d = new URLSearchParams({
      tipo: tipo, aparelho: u.id, lotacao: u.lotacao || "", instituicao: u.instituicao || "", nome: u.nome || "",
      versao: String(window.VERSAO_SITE || ""), tela: (matchMedia("(pointer:coarse)").matches ? "toque" : "mouse") + " " + innerWidth + "px"
    });
    try { if (navigator.sendBeacon && navigator.sendBeacon(url, d)) return; } catch (e) { }
    try { fetch(url, { method: "POST", mode: "no-cors", body: d, keepalive: true }).catch(function () { }); } catch (e) { }
  }

  /* Rodapé da exportação (PDF/PNG): passa a ser o setor informado, se ainda for o padrão ou o que foi posto aqui antes.
     Se a pessoa já escreveu outro texto em Exportar/Enviar, fica o dela. Continua editável lá. */
  var ROD_PADRAO = "GAPAPS/DIRAPS Norte – SES-DF";
  function rodapeDoSetor() {
    var setor = u.lotacao === EXT ? (u.instituicao || "") : (u.lotacao || "");
    if (!setor) return;
    var atual = "";
    try { atual = localStorage.getItem("fb:expRodTxt") || ""; } catch (e) { return; }
    if (atual && atual !== ROD_PADRAO && atual !== u.rodAuto) return;
    try { localStorage.setItem("fb:expRodTxt", setor); } catch (e) { return; }
    u.rodAuto = setor; gravar(u);
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function montar() {
    var lugar = document.getElementById("saudacao") || document.getElementById("guardados");
    if (!lugar || document.getElementById("uso")) return;
    var css = document.createElement("style");
    css.textContent =
      "#uso{font-size:14px;color:var(--suave);margin:8px 0 12px;text-align:center}" +
      "#uso a{display:inline-block;color:var(--tinta);font-weight:800;cursor:pointer;background:var(--lilas2);border-radius:999px;padding:5px 14px;text-decoration:none}" +
      "#uso a:hover{filter:brightness(.96)}#uso .feito{font-size:13px}#uso .feito a{background:none;padding:0;color:var(--suave);text-decoration:underline dotted}" +
      "#usoForm{display:none;background:var(--papel);border:1px solid var(--linha);border-radius:14px;padding:8px 10px;margin:6px 0 0;text-align:left}" +
      "#usoForm.ativa{display:block}" +
      "#usoForm p{margin:0 0 6px;line-height:1.35}" +
      "#usoForm input{width:100%;font:inherit;font-size:14px;font-weight:600;border:1px solid var(--linha);border-radius:10px;padding:7px 9px;margin:0 0 6px;background:var(--creme);color:var(--tinta)}" +
      "#usoForm .bts{display:flex;gap:6px;justify-content:flex-end}" +
      "#usoForm button{min-height:32px;padding:4px 12px;font-size:13px;border-radius:10px}" +
      "#usoInst{display:none}#usoInst.ativa{display:block}";
    document.head.appendChild(css);

    var dl = document.createElement("datalist");
    dl.id = "usoLista";
    dl.innerHTML = [EXT].concat(window.LOTACOES || []).map(function (x) { return "<option value=\"" + esc(x) + "\">"; }).join("");
    document.body.appendChild(dl);

    var cx = document.createElement("div");
    cx.id = "uso";
    cx.innerHTML =
      "<div id='usoLinha'></div>" +
      "<div id='usoForm'>" +
      "<p>Para mensurar o uso da ferramenta. É opcional: sem isso a ferramenta conta só o acesso, sem saber quem é. Seus textos e fluxogramas nunca saem do aparelho.</p>" +
      "<input id='usoLot' list='usoLista' placeholder='Lotação (sigla do SEI) ou &quot;" + EXT + "&quot;' autocomplete='off'>" +
      "<input id='usoInst' placeholder='Instituição ou setor (para quem é de fora da SES)' maxlength='120'>" +
      "<input id='usoNome' placeholder='Nome (opcional)' maxlength='80' autocomplete='name'>" +
      "<div class='bts'><button type='button' class='fino' id='usoNao'>Agora não</button><button type='button' class='forte' id='usoOk'>Enviar</button></div>" +
      "</div>";
    lugar.parentNode.insertBefore(cx, lugar.id === "saudacao" ? lugar.nextSibling : lugar);   // logo abaixo da saudação

    var $ = function (id) { return document.getElementById(id); };
    function linha() {
      if (u.lotacao) $("usoLinha").innerHTML = "<span class='feito'>📍 " + esc(u.lotacao === EXT ? (u.instituicao || EXT) : u.lotacao) + " · <a id='usoAbrir'>alterar</a></span>";
      else $("usoLinha").innerHTML = "<a id='usoAbrir'>📍 Conta pra gente: de qual setor você é?</a>";
      var a = $("usoAbrir");
      if (a) a.onclick = function () { abrir(true); };
    }
    function inst() { $("usoInst").classList.toggle("ativa", $("usoLot").value.trim() === EXT); }
    function abrir(sim) {
      $("usoForm").classList.toggle("ativa", sim);
      $("usoLinha").style.display = sim ? "none" : "";
      if (sim) { $("usoLot").value = u.lotacao || ""; $("usoInst").value = u.instituicao || ""; $("usoNome").value = u.nome || ""; inst(); $("usoLot").focus(); }
    }
    $("usoLot").oninput = inst;
    $("usoNao").onclick = function () { abrir(false); linha(); };   // o convite continua visível (pedido dela, 16/12)
    $("usoOk").onclick = function () {
      var lot = $("usoLot").value.trim().slice(0, 80);
      if (!lot) { $("usoLot").focus(); return; }
      var achada = (window.LOTACOES || []).filter(function (x) { return x.toUpperCase() === lot.toUpperCase(); })[0];
      u.lotacao = achada || (lot.toUpperCase() === EXT.toUpperCase() ? EXT : lot);
      u.instituicao = u.lotacao === EXT ? $("usoInst").value.trim().slice(0, 120) : "";
      u.nome = $("usoNome").value.trim().slice(0, 80);
      delete u.dispensou; gravar(u);
      rodapeDoSetor();
      enviar("identificacao");
      abrir(false); linha();
    };
    linha();
  }

  // uma abertura por aba: a 1ª visita recarrega a página sozinha (isolamento do sw.js) e não pode contar duas vezes
  try { if (!sessionStorage.getItem("fb:usoContou")) { sessionStorage.setItem("fb:usoContou", "1"); enviar("abertura"); } } catch (e) { enviar("abertura"); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar); else montar();
})();
