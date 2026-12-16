/* Passo a passo em cartões (16/12): quem faz (um toque no ator, ou "outro") + o que faz. O próximo cartão aparece sozinho e a
   ação terminada em "?" abre as respostas Sim e Não. No fim só monta as linhas "Quem: o que faz" que o conversor já lê.
   Fonte única: web\passos.js (sincronizar.py copia para o app e o site). */
(function () {
  "use strict";
  var DICA_OUTRO = "Quem faz não está na lista? Escreva aqui o cargo, setor ou sistema. Ex.: Regulação";
  var DICA_ACAO = "Comece pelo verbo. Ex.: Conferir o cadastro. Se for uma decisão, termine com ? e as respostas aparecem.";
  var css = document.createElement("style");
  css.textContent = ".ps-card{position:relative;border:1px solid var(--linha,var(--line,#ddd));border-radius:14px;padding:9px 10px;margin:0 0 8px}" +
    ".ps-quem{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 6px;padding-right:30px}" +
    ".ps-quem button.ps-ator{min-height:32px;padding:4px 11px;font:inherit;font-size:14px;border-radius:12px;border:1px solid var(--linha,var(--line,#ddd));background:transparent;color:inherit;cursor:pointer}" +
    ".ps-quem button.ps-ator.sel{background:var(--lilas,#9B7FD9);border-color:var(--lilas,#9B7FD9);color:#fff}" +
    ".ps .ps-quem input.ps-outro{width:9em!important;padding:5px 10px;font-size:14px}" +
    ".ps input{font:inherit;width:100%;box-sizing:border-box;border:1px solid var(--linha,var(--line,#ddd));border-radius:10px;padding:9px 11px;background:var(--papel,var(--card,#fff));color:inherit}" +
    ".ps-x{position:absolute;top:4px;right:4px;min-height:28px;width:28px;padding:0;border:0;background:transparent;color:inherit;opacity:.5;cursor:pointer}" +
    ".ps-ramo{margin:8px 0 0 14px;padding-left:10px;border-left:3px solid var(--lilas,#9B7FD9)}.ps-ramo[hidden]{display:none}.ps-ramo b{display:block;font-size:14px;margin-bottom:4px}";
  document.head.appendChild(css);

  function el(tag, cls, pai) { var e = document.createElement(tag); if (cls) e.className = cls; if (pai) pai.appendChild(e); return e; }
  function limpo(s) { return String(s || "").replace(/[:?\n]+/g, " ").replace(/\s+/g, " ").trim(); }

  /* atores: função que devolve os nomes de "Quem participa?". caixaFim: onde fica o ator do "Como termina?" */
  window.FBPassos = function (caixa, caixaFim, atores) {
    caixa.classList.add("ps"); caixaFim.classList.add("ps");
    function outros(menos) {
      return [].concat.apply([], [caixa, caixaFim].map(function (c) { return [].slice.call(c.querySelectorAll(".ps-outro")); }))
        .filter(function (i) { return i !== menos; }).map(function (i) { return limpo(i.value); }).filter(Boolean);
    }
    function chips(linha) {
      var campo = linha.querySelector(".ps-outro"), sel = linha.getAttribute("data-sel") || "", vistos = {};
      [].forEach.call(linha.querySelectorAll(".ps-ator"), function (b) { b.remove(); });
      atores().concat(outros(campo)).map(limpo).forEach(function (a) {
        if (!a || vistos[a.toLowerCase()]) return;
        vistos[a.toLowerCase()] = 1;
        var b = el("button", "ps-ator" + (a === sel ? " sel" : "")); b.type = "button"; b.textContent = a;
        b.setAttribute("aria-pressed", a === sel);
        b.onclick = function () { linha.setAttribute("data-sel", a === linha.getAttribute("data-sel") ? "" : a); campo.value = ""; atualizar(); };
        linha.insertBefore(b, campo);
      });
    }
    function atualizar() { [caixa, caixaFim].forEach(function (c) { [].forEach.call(c.querySelectorAll(".ps-quem"), chips); }); }
    function quemEAcao(pai, dica) {
      var linha = el("div", "ps-quem", pai), outro = el("input", "ps-outro", linha);
      outro.placeholder = "outro…"; outro.title = DICA_OUTRO; outro.setAttribute("aria-label", DICA_OUTRO);
      outro.oninput = function () { if (outro.value) { linha.setAttribute("data-sel", ""); chips(linha); } };
      outro.onchange = atualizar;
      var acao = el("input", "ps-acao", pai); acao.placeholder = dica; acao.title = DICA_ACAO; acao.autocomplete = "off";
      chips(linha);
      return acao;
    }
    function cartao() {
      var c = el("div", "ps-card", caixa), x = el("button", "ps-x", c); x.type = "button"; x.textContent = "✕"; x.title = "Apagar este passo";
      var acao = quemEAcao(c, "O que faz?");
      var ramos = ["Sim", "Não"].map(function (r) {
        var d = el("div", "ps-ramo", c); d.hidden = true; d.setAttribute("data-r", r); el("b", "", d).textContent = "Se " + r.toLowerCase();
        quemEAcao(d, "O que faz? (vazio = segue adiante)");
        return d;
      });
      x.onclick = function () { c.remove(); if (!caixa.lastElementChild || caixa.lastElementChild.querySelector(".ps-acao").value) cartao(); atualizar(); };
      acao.oninput = function () {
        var decisao = /\?\s*$/.test(acao.value);
        ramos.forEach(function (d) { d.hidden = !decisao; });
        if (acao.value.trim() && c === caixa.lastElementChild) cartao();
      };
      acao.onkeydown = function (e) { if (e.key === "Enter" && c.nextElementSibling) { e.preventDefault(); c.nextElementSibling.querySelector(".ps-acao").focus(); } };
    }
    var fim;
    function limpar() { caixa.innerHTML = ""; caixaFim.innerHTML = ""; cartao(); fim = quemEAcao(caixaFim, "O que sai pronto? Ex.: Usuário com o aparelho"); }
    function quem(linha) { return limpo(linha.querySelector(".ps-outro").value) || linha.getAttribute("data-sel") || ""; }
    function frase(q, a) { return (q ? q + ": " : "") + a; }
    function passos() {
      var l = [];
      [].forEach.call(caixa.children, function (c) {
        var a = c.querySelector(":scope > .ps-acao").value.trim();
        if (!a) return;
        l.push(frase(quem(c.querySelector(":scope > .ps-quem")), a));
        if (/\?$/.test(a)) [].forEach.call(c.querySelectorAll(".ps-ramo"), function (d) {
          var a2 = d.querySelector(".ps-acao").value.trim();
          l.push("  " + d.getAttribute("data-r") + ": " + (a2 ? frase(quem(d.querySelector(".ps-quem")), a2) : "segue"));
        });
      });
      return l;
    }
    function linhaFim() {
      var q = quem(caixaFim.querySelector(".ps-quem")), a = fim.value.trim().replace(/[()]/g, "");
      return a ? frase(q, "Fim (" + a + ")") : q ? frase(q, "Fim") : "";
    }
    limpar();
    return {
      limpar: limpar, atualizar: atualizar, passos: passos, linhaFim: linhaFim,
      nomes: function () { var v = {}; return atores().concat(outros()).map(limpo).filter(function (a) { return a && !v[a] && (v[a] = 1); }); },
      preenchido: function () { return !!(passos().length || fim.value.trim() || outros().length); },
      focar: function () { var c = caixa.querySelector(".ps-acao"); if (c) c.focus(); }
    };
  };
})();
