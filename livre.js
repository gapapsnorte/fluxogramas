/* Leitura de texto livre (memorando, ata, fala, frase corrida) com um classificador pequeno, treinado fora e
   guardado em modelo_texto.js. Sem IA e sem internet: só contas com pesos.
   Usado por texto.js; o treino (treino_conversor/treinar.js) usa as mesmas funções daqui para não haver diferença
   entre o que se aprende e o que se aplica. */
(function (raiz) {
  "use strict";

  var TAGS = ["O", "B-TAR", "I-TAR", "B-DEC", "I-DEC", "B-FIM", "I-FIM", "B-VOL", "I-VOL", "B-RAM", "I-RAM", "B-PAR", "I-PAR", "B-CON", "I-CON"];
  var TIPOS = ["tarefa", "usuario", "manual", "servico", "envio", "recebimento", "subprocesso", "espera", "mensagem"];

  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function cap(s) { s = String(s || "").trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  /* ---------- palavras ---------- */
  var L = "0-9A-Za-zÀ-ÖØ-öø-ÿºª";
  var RE_TOK = new RegExp("\\n|\\t|[" + L + "]+(?:[-'’.][" + L + "]+)*|[^\\s" + L + "]", "g");
  /* digitação do dia a dia: para o classificador, "qdo" é "quando" (o texto original não muda) */
  var ABREV = { qdo: "quando", qd: "quando", qnd: "quando", qndo: "quando", tb: "tambem", tbm: "tambem", pra: "para", pras: "para", pros: "pro", vc: "voce", vcs: "voces", q: "que", pq: "porque", hj: "hoje", msg: "mensagem", msgs: "mensagens", dps: "depois", mto: "muito", mta: "muita" };
  var EXPANDE = { qdo: "quando", qd: "quando", qnd: "quando", qndo: "quando", tb: "também", tbm: "também", vc: "você", vcs: "vocês", q: "que", pq: "porque", hj: "hoje", msg: "mensagem", msgs: "mensagens", dps: "depois", mto: "muito", mta: "muita" };
  function expande(t) { var e = EXPANDE[t.toLowerCase()]; return e ? (/^[A-ZÀ-Ú]/.test(t) ? cap(e) : e) : t; }
  function tokens(texto) {
    var out = [], m, n;
    RE_TOK.lastIndex = 0;
    while ((m = RE_TOK.exec(texto))) { n = norm(m[0]); out.push({ t: m[0], s: m.index, e: m.index + m[0].length, n: ABREV.hasOwnProperty(n) ? ABREV[n] : n }); }
    return out;
  }

  /* informações de posição: linha, frase, recuo, marcador */
  function contexto(texto, toks) {
    var linha = 0, frase = 0, inicioLinha = true, info = [], linhas = [];
    var linhaInfo = function (pos) {
      var a = texto.lastIndexOf("\n", pos - 1) + 1, b = texto.indexOf("\n", pos); if (b < 0) b = texto.length;
      var l = texto.slice(a, b);
      return { recuo: /^[ \t]+\S/.test(l), marcador: /^\s*([-•*●▪]|\d{1,3}[.)º]|[a-z]\))\s/.test(l), pergunta: /\?\s*$/.test(l), dois: /^\s*[^:\n]{1,60}:\s/.test(l), tab: /\t/.test(l) };
    };
    for (var i = 0; i < toks.length; i++) {
      var k = toks[i];
      if (k.t === "\n") { info.push({ linha: linha, frase: frase, ini: false, nl: true }); linha++; frase++; inicioLinha = true; continue; }
      if (inicioLinha) { linhas[linha] = linhaInfo(k.s); }
      info.push({ linha: linha, frase: frase, ini: inicioLinha });
      inicioLinha = false;
      if (/^[.!?;]$/.test(k.t)) frase++;
    }
    info.forEach(function (x) { x.L = linhas[x.linha] || {}; });
    return info;
  }

  /* ---------- léxico de atores (setores, papéis) ---------- */
  function Lexico(entradas) {
    this.raiz = {};
    var self = this;
    (entradas || []).forEach(function (e) { self.add(e.v, e.c, e.sig); });
  }
  Lexico.prototype.add = function (variante, canon, sig) {
    var ts = tokens(String(variante || "")).filter(function (k) { return k.t !== "\n"; });
    if (!ts.length || !canon) return;
    var no = this.raiz;
    ts.forEach(function (k) { no = no[k.n] = no[k.n] || {}; });
    if (!no.$ || (no.$.sig && !sig)) no.$ = { c: canon, sig: !!sig && ts.length === 1 };
  };
  var RE_SIGLA = /^[A-ZÀ-Ú]{2,}[A-Z0-9À-Ú]*$/;
  var NAO_SIGLA = { SEI: 1, PEC: 1, SUS: 1, PDPAS: 1, SISREG: 1, CPF: 1, OK: 1, ATA: 1, CNES: 1, DODF: 1, CID: 1, PDF: 1, NIS: 1, CNS: 1, RG: 1, DF: 1, GDF: 1, POP: 1, BPMN: 1, ESUS: 1, TR: 1, ETP: 1, OF: 1, NF: 1, PSE: 1, APS: 1, AB: 1, SMS: 1, WHATSAPP: 1, EPI: 1, EPIS: 1, CEP: 1, II: 1, III: 1, IV: 1, VI: 1, VII: 1, OBS: 1, EM: 1, NO: 1, NA: 1, DE: 1, AO: 1, DA: 0, DO: 0 };
  var CABECA = {}, ADJ = {}, PARA_GEN = {};
  "setor nucleo gerencia diretoria coordenacao servico assessoria secretaria superintendencia chefia equipe comissao colegiado almoxarifado farmacia laboratorio ouvidoria protocolo unidade area central".split(" ").forEach(function (w) { CABECA[w] = 1; });
  "imediata imediato regional tecnica tecnico responsavel local administrativa administrativo executora executor gestora gestor multiprofissional central requisitante demandante solicitante".split(" ").forEach(function (w) { ADJ[w] = 1; });
  "que forma modo acordo novo nova cada todo toda".split(" ").forEach(function (w) { PARA_GEN[w] = 1; });
  // palavra comum escrita em maiúsculas ("SE", "EMITIR", "ATIVIDADE") não é sigla; trecho todo em maiúsculas também não
  var PALAVRA_COMUM = /^(se|e|ou|de|da|do|das|dos|que|nao|sim|para|com|por|art|fim|item|o|a|os|as|um|uma|no|na|em|ao|aos|ate|apos|caso|quando|todo|toda|novo|nova|lei|ver|anexo|obs|nota|atencao|urgente|importante|prazo|etapa|passo|inicio|tipo|fase|valor|total|data|hora|local|numero|processo|documento|memorando|oficio|despacho|circular|pop|ata|prova|teste|exame)$/;
  function lexOk(lex, k) { return !!lex.raiz[k.n]; }
  /* menções de ator no texto: [{i, j, c, conhecido}] (j exclusivo) */
  Lexico.prototype.mencoes = function (toks) {
    var out = [], i = 0;
    while (i < toks.length) {
      var no = this.raiz, j = i, melhor = null;
      while (j < toks.length && no[toks[j].n]) {
        no = no[toks[j].n]; j++;
        if (no.$ && !(no.$.sig && !RE_SIGLA.test(toks[i].t))) melhor = { i: i, j: j, c: no.$.c, conhecido: true };
      }
      // "UBS 12 de Sobradinho", "UBS 20 (Planaltina)"
      if (!melhor && /^ubs$/i.test(toks[i].t) && toks[i + 1] && /^\d+$/.test(toks[i + 1].t)) {
        var f = i + 2;
        if (toks[f] && /^(de|do|da)$/.test(toks[f].n) && toks[f + 1] && /^[A-ZÀ-Ú]/.test(toks[f + 1].t)) { f += 2; if (toks[f] && /^(I|II|III)$/.test(toks[f].t)) f++; }
        melhor = { i: i, j: f, c: null, conhecido: false };
        melhor.c = "UBS " + toks[i + 1].t + (f > i + 2 ? " " + toks.slice(i + 2, f).map(function (k) { return k.t; }).join(" ") : "");
      }
      // "pelas gerencias", "pela equipe": quem faz, dito na voz passiva, sem complemento
      if (!melhor && toks[i - 1] && /^(pela|pelo|pelas|pelos)$/.test(toks[i - 1].n) && CABECA[toks[i].n.replace(/s$/, "")] && !(toks[i + 1] && /^(de|da|do|das|dos)$/.test(toks[i + 1].n))) {
        melhor = { i: i, j: i + 1, c: cap(toks[i].t.toLowerCase()), conhecido: false, generico: true };
      }
      if ((!melhor || melhor.j === i + 1) && CABECA[toks[i].n] && !(toks[i - 1] && /^(do|da|de)$/.test(toks[i - 1].n) && toks[i - 2] && CABECA[toks[i - 2].n])) {
        var q = i + 1;
        if (toks[q] && ADJ[toks[q].n]) q++;
        for (var ch = 0; ch < 3; ch++) {
          if (toks[q] && /^(de|da|do|das|dos)$/.test(toks[q].n) && toks[q + 1] && /^[a-zà-ÿ]/i.test(toks[q + 1].t) && !PARA_GEN[toks[q + 1].n]) {
            q += 2; if (toks[q] && ADJ[toks[q].n]) q++;
          } else break;
        }
        if (q > i + 1 && (!melhor || q > melhor.j)) melhor = { i: i, j: q, c: cap(toks.slice(i, q).map(function (k) { return k.t; }).join(" ")).replace(/^(\S+)/, function (x) { return x.charAt(0).toUpperCase() + x.slice(1).toLowerCase(); }), conhecido: false, generico: true };
      }
      if (!melhor && RE_SIGLA.test(toks[i].t) && toks[i].t.length <= 10 && !NAO_SIGLA[toks[i].t] && !NAO_SIGLA[toks[i].n.toUpperCase()] && !PALAVRA_COMUM.test(toks[i].n) &&
        !(toks[i].n.length >= 5 && /(ar|er|ir|cao|coes|mento|dade|ivo|iva|ico|ica|ado|ada|ido|ida|ente|ante)$/.test(toks[i].n)) &&
        !((toks[i - 1] && RE_SIGLA.test(toks[i - 1].t) && toks[i - 1].t.length > 1 && !lexOk(this, toks[i - 1])) || (toks[i + 1] && RE_SIGLA.test(toks[i + 1].t) && toks[i + 1].t.length > 1 && !lexOk(this, toks[i + 1])))) {
        melhor = { i: i, j: i + 1, c: toks[i].t, conhecido: false, solta: true };
      }
      if (melhor) { out.push(melhor); i = melhor.j; } else i++;
    }
    return out;
  };

  /* ---------- traços do etiquetador ---------- */
  function forma(t) {
    if (/^\d+$/.test(t)) return "D";
    if (RE_SIGLA.test(t)) return "AA";
    if (/^[A-ZÀ-Ú]/.test(t)) return "Aa";
    if (/^[a-zà-ÿ]/.test(t)) return "a";
    if (t === "\n") return "NL";
    if (t === "\t") return "TAB";
    return "P" + t;
  }
  var COND = {};
  "se caso havendo houver existindo quando verifica verificar avalia avaliar confere conferir checa analisa sendo estando constatada constatado identificada identificado hipotese ausencia inexistindo faltando".split(" ").forEach(function (w) { COND[w] = 1; });
  /* traços que não dependem das etiquetas anteriores (calculados uma vez por texto) */
  /* visão da frase inteira (o etiquetador olha palavra a palavra; em texto de norma a pista está longe: "deverá", futuro,
     "caso…" no começo, item numerado). Calculada uma vez por frase e repetida em cada palavra dela. */
  function tracosDeFrase(toks, info, verbos) {
    var porFrase = {}, out = new Array(toks.length);
    for (var i = 0; i < toks.length; i++) { if (toks[i].t === "\n") continue; var f = info[i].frase; (porFrase[f] = porFrase[f] || []).push(i); }
    Object.keys(porFrase).forEach(function (f) {
      var xs = porFrase[f], fs = [], ini = 0, pv = -1, par = 0;
      while (ini < xs.length - 1 && !/^[A-Za-zÀ-ÿ]{2,}/.test(toks[xs[ini]].t)) ini++;
      var k0 = toks[xs[ini]], n0 = k0 ? k0.n : "";
      if (ini > 0) fs.push("F:num");
      if (/(ar|er|ir|or)$/.test(n0) && n0.length >= 4 && verbos && (verbos[n0] || /^[A-ZÀ-Ú]/.test(k0.t))) fs.push("F:infIni");
      if (COND[n0] || /^(nos|em|na|no)$/.test(n0) && toks[xs[ini + 1]] && /^(casos?|hipotese|ausencia|situacoes|situacao)$/.test(toks[xs[ini + 1]].n)) fs.push("F:condIni");
      if (/^(apos|depois|antes|durante|ao|quando|uma|assim)$/.test(n0)) fs.push("F:tempIni");
      if (/^(cabe|compete|incumbe|atribuicoes|atribui-se|sao)$/.test(n0)) fs.push("F:competeIni");
      var temDever = false, temFut = false, temPass = false, temGer = false;
      for (var q = ini; q < xs.length; q++) {
        var k = toks[xs[q]];
        if (DEVER[k.n]) { temDever = true; if (pv < 0) pv = q; }
        else if (futuroInf(k)) { temFut = true; if (pv < 0) pv = q; }
        else if (/^(é|são|será|serão|foi|foram)$/i.test(k.t) && toks[xs[q + 1]] && /(ado|ada|ados|adas|ido|ida|idos|idas)$/.test(toks[xs[q + 1]].n)) { temPass = true; if (pv < 0) pv = q; }
        else if (verbos && verbos[k.n] && verbos[k.n] !== k.n && pv < 0 && !/(cao|coes|mento|mentos|s)$/.test(k.n) && !(toks[xs[q] - 1] && /^(o|a|os|as|de|do|da|um|uma|no|na)$/.test(toks[xs[q] - 1].n))) pv = q;
        if (/ndo$/.test(k.n) && k.n.length > 5) temGer = true;
      }
      if (temDever) fs.push("F:dever"); if (temFut) fs.push("F:futuro"); if (temPass) fs.push("F:passiva"); if (temGer) fs.push("F:gerundio");
      if (pv < 0) fs.push("F:semVerbo");
      fs.push("F:tam=" + (xs.length <= 6 ? "c" : xs.length <= 18 ? "m" : xs.length <= 40 ? "l" : "xl"));
      for (var p = 0; p < xs.length; p++) {
        var x = xs[p], kt = toks[x], g = fs.slice();
        g.push("P:" + (p < ini ? "num" : p === ini ? "ini" : p === ini + 1 ? "2" : pv >= 0 && p < pv ? "antesV" : pv >= 0 && p === pv ? "V" : pv >= 0 && p === pv + 1 ? "V+1" : pv >= 0 && p === pv + 2 ? "V+2" : "resto"));
        if (kt.t === "(") par++;
        if (par > 0) g.push("P:par");
        if (kt.t === ")") par = Math.max(0, par - 1);
        if (p > 0 && /^[,:]$/.test(toks[xs[p - 1]].t)) g.push("P:aposVirg" + (temDever || temFut ? "&norma" : ""));
        if (p === ini && fs.indexOf("F:dever") >= 0) g.push("P:ini&dever");
        if (p === ini && fs.indexOf("F:condIni") >= 0) g.push("P:ini&cond");
        if (p === ini && fs.indexOf("F:infIni") >= 0) g.push("P:ini&inf");
        if (p === ini && fs.indexOf("F:semVerbo") >= 0) g.push("P:ini&semVerbo");
        out[x] = g;
      }
    });
    return out;
  }
  function tracosFixos(toks, info, menTag, verbos) {
    var F = [], DF = tracosDeFrase(toks, info, verbos);
    for (var i = 0; i < toks.length; i++) {
      var k = toks[i], n = k.n, x = info[i], f = [];
      var p1 = toks[i - 1] ? toks[i - 1].n : "<I>", p2 = toks[i - 2] ? toks[i - 2].n : "<I>";
      var s1 = toks[i + 1] ? toks[i + 1].n : "<F>", s2 = toks[i + 2] ? toks[i + 2].n : "<F>";
      f.push("w=" + n, "s3=" + n.slice(-3), "s2=" + n.slice(-2), "p4=" + n.slice(0, 4), "sh=" + forma(k.t),
        "w-1=" + p1, "w+1=" + s1, "w-2=" + p2, "w+2=" + s2, "w-1w=" + p1 + "|" + n, "ww+1=" + n + "|" + s1,
        "w-2-1=" + p2 + "|" + p1, "w+12=" + s1 + "|" + s2, "men=" + menTag[i], "men-1=" + (menTag[i - 1] || "O"), "men+1=" + (menTag[i + 1] || "O"));
      if (verbos[n]) f.push("verbo");
      if (toks[i + 1] && verbos[toks[i + 1].n]) f.push("verbo+1");
      if (toks[i - 1] && verbos[toks[i - 1].n]) f.push("verbo-1");
      if (x.ini) f.push("iniLinha");
      if (x.L.recuo) f.push("recuo");
      if (x.L.marcador) f.push("marcLinha");
      if (x.L.pergunta) f.push("linha?");
      if (x.L.dois) f.push("linha:");
      if (x.L.tab) f.push("linhaTab");
      if (x.ini && x.L.pergunta) f.push("ini&linha?");
      // fim da frase: termina em interrogação?
      var j = i; while (j < toks.length && !/^[.!?;\n]$/.test(toks[j].t)) j++;
      if (toks[j] && toks[j].t === "?") f.push("frase?");
      f.push("dist.=" + Math.min(j - i, 6));
      // pistas de condição por perto, na mesma frase
      var vv = i; while (vv < toks.length && !/^[,.!?;:\n]$/.test(toks[vv].t)) vv++;
      f.push("dist,=" + Math.min(vv - i, 8) + (toks[vv] ? toks[vv].t.replace("\n", "NL") : "F"));
      for (var b = 1; b <= 6 && i - b >= 0; b++) {
        var tb = toks[i - b];
        if (/^[.!?;\n]$/.test(tb.t)) break;
        if (COND[tb.n]) { f.push("cond-" + (b <= 2 ? b : "3+") + "=" + tb.n); break; }
      }
      if (COND[n]) f.push("cond");
      if (DF[i]) for (var df = 0; df < DF[i].length; df++) f.push(DF[i][df]);
      F.push(f);
    }
    return F;
  }
  function tracos(fixos, i, t1, t2) {
    var f = fixos[i].slice();
    f.push("t-1=" + t1, "t-2t-1=" + t2 + "|" + t1, "t-1w=" + t1 + "|" + fixos[i][0]);
    return f;
  }

  /* ---------- perceptron (pesos { traço: [classe, peso, classe, peso, ...] }) ---------- */
  function pontuar(W, f, n) {
    var s = new Array(n); for (var c = 0; c < n; c++) s[c] = 0;
    for (var i = 0; i < f.length; i++) {
      var w = W[f[i]]; if (!w) continue;
      for (var k = 0; k < w.length; k += 2) s[w[k]] += w[k + 1];
    }
    return s;
  }
  function permitido(tag, ant) {
    if (tag.charAt(0) !== "I") return true;
    var x = tag.slice(2);
    return ant === "B-" + x || ant === "I-" + x;
  }
  /* busca em feixe: guarda as K melhores sequências de etiquetas (K = modelo.feixe, padrão 4; 1 = palavra a palavra) */
  function etiquetar(modelo, fixos, K) {
    K = K || modelo.feixe || 1;
    var lim = raiz.__limiarPasso != null ? raiz.__limiarPasso : (modelo.limiarPasso || 0);
    var feixe = [{ s: 0, t1: "<I>", t2: "<I>", seq: null }];
    for (var i = 0; i < fixos.length; i++) {
      var novos = [], cache = {};
      feixe.forEach(function (h) {
        var chave = h.t1 + "|" + h.t2, sc = cache[chave] || (cache[chave] = pontuar(modelo.W, tracos(fixos, i, h.t1, h.t2), TAGS.length));
        // limiar de confiança (experimento de 01/12/2026): abrir um passo ("B-TAR") custa `lim` pontos; 0 = como sempre foi
        for (var c = 0; c < TAGS.length; c++) if (permitido(TAGS[c], h.t1)) novos.push({ s: h.s + sc[c] - (lim && TAGS[c] === "B-TAR" ? lim : 0), t1: TAGS[c], t2: h.t1, seq: { t: TAGS[c], ant: h.seq } });
      });
      novos.sort(function (a, b) { return b.s - a.s; });
      // uma hipótese por par de etiquetas finais basta
      var vistos = {}; feixe = [];
      for (var n = 0; n < novos.length && feixe.length < K; n++) { var k = novos[n].t1 + "|" + novos[n].t2; if (!vistos[k]) { vistos[k] = 1; feixe.push(novos[n]); } }
    }
    var out = [], p = feixe[0] && feixe[0].seq;
    while (p) { out.push(p.t); p = p.ant; }
    return out.reverse();
  }

  /* ---------- pedaços (unidades) ---------- */
  function unidades(texto, toks, tags, info) {
    var us = [], cur = null;
    for (var i = 0; i < toks.length; i++) {
      var tg = tags[i];
      if (tg === "O" || toks[i].t === "\n") { cur = null; continue; }
      var tipo = tg.slice(2);
      if (tg.charAt(0) === "B" || !cur) {
        if (tipo === "CON" && us.length) { cur = us[us.length - 1]; cur.partes.push([i, i + 1]); cur.j = i + 1; continue; }
        cur = { k: tipo === "CON" ? "TAR" : tipo, i: i, j: i + 1, partes: [[i, i + 1]] };
        us.push(cur);
      } else { cur.j = i + 1; cur.partes[cur.partes.length - 1][1] = i + 1; }
    }
    us.forEach(function (u) {
      u.frase = info[u.i].frase; u.linha = info[u.i].linha; u.fraseFim = info[u.j - 1].frase;
      u.texto = u.partes.map(function (p) { return texto.slice(toks[p[0]].s, toks[p[1] - 1].e); }).join(" ");
      u.idx = []; u.partes.forEach(function (p) { for (var x = p[0]; x < p[1]; x++) u.idx.push(x); });
    });
    return us;
  }

  /* ---------- verbos: forma conjugada -> infinitivo ---------- */
  var MODAIS = { deve: 1, devem: 1, devera: 1, deverao: 1, vai: 1, vao: 1, ira: 1, irao: 1, precisa: 1, precisam: 1, pode: 1, podem: 1, podera: 1, "deve-se": 1, tem: 0, cabe: 1, compete: 1, sera: 1, serao: 1, "e": 0, sao: 1, fica: 0, ficam: 0, passa: 0, preciso: 1, precisamos: 1, devo: 1, devemos: 1, posso: 1, podemos: 1, consigo: 1, conseguimos: 1, costumo: 1, costumamos: 1, tento: 1, tentamos: 1 };
  var AUX_PASSIVA = { "e": 1, sao: 1, sera: 1, serao: 1, foi: 1, foram: 1, ser: 1, sendo: 1, esta: 0 };
  var IRREG = {};
  [["fazer", "faz fazem faca facam feito feita feitos feitas fez fizeram faco fazemos"], ["refazer", "refaz refazem refaca refacam refeito refeita"],
    ["conferir", "confere conferem confira confiram conferido conferida confiro"], ["por", "poe poem ponha ponham posto posta postos"],
    ["ver", "ve veem veja vejam visto vista"], ["trazer", "traz trazem traga tragam trazido"], ["dizer", "diz dizem diga digam dito"],
    ["dar", "dao deem"], ["ir", "vai vao va vamos"], ["ter", "tem tenha tenham tido"], ["seguir", "segue seguem siga sigam seguido"],
    ["pedir", "pede pedem peca pecam pedido pedida peco"], ["medir", "mede medem meca mecam"], ["requerer", "requer requerem requeira"],
    ["vir", "vem veio venha venham"], ["sair", "sai saem saia saiam"], ["preencher", "preenche preenchem preencha preencham preenchido"],
    ["incluir", "inclui incluem inclua incluam incluido"], ["distribuir", "distribui distribuem distribua distribuam distribuido"],
    ["construir", "constroi constroem construa"], ["devolver", "devolve devolvem devolva devolvam devolvido devolvida"],
    ["receber", "recebe recebem receba recebam recebido recebida"], ["escolher", "escolhe escolhem escolha escolham"],
    ["obter", "obtem obtenha obtido"], ["manter", "mantem mantenha mantido"], ["repor", "repoe reponha reposto"],
    ["dispor", "dispoe disponha"], ["propor", "propoe proponha proposto"], ["compor", "compoe componha"], ["saber", "sabe saiba"],
    ["poder", "pode podem possa"], ["ler", "leem leia leiam"], ["abrir", "abre abrem abra abram aberto aberta"],
    ["cobrir", "cobre cobrem cubra"], ["descobrir", "descobre"], ["ouvir", "ouve ouvem ouca oucam"], ["atender", "atende atendem atenda atendam atendido"],
    ["subir", "sobe sobem suba"], ["imprimir", "imprime imprimem imprima imprimam impresso"], ["emitir", "emite emitem emita emitam emitido emitida"],
    // 1ª pessoa e pretérito de quem conta o que faz
    ["ir", "vou fui foi fomos"], ["fazer", "fiz fizemos"], ["dar", "dou dei demos damos"], ["estar", "estou"], ["por", "ponho pus"], ["trazer", "trago trouxe"],
    ["dizer", "digo disse"], ["ver", "vejo vi vimos"], ["sair", "saio sai saimos"], ["ter", "tenho tive temos"], ["vir", "venho vim"], ["seguir", "sigo"],
    ["conseguir", "consigo consegue conseguem"], ["ler", "leio li"], ["ouvir", "ouco"], ["poder", "posso"], ["querer", "quero quer querem"], ["saber", "sei"],
    ["pedir", "pedi pedimos"], ["dirigir", "dirijo"], ["corrigir", "corrijo"], ["dormir", "durmo"], ["servir", "sirvo"], ["repetir", "repito"],
    ["sugerir", "sugiro"], ["preferir", "prefiro"], ["transferir", "transfiro"], ["inserir", "insiro"], ["adquirir", "adquiro"], ["requerer", "requeiro"],
    ["reunir", "reuno"], ["sentir", "sinto"], ["investir", "invisto"], ["fugir", "fujo"], ["agir", "ajo"], ["atingir", "atinjo"], ["imprimir", "imprimo"],
    ["emitir", "emito"], ["transmitir", "transmito"], ["admitir", "admito"], ["permitir", "permito"], ["discutir", "discuto"], ["dividir", "divido"],
    ["decidir", "decido"], ["abrir", "abro"], ["assistir", "assisto"], ["resumir", "resumo"], ["assumir", "assumo"], ["cumprir", "cumpro"], ["exibir", "exibo"],
    ["escrever", "escrevo"], ["receber", "recebo"], ["devolver", "devolvo"], ["resolver", "resolvo"], ["escolher", "escolho"], ["preencher", "preencho"],
    ["atender", "atendo"], ["responder", "respondo"], ["entender", "entendo"], ["aprender", "aprendo"], ["percorrer", "percorro"], ["recorrer", "recorro"],
    ["beber", "bebo"], ["mexer", "mexo"], ["descer", "desco"], ["vencer", "venco"], ["exercer", "exerco"], ["definir", "defino"], ["incluir", "incluo"],
    ["excluir", "excluo"], ["manter", "mantenho"], ["obter", "obtenho"], ["extrair", "extraio"], ["propor", "proponho"], ["compor", "componho"],
    ["estabelecer", "estabeleco"], ["oferecer", "ofereco"], ["agradecer", "agradeco"], ["conhecer", "conheco"], ["fornecer", "forneco"], ["esclarecer", "esclareco"],
    ["conferir", "conferi"], ["cobrir", "cubro"], ["descobrir", "descubro"], ["subir", "subo"], ["medir", "meco"], ["perder", "perco"], ["caber", "caibo"]
  ].forEach(function (p) { p[1].split(" ").forEach(function (f) { IRREG[f] = p[0]; }); });
  /* locuções que parecem verbo e não são: "de acordo com", "à medida que", "a partir de", "com base em" */
  function locucao(toks, x) {
    var n = toks[x].n, a = toks[x - 1] ? toks[x - 1].n : "", d = toks[x + 1] ? toks[x + 1].n : "";
    if (n === "acordo" && a === "de" && d === "com") return true;
    if (n === "medida" && /^(a|na)$/.test(a) && /^(que|em)$/.test(d)) return true;
    if (n === "partir" && a === "a" && /^(de|do|da|dos|das|dai|dali)$/.test(d)) return true;
    if (n === "base" && a === "com" && /^(em|no|na|nos|nas)$/.test(d)) return true;
    if (n === "conforme" || n === "segundo" && /^(o|a|os|as)$/.test(d)) return true;
    return false;
  }
  /* quem escreve é quem faz? "recebo", "a gente manda", "definimos", "vou anotando", "comecei" -> "sg" ou "pl" */
  var P1_SG = /^(vou|faco|peco|dou|estou|tenho|ponho|trago|digo|vejo|saio|venho|sigo|consigo|fui|fiz|confiro|leio|ouco|sei|posso|quero|preciso|dirijo|corrijo|durmo|sirvo|repito|subo|comeco|baixo|cuido|participo|gosto|sugiro|prefiro|transfiro|insiro|adquiro|reuno|imprimo|emito|transmito|discuto|divido|decido|abro|assisto|resumo|assumo|cumpro|escrevo|recebo|devolvo|resolvo|escolho|preencho|atendo|respondo|entendo|aprendo|percorro|defino)$/;
  var PULA_P1 = /^(primeiro|primeiramente|inicialmente|depois|entao|tambem|geralmente|normalmente|sempre|as|vezes|posteriormente|ai|dai|ja|so|e|em|seguida|por|fim|ultimo|logo|apos|isso|disso|la|aqui|hoje|agora|mensalmente|semanalmente|diariamente|,)$/;
  /* a palavra na posição i é um verbo dito por quem escreve? ("recebo", "definimos", "comecei"; com `solto`, também verbo
     que o treino não conhece seguido de "o/a/um/algumas…": "ajeito algumas mechas") */
  var DET = /^(o|a|os|as|um|uma|uns|umas|algum|alguma|alguns|algumas|meu|minha|meus|minhas|todo|toda|todos|todas|esse|essa|esses|essas|este|esta|cada|outro|outra|novamente|tambem)$/;
  var NAO_VERBO = /^(como|quando|logo|mesmo|todo|outro|isso|isto|tudo|pouco|muito|cedo|abaixo|acima|caso|tipo|modo|sendo|segundo|primeiro|exemplo|inclusive|somente|apenas|entanto|enquanto|pronto|certo|novo|antigo|ultimo|proximo|minimo|maximo|numero|periodo|horario|servico|processo|prazo|tempo|grupo|resto|quanto|tanto|dentro|pelo|cujo|tao|nao|entao|sao|estao|vao|serao|meio|inicio|termino|respectivo|proprio|necessario|diario|unico|tecnico|medico|basico|especifico|periodico|historico|anterior|posterior)$/;
  function verboP1(modelo, toks, i, solto) {
    var k = toks[i], n = k.n, a = toks[i - 1] ? toks[i - 1].n : "", d = toks[i + 1] ? toks[i + 1].n : "";
    if (!/^[a-zà-ÿ]/i.test(k.t) || RE_SIGLA.test(k.t) || locucao(toks, i) || NAO_VERBO.test(n)) return false;
    if (/^(que|quem|onde|quando|se|como|porque|para|de|do|da|dos|das|no|na|nos|nas|o|os|as|um|uma|ao|meu|minha|esse|essa|este|esta|cada|em|com|por|pelo|pela|sem|nao|esta|estao|ou|num|numa|nesse|nessa|neste|nesta|desse|dessa|deste|desta|aquele|aquela|naquele|naquela|daquele|daquela|seu|sua|nosso|nossa|outro|outra|mesmo|mesma|vem|vai|fica|ficam|veio|foi)$/.test(a)) return false;
    if (a === "a" && !(toks[i - 2] && toks[i - 2].n === "x")) return false;
    var irreg = n.length >= 5 && (/(enho|onho|aio|uo|ijo)$/.test(n) || (/[ei]co$/.test(n) && /ç/i.test(k.t))) && !/(duo|quo|guo)$/.test(n);
    if (/^(de|do|da|dos|das)$/.test(d) && !P1_SG.test(n) && !irreg) return false;
    if (P1_SG.test(n) || /^(vamos|fomos|fizemos)$/.test(n) || irreg) return true;
    if (n.length >= 6 && /(amos|emos|imos)$/.test(n) && infinitivo(modelo, n)) return true;
    if (n.length >= 5 && /ei$/.test(n) && infinitivo(modelo, n)) return true;
    if (n.length >= 4 && /o$/.test(n) && !/(ado|ido|ndo|mento|cao)$/.test(n) && !modelo.infs[n] && !/[áéíóúâêô]/i.test(k.t)) {
      if (infinitivo(modelo, n) && !/(sso|rio|ivo|oso)$/.test(n)) return true;
      if (solto && DET.test(d)) return true;
    }
    return false;
  }
  function primeiraPessoa(modelo, toks, u, solto) {
    var ids = u.idx, lim = Math.min(ids.length, 6);
    for (var q = 0; q < lim; q++) {
      var k = toks[ids[q]], n = k.n, ant = ids[q] > 0 ? toks[ids[q] - 1].n : "", seg = toks[ids[q] + 1] ? toks[ids[q] + 1].n : "";
      if (n === "eu") return "sg";
      if (/^n[óÓ]s$/.test(k.t) && q === 0 && !/^(de|da|do|das|dos)$/.test(seg)) return "pl";
      if (n === "a" && seg === "gente") return "pl";
      if (PULA_P1.test(n) || /mente$/.test(n)) continue;
      if (NAO_VERBO.test(n)) return null;
      if (/^(o|a|os|as|um|uma|do|da|de|no|na|ao|pelo|pela|este|esta|esse|essa|cada|todo|toda)$/.test(ant) && ant !== "e") return null;
      var segT = toks[ids[q] + 1] ? toks[ids[q] + 1].t : "";
      if ((/^(de|do|da|dos|das|sao|foi|sera)$/.test(seg) || segT === "é" || segT === "É") && !P1_SG.test(n)) return null;
      if (P1_SG.test(n)) return "sg";
      if (n.length >= 6 && /(amos|emos|imos)$/.test(n) && infinitivo(modelo, n)) return "pl";
      if (/^(vamos|fomos|fizemos|demos)$/.test(n)) return "pl";
      if (n.length >= 5 && /ei$/.test(n) && infinitivo(modelo, n)) return "sg";
      if (n.length >= 4 && /o$/.test(n) && !/(ado|ido|ndo|mento|cao|sso|rio|ico|ivo|oso)$/.test(n) && !modelo.infs[n] && /^[a-zà-ÿ]/i.test(k.t) && !RE_SIGLA.test(k.t) && infinitivo(modelo, n)) return "sg";
      // texto que já mostrou ser em 1ª pessoa: aceita verbo que o treino não conhece ("converso", "acesso")
      if (solto && /^[a-zà-ÿ]/i.test(k.t) && !RE_SIGLA.test(k.t) && !modelo.infs[n] && !/(ado|ido|ndo|mento|cao)$/.test(n)) {
        if (n.length >= 4 && /o$/.test(n) && q === 0) return "sg";
        if (n.length >= 6 && /(amos|emos|imos)$/.test(n)) return "pl";
      }
      return null;
    }
    return null;
  }
  function infinitivo(modelo, palavra) {
    var n = norm(palavra).replace(/-(se|o|a|os|as|lo|la|los|las|lhe|lhes)$/, "");
    if (/(ar|er|ir|or)$/.test(n) && modelo.infs[n]) return n;
    if (IRREG[n] && /o$/.test(n)) return IRREG[n];
    if (modelo.verbos[n]) return modelo.verbos[n];
    if (IRREG[n]) return IRREG[n];
    var radicais = [], m;
    if ((m = /^(.+?)(a|am|ava|avam|ou|ara|ado|ada|ados|adas|ando|e|em|ei|amos|emos)$/.exec(n))) radicais.push(m[1] + "ar");
    if ((m = /^(.+?)(e|em|ia|iam|eu|ido|ida|idos|idas|endo|a|am|emos|imos)$/.exec(n))) radicais.push(m[1] + "er", m[1] + "ir");
    if ((m = /^(.+?)(i|iu|indo)$/.exec(n))) radicais.push(m[1] + "ir");
    if ((m = /^(.{3,}?)o$/.exec(n))) radicais.push(m[1] + "ar", m[1] + "er", m[1] + "ir");
    // grafia que muda: "fica"/"fique", "entrega"/"entregue", "começa"/"comece"
    if ((m = /^(.+?)(qu)(e|em)$/.exec(n))) radicais.push(m[1] + "car");
    if ((m = /^(.+?)(gu)(e|em)$/.exec(n))) radicais.push(m[1] + "gar");
    if ((m = /^(.+?)c(e|em)$/.exec(n))) radicais.push(m[1] + "car", m[1] + "çar");
    if ((m = /^(.+?)ei(o|a|am)$/.exec(n))) radicais.push(m[1] + "ear");
    for (var i = 0; i < radicais.length; i++) if (modelo.infs[radicais[i]]) return radicais[i];
    return null;
  }
  function gerundio(n) { var m = /^(.{2,})([aei])ndo$/.exec(n); return m ? m[1] + m[2] + "r" : null; }
  /* palpite para verbo em 1ª pessoa que o treino nunca viu: "massageio" -> "massagear", "enxaguo" -> "enxaguar" */
  function palpiteP1(n, orig) {
    var m;
    if ((m = /^(.{2,})enho$/.exec(n))) return m[1] + "er";       // mantenho, obtenho
    if ((m = /^(.{2,})onho$/.exec(n))) return m[1] + "or";       // proponho, componho
    if ((m = /^(.{2,})aio$/.exec(n))) return m[1] + "air";       // extraio, distraio
    if ((m = /^(.{2,})uo$/.exec(n))) return m[1] + "uir";        // excluo, distribuo, substituo
    if ((m = /^(.{2,})ijo$/.exec(n))) return m[1] + "igir";      // redijo, exijo
    if ((m = /^(.{3,})[ei]co$/.exec(n)) && /ç/i.test(orig || "")) return m[1] + "ecer";  // estabeleço, ofereço, agradeço
    if ((m = /^(.{2,})eio$/.exec(n))) return m[1] + "ear";
    if ((m = /^(.{3,})amos$/.exec(n))) return m[1] + "ar";
    if ((m = /^(.{3,})emos$/.exec(n))) return m[1] + "er";
    if ((m = /^(.{3,})imos$/.exec(n))) return m[1] + "ir";
    if ((m = /^(.{3,})ei$/.exec(n))) return m[1] + "ar";
    if (n === "enxago") return "enxaguar";                         // grafia do Whisper (F1, 30/11)
    if ((m = /^(.{3,})ejo$/.exec(n)) && !/^(desejo|manejo|almejo|festejo|planejo|despejo|bocejo|cortejo|gracejo|lampejo|arejo|vejo|azulejo|ensejo)$/.test(n)) return m[1] + "eger";  // protejo, elejo
    if ((m = /^(.{3,})o$/.exec(n)) && !/(ado|ido|ndo|mento|cao)$/.test(n)) return m[1] + "ar";
    return null;
  }

  var DEVER = {}; "deve devem devera deverao devendo pode podem podera poderao cabera cabe compete competira precisa precisam necessita necessitam".split(" ").forEach(function (w) { DEVER[w] = 1; });
  /* futuro do presente: "retornará" -> "retornar", "encaminharão" -> "encaminhar" */
  function futuroInf(k) {
    var t = String(k.t || "").toLowerCase(), m = /^([a-zà-ÿ]{3,}[aei]r)(á|ão)$/.exec(t);
    if (!m || /^(ser|ter|haver|estar|dever|poder)$/.test(norm(m[1]))) return null;
    return norm(m[1]) === "far" ? "fazer" : norm(m[1]) === "dir" ? "dizer" : norm(m[1]) === "trar" ? "trazer" : m[1];
  }
  /* substantivo de ação -> verbo: "realização" -> "realizar", "encaminhamento" -> "encaminhar" */
  var NOMINAL = { emissao: "emitir", inscricao: "inscrever", composicao: "compor", garantia: "garantir", entrega: "entregar", observancia: "observar", conferencia: "conferir", conferencias: "conferir",
    exclusao: "excluir", inclusao: "incluir", revisao: "revisar", admissao: "admitir", discussao: "discutir", transmissao: "transmitir", submissao: "submeter", remocao: "remover", devolucao: "devolver",
    distribuicao: "distribuir", substituicao: "substituir", definicao: "definir", aquisicao: "adquirir", analise: "analisar", registro: "registrar", envio: "enviar", cadastro: "cadastrar", controle: "controlar",
    coleta: "coletar", consulta: "consultar", visita: "visitar", busca: "buscar", ciencia: "tomar ciência", comunicacao: "comunicar", manifestacao: "manifestar", preenchimento: "preencher", recebimento: "receber",
    atendimento: "atender", fornecimento: "fornecer", conhecimento: null, procedimento: null, documento: null, medicamento: null, equipamento: null, momento: null, estabelecimento: null, departamento: null,
    tratamento: "tratar", pagamento: "pagar", lancamento: "lançar", fechamento: "fechar", abertura: "abrir", assinatura: "assinar", leitura: "ler", retirada: "retirar", entrada: null, saida: null, chegada: null,
    solicitacao: "solicitar", notificacao: "notificar", avaliacao: "avaliar", verificacao: "verificar", elaboracao: "elaborar", realizacao: "realizar", identificacao: "identificar", orientacao: "orientar",
    informacao: null, populacao: null, situacao: null, regiao: null, condicao: null, atencao: null, funcao: null, relacao: null, secao: null, acao: null, opcao: null, excecao: null, legislacao: null, educacao: null, nutricao: null };
  function nominal(modelo, n) {
    if (NOMINAL.hasOwnProperty(n)) return NOMINAL[n];
    var m;
    if ((m = /^(.{3,})(izacao|izacoes)$/.exec(n))) return m[1] + "izar";
    if ((m = /^(.{3,})(acao|acoes)$/.exec(n)) && n.length >= 8) return m[1] + "ar";
    if ((m = /^(.{3,})amentos?$/.exec(n)) && n.length >= 9) return m[1] + "ar";
    if ((m = /^(.{3,})agem$/.exec(n)) && n.length >= 7) return m[1] + "ar";
    return null;
  }
  var CONECTORES = /^(e|que|entao|depois|disso|seguida|em|apos|isso|inicialmente|primeiramente|primeiro|posteriormente|logo|ato|continuo|por|fim|ultimo|ai|dai|tambem|a|o|os|as|ja|finalmente|na|sequencia|seguir|uma|vez|novamente|so|entao,|enfim|feito|isto|assim|aqui|agora|tipo|ne|bom|gente|voce|voces|nos|eu|a gente|gente|ela|ele|elas|eles)$/;
  /* (01/12/2026, análise de erros da montagem) substantivo/adjetivo que o dicionário confunde com forma de verbo:
     "pública" (publica), "análise" (analise), "número" (numero): acento antes das duas últimas letras não é de verbo conjugado
     que apareça em processo. Desliga com globalThis.__desligarNome[1]. */
  function acentoDeNome(t) {
    if ((raiz.__desligarNome || {})[1]) return false;
    // "enxágua", "reúne", "revê", "extraí-las" são verbo: o acento de nome fica a mais de três letras do fim (pública, análise, número, técnica)
    var p = String(t).replace(/-(se|o|a|os|as|lo|la|los|las|lhe|lhes)$/i, ""), m = /[áéíóúâêôÁÉÍÓÚÂÊÔ]/.exec(p);
    // proparoxítona: duas vogais (sílabas) depois da acentuada, sem contar o "u" de "gu"/"qu" ("enxágua") — "saímos", "reúne" têm uma só
    return !!m && (p.slice(m.index + 1).replace(/([gq])u/gi, "$1").match(/[aeiouáéíóúâêôãõ]/gi) || []).length >= 2;
  }
  function infNome(mo, pal) { return acentoDeNome(pal) ? null : infinitivo(mo, pal); }
  var RE_AUX_SUJ =/^(é|são|será|serão|foi|foram|deve|devem|deverá|deverão|pode|podem|poderá|poderão|precisa|precisam)$/i;
  function nomeTarefa(modelo, toks, u, tirar) {
    var ids = u.idx.filter(function (x) { return !tirar[x] && toks[x].t !== "\t"; });
    // dentro desta função, "infinitivo" não aceita palavra com acento de nome (infNome)
    var DN = raiz.__desligarNome || {}, infinitivo = infNome;
    // tira conectores e pontuação do começo
    while (ids.length && (CONECTORES.test(toks[ids[0]].n) || /^[^\wÀ-ÿ]$/.test(toks[ids[0]].t))) {
      // "a"/"o" antes de substantivo não é conector: só tira se o seguinte for verbo
      var n0 = toks[ids[0]].n;
      if (n0 === "a" && ids[1] != null && toks[ids[1]].n === "gente") { ids.shift(); ids.shift(); continue; }
      if (/^(a|o|os|as)$/.test(n0) && !(ids[1] != null && infinitivo(modelo, toks[ids[1]].t))) break;
      // "o documento é devolvido", "O processo será classificado": artigo + substantivo sujeito (o verbo vem depois), não pronome + verbo
      if (!DN[2] && /^(a|o|os|as)$/.test(n0) && ids[2] != null && RE_AUX_SUJ.test(toks[ids[2]].t)) break;
      if (/^(e|que)$/.test(n0) && ids.length < 2) break;
      ids.shift();
    }
    // sujeito no começo: "ela vai…", "Lybia vai…" (nome próprio que não é verbo, seguido de verbo)
    while (ids.length > 1 && ((/^[A-ZÀ-Ú][a-zà-ÿ]{2,}$/.test(toks[ids[0]].t) && !infinitivo(modelo, toks[ids[0]].t) && infinitivo(modelo, toks[ids[1]].t)))) ids.shift();
    // locução curta antes do sujeito: "De carro ela anda pelo Eixinho" -> "Andar de carro pelo Eixinho"
    for (var q0 = 1; q0 <= 3 && q0 < ids.length - 1; q0++) {
      // (F1, 30/11) "eu libero ela para ver", "vou encaminhar ele para escola": o pronome é objeto e "para" não é o verbo parar
      if (!raiz.__paraVerbo && (/^(para|pra)$/.test(toks[ids[q0 + 1]].n) || ids.slice(0, q0).some(function (x) { return infinitivo(modelo, toks[x].t); }))) continue;
      if (/^(ela|ele|elas|eles|eu|nos)$/.test(toks[ids[q0]].n) && infinitivo(modelo, toks[ids[q0 + 1]].t)) {
        ids = [ids[q0 + 1]].concat(ids.slice(0, q0), ids.slice(q0 + 2));
        if (/^[A-ZÀ-Ú][a-zà-ÿ]+$/.test(toks[ids[1]].t)) var minus = ids[1];
        break;
      }
    }
    // advérbio solto antes do verbo: "Geralmente fico…", "Primeiro definimos…"
    while (ids.length > 2 && (/mente$/.test(toks[ids[0]].n) || /^(primeiro|tambem|sempre)$/.test(toks[ids[0]].n)) && !infinitivo(modelo, toks[ids[0]].t)) ids.shift();
    // "vou anotando", "a gente vai consolidando", "fui acrescentando", "comecei escrevendo" -> o verbo é o do gerúndio
    var infForcado = null;
    if (ids.length > 1 && /^(vou|vai|vao|vamos|fui|foi|fomos|ia|iam|comeco|comeca|comecam|comecei|comecamos|comecou)$/.test(toks[ids[0]].n) && gerundio(toks[ids[1]].n)) {
      ids.shift(); infForcado = infinitivo(modelo, toks[ids[0]].t) || gerundio(toks[ids[0]].n);
    }
    // sujeito antes da passiva: "As informações são devolvidas pelas gerências" -> "Devolver as informações"
    if (!infForcado && ids.length > 2 && !infinitivo(modelo, toks[ids[0]].t)) {
      for (var pv = 1; pv < ids.length - 1 && pv <= 10; pv++) {
        var aux = toks[ids[pv]], part = toks[ids[pv + 1]];
        if (/^(é|são|será|serão|foi|foram)$/i.test(aux.t) && /(ado|ada|ados|adas|ido|ida|idos|idas)$/.test(part.n) && infinitivo(modelo, part.t)) {
          ids = [ids[pv + 1]].concat(ids.slice(0, pv), ids.slice(pv + 2));
          var minusP = ids[1];
          break;
        }
        if (/^[,.;:]$/.test(aux.t)) break;
      }
    }
    // modal, passiva e pronome antes do verbo: "deve encaminhar", "é encaminhado", "o encaminha", "se faz"
    for (var g = 0; g < 3 && ids.length > 1 && !infForcado; g++) {
      var n = toks[ids[0]].n;
      // "vai para a cozinha", "vou ao banheiro": é o verbo ir, não modal
      if (/^(vai|vao|vou|va|vamos)$/.test(n) && /^(para|pra|pro|ao|aos|a|as|ate|no|na|de|em|pelo|pela)$/.test(toks[ids[1]].n)) break;
      if (MODAIS[n] || AUX_PASSIVA[n] || /^(o|a|os|as|lhe|se|me|nos|lo|la|ser)$/.test(n)) {
        if (infinitivo(modelo, toks[ids[1]].t) || MODAIS[toks[ids[1]].n] || AUX_PASSIVA[toks[ids[1]].n] || (MODAIS[n] && /^(preciso|precisamos|consigo|conseguimos|costumo|costumamos|tento|tentamos|devo|devemos|posso|podemos)$/.test(n) && /(ar|er|ir|or)$/.test(toks[ids[1]].n))) { ids.shift(); continue; }
      }
      break;
    }
    if (!ids.length) return cap(u.texto);
    var subst = {};
    // texto de norma: "A GSAPS solicita…", "O paciente deverá ser encaminhado…", "A DIRAPS encaminhará…" -> o nome começa no verbo
    if (!u.p1 && !infForcado && minusP == null && ids.length > 2 && !infinitivo(modelo, toks[ids[0]].t) && !MODAIS[toks[ids[0]].n] && !/^(é|são|será|serão)$/i.test(toks[ids[0]].t)) {
      var vv = -1;
      for (var qv = 1; qv < ids.length && qv <= 34; qv++) {
        var kq = toks[ids[qv]], nq = kq.n, aq = toks[ids[qv] - 1] ? toks[ids[qv] - 1].n : "";
        if (!/^[a-zà-ÿ]/i.test(kq.t)) continue;
        if (acentoDeNome(kq.t) && !futuroInf(kq)) continue;
        if (/^(o|a|os|as|um|uma|de|do|da|dos|das|no|na|nos|nas|ao|aos|para|por|pelo|pela|com|em|sua|seu|este|esta|esse|essa)$/.test(aq) && !DEVER[nq]) continue;
        if (DEVER[nq] || /^(é|são|será|serão|foi|foram)$/i.test(kq.t) || futuroInf(kq) ||
            (modelo.verbos[nq] && modelo.verbos[nq] !== nq && !/(cao|coes|mento|mentos|dade|dades|s|ado|ada|ido|ida)$/.test(nq)) ||
            (IRREG[nq] && !/(ado|ada|ido|ida|to|ta|tos|tas)$/.test(nq) && nq.length > 2)) { vv = qv; break; }
      }
      if (vv > 0) {
        var sujV = ids.slice(0, vv).filter(function (x) { return /^[A-Za-zÀ-ÿ0-9]/.test(toks[x].t); }), rV = ids.slice(vv), mV = 0;
        while (mV < rV.length - 1 && (DEVER[toks[rV[mV]].n] || /mente$/.test(toks[rV[mV]].n) || /^(tambem|ainda|nao|se|ja|sempre|entao)$/.test(toks[rV[mV]].n))) mV++;
        var kmV = toks[rV[mV]], ehSer = /^(é|são|será|serão|ser|foi|foram|sendo)$/i.test(kmV.t), pV = rV[mV + 1] != null ? toks[rV[mV + 1]] : null;
        if (ehSer && pV && /(ado|ada|ados|adas|ido|ida|idos|idas|feito|feita|feitos|feitas)$/.test(pV.n)) {
          infForcado = infinitivo(modelo, pV.t) || (/feit[oa]s?$/.test(pV.n) ? pV.n.replace(/feit[oa]s?$/, "fazer") : pV.n.replace(/(ado|ada|ados|adas)$/, "ar").replace(/(ido|ida|idos|idas)$/, "ir"));
          var depV = rV.slice(mV + 2), cortaV = depV.length;
          for (var dz = 0; dz < depV.length; dz++) if (/^(pelo|pela|pelos|pelas)$/.test(toks[depV[dz]].n) || /^[,;:(]$/.test(toks[depV[dz]].t)) { cortaV = dz; break; }
          ids = [rV[mV + 1]].concat(sujV.slice(0, 9), depV.slice(0, Math.min(cortaV, 6)));
          if (sujV.length) minusP = sujV[0];
        } else if (!ehSer) {
          infForcado = infinitivo(modelo, kmV.t) || futuroInf(kmV) || (/(ar|er|ir|or)$/.test(kmV.n) ? kmV.n : null);
          if (infForcado) ids = rV.slice(mV);
        }
      }
    }
    // item de lista dito com substantivo: "Realização de medidas…", "Orientação do preparo…", "Emissão de recibo" -> "Realizar medidas…"
    if (!u.p1 && !infForcado && ids.length > 1 && u.iniLinha) {
      var nomV = nominal(modelo, toks[ids[0]].n), segN = toks[ids[1]].n;
      // "Organização da sociedade civil será notificada…", "Análise do relatório consistirá…": o substantivo é sujeito de um verbo que vem depois
      // (só com passiva: "Dispensação dos medicamentos deve ocorrer…" continua "Dispensar os medicamentos")
      var temVerboDepois = !DN[3] && ids.slice(2).some(function (x, q) { var px = toks[ids[q + 3]]; return /^(é|são|será|serão|foi|foram)$/i.test(toks[x].t) && px && /(ado|ada|ados|adas|ido|ida|idos|idas|feito|feita|feitos|feitas)$/.test(px.n); });
      if (nomV && !temVerboDepois && /^(de|do|da|dos|das|e|com|a|ao|aos|para|em|no|na)$/.test(segN)) {
        infForcado = nomV;
        if (/^(do|da|dos|das)$/.test(segN)) subst[ids[1]] = segN.slice(1); else if (segN === "de") subst[ids[1]] = "";
      }
    }
    var primeiro = toks[ids[0]], inf = infForcado || infinitivo(modelo, primeiro.t);
    // "Para internação psiquiátrica…", "Para fins do disposto…": preposição, não o verbo parar
    if (!infForcado && !DN[4] && /^(para|pra)$/.test(primeiro.n) && !(ids[1] != null && /^(de|o|a|os|as|tudo)$/.test(toks[ids[1]].n))) inf = null;
    var doPalpite = false;
    if (!inf && (u.p1 || u.recuperado || /(enho|onho|aio|uo|ijo)$/.test(primeiro.n) || (/[ei]co$/.test(primeiro.n) && /ç/i.test(primeiro.t)))) { inf = palpiteP1(primeiro.n, primeiro.t); doPalpite = true; }
    if (inf && !doPalpite && /ç/i.test(primeiro.t) && /car$/.test(inf)) inf = inf.slice(0, -3) + "çar";
    if (minusP != null && minus == null) minus = minusP;
    if (!inf && (tirar[ids[0] - 1] || tirar[ids[0] - 2]) && /^[a-zà-ÿ]{4,}$/.test(primeiro.n) && !/(nte|ntes|ista|cao|dade|ario|aria|ivo|iva|al|or)$/.test(primeiro.n)) {
      var mm = /^(.+?)(am|a)$/.exec(primeiro.n) || null, me = /^(.+?)(em|e)$/.exec(primeiro.n) || null;
      if (mm) inf = mm[1] + "ar"; else if (me) inf = me[1] + "er";
    }
    var palavras = ids.map(function (x) { return toks[x]; });
    // corta em vírgula, ponto e vírgula, dois-pontos ou expressão de finalidade
    var corte = palavras.length;
    for (var i = 1; i < palavras.length; i++) {
      if (/^[,;:(]$/.test(palavras[i].t) && i >= 2) { corte = i; break; }
      if (/^(para|a)$/.test(palavras[i].n) && palavras[i + 1] && /^(que|fim|fins)$/.test(palavras[i + 1].n) && i >= 2) { corte = i; break; }
      if (palavras[i].n === "conforme" && i >= 3) { corte = i; break; }
      if (u.verificaSe && palavras[i].n === "se" && i >= 4 && palavras.slice(1, i).some(function (pk) { return pk.n === "se"; })) { corte = i; break; }
      if (minusP != null && i >= 2 && (/^(pela|pelo|pelas|pelos)$/.test(palavras[i].n) || (/^(para|pra)$/.test(palavras[i].n) && palavras[i + 1] && palavras[i + 1].n === "gente"))) { corte = i; break; }
    }
    palavras = palavras.slice(0, Math.min(corte, 11));
    while (palavras.length > 1 && /^(e|ou|de|da|do|das|dos|a|o|as|os|ao|aos|para|pro|com|em|no|na|nos|nas|num|numa|que|por|pelo|pela|cada|um|uma|algum|alguma|se|ja|sua|seu|sobre|entre|ate|quando|onde|como|determinado|determinada|respectivos|respectivas|acordo|,)$/.test(palavras[palavras.length - 1].n)) palavras.pop();
    var s = "";
    palavras.forEach(function (k, i) {
      var t = i === 0 && inf ? inf : expande(k.t);
      for (var sx in subst) if (toks[sx] === k) t = subst[sx];
      if (t === "") return;
      if (i === 1 && minus != null && k === toks[minus] && !RE_SIGLA.test(t)) t = t.charAt(0).toLowerCase() + t.slice(1);
      var colar = i > 0 && (/^[,.;:)!?%]$/.test(k.t) || /^[(\/]$/.test(palavras[i - 1].t));
      s += (i && !colar ? " " : "") + t;
    });
    return cap(s.replace(/\s*-\s*se\b/, ""));
  }
  var INICIO_DECISAO = /^(verifico|verificamos|confiro|conferimos|vejo|vemos|checo|olho|avalio|analiso|pesquiso|consulto|verifica|verificar|verificado|verifique|avalia|avaliar|avaliado|confere|conferir|conferido|confira|analisa|analisar|checa|checar|observa|observar|identifica|identificar|consulta|consultar|ve|ver|olha|olhar|pergunta|perguntar|questiona|define|definir|decide|decidir|sera|e|caso|se|quando|havendo|houver|em|na|no|hipotese|de|ainda|entao|depois|apos|isso|seguida|a|o|e|que|ai|dai|vendo|tem|existe)$/;
  function nomeDecisao(toks, u, tirar) {
    var ids = u.idx.filter(function (x) { return !tirar[x] && toks[x].t !== "\t"; });
    // "confiro se tem todos os itens" lido como pergunta (01/12/2026): a pergunta é o que vem depois do "se"
    if (u._aposSe != null) { var dep = u.idx.filter(function (x) { return x > u._aposSe && toks[x].t !== "\t"; }); if (dep.length) ids = dep; }
    var c = 0;
    while (ids.length > 2 && (INICIO_DECISAO.test(toks[ids[0]].n) || /^[^\wÀ-ÿ]$/.test(toks[ids[0]].t)) && c < 6) {
      if (toks[ids[0]].n === "tem" || toks[ids[0]].n === "existe") break;
      ids.shift(); c++;
    }
    var s = "";
    ids.forEach(function (x, i) {
      var k = toks[x], colar = i > 0 && (/^[,.;:)!?%]$/.test(k.t) || /^[(\/]$/.test(toks[ids[i - 1]].t));
      s += (i && !colar ? " " : "") + expande(k.t);
    });
    s = s.replace(/[\s,.;:]+$/, "").replace(/\?+$/, "").trim();
    // "somente se tiver fervido" -> "Tem fervido"; futuro do subjuntivo vira presente
    s = s.replace(/^(somente|s[oó]|apenas|mas|desde que)\s+(se\s+|caso\s+|que\s+)?/i, "");
    var SUBJ = { estiver: "está", estiverem: "estão", tiver: "tem", tiverem: "têm", houver: "há", for: "é", forem: "são", puder: "pode", precisar: "precisa", quiser: "quer", der: "dá", fizer: "faz", vier: "vem", souber: "sabe" };
    s = s.replace(/(^|\s)(estiver|estiverem|tiver|tiverem|houver|for|forem|puder|quiser|der|fizer|vier|souber)(?=\s|$)/gi, function (x, a, w) { return a + SUBJ[w.toLowerCase()]; });
    s = s.replace(/^(seja|sejam|tenha|tenham|haja|esteja|estejam|possa|precise|venha|exista|existam)(?=\s)/i, function (w) { return ({ seja: "é", sejam: "são", tenha: "tem", tenham: "têm", haja: "há", esteja: "está", estejam: "estão", possa: "pode", precise: "precisa", venha: "vem", exista: "existe", existam: "existem" })[w.toLowerCase()]; });
    s = s.replace(/^(tem|têm)\s+(\S+?)(ado|ido)(?=\s|$)/i, function (x, a, r, f) { return r + (f.toLowerCase() === "ado" ? "ou" : "eu"); });
    if (s.split(/\s+/).length > 12) s = s.split(/\s+/).slice(0, 12).join(" ");
    return cap(s) + "?";
  }
  var NEG = /\b(nao|negativo|contrario|ausencia|sem|senao|inexist|falta|faltar|faltando|insuficiente|recus|indefer|reprov|negad|desfavor|fora|irregular|incorret|incomplet|divergen|alterad)/;
  function rotuloRamo(u) {
    var n = norm(u.texto);
    if (/\b(nao|negativo|contrario|senao|ausencia|inexist)/.test(n)) return "Não";
    if (/\b(sim|positivo|havendo|houver|existindo|afirmativ)\b/.test(n)) return "Sim";
    return NEG.test(n) ? "Não" : "Sim";
  }

  /* ---------- quem faz ---------- */
  function candidatosAtor(toks, u, men, ant, info, setores) {
    var c = [];
    // retomada: "o setor", "a chefia", "a equipe" depois de "setor de gestão de pessoas", "chefia imediata"
    if (setores && setores.length) {
      var k0 = u.i, k = /^(o|a|os|as)$/.test(toks[k0].n) ? k0 + 1 : k0, w = toks[k] ? toks[k].n : "";
      var cob = men.some(function (m) { return m.i <= k && m.j > k; });
      if (w.length >= 4 && !cob) {
        var alvo = setores.filter(function (s) { var h = norm(s).replace(/^(o|a|os|as)\s+/, "").split(/[^a-z0-9]+/)[0]; return h === w || h === w.replace(/s$/, ""); });
        if (alvo.length === 1) {
          var mm = { i: k0, j: k + 1, c: alvo[0], conhecido: true, retomada: true };
          var f0 = ["pos=ini", "retomada", "s1=" + (toks[k + 1] ? toks[k + 1].n : "<F>")];
          if (ant && alvo[0] === ant) f0.push("igualAnterior");
          c.push({ c: alvo[0], m: mm, f: f0 });
        }
      }
    }
    men.forEach(function (m) {
      var dentro = m.i >= u.i && m.j <= u.j, antes = m.j <= u.i && m.j > u.i - 8 && info[m.i].frase === info[u.i].frase;
      if (!dentro && !antes) return;
      var p1 = toks[m.i - 1] ? toks[m.i - 1].n : "<I>", p2 = toks[m.i - 2] ? toks[m.i - 2].n : "<I>", s1 = toks[m.j] ? toks[m.j].n : "<F>";
      var f = ["pos=" + (dentro ? (m.i === u.i ? "ini" : "meio") : "antes"), "p1=" + p1, "p2p1=" + p2 + "|" + p1, "s1=" + s1,
        "conh=" + (m.conhecido ? 1 : 0) + (m.solta ? "s" : "")];
      if (s1 === ":") f.push("doispontos");
      if (toks[m.j] && toks[m.j].n !== ":" && /^(,|que)$/.test(toks[m.j].n)) f.push("aposto");
      if (/^(pela|pelo|pelas|pelos)$/.test(p1)) f.push("agente");
      if (/^(a|ao|aos|as|para|pra|pro|ate)$/.test(p1) && m.i > u.i) f.push("destino");
      if (/^(compete|cabe|incumbe)$/.test(p2) || /^(compete|cabe|incumbe)$/.test(p1)) f.push("compete");
      if (info[m.i].ini) f.push("iniLinha");
      if (m.i === u.i || (m.i === u.i + 1 && /^(a|o|os|as)$/.test(toks[u.i].n))) f.push("sujeito");
      if (ant && m.c === ant) f.push("igualAnterior");
      if (m.generico) f.push("generico"); else if (!m.conhecido && !m.solta) f.push("ubs");
      if (m.solta) f.push("sig=" + toks[m.i].t);
      c.push({ c: m.c, m: m, f: f });
    });
    return c;
  }
  function listaAtor(cands, ant, destAnt, glob) {
    var lista = cands.slice();
    if (destAnt) lista.push({ c: destAnt, f: ["destAnterior"] });
    if (ant) lista.push({ c: ant, f: ["herda"] });
    if (glob) lista.push({ c: glob.c, f: ["global", "global=" + glob.tipo, "global&ant=" + (glob.c === ant ? 1 : 0), "global&cand=" + (cands.length ? 1 : 0)] });
    lista.push({ c: ant ? ant : null, f: ["nenhum", "nenhum&" + (ant ? "ant" : "semAnt") + "&" + (cands.length ? "cand" : "semCand")] });
    return lista;
  }
  function escolherAtor(modelo, lista) {
    var melhor = null, bv = -Infinity;
    lista.forEach(function (x) {
      var s = pontuar(modelo.A, x.f, 1)[0];
      x.s = s;
      if (s > bv) { bv = s; melhor = x; }
    });
    return melhor;
  }
  /* ator dito fora dos passos: cabeçalho, "Responsável: X", vocativo "À GEOF," "Pessoal da UBS 5" */
  function globais(texto, toks, men, us) {
    var dentro = {};
    us.forEach(function (u) { u.idx.forEach(function (x) { dentro[x] = 1; }); });
    var out = [];
    men.forEach(function (m) {
      if (dentro[m.i]) return;
      var a = texto.lastIndexOf("\n", toks[m.i].s - 1) + 1, antes = texto.slice(a, toks[m.i].s), linhaN = texto.slice(0, a).split("\n").length - 1;
      var tipo;
      if (/^\s*(respons[aá]vel|respons[aá]veis|executor|executante|quem faz|ator|atores|setor|unidade|p[uú]blico|destinat[aá]rio|aplica-se|[aá]rea)\b[^:]*:\s*$/i.test(antes)) tipo = "rotulo";
      else if (/^\s*(ao|à|aos|às|a|o|pessoal|prezad[oa]s?|senhores|senhoras|sra\.?|sr\.?|para|equipe|caros?|caras?|oi|ol[aá]|bom dia|boa tarde)[\s,]*((da|do|de)\s+)?$/i.test(antes)) tipo = "vocativo";
      // "Compete à GEOF:", "Cabe ao enfermeiro", "Atribuições do Médico", "6.6 Centro de Reabilitação – CER II": dono dos itens que vêm abaixo
      else if (/^\s*[\d.\s)ºª°\-–—]*(cabe|compete|incumbe|atribui-se|atribui[cç][oõ]es|atribui[cç][aã]o|responsabilidades?)\b[^:\n]*$/i.test(antes)) tipo = "rotulo";
      else if ((function () { var b = texto.indexOf("\n", a); var l = texto.slice(a, b < 0 ? texto.length : b).trim(); var pl = l.replace(/^[\d.\s)ºª°\-–—]+/, "").split(/\s+/); return /^\d+(\.\d+)*\.?\s/.test(l) && pl.length <= 10 && !/[.;,]$/.test(l) && b >= 0 && toks[m.i].s - a <= 12; })()) tipo = "rotulo";
      else if (linhaN <= 1 && (function () { var b = texto.indexOf("\n", a); return (b < 0 ? texto.length : b) - a <= 90; })()) tipo = "cabecalho";
      else tipo = "ctx";
      out.push({ i: m.i, c: m.c, tipo: tipo });
    });
    return out;
  }
  function destinoDe(cands) {
    for (var i = cands.length - 1; i >= 0; i--) if (cands[i].f.indexOf("destino") >= 0) return cands[i].c;
    return null;
  }

  /* ---------- dentro do ramo ou de volta ao fluxo principal ---------- */
  function tracosRamo(toks, info, u, uAnt, aberto) {
    var f = [];
    var r = aberto.ramo;
    f.push("marc=" + (r ? 1 : 0), "k=" + u.k, "np=" + (r ? Math.min(r.passos.length, 3) : 0), "nr=" + aberto.it.ramos.length);
    if (r) {
      f.push("mFrase=" + (u.frase === aberto.mFrase ? 1 : 0), "mLinha=" + (u.linha === aberto.mLinha ? 1 : 0));
      f.push("rot=" + (r.rotulo === "Não" ? "N" : "S"));
    }
    f.push("dFrase=" + (u.frase === aberto.dFrase ? 1 : 0), "dLinha=" + (u.linha === aberto.dLinha ? 1 : 0));
    f.push("antFrase=" + (uAnt && u.frase === uAnt.fraseFim ? 1 : 0), "antLinha=" + (uAnt && u.linha === uAnt.linha ? 1 : 0));
    var x = info[u.i];
    if (x.L.recuo) f.push("recuo");
    if (x.L.marcador) f.push("marcador");
    // palavras entre o pedaço anterior e este
    var de = uAnt ? uAnt.j : 0, nl = 0;
    for (var i = de; i < u.i; i++) {
      var n = toks[i].n;
      if (toks[i].t === "\n") nl++;
      else if (/^[a-z]/.test(n)) f.push("ctx=" + n);
      else f.push("ctxp=" + toks[i].t);
    }
    f.push("nl=" + Math.min(nl, 2));
    f.push("w0=" + toks[u.i].n);
    if (u.i + 1 < u.j) f.push("w01=" + toks[u.i].n + "|" + toks[u.i + 1].n);
    f.push("bias");
    return f;
  }

  /* ---------- tipo do quadro ---------- */
  function tracosTipo(modelo, toks, u, tirar) {
    var f = ["bias"], ws = u.idx.filter(function (x) { return !tirar[x] && /^[a-z0-9]/.test(toks[x].n); }).map(function (x) { return toks[x].n; });
    ws.forEach(function (w, i) { f.push("w=" + w, "p5=" + w.slice(0, 5)); if (i) f.push("b=" + ws[i - 1] + "|" + w); });
    for (var i = 0; i < ws.length && i < 4; i++) { var inf = infinitivo(modelo, ws[i]); if (inf) { f.push("inf=" + inf); break; } }
    if (ws.length) f.push("w0=" + ws[0]);
    if (/\b\d+\s*(dias?|horas?|semanas?|meses|mes)\b/.test(norm(u.texto))) f.push("prazo");
    return f;
  }

  /* ---------- montar a leitura (mesmo formato de Leitor.ler em texto.js) ---------- */
  function preparar(modelo, texto, extras) {
    var toks = tokens(texto), info = contexto(texto, toks);
    var lex = modelo._lex;
    if (!(lex instanceof Lexico) || extras) {
      lex = new Lexico(modelo.lexico);
      (extras || []).forEach(function (e) { lex.add(e.v, e.c, e.sig); });
      if (!extras) Object.defineProperty(modelo, "_lex", { value: lex, enumerable: false, configurable: true, writable: true });
    }
    var men = lex.mencoes(toks), menTag = toks.map(function () { return "O"; });
    men.forEach(function (m) { for (var x = m.i; x < m.j; x++) menTag[x] = (x === m.i ? "B" : "I") + (m.conhecido ? "" : "?"); });
    /* (30/11, T9) cargo ou setor com minúscula que já se sabe ser quem faz ("o acolhimento registra"): o classificador vê
       a palavra como um nome desconhecido. Sem isso, palavra comum no treino como lugar ("passa no acolhimento") apagava a
       frase inteira. */
    var toksF = toks;
    if (extras && !raiz.__semAtorNeutro) {
      var cargo = {};
      extras.forEach(function (e) { if (e.cargo) cargo[tokens(e.v)[0].n] = 1; });
      toksF = toks.map(function (k, i) { return cargo[k.n] && menTag[i] !== "O" ? { t: "Fulano", n: "<ator>", s: k.s, e: k.e } : k; });
    }
    var fixos = tracosFixos(toksF, info, menTag, modelo.verbos);
    return { toks: toks, info: info, men: men, fixos: fixos };
  }

  /* 1ª linha que é só o título ("### **3. Levantamento de equipamentos**", "7. Rotina pra sair de casa") seguida do texto:
     devolve { fim: posição onde a linha acaba, titulo } ou null */
  function linhaTitulo(modelo, texto) {
    var m = /^\s*([^\n]+)\n/.exec(texto); if (!m) return null;
    var l0 = m[1].trim(), resto = texto.slice(m[0].length);
    var prox = (/^\s*([^\n]+)/.exec(resto) || [])[1] || "";
    if (!prox.trim()) return null;
    var marca = /^(#{1,6}\s*)?(\*\*|__)?\s*((\d{1,2})\s*[.)\-–]\s+)?/.exec(l0), md = !!(marca[1] || marca[2]), num = !!marca[3];
    var limpo = l0.slice(marca[0].length).replace(/[*_#]+\s*$/, "").replace(/\*\*|__/g, "").trim();
    var np = limpo.split(/\s+/).length, npx = prox.trim().split(/\s+/).length;
    if (!limpo || np > 14 || /[.;:,!?]$/.test(limpo) || /\t/.test(l0)) return null;
    if (/^(prezad|senhor|sra?\b|car[oa]s?\b|ol[aá]\b|oi\b|bom dia|boa tarde|boa noite|pessoal\b|[àa]s?\s|aos?\s|de:|para:)/i.test(limpo)) return null;
    var proxNum = /^\s*(\d{1,2}\s*[.)\-–]\s|[-•*●▪]\s)/.test(prox);
    var w0 = limpo.split(/\s+/)[0];
    var ok = md || (num && !proxNum && npx >= 12) || (!num && np <= 10 && npx >= 20 && !infinitivo(modelo, w0) && /^[A-ZÀ-Ú]/.test(w0));
    return ok ? { fim: m[0].length - 1, titulo: limpo.replace(/[:.]$/, "") } : null;
  }
  var RE_APRESENTA = /^(?:eu\s+)?(?:quero|vou|gostaria de|preciso)\s+(?:descrever|mostrar|explicar|desenhar|contar)\s+(?:a |o |como (?:é|e) (?:a |o )?)?(.+?)(?:\s+(?:do|desde o) momento\b.*|[:.])?$/i;

  // fala longa: 200+ palavras em no máximo 4 parágrafos, e corrida (quase sem ponto) ou cheia de marcas de fala
  function falaLonga(texto) {
    var t = String(texto), pal = t.split(/\s+/).filter(Boolean).length;
    if (pal < 200 || t.split("\n").filter(function (l) { return l.trim(); }).length > 4) return false;
    var pontos = (t.match(/[.!?;]/g) || []).length;
    var marcas = (t.match(/(?:^|[\s,.])(?:aí|né|daí|tá|então|beleza|pronto)(?=[\s,.!?]|$)/gi) || []).length;
    return pal / (pontos + 1) >= 22 || marcas >= 5;
  }
  function ler(modelo, texto, opc) {
    opc = opc || {};
    /* fala longa e corrida (entrevista gravada, relato de 200+ palavras em parágrafo, com "aí", "né"…): lê com o modelo
       treinado também com os lotes de entrevista (modelo.entrevista), antes de qualquer outra escolha — fala não é norma,
       mesmo com "vai ter que" e futuro. O resto fica com o geral (ou o de norma, abaixo). */
    if (modelo.entrevista && !opc.tags && !opc._ent && !opc._norma && !raiz.__tagsOraculo && falaLonga(texto)) {
      var opcE = { _ent: true }; Object.keys(opc).forEach(function (c) { opcE[c] = opc[c]; });
      return ler(modelo.entrevista, texto, opcE);
    }
    var P = preparar(modelo, texto, opc.extras), toks = P.toks, info = P.info;
    // (gancho só para medição no treino: etiquetas certas no lugar das do classificador)
    var tags = opc.tags || (raiz.__tagsOraculo && raiz.__tagsOraculo(texto, toks)) || etiquetar(modelo, P.fixos);
    var us = unidades(texto, toks, tags, info);
    /* texto de norma ("deverá", "compete", futuro): relê com o modelo treinado também com trechos reais de notas técnicas e
       portarias (modelo.norma). O texto comum fica com o modelo geral, para o treino de norma não mexer na leitura de prosa. */
    if (modelo.norma && !opc.tags && !opc._norma && !raiz.__tagsOraculo) {
      var nN0 = 0; toks.forEach(function (k) { if (DEVER[k.n] || futuroInf(k)) nN0++; });
      if (nN0 >= 2 && nN0 >= us.filter(function (u) { return /^(TAR|DEC|VOL)$/.test(u.k) && primeiraPessoa(modelo, toks, u); }).length) {
        var opcN = { _norma: true }; Object.keys(opc).forEach(function (c) { opcN[c] = opc[c]; });
        return ler(modelo.norma, texto, opcN);
      }
    }
    // o título não é passo, e setor citado dentro dele ("equipamentos das UBS") não é quem faz
    var LT = linhaTitulo(modelo, texto);
    if (!LT) {
      // apresentação: "Quero descrever a rotina de X do momento em que acorda até…" também não é passo
      var mAp = /^\s*([^\n]+)\n/.exec(texto);
      if (mAp && mAp[1].length < 160 && RE_APRESENTA.test(mAp[1].trim())) LT = { fim: mAp[0].length - 1, titulo: "" };
    }
    if (LT) {
      us = us.filter(function (u) { return toks[u.i].s >= LT.fim; });
      // setor citado no meio do título não é quem faz; no começo da linha ("GEOF - Fluxo de cotação") continua valendo
      P.men = P.men.filter(function (mm) {
        if (toks[mm.i].s >= LT.fim) return true;
        var antesT = texto.slice(0, toks[mm.i].s).replace(/^[\s#*\d.)\-–]+/, "");
        return !antesT.trim();
      });
    }
    if (!opc.tags) {
      us.forEach(function (u) {
        if (u.k !== "DEC" || toks[u.i].n !== "se" || !toks[u.i + 1]) return;
        // "para se arrumar", "e se senta à mesa": é o "se" de sentar-se, não condição
        var a0 = toks[u.i - 1] ? toks[u.i - 1].n : "", v1 = toks[u.i + 1].n;
        var reflexInf = a0 === "para" && /(ar|er|ir)$/.test(v1);
        var reflexPres = (a0 === "e" || info[u.i].ini) && !/(r|sse|ssem)$/.test(v1) && !/^(tem|ha|existe|esta|estao|vem|for|der|nao|ja|o|a|os|as|um|uma|algum|alguma|ele|ela)$/.test(v1) && !/^(é|são)$/i.test(toks[u.i + 1].t) && !!(modelo.verbos[v1] || infinitivo(modelo, toks[u.i + 1].t)) && !/[,;]/.test(u.texto);
        if (reflexInf || reflexPres) u.k = "TAR";
      });
      // "Quando está pronta, pega a marmita": sem pergunta aberta, "quando" é só tempo
      var ultDec = null, desdeDec = 99;
      us = us.filter(function (u) {
        if (u.k === "DEC") { ultDec = u; desdeDec = 0; return true; }
        desdeDec++;
        if (u.k === "RAM" && toks[u.i].n === "quando" && !(ultDec && (desdeDec <= 2 || (toks[ultDec.i].n === "quando" && desdeDec <= 5)))) return false;
        return true;
      });
    }
    // passo que começa numa locução ("de [acordo com a disponibilidade…]", "A [medida que…]") não é passo: junta ao anterior
    us = us.filter(function (u, ui2) {
      if (u.k !== "TAR" || !locucao(toks, u.i)) return true;
      var a = us[ui2 - 1];
      if (a && a.k === "TAR" && info[a.i].frase === info[u.i].frase && toks[u.i].n === "acordo") { a.partes.push([u.i - 1, u.j]); a.j = u.j; for (var x2 = u.i - 1; x2 < u.j; x2++) a.idx.push(x2); a.fraseFim = info[a.j - 1].frase; }
      return false;
    });
    // pedaço sem verbo depois de vírgula ou "e" ("…, principalmente o computador", "e o carregador") completa o passo anterior
    us = us.filter(function (u, ui2) {
      if (!/^(TAR|FIM|VOL)$/.test(u.k) || !ui2) return true;
      var a = us[ui2 - 1], sep = toks[u.i - 1] ? toks[u.i - 1].n : "";
      if (!/^(TAR|FIM|VOL)$/.test(a.k) || info[a.j - 1].frase !== info[u.i].frase || !/^(,|e|ou)$/.test(sep)) return true;
      if (/^fim$|^encerr|^arquiv|^finaliz/.test(toks[u.i].n)) return true;
      // (01/12/2026) "…e o processo se encerra", "…e o fluxo recomeça na consolidação": fim/volta com verbo é oração inteira,
      // não complemento do passo anterior. Sem isto o ramo ficava sem fim e os passos seguintes caíam dentro dele.
      if (!(raiz.__desligarMont || {})[1] && u.k !== "TAR" && u.idx.some(function (x) { var w = toks[x].n; return w.length > 3 && !/(cao|coes|mento|mentos|dade)$/.test(w) && (modelo.verbos[w] || IRREG[w]) && !/^(o|a|os|as|um|uma)$/.test(toks[x - 1] ? toks[x - 1].n : ""); })) return true;
      // só quando o pedaço começa como nome ("o carregador", "principalmente o computador", "nas pontas", "filhos das pessoas"); verbo desconhecido fica
      var n0f = toks[u.i].n, n1f = toks[u.i + 1] ? toks[u.i + 1].n : "";
      var comecaNome = /^(o|a|os|as|um|uma|uns|umas|no|na|nos|nas|do|da|dos|das|inclusive|tambem|alem)$/.test(n0f) || /mente$/.test(n0f) ||
        (/s$/.test(n0f) && /^(de|do|da|dos|das)$/.test(n1f) && !infinitivo(modelo, toks[u.i].t) && !modelo.verbos[n0f]);
      // "e o encaminha à DIRAPS": "o" é pronome e o verbo vem logo depois
      if (/^(o|a|os|as)$/.test(n0f) && (modelo.verbos[n1f] || IRREG[n1f]) && !/(s|cao|mento|dor|dora)$/.test(n1f)) comecaNome = false;
      if (!comecaNome) return true;
      // "nas pontas e desembaraço o cabelo": o começo completa o passo anterior e o passo novo começa no verbo
      for (var x3 = 1; x3 < u.idx.length; x3++) {
        var ix = u.idx[x3], kx = toks[ix], ax = toks[ix - 1].n;
        if (/^(que|quem|onde|o|a|os|as|um|uma|de|do|da|dos|das|no|na|nos|nas|ao|meu|minha|seu|sua|com|por|para)$/.test(ax)) continue;
        if (/(cao|coes|mento|mentos|dade|dades)$/.test(kx.n)) continue;
        if (IRREG[kx.n] || MODAIS[kx.n] || verboP1(modelo, toks, ix, true) || (/^(e|,)$/.test(ax) && (modelo.verbos[kx.n] || infinitivo(modelo, kx.t)))) {
          if (/^(e|,)$/.test(ax)) { aparar(u, ix); return true; }
          return true;
        }
      }
      return false;
    });
    function aparar(u2, novoIni) {
      u2.idx = u2.idx.filter(function (x) { return x >= novoIni; });
      u2.i = u2.idx[0]; u2.partes = [];
      u2.idx.forEach(function (x) { var lp = u2.partes[u2.partes.length - 1]; if (lp && lp[1] === x) lp[1] = x + 1; else u2.partes.push([x, x + 1]); });
      u2.frase = info[u2.i].frase; u2.linha = info[u2.i].linha;
      u2.texto = u2.partes.map(function (pp) { return texto.slice(toks[pp[0]].s, toks[pp[1] - 1].e); }).join(" ");
    }
    var nP1 = us.filter(function (u) { return /^(TAR|DEC|VOL)$/.test(u.k) && primeiraPessoa(modelo, toks, u); }).length;
    // texto de norma ("deverá", "compete", "encaminhará") não é relato em 1ª pessoa, mesmo que uma palavra pareça verbo de quem escreve
    var nNorma = 0; toks.forEach(function (k) { if (DEVER[k.n] || futuroInf(k)) nNorma++; });
    var normativo = !opc.tags && nNorma >= 2 && nNorma >= nP1;
    if (normativo) nP1 = 0;
    if (!opc.tags) {
      // finalidade não é decisão: "converso com o diretor pra ver se tem alguma pauta…" (some a "decisão" e o que vier dela na frase)
      var semFrase = {};
      us = us.filter(function (u) {
        if (u.k === "DEC") {
          var b1 = toks[u.i - 1] ? toks[u.i - 1].n : "", b2 = toks[u.i - 2] ? toks[u.i - 2].n : "", b3 = toks[u.i - 3] ? toks[u.i - 3].n : "", RV = /^(ver|saber|conferir|checar|confirmar|verificar)$/;
          if ((RV.test(b1) && b2 === "para") || (b1 === "se" && RV.test(b2) && b3 === "para") || (b1 === "para" && RV.test(toks[u.i].n))) { semFrase[u.frase] = u.i; return false; }
        }
        if (semFrase[u.frase] != null && u.i > semFrase[u.frase]) return false;
        return true;
      });
    }
    if (!opc.tags) {
      // uma ação por linha: linha inteira que o classificador pulou ("Despede-se de Euclides", "Após terminar o café, vai para o quarto…")
      var porLinha = {}, cobL = {}, nLin = 0, nCob = 0;
      us.forEach(function (u) { u.idx.forEach(function (x) { cobL[info[x].linha] = 1; }); });
      toks.forEach(function (k, x) { if (k.t === "\n" || (LT && k.s < LT.fim)) return; (porLinha[info[x].linha] = porLinha[info[x].linha] || []).push(x); });
      Object.keys(porLinha).forEach(function (l) { nLin++; if (cobL[l]) nCob++; });
      if (nLin >= 5 && nCob / nLin >= 0.6) {
        var extras = [];
        Object.keys(porLinha).forEach(function (l) {
          var xs = porLinha[l]; if (cobL[l] || xs.length < 2 || xs.length > 30) return;
          var ini = 0;
          if (/^(apos|ao|quando|depois|antes|assim|em|nesse|nessa|neste|nesta|la|chegando|terminando)$/.test(toks[xs[0]].n)) {
            for (var c6 = 1; c6 < xs.length - 1 && c6 <= 8; c6++) if (toks[xs[c6]].t === ",") { ini = c6 + 1; break; }
            if (!ini) return;
          }
          var fim6 = xs.length; while (fim6 > ini + 1 && /^[.;!?,:]$/.test(toks[xs[fim6 - 1]].t)) fim6--;
          var ids6 = xs.slice(ini, fim6); if (ids6.length < 2 || /[:?]$/.test(texto.slice(toks[xs[0]].s, toks[xs[xs.length - 1]].e))) return;
          if (!ids6.some(function (x) { return modelo.verbos[toks[x].n] || IRREG[toks[x].n] || infinitivo(modelo, toks[x].t) || /-se$/.test(toks[x].n); })) return;
          var nl = { k: "TAR", i: ids6[0], j: ids6[ids6.length - 1] + 1, partes: [[ids6[0], ids6[ids6.length - 1] + 1]], idx: ids6, recuperado: true };
          nl.frase = info[nl.i].frase; nl.linha = info[nl.i].linha; nl.fraseFim = info[nl.j - 1].frase;
          nl.texto = texto.slice(toks[nl.i].s, toks[nl.j - 1].e);
          extras.push(nl);
        });
        if (extras.length) us = us.concat(extras).sort(function (a, b) { return a.i - b.i; });
      }
    }
    function refazU(u2, ids) {
      var vistoI = {};
      ids = ids.filter(function (x) { if (vistoI[x]) return false; vistoI[x] = 1; return true; }).sort(function (a, b) { return a - b; });
      u2.idx = ids; u2.i = ids[0]; u2.j = ids[ids.length - 1] + 1; u2.partes = [];
      ids.forEach(function (x) { var lp = u2.partes[u2.partes.length - 1]; if (lp && lp[1] === x) lp[1] = x + 1; else u2.partes.push([x, x + 1]); });
      u2.frase = info[u2.i].frase; u2.linha = info[u2.i].linha; u2.fraseFim = info[u2.j - 1].frase;
      u2.texto = u2.partes.map(function (pp) { return texto.slice(toks[pp[0]].s, toks[pp[1] - 1].e); }).join(" ");
      return u2;
    }
    // Conferir um objeto é uma tarefa. Uma condição explícita na frase seguinte abre a decisão.
    if (!opc.tags) us.forEach(function (u, i) {
      if (u.k !== "DEC" || !/\bconfere(?:m)?\s+(?:a|o|as|os)\s+[\p{L}-]+(?:\s+e)?$/iu.test(u.texto)) return;
      if (/[?]/.test(texto.slice(toks[u.i].s, toks[u.j - 1].e + 1)) || /\b(se|caso|quando)\b/i.test(u.texto)) return;
      var seguinte = us[i + 1];
      if (seguinte && seguinte.k === "RAM") {
        if (!/^se\s/i.test(seguinte.texto) || /^se\s+(sim|não)\b/i.test(seguinte.texto)) return;
        seguinte.k = "DEC";
      }
      u.k = "TAR";
      if (toks[u.j - 1].n === "e") refazU(u, u.idx.slice(0, -1));
    });
    function inicioFrase(i) { return !toks[i - 1] || /^[.;!?\n]$/.test(toks[i - 1].t) || toks[i - 1].s < (LT ? LT.fim : -1); }
    // texto em 1ª pessoa: "o cuidador abre o portão", "as direções devolvem as listas" -> outra pessoa fazendo, mesmo que o treino não conheça o nome
    if (!opc.tags && nP1 >= 2) {
      var GENTE = /(dor|dora|dores|doras|tor|tora|tores|toras|sor|sora|sores|soras|ente|entes|ista|istas|eiro|eira|eiros|eiras|logo|loga|logos|logas|ario|aria|arios|arias|onal|onais)$/;
      var GENTE_LISTA = /^(mae|pai|pais|marido|esposa|filho|filha|filhos|namorado|namorada|noivo|noiva|irma|irmao|sogra|sogro|vizinho|vizinha|colega|colegas|amigo|amiga|chefe|sindico|sindica|medico|medica|medicos|tecnico|tecnica|tecnicos|tecnicas|moco|moca|familia|escola|escolas|empresa|clinica|laboratorio|banco|loja|hospital|ong|direcao|direcoes|coordenacao|chefia|diretoria|gestao|secretaria|prefeitura|condominio|oficina|farmacia|cartorio|fornecedor|fornecedores|buffet|equipe|equipes|gerencia|gerencias|ubs|pessoal|turma|grupo|comissao|conselho|aluno|alunos|estudante|estudantes|crianca|criancas|usuario|usuarios|cidadao|morador|moradores|acs)$/;
      var NAO_GENTE = /^(computador|elevador|aspirador|liquidificador|ventilador|indicador|indicadores|refrigerador|corredor|gerador|secador|regador|cobertor|monitor|motor|valor|valores|fator|fatores|calor|vapor|sabor|horario|horarios|formulario|formularios|prontuario|prontuarios|inventario|calendario|salario|cenario|armario|comentario|comentarios|questionario|itinerario|aniversario|necessario|contrario|sumario|diario|ambiente|documento|presente|frente|gente|mente|dente|corrente|recipiente|acidente|incidente|expediente|seguinte|suficiente|diferente|urgente|recente|vigente|lista|pista|vista|revista|entrevista|conquista|cadeira|geladeira|carteira|maneira|bandeira|barreira|torneira|lixeira|prateleira|primeiro|primeira|terceiro|inteiro|inteira|dinheiro|banheiro|roteiro|chuveiro|canteiro|parceria|area|historia|memoria|materia|categoria|bateria|serie|maioria|teoria|secretaria_|operacional|regional|nacional|profissional_|adicional|opcional|tradicional|internacional|emocional|funcional|racional)$/;
      var jaMen = {}; P.men.forEach(function (mm) { for (var x = mm.i; x < mm.j; x++) jaMen[x] = 1; });
      for (var ig = 1; ig < toks.length - 1; ig++) {
        if (jaMen[ig] || toks[ig].s < (LT ? LT.fim : -1) || !/^(o|a|os|as)$/.test(toks[ig - 1].n)) continue;
        var gn = toks[ig].n, antG = toks[ig - 2] ? toks[ig - 2].n : "";
        if (!(GENTE_LISTA.test(gn) || (GENTE.test(gn) && gn.length >= 5)) || NAO_GENTE.test(gn)) continue;
        if (antG && !/^[.;!?,\n]$/.test(toks[ig - 2].t) && !/^(e|depois|entao|ai|dai|dia|momento|seguida|tambem|ja)$/.test(antG) && !/mente$/.test(antG)) continue;   // só como sujeito: no começo da oração
        var vg = toks[ig + 1], vn = vg.n;
        if (/^(me|nos|se|lhe|tambem|ja|entao)$/.test(vn) && toks[ig + 2]) { vg = toks[ig + 2]; vn = vg.n; }
        if (!/^[a-zà-ÿ]/.test(vg.t) || /(ar|er|ir|or|ndo|ado|ido|ada|ida|cao|coes|mento|mentos|dade)$/.test(vn) || /^(de|do|da|dos|das|que|e|com|para|em|no|na|por)$/.test(vn)) continue;
        if (!(modelo.verbos[vn] || IRREG[vn] || infinitivo(modelo, vg.t))) continue;
        var nomeG = cap(toks[ig].t.toLowerCase());
        P.men.push({ i: ig, j: ig + 1, c: nomeG, conhecido: false, generico: true, sujeitoNovo: true });
        jaMen[ig] = 1;
      }
      P.men.sort(function (a, b) { return a.i - b.i; });
    }
    if (!opc.tags && nP1 >= 2) {
      var VERIF = /^(verific|confir|conferi|vejo$|vemos$|olh|pesquis|chec|consult|avali|analis|observ)/;
      // "Em paralelo solicito aos gestores…": é um passo de quem escreve, não um paralelo
      us.forEach(function (u) {
        if (u.k !== "PAR" || u.idx.length <= 3) return;
        for (var xp = 1; xp < u.idx.length; xp++) if (verboP1(modelo, toks, u.idx[xp], true)) { aparar(u, u.idx[xp]); u.k = "TAR"; return; }
      });
      // "verifico se houve encaminhamento, se foi autorizada e se a paciente compareceu" é UM passo; só é decisão se vierem as respostas
      for (var uv = 0; uv < us.length; uv++) {
        var vu = us[uv]; if (vu.k !== "DEC" && vu.k !== "TAR") continue;
        var p0 = 0; while (p0 < 2 && vu.idx[p0 + 1] != null && /^(depois|entao|e|tambem|ai)$/.test(toks[vu.idx[p0]].n)) p0++;
        if (!VERIF.test(toks[vu.idx[p0]].n) && !/^(ver|saber)$/.test(toks[vu.idx[p0]].n)) continue;
        var temSe = false; for (var qs = p0 + 1; qs <= p0 + 4 && qs < vu.idx.length; qs++) if (toks[vu.idx[qs]].n === "se") temSe = true;
        if (!temSe) continue;
        var pv2 = us[uv + 1];
        var RESP = /^(se|caso|sim|nao|havendo|houver|em|na|no|senao|quando|existindo|inexistindo|positivo|negativo|do|ao)$/;
        var antV = us[uv - 1], ramoDeOutra = antV && antV.k === "DEC" && antV.fraseFim === vu.frase;
        if (pv2 && pv2.k === "RAM" && RESP.test(toks[pv2.i].n) && !ramoDeOutra) { vu.k = "DEC"; continue; }
        vu.k = "TAR"; vu.verificaSe = true;
        while (us[uv + 1] && !(us[uv + 1].k === "RAM" && RESP.test(toks[us[uv + 1].i].n)) && info[us[uv + 1].i].frase === vu.fraseFim &&
               (toks[us[uv + 1].i].n === "se" || (/^(,|ou)$/.test(toks[us[uv + 1].i - 1].n) && !verboP1(modelo, toks, us[uv + 1].i, true)))) {
          refazU(vu, vu.idx.concat(us[uv + 1].idx)); us.splice(uv + 1, 1);
        }
      }
      var CONTING = /^(identifico|identificamos|acho|achamos|encontro|encontramos|percebo|percebemos|noto|notamos|constato|constatamos|erro|preciso|precisamos)$/;
      var EXISTE = /^(tem|ha|existe|existem|falta|faltam|sobra|sobram|aparece|aparecem|surge|ocorre|ocorrem)$/;
      us.forEach(function (u, ix) {
        if (u.k !== "TAR" || !toks[u.i - 1] || toks[u.i - 1].n !== "quando" || !CONTING.test(toks[u.i].n)) return;
        var px = us[ix + 1];
        if (!px || info[px.i].frase !== u.frase || toks[px.i - 1].t !== ",") return;
        refazU(u, [u.i - 1].concat(u.idx)); u.k = "DEC";
      });
      (function () {
        var cob = {}; us.forEach(function (u) { u.idx.forEach(function (x) { cob[x] = 1; }); });
        var extras = [];
        for (var q = 0; q < toks.length - 2; q++) {
          if (cob[q] || toks[q].n !== "quando" || toks[q].s < (LT ? LT.fim : -1) || cob[q + 1]) continue;
          var v = toks[q + 1].n;
          if (!(EXISTE.test(v) || CONTING.test(v))) continue;
          if (EXISTE.test(v) && !(toks[q + 2] && /^(algum|alguma|alguns|algumas|um|uma|mais|menos|qualquer)$/.test(toks[q + 2].n))) continue;
          var f = q + 2;
          while (f < toks.length && !cob[f] && !/^[,.;!?]$/.test(toks[f].t) && toks[f].t !== String.fromCharCode(10) && !(f > q + 2 && verboP1(modelo, toks, f, true))) f++;
          if (f - q < 3) continue;
          var ids = []; for (var x = q; x < f; x++) { ids.push(x); cob[x] = 1; }
          extras.push(refazU({ k: "DEC", recuperado: true }, ids));
        }
        if (extras.length) us = us.concat(extras).sort(function (a, b) { return a.i - b.i; });
      })();
      // oração de causa ou circunstância no começo da frase não é passo: "Como os equipamentos nem sempre…", "A depender de…"
      us = us.filter(function (u) {
        if (u.k !== "TAR" || !inicioFrase(u.i)) return true;
        var c0 = toks[u.i].n, c1 = toks[u.i + 1] ? toks[u.i + 1].n : "";
        if (!(/^(como|conforme|dependendo|apesar|embora|enquanto|porque)$/.test(c0) || (c0 === "a" && c1 === "depender") || (c0 === "ja" && c1 === "que") || (c0 === "uma" && c1 === "vez"))) return true;
        for (var xc = 2; xc < u.idx.length; xc++) if (verboP1(modelo, toks, u.idx[xc], true)) { aparar(u, u.idx[xc]); return true; }
        return false;
      });
      // pedaço que começa dentro de "que…" e segue com outro verbo: "…que [vou utilizar e verifico com o gerente]"
      us.forEach(function (u) {
        if (u.k !== "TAR" || !toks[u.i - 1] || !/^(que|onde|quem|quais)$/.test(toks[u.i - 1].n)) return;
        for (var xr = 1; xr < u.idx.length - 1; xr++) if (/^(e|,)$/.test(toks[u.idx[xr]].n) && verboP1(modelo, toks, u.idx[xr + 1], true)) { aparar(u, u.idx[xr + 1]); return; }
      });
    }
    /* (01/12, vídeo) frase inteira pulada que começa por quem faz e o verbo logo depois: "A técnica de enfermagem coleta o
       exame." ("coleta" também é substantivo e o classificador deixou a frase toda de fora) */
    if (!opc.tags && nP1 < 2 && !raiz.__semFrasePulada) {
      var cob8 = {}, novas8 = [];
      us.forEach(function (u) { u.idx.forEach(function (x) { cob8[x] = 1; }); });
      P.men.forEach(function (mm) {
        if (!mm.conhecido) return;
        var ini = mm.i;
        if (toks[ini - 1] && /^(o|a|os|as)$/.test(toks[ini - 1].n)) ini--;
        var antes = toks[ini - 1];
        if (antes && !/^[.;!?:]$/.test(antes.t) && antes.t !== String.fromCharCode(10) && !/^(depois|entao|ai|primeiro|em seguida)$/.test(antes.n)) return;
        var v = toks[mm.j];
        if (!v || /(ar|er|ir|ndo|ado|ido|ada|ida|ados|idos|adas|idas|cao|coes|mento|mentos)$/.test(v.n) || !(modelo.verbos[v.n] || infinitivo(modelo, v.t))) return;
        var fim = mm.j + 1;
        while (fim < toks.length && !/^[.;!?\n]$/.test(toks[fim].t)) fim++;
        if (fim - mm.j < 2) return;
        for (var x = ini; x < fim; x++) if (cob8[x]) return;
        var ids = []; for (var y = ini; y < fim; y++) { ids.push(y); cob8[y] = 1; }
        novas8.push(refazU({ k: "TAR", recuperado: true }, ids));
      });
      if (novas8.length) us = us.concat(novas8).sort(function (a, b) { return a.i - b.i; });
    }
    if (!opc.tags && nP1 >= 2) {
      var temMen = function (a, b) { return P.men.some(function (mm) { return mm.i >= a && mm.i < b; }); };
      // "Qdo chego na academia deixo minhas coisas…", "Nos exercícios com halteres pego os pesos…": o passo começa no verbo de quem escreve
      us.forEach(function (u) {
        if (u.k !== "TAR" || u.idx.length < 3) return;
        var a1 = toks[u.i - 1] ? toks[u.i - 1].n : "", a2 = toks[u.i - 2] ? toks[u.i - 2].n : "";
        var temporal = a1 === "quando" || toks[u.i].n === "quando" || (a1 === "que" && /^(depois|assim|logo|sempre)$/.test(a2)) || (toks[u.i].n === "depois" && toks[u.i + 1] && toks[u.i + 1].n === "que") || (a1 === "de" && /^(depois|antes|apos|alem)$/.test(a2));
        var semVerbo = !verboP1(modelo, toks, u.i, true) && !infinitivo(modelo, toks[u.i].t) && !modelo.verbos[toks[u.i].n] && !/^(a|eu|o|os|as)$/.test(toks[u.i].n) && !/^n[óÓ]s$/.test(toks[u.i].t);
        if (!temporal && !semVerbo) return;
        for (var x4 = 1; x4 < u.idx.length && x4 <= 9; x4++) {
          var i4 = u.idx[x4];
          if (/^[,.;:]$/.test(toks[i4].t) && !temporal) break;
          if (verboP1(modelo, toks, i4, true) && !(temporal && x4 === 1 && toks[u.i].n === "quando")) { if (!temMen(u.i, i4)) aparar(u, i4); break; }
        }
      });
      // passo que o classificador pulou, mas que tem verbo de quem escreve: "Ao final do estágio faço a avaliação…"
      var coberto = {}, novas = [];
      us.forEach(function (u) { u.idx.forEach(function (x) { coberto[x] = 1; }); });
      var limTit = LT ? LT.fim : -1;
      for (var i5 = 0; i5 < toks.length; i5++) {
        if (coberto[i5] || toks[i5].s < limTit || !verboP1(modelo, toks, i5, true)) continue;
        // "consigo [solicitar os orçamentos]": o verbo que importa já é o passo seguinte
        if (MODAIS[toks[i5].n] && coberto[i5 + 1]) continue;
        // verbo dentro de "que…", "em quais locais preciso estar": é detalhe, não passo
        var rel = false;
        for (var b5 = i5 - 1; b5 >= 0 && b5 >= i5 - 5; b5--) {
          if (/^[.;!?,\n]$/.test(toks[b5].t) || toks[b5].n === "e") break;
          if (b5 < i5 - 1 && (modelo.verbos[toks[b5].n] || IRREG[toks[b5].n]) && !/(s|cao|mento)$/.test(toks[b5].n)) break;
          if (/^(que|quais|qual|onde|quem)$/.test(toks[b5].n)) { rel = true; break; }
        }
        if (rel) continue;
        var j5 = i5 + 1;
        while (j5 < toks.length && !coberto[j5] && !/^[.;!?\n]$/.test(toks[j5].t)) {
          if (/^(,|e)$/.test(toks[j5].n) && toks[j5 + 1] && (coberto[j5 + 1] || verboP1(modelo, toks, j5 + 1, true))) break;
          j5++;
        }
        while (j5 > i5 + 1 && /^(,|e)$/.test(toks[j5 - 1].n)) j5--;
        // o classificador marcou só o objeto ("identificamos [a equipe de referência]", "consulto a [agenda pra ver…]"): o verbo entra no mesmo passo
        var segU = null;
        if (coberto[j5] && info[j5].frase === info[i5].frase) for (var s5 = 0; s5 < us.length; s5++) if (us[s5].i === j5) segU = us[s5];
        if (segU && segU.k === "TAR" && !verboP1(modelo, toks, j5, true) && !/^(,|e)$/.test(toks[j5 - 1].n)) {
          var junta = []; for (var x6 = i5; x6 < j5; x6++) { junta.push(x6); coberto[x6] = 1; }
          refazU(segU, junta.concat(segU.idx)); segU.recuperado = true; i5 = j5 - 1; continue;
        }
        var nu = { k: "TAR", i: i5, j: j5, partes: [[i5, j5]], idx: [], recuperado: true };
        for (var x5 = i5; x5 < j5; x5++) { nu.idx.push(x5); coberto[x5] = 1; }
        nu.frase = info[i5].frase; nu.linha = info[i5].linha; nu.fraseFim = info[j5 - 1].frase;
        nu.texto = texto.slice(toks[i5].s, toks[j5 - 1].e);
        novas.push(nu); i5 = j5 - 1;
      }
      // passo de outra pessoa que o classificador pulou: "…e, após autorização, os gerentes organizam as escalas"; "e nos devolve as informações"
      var verbo3 = function (x) { var k = toks[x]; return !!k && !coberto[x] && /^[a-zà-ÿ]/.test(k.t) && !/(ar|er|ir|or|ndo|ado|ido|ada|ida|ados|idos|adas|idas|cao|coes|mento|mentos)$/.test(k.n) && !!(modelo.verbos[k.n] || IRREG[k.n] || infinitivo(modelo, k.t)); };
      var ateFim = function (ini) {
        var j = ini + 1;
        while (j < toks.length && !coberto[j] && !/^[.;!?\n]$/.test(toks[j].t)) {
          if (/^(,|e)$/.test(toks[j].n) && toks[j + 1] && (coberto[j + 1] || verboP1(modelo, toks, j + 1, true))) break;
          j++;
        }
        while (j > ini + 1 && /^(,|e)$/.test(toks[j - 1].n)) j--;
        return j;
      };
      var novaU = function (ini, fim) {
        var o = { k: "TAR", recuperado: true }, ids = []; for (var x = ini; x < fim; x++) { ids.push(x); coberto[x] = 1; }
        novas.push(refazU(o, ids));
      };
      P.men.forEach(function (mm) {
        if (coberto[mm.i] || toks[mm.i].s < limTit || !verbo3(mm.j)) return;
        var ini = mm.i, ant1 = toks[mm.i - 1] ? toks[mm.i - 1].n : "";
        if (/^(o|a|os|as)$/.test(ant1) && !coberto[mm.i - 1]) { ini = mm.i - 1; ant1 = toks[mm.i - 2] ? toks[mm.i - 2].n : ""; }
        if (/^(de|do|da|dos|das|com|para|pro|ao|aos|a|por|pelo|pela|pelos|pelas|em|no|na|nos|nas|entre|sobre|que|cada|quando|como|se|caso|enquanto|porque)$/.test(ant1)) return;
        var sub = false;
        for (var bs = ini - 1; bs >= 0 && bs >= ini - 4; bs--) { if (/^[.;!?,]$/.test(toks[bs].t) || toks[bs].t === String.fromCharCode(10)) break; if (/^(como|quando|se|caso|que|enquanto|porque|depois|antes)$/.test(toks[bs].n)) { sub = true; break; } }
        if (sub) return;
        novaU(ini, ateFim(mm.j));
      });
      for (var i7 = 2; i7 < toks.length - 1; i7++) {
        if (coberto[i7] || !/^(nos|me|lhe|lhes)$/.test(toks[i7].n) || toks[i7 - 1].n !== "e" || !coberto[i7 - 2] || info[i7 - 2].frase !== info[i7].frase || !verbo3(i7 + 1)) continue;
        novaU(i7, ateFim(i7 + 1));
      }
      // frase inteira pulada na voz passiva: "As informações são devolvidas pra gente pelas gerências."
      var porFrase = {};
      toks.forEach(function (k, x) { if (k.t === "\n" || k.s < limTit) return; var f = info[x].frase; (porFrase[f] = porFrase[f] || []).push(x); });
      Object.keys(porFrase).forEach(function (f) {
        var xs = porFrase[f]; if (xs.some(function (x) { return coberto[x]; }) || xs.length < 4) return;
        for (var q5 = 1; q5 < xs.length - 1; q5++) {
          if (/^(é|são|foi|foram|será|serão)$/i.test(toks[xs[q5]].t) && /(ado|ada|ados|adas|ido|ida|idos|idas)$/.test(toks[xs[q5 + 1]].n) && infinitivo(modelo, toks[xs[q5 + 1]].t)) {
            var fim5 = xs.length; while (fim5 > 1 && /^[.;!?,]$/.test(toks[xs[fim5 - 1]].t)) fim5--;
            var ids5 = xs.slice(0, fim5), np = { k: "TAR", i: ids5[0], j: ids5[ids5.length - 1] + 1, partes: [[ids5[0], ids5[ids5.length - 1] + 1]], idx: ids5, recuperado: true };
            np.frase = info[np.i].frase; np.linha = info[np.i].linha; np.fraseFim = info[np.j - 1].frase;
            np.texto = texto.slice(toks[np.i].s, toks[np.j - 1].e);
            novas.push(np);
            break;
          }
        }
      });
      if (novas.length) us = us.concat(novas).sort(function (a, b) { return a.i - b.i; });
      // continuação sem verbo de quem escreve, logo depois de um passo dele: "…acima e [abaixo desse teto]", "de ida e [volta considerando…]",
      // "…, [os afastamentos previstos]" completa o passo anterior
      for (var uc = 1; uc < us.length; uc++) {
        var cu = us[uc], ca = us[uc - 1];
        if ((cu.k !== "TAR" && cu.k !== "VOL") || ca.k !== "TAR" || cu.recuperado || info[ca.j - 1].frase !== info[cu.i].frase || cu.i - ca.j > 2) continue;
        if (!/^(,|e|ou)$/.test(toks[cu.i - 1].n)) continue;
        if (!(ca.recuperado || primeiraPessoa(modelo, toks, ca, true))) continue;
        var ck = toks[cu.i], cn = ck.n;
        if (toks[ca.i].n === "a" && toks[ca.i + 1] && toks[ca.i + 1].n === "gente" && (modelo.verbos[cn] || infinitivo(modelo, ck.t))) continue;
        if (/(ar|er|ir|or|ndo)$/.test(cn) && !/^(por|maior|menor|melhor|pior|qualquer|lugar|setor|valor)$/.test(cn) && !(/ndo$/.test(cn) && toks[cu.i - 1].t === ",")) continue;       // infinitivo ou gerúndio: é passo ("…, informando o número" é detalhe)
        if (!NAO_VERBO.test(cn) && (primeiraPessoa(modelo, toks, cu, true) || verboP1(modelo, toks, cu.i, true))) continue;
        if (/(o|ei|mos)$/.test(cn) && !NAO_VERBO.test(cn) && cn.length >= 4 && !/(ado|ido|ndo|mento|cao)$/.test(cn) && !/[áéíóúâêô]/i.test(ck.t) &&
            !/^(abaixo|acima|quando|como|isso|todo|outro|mesmo|tudo|pouco|muito|logo|cedo|inclusive|principalmente|menos|numero|periodo|horario|servico|processo|prazo|tipo|caso|modo|tempo|grupo|resto)$/.test(cn)) continue;   // provável verbo de 1ª pessoa
        if (cn === "a" && toks[cu.i + 1] && toks[cu.i + 1].n === "gente") continue;
        if (/^(me|se|nos|lhe)$/.test(cn) && toks[cu.i + 1] && (verboP1(modelo, toks, cu.i + 1, true) || modelo.verbos[toks[cu.i + 1].n])) continue;   // "me apresento"
        if (/(i|iu|ou)$/.test(cn) && cn.length >= 5 && infinitivo(modelo, ck.t)) continue;   // pretérito: "conferi", "desligou"
        if (P.men.some(function (mm) { return mm.i >= cu.i && mm.i <= cu.i + 1; })) continue;      // outra pessoa fazendo
        var temV = false;
        for (var xv = 2; xv < cu.idx.length; xv++) { var kv = toks[cu.idx[xv]], av = toks[cu.idx[xv] - 1].n; if ((modelo.verbos[kv.n] || IRREG[kv.n]) && !/^(o|a|os|as|um|uma|de|do|da|dos|das|no|na|que|em|com|por|para)$/.test(av) && !/(ado|ido|ada|ida|ados|idos|adas|idas|cao|coes|mento|mentos|s)$/.test(kv.n)) temV = true; }
        if (temV) continue;
        var meio = []; for (var xm = ca.j; xm < cu.i; xm++) meio.push(xm);
        refazU(ca, ca.idx.concat(meio, cu.idx)); us.splice(uc, 1); uc--;
      }
    }
    // ---------- texto de norma, nota técnica, manual (3ª pessoa: "deverá", "compete", futuro) ----------
    if (!opc.tags) {
      // endereço de internet não é passo nem pergunta
      var urls = [], reUrl = /https?:\/\/\S+/g, mu;
      while ((mu = reUrl.exec(texto))) urls.push([mu.index, mu.index + mu[0].length]);
      var emUrl = function (x) { return urls.some(function (r) { return toks[x].s >= r[0] && toks[x].s < r[1]; }); };
      var abertoPar = function (x) { var d = 0; for (var y = x - 1; y >= 0 && !/^[.;!?\n]$/.test(toks[y].t); y--) { if (toks[y].t === ")") d--; else if (toks[y].t === "(") d++; } return d > 0; };
      us = us.filter(function (u) {
        if (emUrl(u.i)) return false;
        // cabeçalho de seção ("6.4 Núcleo de Atendimento…", "5.2. PARA A REGULAÇÃO") e "Compete à X:" não são passo
        if (normativo && u.k === "TAR" && info[u.i].linha === info[u.j - 1].linha) {
          var a0 = texto.lastIndexOf("\n", toks[u.i].s - 1) + 1, b0 = texto.indexOf("\n", toks[u.i].s); if (b0 < 0) b0 = texto.length;
          var linhaT = texto.slice(a0, b0).trim(), semNum = linhaT.replace(/^[\d.\s)ºª°\-–—•●▪*]+/, ""), pal = semNum.split(/\s+/).filter(Boolean);
          var cobreLinha = toks[u.j] == null || toks[u.j].t === "\n" || (/^[.:;,]$/.test(toks[u.j].t) && (toks[u.j + 1] == null || toks[u.j + 1].t === "\n"));
          var w0 = pal[0] ? norm(pal[0]) : "";
          var iniDaLinha = texto.slice(a0, toks[u.i].s).replace(/[\d.\s)ºª°\-–—•●▪*]+/g, "") === "";
          if (b0 < texto.length && pal.length && pal.length <= 14 && (cobreLinha || iniDaLinha) && !/[.;]$/.test(linhaT)) {
            var maius = semNum === semNum.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(semNum);
            var comVerbo = pal.some(function (w, wi) { var nw = norm(w).replace(/[^a-z]/g, ""); return DEVER[nw] || (wi === 0 && (/(ar|er|ir|or)$/.test(nw) && (modelo.infs[nw] || infinitivo(modelo, w)) || nominal(modelo, nw))) || (wi > 0 && modelo.verbos[nw] && modelo.verbos[nw] !== nw && !/(cao|coes|mento|mentos|s|ado|ada|ido|ida)$/.test(nw) && !/^(de|do|da|o|a|os|as|em|no|na|para|por|com)$/.test(norm(pal[wi - 1]))); });
            if (/^(cabe|compete|incumbe|atribuicoes|atribuicao|responsabilidades?)$/.test(w0) || (maius && !/^(clicar|preencher|digitar|salvar|conferir|verificar)$/.test(w0)) || (!comVerbo && /^\d/.test(linhaT))) return false;
          }
        }
        if (u.k !== "RAM" && abertoPar(u.i)) return false;                       // pedaço que começa dentro de parênteses
        if ((u.k === "TAR" || u.k === "DEC") && (/^(podendo|sendo|devendo|considerando|visando|objetivando)$/.test(toks[u.i].n) || (toks[u.i].n === "nao" && toks[u.i + 1] && /^(sendo|podendo|havendo)$/.test(toks[u.i + 1].n) && u.k === "TAR"))) return false;   // oração de gerúndio que só comenta
        if (u.k === "DEC" && toks[u.i].n === "nao" && toks[u.i + 1] && toks[u.i + 1].n === "sendo") return false;
        return true;
      });
      if (normativo || us.length >= 2) {
        var cobN = {}, novasN = [];
        us.forEach(function (u) { u.idx.forEach(function (x) { cobN[x] = 1; }); });
        var limT = LT ? LT.fim : -1, fraseDe = {};
        toks.forEach(function (k, x) { if (k.t === "\n" || k.s < limT) return; var f = info[x].frase; (fraseDe[f] = fraseDe[f] || []).push(x); });
        var criaN = function (ids) {
          while (ids.length && !/^[A-Za-zÀ-ÿ]/.test(toks[ids[0]].t)) ids = ids.slice(1);
          while (ids.length && /^[.;!?,:]$/.test(toks[ids[ids.length - 1]].t)) ids = ids.slice(0, -1);
          if (ids.length < 2 || ids.some(function (x) { return cobN[x]; })) return;
          ids.forEach(function (x) { cobN[x] = 1; });
          novasN.push(refazU({ k: "TAR", recuperado: true, norma: true }, ids));
        };
        Object.keys(fraseDe).forEach(function (f) {
          var xs = fraseDe[f]; if (xs.length < 3 || xs.length > 90 || xs.some(function (x) { return cobN[x]; })) return;
          // tira a numeração do começo ("5.7.1.", "13º", "I -", "a)", "•")
          var ini = 0; while (ini < xs.length - 1 && !/^[A-Za-zÀ-ÿ]{2,}/.test(toks[xs[ini]].t)) ini++;
          if (/^(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|XIII|XIV|XV)$/.test(toks[xs[ini]].t) && toks[xs[ini + 1]] && /^[-–—]$/.test(toks[xs[ini + 1]].t)) ini += 2;
          var k0 = toks[xs[ini]]; if (!k0) return;
          var n0 = k0.n, n1 = toks[xs[ini + 1]] ? toks[xs[ini + 1]].n : "";
          var inicioFr = ini === 0 || !/^[a-zà-ÿ]/.test(toks[xs[ini - 1]].t);
          // (a) item ou frase que começa com verbo no infinitivo ou no imperativo: "Realizar…", "Clique no botão…"
          var infIni = /^[A-ZÀ-Ú]/.test(k0.t) || info[xs[ini]].L.marcador;
          var ehInf = /(ar|er|ir|or)$/.test(n0) && n0.length >= 4 && (modelo.infs[n0] || infinitivo(modelo, k0.t)) && !/^(para|por|maior|menor|melhor|qualquer|setor|valor|fator)$/.test(n0);
          var linhaMaius = (function () { var a9 = texto.lastIndexOf(String.fromCharCode(10), k0.s - 1) + 1, b9 = texto.indexOf(String.fromCharCode(10), k0.s); var l9 = texto.slice(a9, b9 < 0 ? texto.length : b9); return l9 === l9.toUpperCase() && l9.trim().split(/\s+/).length <= 10; })();
          if (linhaMaius && !/^(clicar|preencher|digitar|salvar|conferir|verificar|selecionar|informar)$/.test(n0)) return;
          var ehImp = !ehInf && !/^(para|sobre|entre|nota|forma|caso|cada|toda|esta|essa|segue|conforme|fica|data|hora|area|meta|lista|tabela|ficha|norma|regra|etapa|fase|base|parte)$/.test(n0) && /(e|a|ue|ja|ca)$/.test(n0) && n0.length >= 4 && infinitivo(modelo, k0.t) && !/^(de|do|da|dos|das|e|que)$/.test(n1) && /^(o|a|os|as|um|uma|no|na|em|se|com|para|todos|todas|cada|ao|aos|novamente|também|tambem|“|")$/.test(n1 || toks[xs[ini + 1]].t);
          var ehNom = !ehInf && !ehImp && info[xs[ini]].L.marcador && nominal(modelo, n0) && /^(de|do|da|dos|das|e|com)$/.test(n1);
          if (inicioFr && infIni && (ehInf || ehImp || ehNom)) { criaN(xs.slice(ini)); return; }
          // (b) frase com dever ou futuro: "A solicitação deverá ser documentada via SEI", "O NRAD realizará avaliação clínica"
          for (var q = ini; q < xs.length; q++) {
            var kq = toks[xs[q]], aq = toks[xs[q] - 1] ? toks[xs[q] - 1].n : "";
            if ((DEVER[kq.n] && !/^(nao|que|se|quando|caso|onde)$/.test(aq)) || (futuroInf(kq) && !/^(nao|que|se|quando|caso|onde)$/.test(aq))) { criaN(xs.slice(ini)); return; }
          }
        });
        // (c) frase só marcada em parte: o trecho que ficou de fora e tem "deverá", futuro ou passiva também é passo
        if (normativo) Object.keys(fraseDe).forEach(function (f) {
          var xs = fraseDe[f]; if (!xs.some(function (x) { return cobN[x]; })) return;
          var run = [];
          var fecha = function () {
            var r = run; run = [];
            while (r.length && (!/^[A-Za-zÀ-ÿ]{2,}/.test(toks[r[0]].t) || /^(e|que|ou|bem|como|assim|alem|tambem)$/.test(toks[r[0]].n))) r = r.slice(1);
            if (r.length < 4) return;
            var ok = false;
            for (var q = 0; q < r.length; q++) {
              var kq = toks[r[q]], aq = toks[r[q] - 1] ? toks[r[q] - 1].n : "";
              if (/^(nao|que|se|quando|caso|onde|qual|quais)$/.test(aq)) continue;
              if (DEVER[kq.n] || futuroInf(kq) || (/^(é|são|será|serão)$/i.test(kq.t) && toks[r[q] + 1] && /(ado|ada|ados|adas|ido|ida|idos|idas)$/.test(toks[r[q] + 1].n))) { ok = true; break; }
            }
            if (ok) criaN(r);
          };
          xs.forEach(function (x) { if (cobN[x]) fecha(); else run.push(x); });
          fecha();
        });
        if (novasN.length) us = us.concat(novasN).sort(function (a, b) { return a.i - b.i; });
      }
    }
    // texto de norma: dois passos num pedaço só ("deverão definir a data e agendar o matriciamento", "Prescrever medicamentos, solicitar exames e encaminhar…")
    if (!opc.tags && normativo) {
      var partes = [];
      us.forEach(function (u) {
        if (u.k !== "TAR" || u.idx.length < 5) { partes.push(u); return; }
        var cortes = [], par2 = 0, temVerboAntes = false;
        for (var z = 0; z < u.idx.length; z++) {
          var xz = u.idx[z], kz = toks[xz];
          if (kz.t === "(") par2++; else if (kz.t === ")") par2 = Math.max(0, par2 - 1);
          var ehInfZ = /(ar|er|ir|or)$/.test(kz.n) && kz.n.length >= 4 && (modelo.infs[kz.n] || (/^[a-zà-ÿ-]+$/.test(kz.t) && infinitivo(modelo, kz.t) === kz.n)) && !/^(para|por|maior|menor|melhor|pior|qualquer|setor|valor|fator|lugar|familiar|hospitalar|domiciliar|escolar|regular|particular|superior|inferior|anterior|posterior|exterior|interior|auxiliar|complementar|preliminar|titular|similar|militar|singular|popular|circular|elementar|alimentar|tubular|muscular|pulmonar)$/.test(kz.n);
          var ehVerbZ = DEVER[kz.n] || !!futuroInf(kz) || ehInfZ;
          if (z >= 2 && par2 === 0 && temVerboAntes && ehVerbZ) {
            var a1 = toks[xz - 1].n, a2 = toks[xz - 2] ? toks[xz - 2].n : "";
            var lig = (a1 === "e" || toks[xz - 1].t === "," || toks[xz - 1].t === ";") && u.idx.indexOf(xz - 1) >= 0;
            // "para definir e agendar", "a fim de avaliar e conduzir": finalidade, não divide
            var finalidade = false;
            for (var bz = z - 1; bz >= 0 && bz >= z - 8; bz--) { var nb = toks[u.idx[bz]].n; if (/^(para|a|de|ao|sem|por)$/.test(nb) && toks[u.idx[bz + 1]] && /(ar|er|ir)$/.test(toks[u.idx[bz + 1]].n)) { finalidade = true; break; } if (/^[,;]$/.test(toks[u.idx[bz]].t)) break; }
            if (lig && !finalidade && u.idx.length - z >= 2) cortes.push(z);
          }
          if (ehVerbZ || (modelo.verbos[kz.n] && modelo.verbos[kz.n] !== kz.n)) temVerboAntes = true;
        }
        if (!cortes.length) { partes.push(u); return; }
        var iniC = 0;
        cortes.concat([u.idx.length]).forEach(function (c, ci) {
          var ids = u.idx.slice(iniC, c);
          // tira o "e" / "," do fim do pedaço anterior
          while (ids.length > 1 && /^(e|,|;)$/.test(toks[ids[ids.length - 1]].n)) ids = ids.slice(0, -1);
          if (ids.length) partes.push(refazU(ci === 0 ? u : { k: "TAR", recuperado: u.recuperado, norma: true, ref: u.ref }, ids));
          iniC = c;
        });
      });
      us = partes;
    }
    // condição e ação na mesma oração: "se o leite derramou ela vai até o fogão limpar" -> decisão + tarefa
    for (var ud = 0; ud < us.length; ud++) {
      var du = us[ud]; if (du.k !== "DEC") continue;
      for (var px = 2; px < du.idx.length - 1; px++) {
        var tx = toks[du.idx[px]], tn = toks[du.idx[px + 1]];
        if (/^(ela|ele|elas|eles|eu|entao)$/.test(tx.n) && (modelo.verbos[tn.n] || infinitivo(modelo, tn.t)) && du.idx[px] === du.idx[px - 1] + 1) {
          var cauda = du.idx.slice(px), cabeca = du.idx.slice(0, px);
          function refaz(u2, ids2) {
            u2.idx = ids2; u2.i = ids2[0]; u2.j = ids2[ids2.length - 1] + 1; u2.partes = [];
            ids2.forEach(function (x2) { var lp = u2.partes[u2.partes.length - 1]; if (lp && lp[1] === x2) lp[1] = x2 + 1; else u2.partes.push([x2, x2 + 1]); });
            u2.frase = info[u2.i].frase; u2.linha = info[u2.i].linha; u2.fraseFim = info[u2.j - 1].frase;
            u2.texto = u2.partes.map(function (pp) { return texto.slice(toks[pp[0]].s, toks[pp[1] - 1].e); }).join(" ");
            return u2;
          }
          refaz(du, cabeca);
          us.splice(ud + 1, 0, refaz({ k: "TAR" }, cauda));
          break;
        }
      }
    }
    if (opc.refs) us.forEach(function (u) { u.ref = opc.refs[u.i]; });
    var GL = globais(texto, toks, P.men, us);
    var explicito = false, itens = [], setores = [], aberto = null, par = null, ant = null, destAnt = null, uAnt = null, porU = [];
    /* decisão dentro de decisão (29/11/2026): pilha das decisões abertas por fora da atual */
    var pilha = [], ANINHAR = !opc.tags && !(typeof globalThis !== "undefined" && globalThis.__desligarFala && globalThis.__desligarFala[17]);
    var VAZIA = /^(estiver|estiverem|tiver|tiverem|puder|puderem|conseguir|ainda|tambem|quando|sobre|depois|outra|outro|outros|mesmo|mesma|aquela|aquele|aquilo|porque|estava|estao|tenho|temos|nesse|nessa|desse|dessa|deles|delas|antes|todos|todas|agora|informacao|informacoes|processo|processos|documento|documentos|sistema|unidade|unidades|equipe|equipes|gerencia|gerencias|servico|pessoa|pessoas|dados|area|areas|setor|setores|pedido|pedidos|paciente|pacientes|usuario|usuarios|usuaria|usuarias)$/;
    function palavrasDe(t) { return norm(t || "").split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 4 && !VAZIA.test(w); }); }
    function retoma(a2, b2) {      // as duas falas têm palavra de conteúdo em comum (pelos 4 primeiros caracteres)?
      var pb = palavrasDe(b2).map(function (w) { return w.slice(0, 4); });
      return palavrasDe(a2).some(function (w) { return pb.indexOf(w.slice(0, 4)) >= 0; });
    }
    function ramoEncerrado(rm) { return rm && rm.passos.length && /fim|volta/.test(rm.passos[rm.passos.length - 1].k); }
    // "Em seguida, o Colegiado decide se…", "Depois, verifica-se se…": a frase volta ao fluxo principal, não abre pergunta no ramo
    function abreSequencia(u2) {
      var ws = [];
      for (var k2 = u2.i - 1; k2 >= 0 && info[k2].frase === info[u2.i].frase && ws.length < 6; k2--) ws.unshift(toks[k2].n);
      return /(^| )(em seguida|depois|apos|na sequencia|por fim|por ultimo|entao|logo apos|posteriormente)( |$)/.test(ws.join(" "));
    }
    function textoDec(it2) { return (it2.nome || "") + " " + (it2._u ? it2._u.texto : ""); }
    function registrar(s) { if (s && s !== NARR && setores.indexOf(s) < 0) setores.push(s); return s; }
    // "As equipes" e depois "a equipe" são a mesma raia
    function chaveRaia(s) { return norm(s).split(/\s+/).map(function (w) { return w.length > 3 ? w.replace(/s$/, "") : w; }).join(" "); }
    function canonRaia(s) {
      if (!s || s === NARR) return s;
      var c = chaveRaia(s);
      for (var z = 0; z < setores.length; z++) if (chaveRaia(setores[z]) === c) return setores[z];
      return s;
    }
    var NARR = "\u0001quem escreve", narrPl = false, narrUsado = false;
    // (só medição) globalThis.__desligarMont[2]: descarta as unidades "recuperadas" pelas regras (as que o etiquetador não marcou)
    if ((raiz.__desligarMont || {})[2]) us = us.filter(function (u) { return !u.recuperado; });
    us.forEach(function (u) { u.iniLinha = !!(info[u.i].ini || info[u.i].L.marcador); });
    /* 01/12/2026: "confiro se tem todos os itens… se tiver tudo, …" — o passo "checar se X" seguido da resposta É a pergunta.
       Antes saía a tarefa "Conferir se tem…" e, logo depois, uma decisão solta tirada da resposta ("Tem tudo?").
       [3] a unidade seguinte é resposta (RAM); [4] a seguinte é "se/caso/quando…" lida como decisão e retoma a pergunta:
       ela passa a ser a resposta. Desliga com globalThis.__desligarMont[3] / [4]. */
    var ehFalaLonga = !!opc._ent || !!opc.falaLonga || falaLonga(texto);      // texto.js já chega aqui com o modelo de entrevista, sem opc._ent
    var CHECAR = /^(ver|olhar|conferir|perguntar|checar|verificar|confirmar|avaliar|saber|dizer|decidir|espiar|testar|analisar|observar|examinar|consultar|questionar|descobrir|vejo|ve|vi|viu|vemos|olho|confiro|pergunto|sei)$/;
    us.forEach(function (u, ui) {
      var DM = raiz.__desligarMont || {}, prox = us[ui + 1];
      // só na fala longa (opc._ent): na prosa escrita o gabarito quer a tarefa "Verificar…" e a decisão separadas
      if (u.k !== "TAR" || !prox || opc.tags || (!ehFalaLonga && !DM[5])) return;
      var ps = -1;
      for (var a = 1; a < u.idx.length - 1 && ps < 0; a++) {
        var x = u.idx[a];
        if (toks[x].n !== "se" || (toks[x - 1] && toks[x - 1].t === "-")) continue;
        for (var b = a - 1; b >= 0 && b >= a - 6; b--) {
          var w = toks[u.idx[b]].n, inf = CHECAR.test(w) ? w : (infinitivo(modelo, w) || "");
          if (CHECAR.test(norm(inf))) { ps = x; break; }
        }
      }
      if (ps < 0) return;
      var depois = u.idx.filter(function (x) { return x > ps; }).map(function (x) { return toks[x].t; }).join(" ");
      if (!DM[3] && prox.k === "RAM") { u.k = "DEC"; u._aposSe = ps; return; }
      if (!DM[4] && prox.k === "DEC" && /^(se|caso|quando)$/.test(toks[prox.i].n) && prox.frase <= u.fraseFim + 2 && (retoma(prox.texto, depois) || (prox.idx.length <= 5 && prox.frase <= u.fraseFim + 1))) { u.k = "DEC"; u._aposSe = ps; prox.k = "RAM"; }
    });
    /* 01/12/2026, fala longa: a pergunta ficou para trás ("…vejo se a pressão tá alta, se tiver passando… chamo a enfermeira,
       ela avalia, o atendimento passa a ser dela. Se tiver normal, eu continuo…"): o "se…" curto é a OUTRA resposta da última
       pergunta, e os passos ditos no meio eram da 1ª resposta. Desliga com globalThis.__desligarMont[7]. */
    var fechada = null;
    function reabrir(u) {
      if (!ehFalaLonga || (raiz.__desligarMont || {})[7] || !ANINHAR || aberto || !fechada) return false;
      var d = fechada.ab.it, meio = itens.slice(fechada.n);
      if (itens[fechada.n - 1] !== d || d.ramos.length !== 1 || !/^(sim|n[aã]o)$/i.test(d.ramos[0].rotulo) || !meio.length || meio.length > 4) return false;
      if (meio.some(function (m) { return m.k !== "tarefa"; }) || !/^(se|caso|senao)$/.test(toks[u.i].n) || abreSequencia(u)) return false;
      if (!(retoma(u.texto, textoDec(d)) || u.idx.length <= 5)) return false;
      d.ramos[0].passos = d.ramos[0].passos.concat(meio); itens.length = fechada.n;
      var ro = { rotulo: /^sim$/i.test(d.ramos[0].rotulo) ? "Não" : "Sim", passos: [] };
      d.ramos.push(ro); aberto = fechada.ab; aberto.ramo = ro; aberto.mFrase = u.fraseFim; aberto.mLinha = u.linha; fechada = null;
      return true;
    }
    us.forEach(function (u, ui) {
      // "volta" sem decisão aberta não é volta: é passo
      if (u.k === "VOL" && !aberto) u.k = "TAR";
      if ((u.k === "TAR" || u.k === "DEC") && !normativo) u.p1 = primeiraPessoa(modelo, toks, u, nP1 >= 2) || (u.recuperado && verboP1(modelo, toks, u.i, true) ? (/mos$/.test(toks[u.i].n) ? "pl" : "sg") : null);
      // quem faz
      var vistos = setores.concat(P.men.filter(function (m) { return m.j <= u.i; }).map(function (m) { return m.c; })).filter(function (x, i2, a) { return a.indexOf(x) === i2; });
      var cands = candidatosAtor(toks, u, P.men, ant, info, vistos), tirar = {};
      var glob = null;
      for (var gi = 0; gi < GL.length; gi++) if (GL[gi].i < u.i && GL[gi].tipo !== "ctx") glob = GL[gi];
      var lista = listaAtor(cands, ant, destAnt, glob);
      // quem escreve é quem faz ("recebo", "a gente manda"), salvo se disser o setor na frase ("nós da GAPAPS") ou no cabeçalho
      var narrador = u.p1 && !glob && !cands.some(function (cx) { return cx.m && cx.m.i >= u.i && cx.f.indexOf("destino") < 0 && (cx.m.i <= u.i + 1 || (/^n[óÓ]s$/.test(toks[u.i].t) && cx.m.i <= u.i + 3)); });
      var escolhido;
      if (narrador) { escolhido = { c: NARR, f: ["narrador"] }; narrUsado = true; if (u.p1 === "pl") narrPl = true; }
      else escolhido = (u.k === "TAR" || u.k === "DEC") ? (opc.ator ? opc.ator(u, lista, ant) : escolherAtor(modelo, lista)) : null;
      if (!narrador && !opc.ator && (u.k === "TAR" || u.k === "DEC")) {
        var sn = cands.filter(function (cx) { return cx.m && cx.m.sujeitoNovo && cx.m.i >= u.i && cx.m.i <= u.i + 1; })[0];
        if (sn) { escolhido = sn; if (sn.f.indexOf("sujeito") < 0) sn.f.push("sujeito"); }
      }
      // voz passiva com agente dito: "são devolvidas pelas gerências" -> quem faz são as gerências
      if (!narrador && !opc.ator && u.k === "TAR") {
        var ag = cands.filter(function (cx) { return cx.m && cx.m.i >= u.i && cx.f.indexOf("agente") >= 0; })[0];
        if (ag) { escolhido = ag; if (ag.f.indexOf("sujeito") < 0) ag.f.push("sujeito"); }
      }
      if (escolhido && escolhido.c) escolhido.c = canonRaia(escolhido.c);
      if (escolhido && escolhido.m) {
        var m = escolhido.m;
        if (m.i >= u.i) {
          for (var x = m.i; x < m.j; x++) tirar[x] = 1;
          var p = m.i - 1;
          if (p >= u.i && /^(a|o|os|as|pela|pelo|pelas|pelos)$/.test(toks[p].n)) tirar[p] = 1;
          if (toks[m.j] && toks[m.j].t === ":") tirar[m.j] = 1;
        }
      }
      var setor = escolhido ? escolhido.c : null;
      if (escolhido && escolhido.f && escolhido.f.some(function (t) { return /^(sujeito|agente|compete|doispontos|retomada|iniLinha|global=rotulo|global=vocativo|global=cabecalho)$/.test(t); })) explicito = true;
      var dest = destinoDe(cands);
      porU.push({ u: u, cands: cands, ant: ant, destAnt: destAnt, setor: setor, f: escolhido && escolhido.f });
      if (u.k === "TAR" || u.k === "DEC") { if (setor) ant = setor; destAnt = dest; }

      if (u.k === "DEC") {
        var it = { k: "decisao", nome: nomeDecisao(toks, u, tirar), setor: registrar(setor), ramos: [], _ref: u.ref, _u: u, _tirar: tirar };
        // condição dita DEPOIS da ação, fechando a frase: "Desliga o leite, somente se tiver fervido."
        // a ação anterior vai para o "Sim" e o fluxo segue pelo "Não"
        var prox = us[ui + 1], ult = itens[itens.length - 1];
        if (uAnt && uAnt.k === "TAR" && ult && ult.k === "tarefa" && ult.u === uAnt && uAnt.fraseFim === u.frase &&
            /^(somente |so |apenas |mas |desde )?(se|caso|que)\b/.test(norm(u.texto)) &&
            (!prox || (prox.k !== "RAM" && prox.frase !== u.fraseFim))) {
          itens.pop();
          it.ramos = [{ rotulo: "Sim", passos: [ult] }, { rotulo: "Não", passos: [] }];
          itens.push(it);
          aberto = null; par = null; uAnt = u;
          return;
        }
        var negD = /(^|[^a-z])(nao|senao|nem)([^a-z]|$)/.test(norm(u.texto));
        // "Se a família não puder, …" depois de "Se a família aceitar…": é o "Não" da pergunta aberta, não pergunta nova
        if (ANINHAR && aberto && negD && /^(se|caso|quando)$/.test(toks[u.i].n) && retoma(u.texto, textoDec(aberto.it)) &&
            !aberto.it.ramos.some(function (rr) { return /^n/i.test(rr.rotulo); })) {
          if (!aberto.it.ramos.length) aberto.it.ramos.push({ rotulo: "Sim", passos: [] });
          var rn = { rotulo: "Não", passos: [] }; aberto.it.ramos.push(rn); aberto.ramo = rn; aberto.mFrase = u.fraseFim; aberto.mLinha = u.linha;
          par = null; uAnt = u;
          return;
        }
        /* 01/12/2026, fala longa: "…vê se a data tá livre, se tá livre [segue], se a data tá ocupada eu proponho outra" —
           o "se…" curto depois da 1ª resposta é a OUTRA resposta da mesma pergunta, mesmo sem "não".
           Desliga com globalThis.__desligarMont[6]. */
        if (ehFalaLonga && !(raiz.__desligarMont || {})[6] && ANINHAR && aberto && aberto.ramo && aberto.it.ramos.length === 1 &&
            /^(sim|n[aã]o)$/i.test(aberto.ramo.rotulo) && /^(se|caso)$/.test(toks[u.i].n) && !abreSequencia(u) &&
            (retoma(u.texto, textoDec(aberto.it)) || (aberto.ramo.passos.length && u.idx.length <= 5))) {
          var ro = { rotulo: /^sim$/i.test(aberto.ramo.rotulo) ? "Não" : "Sim", passos: [] };
          aberto.it.ramos.push(ro); aberto.ramo = ro; aberto.mFrase = u.fraseFim; aberto.mLinha = u.linha;
          par = null; uAnt = u;
          return;
        }
        if (reabrir(u)) { par = null; uAnt = u; return; }
        var txtRamoD = aberto && aberto.ramo ? aberto.ramo.passos.map(function (pp) { return pp.u ? pp.u.texto : (pp._u ? pp._u.texto : pp.nome || ""); }).join(" ") : "";
        if (ANINHAR && aberto && aberto.ramo && !ramoEncerrado(aberto.ramo) && !abreSequencia(u) &&
            ((!aberto.ramo.passos.length && u.frase <= (aberto.mFrase || 0) + 1) || (aberto.ramo.passos.length && retoma(u.texto, txtRamoD) && !retoma(u.texto, textoDec(aberto.it))))) {
          aberto.ramo.passos.push(it); pilha.push(aberto);
          aberto = { it: it, ramo: null, dFrase: u.fraseFim, dLinha: u.linha };
          par = null; uAnt = u;
          return;
        }
        pilha = [];
        itens.push(it);
        aberto = { it: it, ramo: null, dFrase: u.fraseFim, dLinha: u.linha };
        par = null; uAnt = u;
        return;
      }
      if (u.k === "RAM") {
        if (ANINHAR && aberto) {
          var negR = /(^|[^a-z])(nao|senao|contrario|nem)([^a-z]|$)/.test(norm(u.texto));
          var txtRamo = aberto.ramo ? aberto.ramo.passos.map(function (pp) { return pp.u ? pp.u.texto : (pp._u ? pp._u.texto : pp.nome || ""); }).join(" ") : "";
          var daAtual = retoma(u.texto, textoDec(aberto.it));
          if (aberto.ramo && aberto.ramo.passos.length && !ramoEncerrado(aberto.ramo) && !negR && !daAtual && !abreSequencia(u) && retoma(u.texto, txtRamo)) {
            // "…solta os módulos, mede cada módulo… Se os módulos passarem, …": pergunta nova sobre o que acabou de acontecer no ramo
            var itq = { k: "decisao", nome: cap(nomeDecisao(toks, u, {}).replace(/^(se|caso|quando)\s+/i, "")), setor: registrar(ant), ramos: [], _ref: u.ref, _u: u, _tirar: {} };
            aberto.ramo.passos.push(itq); pilha.push(aberto);
            aberto = { it: itq, ramo: null, dFrase: u.fraseFim, dLinha: u.linha };
          } else if (pilha.length && !daAtual) {
            // a resposta fala de uma decisão de fora ("Quando nem atende" → "A pessoa atendeu?"), ou a de dentro já tem os dois lados
            var pz = -1;
            for (var zz = pilha.length - 1; zz >= 0; zz--) if (retoma(u.texto, textoDec(pilha[zz].it))) { pz = zz; break; }
            if (pz < 0 && aberto.it.ramos.length >= 2) pz = pilha.length - 1;
            if (pz >= 0) { aberto = pilha[pz]; pilha = pilha.slice(0, pz); }
          }
          if (negR && aberto.it.ramos.length === 1 && /^sim$/i.test(aberto.it.ramos[0].rotulo)) u._negRamo = true;      // é o "Não" da mesma pergunta
        }
        if (reabrir(u)) { uAnt = u; return; }
        // resposta sem pergunta antes ("Na ausência de resposta, reitera"): a própria resposta vira a decisão
        if (!aberto && u.texto.split(/\s+/).length >= 2) {
          var rot0 = rotuloRamo(u), nd = nomeDecisao(toks, u, {}).replace(/^(Na |No )?(aus[eê]ncia de|falta de|inexist[eê]ncia de|n[aã]o)\s+/i, "");
          var itd = { k: "decisao", nome: cap(nd), setor: registrar(ant), ramos: [], _ref: u.ref, _implicita: rot0 };
          itens.push(itd);
          aberto = { it: itd, ramo: null, dFrase: u.fraseFim, dLinha: u.linha };
        }
        // condição sobre o resultado do passo anterior ("…verifico se constava na planilha. Se constava, localizo…") é outra decisão
        if (!opc.tags && !u._negRamo && aberto && aberto.it.ramos.length === 1 && aberto.it.ramos[0].passos.length && rotuloRamo(u) === aberto.it.ramos[0].rotulo &&
            uAnt && uAnt.k === "TAR" && /^(se|caso|quando)$/.test(toks[u.i].n) &&
            u.idx.some(function (x) { var w = toks[x].n; return w.length >= 5 && uAnt.idx.some(function (y) { return toks[y].n.slice(0, 5) === w.slice(0, 5); }); })) {
          var itn = { k: "decisao", nome: cap(nomeDecisao(toks, u, {}).replace(/^(se|caso|quando)\s+/i, "")), setor: registrar(ant), ramos: [], _ref: u.ref, _u: u, _tirar: {} };
          itens.push(itn);
          aberto = { it: itn, ramo: null, dFrase: u.fraseFim, dLinha: u.linha };
          uAnt = u;
          return;
        }
        if (aberto) { var r = { rotulo: u._negRamo ? "Não" : rotuloRamo(u), passos: [] };
          if (aberto.it.ramos.length === 1 && aberto.it.ramos[0].rotulo === r.rotulo) r.rotulo = r.rotulo === "Sim" ? "Não" : "Sim"; aberto.it.ramos.push(r); aberto.ramo = r; aberto.mFrase = u.fraseFim; aberto.mLinha = u.linha; }
        uAnt = u;
        return;
      }
      if (u.k === "PAR") { par = { k: "paralelo", ramos: [], frase: u.frase, linha: u.linha }; itens.push(par); aberto = null; uAnt = u; return; }

      var passo;
      if (u.k === "FIM") passo = { k: "fim", nome: "" };
      else if (u.k === "VOL") passo = { k: "volta", u: u };
      else passo = { k: "tarefa", nome: nomeTarefa(modelo, toks, u, tirar), setor: registrar(setor), tipo: null, u: u, tirar: tirar };
      if (passo.k === "tarefa") {
        var ft = tracosTipo(modelo, toks, u, tirar);
        if (opc.aoTipo) opc.aoTipo(ft, u);
        var st = pontuar(modelo.T, ft, TIPOS.length), bt = 0;
        for (var c = 1; c < TIPOS.length; c++) if (st[c] > st[bt]) bt = c;
        passo.tipo = TIPOS[bt];
        if (opc.palavras) { var tp = opc.palavras(passo.nome); if (tp) passo.tipo = tp; }
      }
      var dentro = false;
      if (aberto) {
        var fim = aberto.ramo && aberto.ramo.passos.length && /fim|volta/.test(aberto.ramo.passos[aberto.ramo.passos.length - 1].k);
        if (!fim) {
          var fr = tracosRamo(toks, info, u, uAnt, aberto);
          dentro = opc.dentro ? opc.dentro(u, fr, aberto) : pontuar(modelo.R, fr, 1)[0] > 0;
        }
      }
      if (dentro) {
        if (!aberto.ramo) { var r0 = { rotulo: "Sim", passos: [] }; aberto.it.ramos.push(r0); aberto.ramo = r0; aberto.mFrase = u.frase; aberto.mLinha = u.linha; }
        aberto.ramo.passos.push(passo);
      } else if (par && (u.frase === par.frase || u.linha === par.linha || info[u.i].L.marcador || info[u.i].L.recuo) && passo.k !== "volta") {
        par.ramos.push({ rotulo: "", passos: [passo] });
      } else {
        if (aberto && !pilha.length && itens[itens.length - 1] === aberto.it) fechada = { ab: aberto, n: itens.length };
        aberto = null; par = null; pilha = [];
        if (passo.k === "volta") passo = { k: "tarefa", nome: nomeTarefa(modelo, toks, u, {}), setor: registrar(ant), tipo: "tarefa", u: u, tirar: {} };
        itens.push(passo);
      }
      uAnt = u;
    });
    // texto em 1ª pessoa: "decisão" sem nenhuma resposta não é decisão. Se era "verifico se…", vira passo; senão era comentário ("Alguns espaços já incluem…")
    if (!opc.tags && nP1 >= 2) {
      itens = itens.map(function (it, ix) {
        if (it.k !== "decisao" || !it._u || ix === itens.length - 1 || it.ramos.some(function (r) { return r.passos.length; })) return it;
        if (!(primeiraPessoa(modelo, toks, it._u, true) || verboP1(modelo, toks, it._u.i, true))) return null;
        it._u.p1 = it._u.p1 || "sg";
        return { k: "tarefa", nome: nomeTarefa(modelo, toks, it._u, it._tirar || {}), setor: it.setor, tipo: "tarefa", u: it._u, tirar: it._tirar || {} };
      }).filter(Boolean);
    }
    // "fim" solto no meio do fluxo principal cortaria todo o resto do desenho: só vale dentro de resposta ou no fim do texto
    itens = itens.filter(function (it, ix) { return it.k !== "fim" || ix === itens.length - 1; });
    // raia de quem escreve: só existe se mais alguém faz passos; chama-se "Nós" ("a gente", "definimos") ou "Eu"
    function cadaItem(l, fn) { l.forEach(function (it) { fn(it); (it.ramos || []).forEach(function (r) { cadaItem(r.passos || [], fn); }); }); }
    if (narrUsado) {
      var outros = porU.some(function (pu) { return pu.setor && pu.setor !== NARR && pu.f && pu.f.some(function (t) { return /^(sujeito|agente|compete|doispontos|retomada|global=rotulo|global=vocativo|global=cabecalho)$/.test(t); }); });
      // opc.narrador: nome que texto.js já deu a quem narra ("Eu" das falas com "eu", "Mãe" quando a entrevista a chama
      // assim); sem ele, "eu faço" e "colocamos" viravam duas raias ("Eu" e "Nós") para a mesma pessoa
      var nomeNarr = outros ? (opc.narrador || (narrPl ? "Nós" : "Eu")) : null;
      setores = [];
      cadaItem(itens, function (it) {
        if (!("setor" in it)) return;
        if (it.setor === NARR) it.setor = nomeNarr; else if (!outros) it.setor = null;
        else if (!it.setor && it.u && (it.u.recuperado || primeiraPessoa(modelo, toks, it.u, true) || verboP1(modelo, toks, it.u.i, true))) it.setor = nomeNarr;
        if (it.setor && setores.indexOf(it.setor) < 0) setores.push(it.setor);
      });
      porU.forEach(function (pu) { if (pu.setor === NARR) pu.setor = nomeNarr; });
    }
    // decisão sem nenhuma resposta no fim do texto ("ENtra no setor e se senta à mesa") é a última tarefa
    var uq = itens[itens.length - 1];
    if (uq && uq.k === "decisao" && uq._u && !uq.ramos.some(function (r) { return r.passos.length; })) {
      var ft2 = tracosTipo(modelo, toks, uq._u, uq._tirar), st2 = pontuar(modelo.T, ft2, TIPOS.length), bt2 = 0;
      for (var c2 = 1; c2 < TIPOS.length; c2++) if (st2[c2] > st2[bt2]) bt2 = c2;
      itens[itens.length - 1] = { k: "tarefa", nome: nomeTarefa(modelo, toks, uq._u, uq._tirar), setor: uq.setor, tipo: TIPOS[bt2], u: uq._u, tirar: uq._tirar };
    }
    // raia única que nunca apareceu como quem faz ("entro no SISCAN", "na área de serviço"): é lugar ou sistema, não raia
    if (setores.length === 1 && !porU.some(function (pu) { return pu.setor === setores[0] && pu.f && pu.f.some(function (t) { return /^(sujeito|agente|compete|doispontos|retomada|global=rotulo|global=vocativo|global=cabecalho)$/.test(t); }); })) {
      (function limpa(l) { l.forEach(function (it) { if (it.setor) it.setor = null; (it.ramos || []).forEach(function (r) { limpa(r.passos || []); }); }); })(itens);
      setores = [];
    }
    // paralelo com um caminho só não é paralelo
    itens = itens.filter(function (it) { return !(it.k === "paralelo" && !it.ramos.length); });
    for (var q = 0; q < itens.length; q++) if (itens[q].k === "paralelo" && itens[q].ramos.length === 1) itens.splice.apply(itens, [q, 1].concat(itens[q].ramos[0].passos));
    // volta: para qual passo?
    var anteriores = [];
    function alvoDe(pv) {
      var txt = pv.u.texto, melhor = null, bv = 0;
      anteriores.forEach(function (a) { var s = parecido(txt, a.nome); if (s > bv) { bv = s; melhor = a; } });
      return bv >= 0.25 ? melhor : null;
    }
    (function voltas(lista) {      // em qualquer profundidade (decisão dentro de decisão)
      lista.forEach(function (it, idx) {
        if (it.k === "decisao") {
          anteriores.push(it);
          it.ramos.forEach(function (r) {
            r.passos = r.passos.map(function (p) {
              if (p.k !== "volta") return p;
              var a = alvoDe(p) || (function () { for (var z = anteriores.length - 1; z >= 0; z--) if (anteriores[z].k === "tarefa") return anteriores[z]; return null; })();
              if (!a) return { k: "tarefa", nome: cap(p.u.texto), setor: it.setor, tipo: "tarefa" };
              return { k: "volta", alvo: a.nome, exato: true, bruto: p.u.texto };
            });
            r.passos.forEach(function (p) { if (p.k === "tarefa") anteriores.push(p); });
            voltas(r.passos.filter(function (p) { return p.k === "decisao"; }));
          });
          return;
        }
        if (it.k === "tarefa") anteriores.push(it);
      });
    })(itens);
    // nomes repetidos atrapalham a volta: o primeiro fica com o nome
    var titulo = "";
    var l0 = texto.split("\n")[0].trim();
    if (/^(fluxo|processo|t[ií]tulo|procedimento|pop|rotina)\b/i.test(l0) && l0.length < 120) titulo = l0.replace(/^t[ií]tulo\s*:\s*/i, "").replace(/[:.]$/, "");
    // apresentação: "Quero descrever a rotina de X do momento em que…" -> "Rotina de X"
    var ap = /^(?:eu\s+)?(?:quero|vou|gostaria de|preciso)\s+(?:descrever|mostrar|explicar|desenhar|contar)\s+(?:a |o |como (?:é|e) (?:a |o )?)?(.+?)(?:\s+(?:do|desde o) momento\b.*|[:.])?$/i.exec(l0);
    if (!titulo && ap && l0.length < 160) titulo = cap(ap[1]);
    if (LT && (!titulo || /^[#*\d]/.test(titulo))) titulo = LT.titulo;
    return { titulo: titulo, inicio: "", itens: itens, setores: setores, _debug: opc.debug ? { tags: tags, us: us, porU: porU, P: P } : undefined };
  }

  var STOP = { a: 1, o: 1, as: 1, os: 1, de: 1, da: 1, "do": 1, das: 1, dos: 1, e: 1, em: 1, no: 1, na: 1, para: 1, com: 1, um: 1, uma: 1, que: 1, se: 1, por: 1, ao: 1, "à": 1 };
  function parecido(a, b) {
    function ts(s) { return norm(s).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(function (t) { return t && !STOP[t]; }).map(function (t) { return t.slice(0, 5); }); }
    var A = ts(a), B = ts(b); if (!A.length || !B.length) return 0;
    var c = 0, usado = {}; B.forEach(function (t, i) { var k = A.indexOf(t); while (k >= 0 && usado[k]) k = A.indexOf(t, k + 1); if (k >= 0) { usado[k] = 1; c++; } });
    return 2 * c / (A.length + B.length);
  }

  /* ---------- o texto é livre ou já está no formato da ferramenta? ---------- */
  function ehLivre(texto) {
    var linhas = String(texto || "").split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!linhas.length) return false;
    var estrut = 0, palavras = 0;
    linhas.forEach(function (l) {
      var s = l.trim().replace(/^([-•*]|\d{1,3}[.)])\s+/, "");
      palavras += s.split(/\s+/).length;
      if (/^(se sim|se n[aã]o|sim|n[aã]o|caso contr[aá]rio|sen[aã]o)\s*[:,]/i.test(s) || /^(fim|segue|em paralelo:?)\b/i.test(s) || /^volta(r)? para /i.test(s)) { estrut++; return; }
      var m = /^([^:]{1,40}):\s+(.+)$/.exec(s);
      if (m && m[1].split(/\s+/).length <= 6 && m[2].split(/\s+/).length <= 14) { estrut++; return; }
      if (/\?$/.test(s) && s.split(/\s+/).length <= 12) { estrut++; return; }
    });
    var media = palavras / linhas.length;
    // comandos da sintaxe da ferramenta em linha própria: é o formato dela
    var comandos = linhas.filter(function (l) { return /^\s*(se sim|se n[aã]o|sim|n[aã]o|caso contr[aá]rio|sen[aã]o)\s*:/i.test(l) || /^\s*(-\s*)?volta(r)? para\s/i.test(l) || /^\s*em paralelo\s*:?\s*$/i.test(l); }).length;
    if (comandos && media <= 14) return false;
    if (linhas.some(function (l) { return /\?\s*(se\s+)?(sim|n[aã]o)\s*:/i.test(l); })) return false;
    // só linhas curtas, sem frase corrida: lista de passos
    var curtas = linhas.every(function (l) { var s = l.trim().replace(/\b(dr|dra|sr|sra|prof|profa|n|nº)\.\s/gi, "$1 "); return s.split(/\s+/).length <= 9 && !/[.;,]\s+\S/.test(s.replace(/[.;,]\s*$/, "")); });
    if (curtas && linhas.length >= 2) return false;
    // "Se faltar documento, devolve; senão, encaminha." em uma ou duas linhas: as regras já leem bem
    if (linhas.length <= 2 && linhas.every(function (l) { return l.split(/\s+/).length <= 20; }) && /^\s*se\s.+\b(sen[aã]o|caso contr[aá]rio)\b/i.test(linhas[0])) return false;
    return !(estrut / linhas.length >= 0.6 && media <= 16);
  }

  /* ---------- tabela colada do Word/Excel (colunas separadas por tabulação) ----------
     Cada linha da tabela é um quadro: a coluna de atividade dá o nome e a de responsável dá a raia. */
  var COL_NOME = [/^(n[ºo°]?\s*)?(atividade|atividades)\b/, /^(etapa|etapas)\b/, /^(passo|passos)\b/, /^(a[cç][aã]o|a[cç][oõ]es)\b/, /^o\s*qu[eê]\b/, /^(what)\b/, /^(tarefa|tarefas)\b/, /^(procedimento)\b/];
  var COL_ATOR = /^(?:setor$|(?:setor|unidade) responsavel\b|(?:ator|atores|responsavel|responsaveis|quem|executor|executante|who)\b)/;
  function lerTabela(modelo, texto) {
    var linhas = String(texto || "").split(/\r?\n/), cab = -1, cols = null;
    for (var i = 0; i < linhas.length && i < 15; i++) {
      var cel = linhas[i].split("\t").map(function (c) { return norm(c).trim(); });
      if (cel.length < 2) continue;
      var nome = -1, ator = -1;
      for (var p = 0; p < COL_NOME.length && nome < 0; p++) for (var c = 0; c < cel.length; c++) if (COL_NOME[p].test(cel[c])) { nome = c; break; }
      for (var c2 = 0; c2 < cel.length; c2++) if (c2 !== nome && COL_ATOR.test(cel[c2])) { ator = c2; break; }
      if (nome >= 0) { cab = i; cols = { nome: nome, ator: ator, n: cel.length }; break; }
    }
    if (cab < 0) return null;
    var itens = [], setores = [], inicio = "", corpo = linhas.slice(cab + 1).filter(function (l) { return l.split("\t").length >= Math.min(cols.n, 2); });
    if (corpo.length < 2) return null;
    // a coluna de nome tem de ser de títulos (texto curto), e a tabela não pode ter ramos em sub-linhas: senão o classificador lê melhor
    var nomes = corpo.map(function (l) { return String(l.split("\t")[cols.nome] || "").trim(); }).filter(Boolean);
    var numericos = nomes.filter(function (s) { return /^[\d.\s)º°-]+$/.test(s); }).length;
    var palavras = nomes.reduce(function (a, s) { return a + s.split(/\s+/).length; }, 0) / Math.max(nomes.length, 1);
    var ramos = corpo.some(function (l) { var c = l.split("\t").map(function (x) { return x.trim(); }); return /^\d+\.\d+/.test(c[0]) || c.some(function (x) { return /^(sim|n[aã]o|se sim|se n[aã]o|caso contr[aá]rio)\b\s*[-:–]/i.test(x); }); });
    if (numericos > nomes.length / 2 && !ramos) {
      // Uma coluna "Etapa" ou "Passo" pode conter apenas a numeração das atividades.
      var cabecalho = linhas[cab].split("\t").map(function (s) { return norm(s).trim(); });
      var atividade = cabecalho.findIndex(function (s) { return /^(acao|acoes|descricao|conduta|o que(?: fazer| faz| acontece)?)$/.test(s); });
      if (atividade < 0 || atividade === cols.nome || cabecalho.some(function (s) { return /^(?:se )?(sim|nao)$/.test(s); })) return null;
      var acoesSimples = corpo.every(function (l) {
        var acao = (l.split("\t")[atividade] || "").trim();
        return acao && acao.split(/\s+/).length <= 16 && !/(?:^|\s)(?:se|caso|senão)\b|[?;]/i.test(acao);
      });
      if (!acoesSimples) return null;
      cols.nome = atividade;
    } else if (numericos > nomes.length / 2) return null;
    if (palavras > 16 || ramos) return null;
    function limpaCel(s) { return String(s || "").replace(/^[\s•●▪*-]+/, "").replace(/\s+/g, " ").trim(); }
    corpo.forEach(function (l) {
      var cel = l.split("\t"), bruto = limpaCel(cel[cols.nome]);
      if (!bruto || /^[—–-]+$/.test(bruto)) return;
      var ator = cols.ator >= 0 ? limpaCel(String(cel[cols.ator] || "").split(/\s*•\s*/).filter(function (x) { return x.trim(); })[0]) : "";
      if (/^[—–-]*$/.test(ator)) ator = "";
      var m;
      if ((m = /^evento de in[ií]cio\s*:?\s*(.*)$/i.exec(bruto))) { inicio = cap(m[1]); return; }
      if ((m = /^evento (de )?fim\s*:?\s*(.*)$/i.exec(bruto))) { itens.push({ k: "fim", nome: cap(m[2]) }); return; }
      if (ator && setores.indexOf(ator) < 0) setores.push(ator);
      if ((m = /^(decis[aã]o|gateway)\s*:?\s*(.*)$/i.exec(bruto)) || /\?$/.test(bruto)) {
        var q = cap(m ? m[2] : bruto); if (!/\?$/.test(q)) q += "?";
        itens.push({ k: "decisao", nome: q, setor: ator || null, ramos: [] });
        return;
      }
      var tipo = null;
      if ((m = /^evento intermedi[aá]rio\s*:?\s*(.*)$/i.exec(bruto))) { bruto = m[1]; tipo = /aguard|esper|prazo|dias?\b/i.test(bruto) ? "espera" : "mensagem"; }
      itens.push({ k: "tarefa", nome: cap(bruto), setor: ator || null, tipo: tipo || tipoDoNome(modelo, bruto) });
    });
    // fim só no fim: um "fim" no meio da tabela cortaria o resto
    itens = itens.filter(function (it, i) { return it.k !== "fim" || i === itens.length - 1; });
    if (!itens.some(function (it) { return it.k !== "fim"; })) return null;
    var titulo = "";
    for (var t = 0; t < cab; t++) { var s = linhas[t].trim(); if (s && s.indexOf("\t") < 0) { titulo = s.replace(/[:.]$/, ""); break; } }
    return { titulo: titulo.length < 140 ? titulo : "", inicio: inicio, itens: itens, setores: setores, tabela: true };
  }

  /* tipo do quadro só pelo nome (para o texto no formato da ferramenta) */
  function tipoDoNome(modelo, nome) {
    var toks = tokens(String(nome || "")).filter(function (k) { return k.t !== "\n"; });
    if (!toks.length || !modelo.T) return "tarefa";
    var u = { idx: toks.map(function (k, i) { return i; }), texto: nome };
    var s = pontuar(modelo.T, tracosTipo(modelo, toks, u, {}), TIPOS.length), b = 0;
    for (var c = 1; c < TIPOS.length; c++) if (s[c] > s[b]) b = c;
    return TIPOS[b];
  }

  var api = { lerTabela: lerTabela, tipoDoNome: tipoDoNome, TAGS: TAGS, TIPOS: TIPOS, tokens: tokens, contexto: contexto, Lexico: Lexico, tracosFixos: tracosFixos, tracos: tracos,
    listaAtor: listaAtor, pontuar: pontuar, etiquetar: etiquetar, unidades: unidades, infinitivo: infinitivo, nomeTarefa: nomeTarefa, nomeDecisao: nomeDecisao,
    candidatosAtor: candidatosAtor, tracosRamo: tracosRamo, tracosTipo: tracosTipo, preparar: preparar, ler: ler, ehLivre: ehLivre, falaLonga: falaLonga,
    norm: norm, parecido: parecido, permitido: permitido };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.TextoLivre = api;
})(typeof window !== "undefined" ? window : globalThis);
