/* Autocorreção com sugestão (30/11/2026): acha palavras que parecem erradas no texto transcrito ou escrito e propõe a
   troca; quem decide é a pessoa ("trocar" ou "manter"). Sem internet: usa o dicionário gerado dos textos que o conversor
   conhece (dicionario.js) e as trocas de mais de uma palavra que o Whisper costuma fazer ("via sem" → "via SEI").
   Roda no navegador (window.Corretor) e no Node (module.exports), para os testes. */
(function (raiz) {
  "use strict";
  function semAcento(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

  var cache = null;
  function preparar(D) {
    if (cache && cache.D === D) return cache;
    var porSem = {}, porTam = {};
    Object.keys(D.f).forEach(function (w) {
      var n = semAcento(w);
      if (!porSem[n] || D.f[w] > D.f[porSem[n]]) porSem[n] = w;
      (porTam[n.length] = porTam[n.length] || []).push(n);
    });
    // começos de palavra (5 a 10 letras), para reconhecer verbo conjugado pela família: "conservado" (conservar, conservação)
    var prefixos = {};
    Object.keys(porSem).forEach(function (n) { for (var k = 5; k <= Math.min(10, n.length); k++) prefixos[n.slice(0, k)] = 1; });
    cache = { D: D, porSem: porSem, porTam: porTam, prefixos: prefixos };
    return cache;
  }

  // distância de edição com troca de letras vizinhas; para quando passa do limite
  function distancia(a, b, lim) {
    if (Math.abs(a.length - b.length) > lim) return lim + 1;
    var ant2 = null, ant = [], i, j;
    for (j = 0; j <= b.length; j++) ant[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i], menor = i;
      for (j = 1; j <= b.length; j++) {
        var c = a[i - 1] === b[j - 1] ? 0 : 1;
        var v = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + c);
        if (ant2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, ant2[j - 2] + 1);
        cur[j] = v; if (v < menor) menor = v;
      }
      if (menor > lim) return lim + 1;
      ant2 = ant; ant = cur;
    }
    return ant[b.length];
  }

  function candidatos(C, w) {
    var D = C.D, n = semAcento(w), lim = n.length >= 7 ? 2 : 1, achados = [];
    // só o acento diferente: "pézinho" → "pezinho"
    if (C.porSem[n] && C.porSem[n] !== w.toLowerCase()) return /[áéíóúâêô](?:[a-z]|s|m)?$/i.test(w) ? [] : [C.porSem[n]];   // "país", "contêm" ficam
    for (var t = n.length - lim; t <= n.length + lim; t++) (C.porTam[t] || []).forEach(function (c) {
      var real = C.porSem[c];
      if (D.f[real] < 3 || (D.f[real] < 10 && raiz.VeroPT && !existeVero(real))) return;   // "lucas" (nome) não é sugestão
      var d = distancia(n, c, lim);
      if (d <= lim) achados.push({ w: real, d: d, f: D.f[real] });
    });
    // duas palavras grudadas: "seviável" → "se viável"
    for (var k = 2; k <= n.length - 2; k++) {
      var a = C.porSem[n.slice(0, k)], b = C.porSem[n.slice(k)];
      if (a && b && D.f[a] >= 20 && D.f[b] >= 3 && n.slice(k).length >= 3) achados.push({ w: a + " " + b, d: 1, f: Math.min(D.f[a], D.f[b]) });
    }
    achados.sort(function (x, y) { return x.d - y.d || y.f - x.f; });
    var vistos = {};
    return achados.filter(function (x) { if (vistos[x.w]) return false; vistos[x.w] = 1; return true; }).slice(0, 3).map(function (x) { return x.w; });
  }

  /* a palavra existe no português? Radicais e regras de sufixo/prefixo do Hunspell (vero.js, dicionário VERO do LibreOffice) */
  var vero = null;
  function prepararVero(V) {
    var rad = {}, sfx = {}, pfx = [];
    V.d.split(String.fromCharCode(10)).forEach(function (l) { var i = l.indexOf("/"); if (i < 0) rad[l] = rad[l] || ""; else rad[l.slice(0, i)] = (rad[l.slice(0, i)] || "") + l.slice(i + 1); });
    V.s.forEach(function (r) { var k = r[2].slice(-1); (sfx[k] = sfx[k] || []).push(r); });
    V.p.forEach(function (r) { pfx.push(r); });
    return { rad: rad, sfx: sfx, pfx: pfx, x: V.x || {}, re: {} };
  }
  function condicao(P, cond, fim) {
    if (!cond) return null;
    var k = (fim ? "s" : "p") + cond;
    return P.re[k] || (P.re[k] = new RegExp(fim ? "(?:" + cond + ")$" : "^(?:" + cond + ")"));
  }
  function porSufixo(P, w, exige) {
    var lista = (P.sfx[w.slice(-1)] || []).concat(P.sfx[""] || []);
    for (var i = 0; i < lista.length; i++) {
      var r = lista[i], add = r[2];
      if (add && w.slice(-add.length) !== add) continue;
      var raizP = w.slice(0, w.length - add.length) + r[1], f = P.rad[raizP];
      if (f == null || f.indexOf(r[0]) < 0 || (exige && f.indexOf(exige) < 0)) continue;
      var c = condicao(P, r[3], true);
      if (!c || c.test(raizP)) return true;
    }
    return false;
  }
  function existeVero(w) {
    var V = raiz.VeroPT;
    if (!V) return false;
    var P = vero || (vero = prepararVero(V));
    w = w.toLowerCase();
    if (P.rad[w] != null || porSufixo(P, w)) return true;
    for (var i = 0; i < P.pfx.length; i++) {
      var r = P.pfx[i], add = r[2];
      if (!add || w.indexOf(add) !== 0) continue;
      var resto = r[1] + w.slice(add.length), f = P.rad[resto], c = condicao(P, r[3], false);
      if (c && !c.test(resto)) continue;
      if (f != null && f.indexOf(r[0]) >= 0) return true;
      if (P.x[r[0]] && porSufixo(P, resto, r[0])) return true;
    }
    return false;
  }

  // plural e feminino de palavra que está no dicionário: "nossos", "seguidos", "maternidades"
  function variante(D, w) {
    var m = /^(.{3,}?)(s|es)$/.exec(w), base = m ? [m[1], w.slice(0, -1)] : [];
    if (/[oa]s?$/.test(w)) base.push(w.replace(/([oa])(s?)$/, function (x, v) { return v === "o" ? "a" : "o"; }), w.replace(/([oa])s$/, "$1"));
    return base.some(function (x) { return D.f[x]; });
  }
  // forma de verbo que o conversor reconhece ("lavada", "colocam", "esfregou")
  function verboConhecido(w) {
    var L = raiz.TextoLivre, M = raiz.ModeloTexto;
    return !!(L && M && L.infinitivo(M, w));
  }

  function trecho(texto, ini, fim) {
    var a = Math.max(0, ini - 40), b = Math.min(texto.length, fim + 40);
    a = texto.lastIndexOf(" ", ini - 30) > a ? texto.lastIndexOf(" ", ini - 30) + 1 : a;
    return { antes: (a > 0 ? "…" : "") + texto.slice(a, ini), depois: texto.slice(fim, b) + (b < texto.length ? "…" : "") };
  }

  /* opcoes: { pessoal: {palavra: 1} (as que a pessoa mandou manter), conhecida: function (palavra) -> bool (ex.: verbo que
     o conversor reconhece) }. Devolve [{ ini, fim, palavra, sugestoes: [...], antes, depois }] em ordem no texto. */
  function revisar(texto, D, opcoes) {
    D = D || raiz.DicionarioPT; opcoes = opcoes || {};
    if (!D || !texto) return [];
    var C = preparar(D), pessoal = opcoes.pessoal || {}, lista = [], ocupado = [];
    Object.keys(D.trocas || {}).forEach(function (de) {
      var re = new RegExp("(?<![A-Za-zÀ-ÿ])" + de.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![A-Za-zÀ-ÿ])", "gi"), m;
      while ((m = re.exec(texto))) {
        if (pessoal[m[0].toLowerCase()]) continue;
        lista.push({ ini: m.index, fim: m.index + m[0].length, palavra: m[0], sugestoes: [D.trocas[de]] });
        ocupado.push([m.index, m.index + m[0].length]);
      }
    });
    var re = /[A-Za-zÀ-ÿ]+/g, m, ja = {};
    while ((m = re.exec(texto))) {
      var w = m[0], ini = m.index, fim = ini + w.length, baixa = w.toLowerCase();
      if (w.length < 4 || pessoal[baixa] || ocupado.some(function (o) { return ini < o[1] && fim > o[0]; })) continue;
      if (/^[A-ZÀ-Ý]{2,}$/.test(w)) continue;                                   // sigla
      var inicioFrase = /(^|[.!?:]\s*|\n\s*)$/.test(texto.slice(0, ini));
      if (/^[A-ZÀ-Ý]/.test(w) && !inicioFrase) continue;                         // nome próprio no meio da frase
      if (D.f[baixa] || D.f[w] || variante(D, baixa) || existeVero(w)) continue;
      if ((opcoes.conhecida || verboConhecido)(w)) continue;
      var radical = /^(.{5,}?)(ando|endo|indo|ados?|adas?|idos?|idas?|ou|am|em|a|e|o)$/.exec(semAcento(w));
      var comAcento = C.porSem[semAcento(w)];                                    // "laboratorio" → "laboratório" não some pela família
      if (radical && C.prefixos[radical[1]] && !(comAcento && comAcento !== baixa)) continue;
      var sug = ja[baixa] || (ja[baixa] = candidatos(C, w));
      if (!sug.length) continue;
      if (/^[A-ZÀ-Ý]/.test(w)) sug = sug.map(function (s) { return s.charAt(0).toUpperCase() + s.slice(1); });
      lista.push({ ini: ini, fim: fim, palavra: w, sugestoes: sug });
    }
    lista.sort(function (a, b) { return a.ini - b.ini; });
    lista.forEach(function (x) { var t = trecho(texto, x.ini, x.fim); x.antes = t.antes; x.depois = t.depois; });
    return lista;
  }

  /* aplica as trocas escolhidas ([{ini, fim, por}]), de trás para a frente para não mexer nas posições */
  function aplicar(texto, escolhas) {
    escolhas.slice().sort(function (a, b) { return b.ini - a.ini; }).forEach(function (e) { texto = texto.slice(0, e.ini) + e.por + texto.slice(e.fim); });
    return texto;
  }

  var api = { revisar: revisar, aplicar: aplicar, distancia: distancia, existe: existeVero };
  raiz.Corretor = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
