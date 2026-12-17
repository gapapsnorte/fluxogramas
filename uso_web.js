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

  /* Árvore das lotações (pedido dela, 16/12): só siglas; a unidade principal guarda as subdivisões, que abrem num toque.
     A pai de cada sigla é o ancestral mais próximo que existe na lista. Os filhos só são desenhados quando o ramo abre. */
  var arv = null;
  function arvore() {
    if (arv) return arv;
    var L = window.LOTACOES || [], tem = {}, filhos = {}, raizes = [];
    L.forEach(function (x) { tem[x] = 1; });
    L.forEach(function (x) {
      var p = x, pai = null;
      while (p.lastIndexOf("/") > 3) { p = p.slice(0, p.lastIndexOf("/")); if (tem[p]) { pai = p; break; } }
      if (pai) (filhos[pai] = filhos[pai] || []).push(x); else raizes.push(x);
    });
    var total = {};
    function conta(x) { var n = 0; (filhos[x] || []).forEach(function (f) { n += 1 + conta(f); }); return (total[x] = n); }
    raizes.forEach(conta);
    return (arv = { filhos: filhos, raizes: raizes, total: total });
  }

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
      "#usoInst{display:none}#usoInst.ativa{display:block}" +
      "#usoArv{max-height:190px;overflow:auto;border:1px solid var(--linha);border-radius:10px;padding:4px 6px;margin:0 0 6px;font-size:13px}" +
      "#usoArv details>summary{list-style:none;cursor:pointer;padding:2px 0;white-space:nowrap}" +
      "#usoArv details>summary::-webkit-details-marker{display:none}" +
      "#usoArv details>summary:before{content:'▸';display:inline-block;width:14px;color:var(--suave)}" +
      "#usoArv details[open]>summary:before{content:'▾'}" +
      "#usoArv .fl{margin-left:7px;padding-left:9px;border-left:1px solid var(--linha)}" +
      "#usoArv .it{display:inline-block;font-weight:800;color:#3E6B57;padding:1px 4px;border-radius:6px;cursor:pointer;white-space:nowrap}" +
      "#usoArv .folha{padding:2px 0 2px 14px}" +
      "#usoArv .it:hover{background:var(--lilas2)}#usoArv .it.sel{background:var(--lilas);color:#fff}" +
      "#usoArv .n{font-size:11px;color:var(--suave);background:var(--creme);border-radius:999px;padding:0 6px;margin-left:4px}";
    document.head.appendChild(css);

    var cx = document.createElement("div");
    cx.id = "uso";
    cx.innerHTML =
      "<div id='usoLinha'></div>" +
      "<div id='usoForm'>" +
      "<p>Identifique-se para personalizar sua experiência: seu setor já vem no rodapé dos PDFs e imagens. Também nos ajuda a mensurar o uso da ferramenta. É opcional, e seus textos e fluxogramas nunca saem do aparelho.</p>" +
      "<input id='usoLot' placeholder='Procure a sigla (ex.: gapaps) ou escolha abaixo' autocomplete='off'>" +
      "<div id='usoArv'></div>" +
      "<input id='usoInst' placeholder='Instituição ou setor (para quem é de fora da SES)' maxlength='120'>" +
      "<input id='usoNome' placeholder='Nome (opcional)' maxlength='80' autocomplete='name'>" +
      "<div class='bts'><button type='button' class='fino' id='usoNao'>Agora não</button><button type='button' class='forte' id='usoOk'>Salvar</button></div>" +
      "</div>";
    lugar.parentNode.insertBefore(cx, lugar.id === "saudacao" ? lugar.nextSibling : lugar);   // logo abaixo da saudação

    var $ = function (id) { return document.getElementById(id); };
    function rotulo(x, pai) { return pai ? x.slice(pai.length + 1) : x; }
    function no(x, pai) {
      var A = arvore(), f = A.filhos[x], it = "<span class='it' data-v=\"" + esc(x) + "\" title=\"" + esc(x) + "\">" + esc(rotulo(x, pai)) + "</span>";
      if (!f) return "<div class='folha'>" + it + "</div>";
      return "<details data-v=\"" + esc(x) + "\"><summary>" + it + "<span class='n'>" + A.total[x] + "</span></summary><div class='fl'></div></details>";
    }
    function desenharRaizes() { $("usoArv").innerHTML = "<div class='folha'><span class='it' data-v=\"" + esc(EXT) + "\">" + esc(EXT) + "</span></div>" + arvore().raizes.map(function (x) { return no(x, null); }).join(""); marcar(); }
    function marcar() {
      var v = $("usoLot").value.trim().toUpperCase();
      [].forEach.call($("usoArv").querySelectorAll(".it"), function (e) { e.classList.toggle("sel", e.getAttribute("data-v").toUpperCase() === v); });
    }
    $("usoArv").addEventListener("toggle", function (e) {
      var d = e.target; if (!d.open || d.getAttribute("data-ok")) return;
      var x = d.getAttribute("data-v"); d.setAttribute("data-ok", "1");
      d.querySelector(".fl").innerHTML = (arvore().filhos[x] || []).map(function (f) { return no(f, x); }).join(""); marcar();
    }, true);
    $("usoArv").addEventListener("click", function (e) {
      var it = e.target.closest(".it"); if (!it) return;
      // clicar na palavra escolhe a sigla E abre/fecha o ramo (pedido dela, 16/12); se for mais fundo, a escolha passa para a de dentro
      $("usoLot").value = it.getAttribute("data-v"); inst(); marcar();
    });
    function procurar() {
      var q = $("usoLot").value.trim().toUpperCase();
      inst();
      if (q.length < 2 || (window.LOTACOES || []).some(function (x) { return x.toUpperCase() === q; }) || q === EXT.toUpperCase()) { if (!$("usoArv").getAttribute("data-raiz")) { desenharRaizes(); $("usoArv").setAttribute("data-raiz", "1"); } else marcar(); return; }
      var achou = (window.LOTACOES || []).filter(function (x) { return x.toUpperCase().indexOf(q) >= 0; }).slice(0, 80);
      if ("EXTERNO".indexOf(q) === 0 || EXT.toUpperCase().indexOf(q) >= 0) achou.unshift(EXT);
      $("usoArv").removeAttribute("data-raiz");
      $("usoArv").innerHTML = achou.length ? achou.map(function (x) { return "<div class='folha'><span class='it' data-v=\"" + esc(x) + "\">" + esc(x) + "</span></div>"; }).join("") : "<div class='folha' style='color:var(--suave)'>Nenhuma sigla com esse trecho. Pode salvar assim mesmo.</div>";
    }
    function linha() {
      if (u.lotacao) $("usoLinha").innerHTML = "<span class='feito'>📍 " + esc(u.lotacao === EXT ? (u.instituicao || EXT) : u.lotacao) + " · <a id='usoAbrir'>alterar</a></span>";
      else $("usoLinha").innerHTML = "<a id='usoAbrir'>✨ Personalize sua experiência e ajude a melhorar a ferramenta</a>";
      var a = $("usoAbrir");
      if (a) a.onclick = function () { abrir(true); };
    }
    function inst() { $("usoInst").classList.toggle("ativa", $("usoLot").value.trim() === EXT); }
    function abrir(sim) {
      $("usoForm").classList.toggle("ativa", sim);
      $("usoLinha").style.display = sim ? "none" : "";
      if (sim) { $("usoLot").value = u.lotacao || ""; $("usoInst").value = u.instituicao || ""; $("usoNome").value = u.nome || ""; $("usoArv").removeAttribute("data-raiz"); procurar(); $("usoLot").focus(); }
    }
    $("usoLot").oninput = procurar;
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
