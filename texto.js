/* Texto -> fluxograma BPMN. Sem IA e sem internet: regras fixas + o "treino" (palavras e setores que a pessoa ensina).
   Roda no navegador (window.TextoBPMN) e no Node (module.exports), para os testes. */
(function (raiz) {
  "use strict";

  var TIPOS = {
    tarefa: { rotulo: "Tarefa simples", tag: "task" },
    usuario: { rotulo: "Tarefa de pessoa", tag: "userTask" },
    manual: { rotulo: "Tarefa manual", tag: "manualTask" },
    servico: { rotulo: "Tarefa de sistema", tag: "serviceTask" },
    envio: { rotulo: "Envio", tag: "sendTask" },
    recebimento: { rotulo: "Recebimento", tag: "receiveTask" },
    subprocesso: { rotulo: "Subprocesso", tag: "subProcess" },
    espera: { rotulo: "Espera (relógio)", tag: "intermediateCatchEvent", def: "timerEventDefinition" },
    mensagem: { rotulo: "Mensagem (envelope)", tag: "intermediateCatchEvent", def: "messageEventDefinition" }
  };

  var TREINO_PADRAO = {
    palavras: [
      { p: "aguardar", t: "espera" }, { p: "esperar", t: "espera" },
      { p: "enviar", t: "envio" }, { p: "encaminhar", t: "envio" },
      { p: "receber", t: "recebimento" }
    ],
    setores: [],
    modelos: []
  };

  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }
  function cap(s) { s = String(s || "").trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function semPonto(s) { return String(s || "").trim().replace(/[.;,]+$/, "").trim(); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  var RE_RAMO = /^(se sim|se n[aã]o|sim|n[aã]o|caso contr[aá]rio|sen[aã]o)\s*(?:[:,–→>-]+\s*(.*))?$/i;
  var RE_FIM = /^(fim|fim do processo|encerrar?|encerra o processo|terminar?|finalizar?|o processo para|processo para|para)$/i;
  var RE_FIM_NOME = /^fim\s*[:(–-]\s*(.+?)\)?$/i;
  // "volta para X" é o comando de laço. "Retornar ao paciente" é um passo comum: só vira laço se X for o número ou o nome exato de um passo.
  var RE_VOLTA = /^(volta|voltar|retorna|retornar)\s+(?:para\s+(?:o\s+|a\s+)?|ao\s+|à\s+|a\s+)((?:passo\s+|etapa\s+|item\s+)?)(.+)$/i;
  // só a palavra sozinha (ou com um complemento que não é tarefa): "Seguir o protocolo" é um passo de verdade
  var RE_SEGUE = /^(segue|seguir|continua|continuar|prossegue|prosseguir)(\s+(normalmente|o fluxo|adiante|em frente|para (o|a) pr[oó]xim[oa] (passo|etapa)))?$/i;
  var RE_SENAO = /[;,.]?\s*(?:sen[aã]o|caso contr[aá]rio|do contr[aá]rio)[,:]?\s*/i;
  var RE_INICIO_RAMO = /^(se sim|se n[aã]o|sim|n[aã]o|caso contr[aá]rio|sen[aã]o)\b/i;
  // palavras que vêm antes de dois-pontos sem serem setor
  var RE_NAO_SETOR = /^(obs|observa[cç][aã]o|observa[cç][oõ]es|nota|aten[cç][aã]o|importante|exemplo|ex|prazo|hora|hor[aá]rio|data|local|https?|ftp|(item|passo|etapa|fase)(\s+\d+)?)$/i;
  // ponto que não encerra frase
  var ABREV = "dr|dra|sr|sra|prof|profa|dec|art|arts|inc|n|no|ltda|av|tel|obs|etc|cap|p[aá]g|fl|fls|proc|ref|sec|depto|coord|ger|dir|res|port";
  var RE_FRASES = new RegExp("(?<=[.?!])(?<!\\b(?:" + ABREV + ")\\.)\\s+(?=[A-ZÀ-Ú])(?!(?:Sen[aã]o|Caso contr[aá]rio|Do contr[aá]rio)\\b)", "i");
  var RE_FRASES_RAMO = new RegExp("\\s*(?:;|->|→|=>)\\s*|(?<=[^\\d\\s]\\.)(?<!\\b(?:" + ABREV + ")\\.)\\s+(?=[A-ZÀ-Ú])");
  var RE_CONTROLE = /[\u0000-\u0008\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g;
  function limpar(t) {
    t = String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/[\u000B\u2028\u2029]/g, "\n").replace(RE_CONTROLE, "");
    return t.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");      // metade solta de caractere
  }
  var RE_CONECTOR = /^(depois disso|depois|em seguida|ent[aã]o|por fim|por [uú]ltimo|primeiro|a seguir|ap[oó]s isso|logo ap[oó]s|na sequ[eê]ncia)[,:]?\s+/i;
  var RE_PARALELO = /^(em paralelo|ao mesmo tempo|simultaneamente)\s*:?$/i;

  /* ---------- 1. Ler o texto ---------- */

  function quebrarLinhas(texto) {
    var saida = [];
    limpar(texto).split("\n").forEach(function (bruta) {
      if (!bruta.trim()) return;
      var recuo = /^(\s+|\s*[-•*]\s+)/.test(bruta);
      var limpa = bruta.trim().replace(/^[-•*]\s+/, "");
      // frases corridas na mesma linha viram linhas separadas
      var num = null, m = /^\(?(\d{1,3})\s*[.)–-]\s+(.*)$/.exec(limpa);
      if (m) { num = m[1]; limpa = m[2]; }
      // linha de resposta ("Sim: ...") ou com recuo fica inteira: os passos dela são separados depois
      var partes = recuo || RE_INICIO_RAMO.test(limpa) ? [limpa] : limpa.split(RE_FRASES);
      partes.forEach(function (frase, i) {
        frase = frase.trim();
        if (frase) saida.push({ t: frase, recuo: recuo, num: i ? null : num });
      });
    });
    return saida;
  }

  function Leitor(treino) {
    treino = treino || TREINO_PADRAO;
    this.treino = {
      palavras: (Array.isArray(treino.palavras) ? treino.palavras : []).filter(function (x) { return x && x.p; }),
      setores: (Array.isArray(treino.setores) ? treino.setores : []).filter(function (x) { return x && x.sigla; })
    };
    this.setores = [];      // nomes de raia, na ordem em que aparecem
    this.avisos = [];
  }

  Leitor.prototype.nomeSetor = function (bruto) {
    var n = norm(bruto), lista = this.treino.setores || [];
    for (var i = 0; i < lista.length; i++) {
      if (norm(lista[i].sigla) === n || (lista[i].nome && norm(lista[i].nome) === n)) return (lista[i].nome || lista[i].sigla).trim();
    }
    for (var j = 0; j < this.setores.length; j++) if (norm(this.setores[j]) === n) return this.setores[j];
    return bruto.trim();
  };

  Leitor.prototype.registrar = function (nome) {
    if (nome && this.setores.indexOf(nome) < 0) this.setores.push(nome);
    return nome;
  };

  /* "GEOF: faz a cotação" ou "A GEOF faz a cotação" -> { setor, texto } */
  Leitor.prototype.separarSetor = function (s) {
    // "Setor: texto" pede espaço depois dos dois-pontos (10:30 e http:// não são setor)
    var m = /^([^:?]{1,60}):\s+(.+)$/.exec(s);
    if (m && this.podeSerSetor(m[1])) return { setor: this.registrar(this.nomeSetor(m[1])), texto: m[2].trim() };
    var conhecidos = this.setores.slice();
    (this.treino.setores || []).forEach(function (x) { if (x.sigla) conhecidos.push(x.sigla); if (x.nome) conhecidos.push(x.nome); });
    conhecidos.sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < conhecidos.length; i++) {
      var re = new RegExp("^(?:(?:o|a|os|as)\\s+)?" + reEsc(conhecidos[i]) + "\\s+(.+)$", "i");
      var k = re.exec(s);
      if (k) return { setor: this.registrar(this.nomeSetor(conhecidos[i])), texto: k[1].trim() };
    }
    // sigla em maiúsculas depois do artigo: "a GEOF faz a cotação"
    var g = /^(?:o|a|os|as)\s+([A-ZÀ-Ú]{3,}[A-ZÀ-Ú0-9\/-]*)\s+(.+)$/.exec(s) || /^(?:O|A|Os|As)\s+([A-ZÀ-Ú]{3,}[A-ZÀ-Ú0-9\/-]*)\s+(.+)$/.exec(s);
    if (g) return { setor: this.registrar(this.nomeSetor(g[1])), texto: g[2].trim() };
    return { setor: null, texto: s };
  };

  Leitor.prototype.conhece = function (bruto) {
    var n = norm(bruto);
    return this.setores.some(function (x) { return norm(x) === n; }) ||
      this.treino.setores.some(function (x) { return norm(x.sigla) === n || (x.nome && norm(x.nome) === n); });
  };
  Leitor.prototype.podeSerSetor = function (prefixo) {
    var t = prefixo.trim();
    if (this.conhece(t)) return true;
    if (!t || RE_NAO_SETOR.test(t) || RE_CONECTOR.test(t + " ") || RE_INICIO_RAMO.test(t)) return false;
    if (/\d$/.test(t) && /^\d/.test(t)) return false;
    return t.split(/\s+/).length <= 8;
  };
  // 1ª passada: registra os setores escritos como "Setor:" em qualquer linha, para valerem também nas frases corridas de antes
  Leitor.prototype.preRegistrar = function (linhas) {
    var self = this;
    linhas.forEach(function (L) {
      var s = semPonto(L.t), r = RE_RAMO.exec(s);
      if (r) s = r[2] || "";
      else if (L.recuo) { var c = /^([^:;]{1,30}):\s+(.*)$/.exec(s); if (c && !self.podeSerSetor(c[1])) s = c[2]; }
      s.split(RE_FRASES_RAMO).forEach(function (p) {
        var m = /^([^:?]{1,60}):\s+(.+)$/.exec(p.trim().replace(RE_CONECTOR, ""));
        if (m && self.podeSerSetor(m[1]) && !RE_FIM.test(m[1]) && !/^(t[ií]tulo|processo|fluxo|fluxograma|in[ií]cio|fim)$/i.test(m[1].trim())) self.registrar(self.nomeSetor(m[1]));
      });
    });
  };

  Leitor.prototype.tipoDe = function (texto) {
    var n = " " + norm(texto) + " ", lista = this.treino.palavras || [];
    for (var i = 0; i < lista.length; i++) {
      var p = norm(lista[i].p).replace(/([aei])r$/, "$1");      // "enviar" também vale para "envia", "enviado"
      if (p && TIPOS[lista[i].t] && new RegExp("[^a-z0-9]" + reEsc(p)).test(n)) return lista[i].t;
    }
    return "tarefa";
  };

  /* um passo dentro de uma linha ou de um ramo */
  Leitor.prototype.passo = function (bruto) {
    var s = semPonto(bruto);
    if (!s || RE_SEGUE.test(s)) return { k: "segue" };
    if (RE_FIM.test(s)) return { k: "fim", nome: "" };
    var f = RE_FIM_NOME.exec(s);
    if (f) return { k: "fim", nome: cap(f[1]) };
    var v = RE_VOLTA.exec(s);
    if (v) return { k: "volta", alvo: semPonto(v[3]), bruto: s, exato: /^retorn/i.test(v[1]) && !v[2] };
    var x = this.separarSetor(s.replace(RE_CONECTOR, ""));
    var texto = cap(x.texto.replace(RE_CONECTOR, ""));
    var fx = x.setor && (RE_FIM_NOME.exec(x.texto) || (/^fim$/i.test(x.texto) && [x.texto, ""]));
    if (fx) return { k: "fim", nome: cap(fx[1]), setor: x.setor };
    if (/\?$/.test(texto)) return { k: "decisao", nome: texto, setor: x.setor };
    return { k: "tarefa", nome: texto, setor: x.setor, tipo: this.tipoDe(texto) };
  };

  Leitor.prototype.passosDoRamo = function (conteudo) {
    var self = this;
    return String(conteudo || "").split(RE_FRASES_RAMO).map(function (p) { return self.passo(p); });
  };

  Leitor.prototype.ler = function (texto) {
    var linhas = quebrarLinhas(texto), itens = [], titulo = "", inicio = "", aberto = null, self = this;
    this.preRegistrar(linhas);
    linhas.forEach(function (L) {
      var s = semPonto(L.t) || L.t.trim(), m;
      if (!itens.length && !titulo && (m = /^(t[ií]tulo|processo|fluxo|fluxograma)\s*:\s*(.+)$/i.exec(s))) { titulo = m[2].trim(); return; }
      if (!itens.length && (m = /^in[ií]cio\s*:\s*(.+)$/i.exec(s))) { inicio = cap(m[1]); return; }

      // ramos de uma decisão ou de um paralelo aberto
      if (aberto && aberto.k === "decisao") {
        m = RE_RAMO.exec(s);
        if (!m && L.recuo) { var r = /^([^:;]{1,30}):\s*(.*)$/.exec(s); if (r) m = [s, r[1], r[2]]; }
        if (m) {
          var rot = cap(m[1].replace(/^se\s+/i, "")).replace(/^(Caso contr[aá]rio|Sen[aã]o)$/i, "Não");
          aberto.ramos.push({ rotulo: rot, passos: self.passosDoRamo(m[2]) });
          return;
        }
      }
      if (aberto && aberto.k === "paralelo" && L.recuo) { aberto.ramos.push({ rotulo: "", passos: self.passosDoRamo(s) }); return; }
      aberto = null;

      if (RE_PARALELO.test(s)) { aberto = { k: "paralelo", ramos: [] }; itens.push(aberto); return; }

      // "Se houver ata vigente, o processo para; senão, segue para a cotação."
      var x = self.separarSetor(s.replace(RE_CONECTOR, ""));
      m = /^se\s+(.+)$/i.exec(x.texto.replace(RE_CONECTOR, ""));
      if (m) {
        var partes = m[1].split(RE_SENAO), cabeca = partes[0], corte = cabeca.lastIndexOf(",");
        if (corte > 0) {
          // a condição vai até a ÚLTIMA vírgula antes do "senão": "Se faltar A, B ou C, devolve"
          if (cabeca.indexOf(",") !== corte) self.avisos.push("Confira a decisão \"" + cap(semPonto(cabeca.slice(0, corte))) + "?\": a frase tem mais de uma vírgula.");
          itens.push({
            k: "decisao", nome: cap(semPonto(cabeca.slice(0, corte))) + "?", setor: x.setor, num: L.num,
            ramos: [{ rotulo: "Sim", passos: self.passosDoRamo(cabeca.slice(corte + 1).trim().replace(/^ent[aã]o\s+/i, "")) },
              { rotulo: "Não", passos: self.passosDoRamo(partes.slice(1).join(" ")) }]
          });
          return;
        }
      }

      var p = self.passo(s);
      p.num = L.num;
      if (p.k === "decisao") { p.ramos = []; aberto = p; }
      if (p.k === "segue") return;
      itens.push(p);
    });
    return { titulo: titulo, inicio: inicio, itens: itens };
  };

  /* ---------- 2. Montar nós e ligações ---------- */

  function montar(lido, leitor) {
    var nos = [], lig = [], seq = 0;
    function no(k, nome, setor, extra) {
      var n = { id: "N" + (++seq), k: k, nome: nome || "", setor: setor || null };
      if (extra) for (var c in extra) n[c] = extra[c];
      nos.push(n);
      return n;
    }
    function ligar(pontas, alvo) {
      pontas.forEach(function (p) {
        lig.push({ id: "F" + (lig.length + 1), de: p.de, para: alvo, rotulo: p.rotulo || "" });
        if (!alvo.setor) alvo.setor = p.de.setor;
      });
    }
    function achar(ref, exato) {
      var r = norm(ref), i;
      if (/^\d+$/.test(r)) { for (i = 0; i < nos.length; i++) if (nos[i].num === r) return nos[i]; }
      for (i = 0; i < nos.length; i++) if (r && norm(nos[i].nome) === r) return nos[i];
      if (exato || r.length < 4) return null;      // pedaço de nome só vale no comando "volta para" e com 4 letras ou mais
      for (i = 0; i < nos.length; i++) { var n = norm(nos[i].nome); if (n && nos[i].k !== "inicio" && n.indexOf(r) >= 0) return nos[i]; }
      return null;
    }
    var depoisDoFim = false;
    /* acrescenta um passo simples depois das pontas; devolve as novas pontas (vazio = caminho encerrado) */
    function simples(p, pontas) {
      if (p.k === "segue") return pontas;
      if (p.k === "fim") { ligar(pontas, no("fim", p.nome, p.setor)); return []; }
      if (p.k === "volta") {
        var alvo = achar(p.alvo, p.exato);
        if (alvo && pontas.some(function (q) { return q.de === alvo; })) alvo = null;      // "voltar" para o próprio passo não é laço
        if (alvo) { pontas.forEach(function (q) { lig.push({ id: "F" + (lig.length + 1), de: q.de, para: alvo, rotulo: q.rotulo || "", volta: true }); }); return []; }
        if (!p.exato) leitor.avisos.push("Não achei o passo \"" + p.alvo + "\" para voltar; virou uma tarefa.");
        p = { k: "tarefa", nome: cap(p.bruto), setor: null, tipo: "tarefa" };
      }
      if (p.k === "decisao" && p.ramos && p.ramos.length) return decisao(p, pontas);      // decisão dentro de ramo (29/11)
      if (p.k === "decisao") leitor.avisos.push("A decisão \"" + p.nome + "\" ficou sem respostas próprias: escreva as respostas (Sim:/Não:) em linhas logo abaixo dela.");
      var n = no(p.k === "decisao" ? "decisao" : "tarefa", p.nome, p.setor, { tipo: p.tipo, num: p.num });
      ligar(pontas, n);
      return [{ de: n }];
    }

    /* decisão com os ramos; um ramo pode ter outra decisão dentro ("Não → os braços saem? Sim… Não…") */
    function decisao(it, pontas) {
      var g = no("decisao", it.nome, it.setor, { num: it.num });
      ligar(pontas, g);
      if (!it.ramos.length) {
        leitor.avisos.push("A decisão \"" + it.nome + "\" ficou sem respostas: escreva Sim:/Não: nas linhas logo abaixo (outros rótulos pedem recuo).");
        return [{ de: g }];
      }
      var saidas = [];
      it.ramos.forEach(function (r) {
        var pr = [{ de: g, rotulo: r.rotulo }];
        r.passos.forEach(function (p) { pr = simples(p, pr); });
        saidas = saidas.concat(pr);
      });
      if (it.ramos.length === 1) {
        var unico = norm(it.ramos[0].rotulo);
        saidas.push({ de: g, rotulo: unico === "sim" ? "Não" : unico === "nao" ? "Sim" : "" });
      }
      return saidas;
    }
    var ini = no("inicio", lido.inicio), pontas = [{ de: ini }];
    lido.itens.forEach(function (it) {
      if (!pontas.length) {
        // tudo antes terminou em Fim ou em volta: o que vem depois não tem de onde sair
        if (!depoisDoFim) leitor.avisos.push("Há passos escritos depois de um Fim (ou de uma volta) e eles ficaram de fora: \"" + (it.nome || "Em paralelo") + "\" em diante.");
        depoisDoFim = true;
        return;
      }
      if (it.k === "decisao" && it.ramos) { pontas = decisao(it, pontas); return; }
      if (it.k === "paralelo") {
        if (!it.ramos.length) { leitor.avisos.push("\"Em paralelo:\" ficou sem itens: escreva cada caminho numa linha abaixo, começando com \"- \"."); return; }
        var abre = no("paralelo", ""), fecha;
        ligar(pontas, abre);
        var finais = [];
        it.ramos.forEach(function (r) {
          var pr = [{ de: abre }];
          r.passos.forEach(function (p) { pr = simples(p, pr); });
          finais = finais.concat(pr);
        });
        if (!finais.length) { pontas = []; return; }      // todos os caminhos encerraram: não há o que juntar
        fecha = no("paralelo", "");
        ligar(finais, fecha);
        pontas = [{ de: fecha }];
        return;
      }
      pontas = simples(it, pontas);
    });
    if (pontas.length) ligar(pontas, no("fim", ""));

    // quem ficou sem setor herda do passo seguinte (ex.: o início)
    if (leitor.setores.length) {
      for (var i = nos.length - 1; i >= 0; i--) {
        if (nos[i].setor) continue;
        var prox = lig.filter(function (l) { return l.de === nos[i] && l.para.setor; })[0];
        nos[i].setor = prox ? prox.para.setor : leitor.setores[0];
      }
    }
    return { nos: nos, lig: lig, setores: leitor.setores.slice(), titulo: lido.titulo };
  }

  /* ---------- 3. Posicionar ---------- */

  var COL = 180, LIN = 120, TAM = { tarefa: [120, 80], decisao: [50, 50], paralelo: [50, 50], inicio: [36, 36], fim: [36, 36], evento: [36, 36] };

  function ehEvento(n) { return n.k === "tarefa" && TIPOS[n.tipo] && TIPOS[n.tipo].def; }

  function posicionar(g) {
    var temRaia = g.setores.length > 0, raias = temRaia ? g.setores : [null];
    var entra = {}, sai = {};
    g.nos.forEach(function (n) { entra[n.id] = []; sai[n.id] = []; });
    g.lig.forEach(function (l) { if (!l.volta) { entra[l.para.id].push(l); sai[l.de.id].push(l); } });

    var ocup = {};                       // "raia|linha|coluna" ocupado
    var linhasDaRaia = raias.map(function () { return 1; });
    g.nos.forEach(function (n) {
      var pre = entra[n.id];
      n.col = pre.length ? Math.max.apply(null, pre.map(function (l) { return l.de.col; })) + 1 : 0;
      n.raia = temRaia ? Math.max(0, raias.indexOf(n.setor)) : 0;
      var mesma = pre.filter(function (l) { return l.de.raia === n.raia; }), pref = 0;
      if (pre.length > 1 && mesma.length) pref = Math.min.apply(null, mesma.map(function (l) { return l.de.lin; }));
      else if (pre.length === 1 && mesma.length) {
        // o caminho que continua fica na linha do passo anterior; o que só encerra desce uma linha
        var irmas = sai[pre[0].de.id].slice().sort(function (a, b) { return (a.para.k === "fim") - (b.para.k === "fim"); });
        pref = pre[0].de.lin + irmas.indexOf(pre[0]);
      }
      while (ocup[n.raia + "|" + pref + "|" + n.col]) pref++;
      n.lin = pref;
      ocup[n.raia + "|" + pref + "|" + n.col] = true;
      linhasDaRaia[n.raia] = Math.max(linhasDaRaia[n.raia], pref + 1);
    });

    /* Desenho sem raias: em vez de uma tira só (20 quadros davam 3.600 px de largura), os quadros quebram em faixas,
       como texto: chegou ao fim da faixa, a seta desce e recomeça à esquerda. O número de colunas por faixa é o que deixa
       o desenho mais perto da proporção de uma folha deitada. */
    var porFaixa = 0, altFaixa = linhasDaRaia[0];
    if (!temRaia) {
      var colunas = 1 + Math.max.apply(null, g.nos.map(function (n) { return n.col; }));
      if (colunas > 7) {
        var melhor = Infinity;
        for (var nc = 5; nc <= 12; nc++) {
          var faixas = Math.ceil(colunas / nc), erro = Math.abs(Math.log((nc * COL) / (faixas * altFaixa * LIN) / 1.45));
          if (colunas % nc === 1) erro += 0.5;      // evita deixar só o evento de fim sozinho na última faixa
          if (erro < melhor) { melhor = erro; porFaixa = nc; }
        }
        ocup = {};
        g.nos.forEach(function (n) {
          n.faixa = Math.floor(n.col / porFaixa); n.col = n.col % porFaixa; n.lin += n.faixa * altFaixa;
          ocup[n.raia + "|" + n.lin + "|" + n.col] = true;
        });
        linhasDaRaia[0] = Math.ceil(colunas / porFaixa) * altFaixa;
      }
    }

    var X0 = temRaia ? 210 : 160, Y0 = 80, topo = [], y = Y0;
    raias.forEach(function (r, i) { topo[i] = y; y += linhasDaRaia[i] * LIN; });
    var maxCol = 0;
    g.nos.forEach(function (n) {
      var t = ehEvento(n) ? TAM.evento : TAM[n.k];
      n.w = t[0]; n.h = t[1];
      n.cx = X0 + n.col * COL + COL / 2;
      n.cy = topo[n.raia] + n.lin * LIN + LIN / 2;
      n.canal = topo[n.raia] + (n.lin + 1) * LIN - 8;      // corredor livre logo abaixo da linha do nó
      n.canalAcima = topo[n.raia] + n.lin * LIN - 8;
      maxCol = Math.max(maxCol, n.col);
    });

    function bloqueado(no, c1, c2) {      // há alguém na linha de `no` entre as colunas c1..c2?
      for (var c = c1; c <= c2; c++) if (ocup[no.raia + "|" + no.lin + "|" + c]) return true;
      return false;
    }
    g.lig.forEach(function (l) {
      var s = l.de, t = l.para, sd = s.cx + s.w / 2, te = t.cx - t.w / 2, mx = te - 25;
      var losango = s.k === "decisao" || s.k === "paralelo", P;
      if (l.volta) {
        var cy = Math.max(s.canal, t.canal), gx = te - 16, dy = t.k === "tarefa" && !ehEvento(t) ? 16 : 0;
        P = [[s.cx, s.cy + s.h / 2], [s.cx, cy], [gx, cy], [gx, t.cy + dy], [te, t.cy + dy]];
        l.rx = s.cx + 8; l.ry = s.cy + s.h / 2 + 6;
      } else if (porFaixa && s.faixa !== t.faixa) {
        // troca de faixa: sai pela direita, desce ao corredor no pé da faixa, volta para a esquerda e entra no quadro
        var pe = topo[0] + (s.faixa + 1) * altFaixa * LIN - 8, sx = losango ? s.cx : sd + 15;
        P = losango ? [[s.cx, s.cy + s.h / 2], [s.cx, pe], [mx, pe], [mx, t.cy], [te, t.cy]]
          : [[sd, s.cy], [sx, s.cy], [sx, pe], [mx, pe], [mx, t.cy], [te, t.cy]];
        l.rx = losango ? s.cx + 8 : sd + 8; l.ry = losango ? s.cy + s.h / 2 + 6 : s.cy - 18;
      } else if (s.cy === t.cy) {
        if (!bloqueado(s, s.col + 1, t.col - 1)) { P = [[sd, s.cy], [te, t.cy]]; l.rx = sd + 8; l.ry = s.cy - 18; }
        else if (losango) { P = [[s.cx, s.cy + s.h / 2], [s.cx, s.canal], [mx, s.canal], [mx, t.cy], [te, t.cy]]; l.rx = s.cx + 8; l.ry = s.cy + s.h / 2 + 6; }
        else { P = [[sd, s.cy], [sd + 15, s.cy], [sd + 15, s.canal], [mx, s.canal], [mx, t.cy], [te, t.cy]]; l.rx = sd + 8; l.ry = s.cy - 18; }
      } else if (losango) {
        var desce = t.cy > s.cy, sy = s.cy + (desce ? s.h / 2 : -s.h / 2);
        if (!bloqueado(t, s.col, t.col - 1)) P = [[s.cx, sy], [s.cx, t.cy], [te, t.cy]];
        else { var ch = desce ? t.canalAcima : t.canal; P = [[s.cx, sy], [s.cx, ch], [mx, ch], [mx, t.cy], [te, t.cy]]; }
        l.rx = s.cx + 8; l.ry = desce ? sy + 6 : sy - 20;
      } else {
        if (!bloqueado(s, s.col + 1, t.col - 1)) P = [[sd, s.cy], [mx, s.cy], [mx, t.cy], [te, t.cy]];
        else P = [[sd, s.cy], [sd + 15, s.cy], [sd + 15, s.canal], [mx, s.canal], [mx, t.cy], [te, t.cy]];
        l.rx = sd + 8; l.ry = s.cy - 18;
      }
      l.pts = P;
    });

    g.geo = { temRaia: temRaia, raias: raias, topo: topo, linhas: linhasDaRaia, x: 160, y: Y0, larg: (X0 - 160) + (maxCol + 1) * COL + 30, alt: y - Y0 };
    return g;
  }

  /* ---------- 4. Escrever o BPMN ---------- */

  function xml(g) {
    var geo = g.geo, o = [], d = [];
    var entra = {}, sai = {};
    g.nos.forEach(function (n) { entra[n.id] = []; sai[n.id] = []; });
    g.lig.forEach(function (l) { entra[l.para.id].push(l.id); sai[l.de.id].push(l.id); });
    function tagDe(n) {
      if (n.k === "inicio") return "startEvent";
      if (n.k === "fim") return "endEvent";
      if (n.k === "decisao") return "exclusiveGateway";
      if (n.k === "paralelo") return "parallelGateway";
      return (TIPOS[n.tipo] || TIPOS.tarefa).tag;
    }
    o.push('<?xml version="1.0" encoding="UTF-8"?>');
    o.push('<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">');
    if (geo.temRaia) o.push('  <bpmn:collaboration id="Colab_1"><bpmn:participant id="Part_1" name="' + esc(g.titulo || "Processo") + '" processRef="Process_1" /></bpmn:collaboration>');
    o.push('  <bpmn:process id="Process_1"' + (g.titulo ? ' name="' + esc(g.titulo) + '"' : "") + ' isExecutable="false">');
    if (geo.temRaia) {
      o.push('    <bpmn:laneSet id="Raias_1">');
      geo.raias.forEach(function (r, i) {
        o.push('      <bpmn:lane id="Raia_' + (i + 1) + '" name="' + esc(r) + '">');
        g.nos.forEach(function (n) { if (n.raia === i) o.push("        <bpmn:flowNodeRef>" + n.id + "</bpmn:flowNodeRef>"); });
        o.push("      </bpmn:lane>");
      });
      o.push("    </bpmn:laneSet>");
    }
    g.nos.forEach(function (n) {
      var t = tagDe(n), def = n.k === "tarefa" && TIPOS[n.tipo] ? TIPOS[n.tipo].def : null;
      o.push("    <bpmn:" + t + ' id="' + n.id + '"' + (n.nome ? ' name="' + esc(n.nome) + '"' : "") + ">");
      entra[n.id].forEach(function (f) { o.push("      <bpmn:incoming>" + f + "</bpmn:incoming>"); });
      sai[n.id].forEach(function (f) { o.push("      <bpmn:outgoing>" + f + "</bpmn:outgoing>"); });
      if (def) o.push("      <bpmn:" + def + ' id="' + n.id + '_def" />');
      o.push("    </bpmn:" + t + ">");
    });
    g.lig.forEach(function (l) {
      o.push('    <bpmn:sequenceFlow id="' + l.id + '"' + (l.rotulo ? ' name="' + esc(l.rotulo) + '"' : "") + ' sourceRef="' + l.de.id + '" targetRef="' + l.para.id + '" />');
    });
    o.push("  </bpmn:process>");

    function caixa(x, y, w, h) { return '<dc:Bounds x="' + Math.round(x) + '" y="' + Math.round(y) + '" width="' + Math.round(w) + '" height="' + Math.round(h) + '" />'; }
    d.push('  <bpmndi:BPMNDiagram id="Diagrama_1">');
    d.push('    <bpmndi:BPMNPlane id="Plano_1" bpmnElement="' + (geo.temRaia ? "Colab_1" : "Process_1") + '">');
    if (geo.temRaia) {
      d.push('      <bpmndi:BPMNShape id="Part_1_di" bpmnElement="Part_1" isHorizontal="true">' + caixa(geo.x, geo.y, geo.larg, geo.alt) + "</bpmndi:BPMNShape>");
      geo.raias.forEach(function (r, i) {
        d.push('      <bpmndi:BPMNShape id="Raia_' + (i + 1) + '_di" bpmnElement="Raia_' + (i + 1) + '" isHorizontal="true">' + caixa(geo.x + 30, geo.topo[i], geo.larg - 30, geo.linhas[i] * LIN) + "</bpmndi:BPMNShape>");
      });
    }
    g.nos.forEach(function (n) {
      var extra = n.k === "decisao" ? ' isMarkerVisible="true"' : (n.k === "tarefa" && n.tipo === "subprocesso" ? ' isExpanded="false"' : "");
      var s = '      <bpmndi:BPMNShape id="' + n.id + '_di" bpmnElement="' + n.id + '"' + extra + ">" + caixa(n.cx - n.w / 2, n.cy - n.h / 2, n.w, n.h);
      var fora = n.k !== "tarefa" || ehEvento(n);
      if (fora && n.nome) {
        // nome da decisão: acima e à esquerda do losango, para não ficar sobre as setas que saem por cima
        var dec = n.k === "decisao", larg = dec ? Math.min(140, Math.max(60, n.nome.length * 6.5 + 8)) : 100;
        var alt = 14 * Math.max(1, Math.ceil(n.nome.length * 6.5 / (larg - 8)));
        var lx = dec ? n.cx - 10 - larg : n.cx - larg / 2, ly = dec ? n.cy - n.h / 2 - 4 - alt : n.cy + n.h / 2 + 5;
        s += "<bpmndi:BPMNLabel>" + caixa(lx, ly, larg, alt) + "</bpmndi:BPMNLabel>";
      }
      d.push(s + "</bpmndi:BPMNShape>");
    });
    g.lig.forEach(function (l) {
      var s = '      <bpmndi:BPMNEdge id="' + l.id + '_di" bpmnElement="' + l.id + '">';
      l.pts.forEach(function (p) { s += '<di:waypoint x="' + Math.round(p[0]) + '" y="' + Math.round(p[1]) + '" />'; });
      if (l.rotulo) s += "<bpmndi:BPMNLabel>" + caixa(l.rx, l.ry, Math.max(44, l.rotulo.length * 9 + 10), 16) + "</bpmndi:BPMNLabel>";
      d.push(s + "</bpmndi:BPMNEdge>");
    });
    d.push("    </bpmndi:BPMNPlane>");
    d.push("  </bpmndi:BPMNDiagram>");
    return o.concat(d).join("\n") + "\n</bpmn:definitions>\n";
  }

  /* ---------- Entrada única ---------- */

  /* texto livre (memorando, ata, fala): classificador treinado em livre.js + modelo_texto.js */
  function exigir(nome) { try { return typeof require === "function" ? require(nome) : null; } catch (e) { return null; } }
  /* Pessoas que fazem os passos ("Rebeca desliga o despertador", "Chama o Jorge"): nome próprio que começa uma linha ou
     frase como sujeito, que o dicionário de verbos não reconhece e que aparece pelo menos duas vezes. Viram raias. */
  var NAO_PESSOA = /^(depois|entao|primeiro|segundo|por|apos|logo|em|na|no|nas|nos|se|caso|quando|ela|ele|elas|eles|eu|nos|voce|voces|o|a|os|as|um|uma|este|esta|esse|essa|isso|isto|aqui|la|ai|ja|tambem|mas|e|ou|com|sem|para|pra|de|do|da|ao|aos|sim|nao|fim|inicio|senao|todo|toda|cada|outro|outra|ainda|enfim|finalmente|agora|hoje|amanha|ontem|sempre|nunca|feito|pronto|ok|qdo|qd|qto|sera|serao|seja|sejam|sao|foi|era|deve|devera|deverao|cabe|compete|ha|havera|obs)$/;
  var DEPOIS_NAO_VERBO = /^(o|a|os|as|um|uma|à|ao|aos|às|de|da|do|das|dos|para|pra|com|em|no|na|nos|nas|por|pelo|pela|se|lá|la|que|,|:|\.)$/i;
  /* Quem é pessoa: nome próprio (com ou sem "o/a", "seu/dona", "tia/vó") no começo de uma oração e logo antes de um
     verbo — "Rebeca desliga", "a Marta acorda", "aí o seu Armando pega", "Rebeca e Jorge tomam". Conta como pessoa quem
     aparece assim 2 vezes, ou 1 vez e é citado de novo em outro ponto ("chama o Lucas"). Devolve [{v: nome no texto,
     c: nome da raia}]. */
  var TITULO = /^(seu|dona|tia|tio|vo|vovo|doutor|doutora|dr|dra|professor|professora)$/;
  var ABRE_ORACAO = /^(e|ai|dai|entao|depois|quando|que|mas|enquanto|logo|primeiro|segundo|terceiro|por|ultimo|ja|tambem|bom|ta|so)$/;
  var ENTRE_SUJ_VERBO = /^(me|se|lhe|te|nos|ja|tambem|nao|so|entao|ai|logo|sempre|ainda)$/;
  function pessoas(texto, livre, modelo) {
    // a quebra de linha conta como fim de frase ("¶")
    var w = String(texto).replace(/\s*\n\s*/g, " ¶ ").split(/\s+/).filter(Boolean), cont = {}, suj = {}, raia = {};
    function limpo(x) { return x.replace(/[^A-Za-zÀ-ÿ]/g, ""); }
    function ehNome(x, k) {
      var n = limpo(x), curto = !(typeof globalThis !== "undefined" && globalThis.__desligarFala || {})[12] && k > 0 && /^[A-ZÀ-Ý][a-zà-ÿ]$/.test(n) && /^(seu|dona|tia|tio|vo|vovo)$/.test(norm(limpo(w[k - 1] || "")));
      return (curto || /^[A-ZÀ-Ý][a-zà-ÿ]{2,}$/.test(n)) && !NAO_PESSOA.test(norm(n)) && !TITULO.test(norm(n)) && !livre.infinitivo(modelo, n);
    }
    function inicioOracao(k) {      // a palavra k começa uma oração?
      if (k === 0) return true;
      var ant = w[k - 1];
      if (ant === "¶" || /[.!?;:,]$/.test(ant)) return true;
      if (!(typeof globalThis !== "undefined" && globalThis.__desligarFala || {})[11] && /^(e|porque|que|quando|enquanto|mas)$/.test(norm(limpo(ant)))) return true;      // "pedi e o Ivo experimenta"
      return ABRE_ORACAO.test(norm(limpo(ant))) && (k < 2 || /[.!?;:,]$/.test(w[k - 2]) || ABRE_ORACAO.test(norm(limpo(w[k - 2]))) || k === 1);
    }
    function verboEm(k) {
      while (w[k] && ENTRE_SUJ_VERBO.test(norm(limpo(w[k])))) k++;
      var x = (w[k] || "").replace(/[,.;:!?]+$/, "");
      return x && /^[a-zà-ÿ]/.test(x) && !DEPOIS_NAO_VERBO.test(x) && !!livre.infinitivo(modelo, x);
    }
    for (var i = 0; i < w.length; i++) {
      if (!ehNome(w[i], i)) continue;
      var nome = limpo(w[i]);
      cont[nome] = (cont[nome] || 0) + 1;
      // o que vem antes do nome: título ("seu", "dona") e artigo
      var k0 = i, tit = "";
      if (k0 > 0 && TITULO.test(norm(limpo(w[k0 - 1]))) && !/[.,;:!?]$/.test(w[k0 - 1])) { tit = limpo(w[k0 - 1]); k0--; }
      if (k0 > 0 && /^(o|a)$/i.test(limpo(w[k0 - 1])) && !/[.,;:!?]$/.test(w[k0 - 1])) k0--;
      if (tit) raia[nome] = tit.charAt(0).toUpperCase() + tit.slice(1).toLowerCase() + " " + nome;
      if (/[.,;:!?]$/.test(w[i])) continue;
      if (!inicioOracao(k0)) continue;
      var k = i + 1;
      // "A e B fazem": pula o "e (o/a) B"
      if (/^e$/i.test(w[k] || "")) { var k2 = k + 1; if (/^(o|a)$/i.test(w[k2] || "")) k2++; if (w[k2] && ehNome(w[k2], k2)) k = k2 + 1; }
      if (verboEm(k)) suj[nome] = (suj[nome] || 0) + 1;
    }
    var achados = Object.keys(suj).filter(function (n) { return suj[n] >= 2 || (suj[n] >= 1 && cont[n] >= 2); })
      .map(function (n) { return { v: n, c: raia[n] || n }; });
    // 16: cargo ou setor conhecido no sujeito da oração, imediatamente antes do verbo.
    if (!(typeof globalThis !== "undefined" && globalThis.__desligarFala || {})[16] ) {
      // (30/11) lista geral de cargos e setores comuns; a de 29/11 tinha só os cinco dos textos do GPT.
      var RE_CARGO = globalThis.__cargosVelhos ? /^(?:supervisor[a]?|logistica|comissao|escalista|almoxarife)$/ :
        /^(?:supervisor[a]?|logistica|comissao|escalista|almoxarife|almoxarifado|enfermeir[oa]|enfermagem|medic[oa]|dentista|farmaceutic[oa]|farmacia|psicolog[oa]|nutricionista|fisioterapeuta|assistente|atendente|acolhimento|triagem|regulacao|ouvidoria|laboratorio|porteir[oa]|portaria|zelador[a]?|sindic[oa]|mecanic[oa]|eletricista|pedreiro|motorista|entregador[a]?|vendedor[a]?|gerente|chefe|gestor[a]?|diretor[a]?|coordenador[a]?|professor[a]?|secretari[oa]|tesoureir[oa]|financeiro|cozinheir[oa]|cuidador[a]?|estagiari[oa]|faxineir[oa])$/;
      // 42 (F1, 01/12): quem age também pode não ser gente — "a IA identifica", "o CI verifica", "o robô manda"
      var RE_MAQUINA = (globalThis.__desligarFala || {})[42] ? /^$/ : /^(?:ia|ci|robo|bot|chatbot)$/;
      // (30/11, T9) cargo fora da lista, reconhecido pela terminação de quem faz ("padeiro", "bibliotecária", "escrevente",
      // "embalador"): só vale se aparecer pelo menos duas vezes como sujeito logo antes do verbo.
      var RE_AGENTE = /^[a-z]{3,}(?:eir[oa]|ari[oa]|ista|dor[a]?|tor[a]?|ente|ante|iao)$/;
      var NAO_AGENTE = /^(?:dinheiro|primeir[oa]|terreiro|horario|calendario|formulario|armario|cenario|comentario|salario|diario|inventario|questionario|banheiro|chuveiro|parceir[oa]|cadeira|geladeira|torneira|maneira|carteira|bandeira|feira|freezer|computador|monitor|elevador|ventilador|liquidificador|setor|valor|interior|exterior|motor|cliente|paciente|doente|parente|presidente|gente|frente|corrente|semente|mente|ambiente|quente|resultante|restante|instante|bastante|amante|feijao|cartao|balcao|caminhao|pao|mao|chao|sabao|botao|portao|colchao|limao|algodao|regiao|reuniao|opiniao|uniao)$/;
      var vezesAgente = {};
      if (!globalThis.__semAgente) for (var j0 = 0; j0 + 2 < w.length; j0++) {
        if (!/^[oa]$/i.test(w[j0]) || !inicioOracao(j0)) continue;
        var p0 = norm(w[j0 + 1]);
        if (RE_AGENTE.test(p0) && !NAO_AGENTE.test(p0) && verboEm(j0 + 2)) vezesAgente[p0] = (vezesAgente[p0] || 0) + 1;
      }
      // "o executor do contrato" em algum ponto do texto: o cargo é composto, fica com o modelo
      for (var j1 = 0; j1 + 1 < w.length; j1++)
        if (vezesAgente[norm(w[j1])] && /^(de|da|do|das|dos)$/i.test(w[j1 + 1])) vezesAgente[norm(w[j1])] = 0;
      for (var j = 0; j + 2 < w.length; j++) {
        if (!/^[oa]$/i.test(w[j]) || !inicioOracao(j)) continue;
        var pal = w[j + 1];
        if (!(RE_CARGO.test(norm(pal)) || RE_MAQUINA.test(norm(pal)) || vezesAgente[norm(pal)] >= 2) || !verboEm(j + 2)) continue;
        // "a técnica de enfermagem", "o médico da equipe": cargo composto, quem lê é o modelo
        if (!globalThis.__cargoComposto && /^(de|da|do|das|dos)$/i.test(w[j + 2] || "")) continue;
        // "a pilha que a enfermagem deixou": oração relativa, não é quem faz o passo
        if (!globalThis.__cargoRelativa && j > 0 && /^que$/i.test(w[j - 1])) continue;
        if (achados.some(function (x) { return norm(x.c) === norm(pal); })) continue;
        achados.push({ v: pal, c: pal.charAt(0).toUpperCase() + pal.slice(1), cargo: true });
      }
    }
    return achados;
  }

  /* Fala transcrita: tira o que é só conversa antes de ler — a abertura ("Bom, vou descrever como funciona o pedido de
     material."), as frases soltas ("Feito.", "Pronto.", "Acho que é isso.") e o fecho grudado na última frase. A abertura,
     quando diz o assunto, vira o título. */
  var RE_ABERTURA = /^(?:(?:bom|então|entao|tá|ta|ok|olha|oi|gente|pessoal|tudo bem)[,.!]?\s+)*(?:eu\s+)?(?:vou|vamos|deixa eu|deixe-me|deixa eu te|quero|preciso|a gente vai|agora vou|eu vou)\s+(?:te\s+|lhe\s+|vos\s+)?(?:descrever|contar|explicar|ditar|falar|gravar|mostrar|passar|relatar|detalhar)\b\s*(?:aqui\s+|pra você\s+|pro celular\s+)?(.*)$/i;
  var RE_ASSIM = /^(?:(?:bom|então|entao|tá|ta|ok)[,.]?\s+)*(.{3,90}?)\s*,?\s+(?:funciona|é|fica|foi|acontece|se faz)\s+(?:mais ou menos\s+)?assim\s*[.:!]?$/i;
  var RE_SOLTA = /^(?:e\s+)?(?:feito|pronto|beleza|tá|ta|ok|é isso|é isso aí|e é isso|acho que é isso|é só isso|só isso|terminou|acabou|fim|termina aí|é isso, termina aí|pronto, é isso|tá, é isso|beleza, é isso|é isso, boa noite|ponto|ponto final|vírgula)[.!,]?$/i;
  var RE_FECHO = /,?\s*(?:e\s+)?(?:(?:acho que|então|pronto|tá|beleza)[,]?\s+)?(?:é isso|é só isso)(?:\s+aí)?(?:,\s*(?:termina|acaba)\s+aí)?\s*[.!]?$/i;
  /* Transcrição sem pontuação ("a vera avisa o rogério e o rogério liga pro bento e aí o bento vem olhar e daí se for…"):
     põe ponto antes dos conectores de fala, para cada ação ficar numa frase. Só age quando quase não há ponto no texto. */
  var RE_CONECTOR_FALA = /\s+(e aí|e daí|e então|e depois|aí depois|daí|aí|então|depois disso)\s+(?=\S)/gi;
  function corrida(t) {
    t = String(t); var pal = t.split(/\s+/).length, pontos = (t.match(/[.!?;]/g) || []).length;
    return !(pal < 25 || pal / (pontos + 1) < 22 || t.split("\n").filter(function (l) { return l.trim(); }).length > 3);
  }
  function pontuar(texto, ja) {
    var t = String(texto);
    if (!(ja || corrida(t))) return t;
    t = t.replace(RE_CONECTOR_FALA, ". ");
    // "… e o rogério liga …" / "… e a atendente pesa …": outra pessoa fazendo outra coisa
    t = t.replace(/\s+e\s+(?=(?:o|a|os|as|ele|ela|eles|elas|eu|a gente)\s)/gi, ". ");
    t = t.replace(/(^|[.!?]\s+)([a-zà-ÿ])/g, function (m0, p1, l) { return p1 + l.toUpperCase(); });
    return t;
  }
  /* Fala reportada que é só conversa: "Ela fala, mãe, eu vou verificar.", "Ele diz, claro, já te trago." — some. Já
     "ela me responde…" e "ele pergunta se…" ficam (costumam ser passos). */
  var RE_FALA_SOLTA = /^(?:(?:e|aí|ai|daí|dai|então|entao)\s+)?(?:(?:o|a)\s+)?(?:[\wÀ-ÿ]+\s+){0,3}?(?:me\s+|lhe\s+|te\s+)?(?:fala|falou|falo|diz|disse|digo)\s*[,:]/i;
  /* "…se despede deles na porta", "a Bia se veste sozinha": "se" de verbo reflexivo, não de condição. Vira "despede-se",
     sem o "se" ("despede deles", "veste sozinha") antes de ler, para não nascer uma decisão. Só com verbos que quase sempre são reflexivos nesse uso. */
  var REFLEXIVOS = { despedir: 1, vestir: 1, sentar: 1, levantar: 1, apresentar: 1, deitar: 1, acomodar: 1, arrumar: 1, trocar: 1,
    dirigir: 1, encaminhar: 1, identificar: 1, retirar: 1, ajoelhar: 1, enxugar: 1, pentear: 1, maquiar: 1, barbear: 1, despir: 1,
    lembrar: 1, esquecer: 1, preocupar: 1, acalmar: 1, deslocar: 1, ausentar: 1, posicionar: 1, recolher: 1, juntar: 1, reunir: 1,
    alimentar: 1, hidratar: 1, aquecer: 1, alongar: 1, banhar: 1, refrescar: 1, informar: 1, inscrever: 1, cadastrar: 1, matricular: 1 };
  function semSeReflexivo(texto, livre, modelo) {
    return String(texto).replace(/(^|[\s,;])(se|Se)\s+([a-zà-ÿ]+)\b/g, function (m0, antes, se, v) {
      if (/r$/.test(v) || !/(a|e|am|em)$/.test(v)) return m0;      // "se tiver", "se for": condição
      var r = v.replace(/(am|em|a|e)$/, ""), inf = livre.infinitivo(modelo, v);
      if (!(inf && REFLEXIVOS[inf]) && !REFLEXIVOS[r + "ar"] && !REFLEXIVOS[r + "er"] && !REFLEXIVOS[r + "ir"]) return m0;
      // tira o "se": "despede deles na porta" (o leitor não conhece a forma "despede-se")
      return antes + (se === "Se" ? v.charAt(0).toUpperCase() + v.slice(1) : v);
    });
  }
  /* Siglas que a transcrição escreve em minúscula ou pelo som ("a ubs", "a gêof", "lança no sei", "o pec"). */
  var SIGLAS = [[/\b(ubs|ubss)\b/g, function (m) { return m.toUpperCase(); }], [/\b(diraps|dir apps|dirapis)\b/g, "DIRAPS"],
    [/\b(geof|gêof|gêop|geop|gê-o-efe)\b/g, "GEOF"], [/\bgapaps\b/g, "GAPAPS"], [/\b(pec|peque)\b(?!\w)/g, "PEC"],
    [/\b(no|o|pelo|do|ao|pro|via)\s+sei\b/g, "$1 SEI"], [/\b(do|o|no|pelo|cartão do)\s+sus\b/g, "$1 SUS"],
    [/\b(é[- ]sus|e-sus|esus)\b/g, "e-SUS"], [/\bcaps\b/g, "CAPS"], [/\bneps\b/g, "NEPS"], [/\bsamu\b/g, "SAMU"],
    [/\b(a|na|da|pra|para a)\s+upa\b/g, "$1 UPA"], [/\b(almocharifado|almoxerifado|almoxarifadu)\b/gi, "almoxarifado"]];
  function siglas(t) { SIGLAS.forEach(function (r) { t = t.replace(r[0], r[1]); }); return t; }
  /* Entrevista gravada: a 1ª frase é a pergunta de quem grava ("Então conta pra mim mãe como é que funciona da hora que a
     senhora decide que vai fazer um almoço de domingo…"). Não é passo: sai do texto, dá o título ("Almoço de domingo") e,
     quando chama quem responde ("mãe", "seu Zé", "Ana"), dá o nome da raia de quem narra. */
  var PARENTES = "pai|mãe|mae|tio|tia|avó|avô|vó|vô|vovó|vovô|vovo|filho|filha|marido|esposa|irmão|irmã|vizinho|vizinha|sogra|sogro|cunhado|cunhada|madrinha|padrinho|chefe|patroa|patrão|esposo";
  var RE_PARENTE = new RegExp("^(" + PARENTES + ")$", "i");
  // o pedido abre a fala (até 3 palavras antes) e é dirigido a alguém: "conta pra mim", "me explica", "explica aí"
  var RE_PEDE_RELATO = /^(?:[A-Za-zÀ-ÿ]+[,]?\s+){0,3}?(?:(?:me|nos)\s+(?:conta|conte|explica|explique|descreve|descreva|diz|diga|fala|fale)|(?:conta|conte|explica|explique|descreve|descreva|fala|fale|diz|diga)\s+(?:(?:pra|para)\s+(?:mim|gente|nós|a gente)|aqui|aí|ai)(?![A-Za-zÀ-ÿ]))/i;
  var RE_VOCE = /(?:^|\s)(?:você|voce|cê|a senhora|o senhor|vocês)(?![A-Za-zÀ-ÿ])/i;
  function entrevista(texto) {
    var t = String(texto).replace(/^\s+/, ""), m = /^([^.?!\n]{8,400}[.?!])(\s+|$)/.exec(t);
    if (!m) return null;
    var f = m[1], resto = t.slice(m[0].length);
    if (resto.split(/\s+/).filter(Boolean).length < 15) return null;
    if (!(RE_PEDE_RELATO.test(f) && /(?:^|\s)(?:como|o que|qual|quando)\s/i.test(f)) && !(/\?$/.test(f) && RE_VOCE.test(f) && /(?:^|\s)(?:como|o que)\s/i.test(f))) return null;
    var narrador = "", v = /\b(?:pra|para)\s+mim,?\s+(?:a\s+|o\s+|dona\s+|seu\s+)?([A-Za-zÀ-ÿ]+)(?![A-Za-zÀ-ÿ])/i.exec(f) || /^(?:(?:então|entao|bom|e|aí|ai)[,]?\s+)*([A-Za-zÀ-ÿ]+),\s/i.exec(f);
    if (v) {
      var w = v[1], n = norm(w);
      if (RE_PARENTE.test(n)) narrador = cap(n === "mae" ? "mãe" : w.toLowerCase());
      else if (/^[A-ZÀ-Ý][a-zà-ÿ]{2,}$/.test(w) && !NAO_PESSOA.test(n) && !/^(como|conta|explica)$/.test(n)) narrador = w;
    }
    var titulo = "", a = /\b(?:fazer|faz|preparar|prepara|organizar|organiza|montar|monta|arrumar|arruma)\s+(?:um|uma|o|a|os|as)\s+(.{3,40}?)(?=\s+(?:até|desde|quando|e|pra|para)(?![A-Za-zÀ-ÿ])|[.?!,]|$)/i.exec(f);
    if (a) titulo = cap(a[1].trim());
    else { var c = /\bcomo\s+(?:é\s+que\s+)?(?:funciona|é|se faz|você faz|a senhora faz)\s+(?:o|a|os|as)\s+(.{3,40}?)(?=[.?!,]|\s+(?:da|desde|até)\s|$)/i.exec(f); if (c) titulo = cap(c[1].trim()); }
    return { texto: t.slice(m[0].length), titulo: titulo, narrador: narrador };
  }
  /* "peço pro seu pai bater", "vou pedir pra Rebeca trazer o bolo": quem faz é a pessoa a quem se pede. Vira "Pai bater…"
     (frase nova), para o passo cair na raia dela. Se logo depois a fala já diz que a pessoa fez ("Peço pra ela trazer. Ela
     traz."), o pedido fica como está — é passo de quem pede. Parentes com "seu/meu" viram nome ("Pai"). */
  // só quem narra pedindo ("peço", "vou pedir"): "ela pede pro ACS fazer a busca" é um passo só, da enfermeira
  var RE_PEDIDO = new RegExp("\\b(?:eu\\s+)?(?:vou\\s+(?:ter\\s+que\\s+)?|tenho\\s+que\\s+|a gente\\s+)?(?:peço|pedi|pedimos|pedir|pede)\\s+(?:pro|pra|para\\s+o|para\\s+a|para|ao|à)\\s+(?:(?:o|a)\\s+)?(?:(?:seu|sua|meu|minha|teu|tua|nosso|nossa)\\s+(" + PARENTES + ")|([A-ZÀ-Ý][a-zà-ÿ]{2,}))\\s+([a-zà-ÿ]+r)\\b", "gi");
  // "bater" -> "bate", "trazer" -> "traz": o leitor treinado reconhece passo pelo verbo conjugado
  var IRREG3 = { trazer: "traz", fazer: "faz", dizer: "diz", ir: "vai", ter: "tem", vir: "vem", ver: "vê", dar: "dá", "pôr": "põe", por: "põe", ler: "lê", ouvir: "ouve", pedir: "pede", medir: "mede", seguir: "segue", conseguir: "consegue", subir: "sobe", sair: "sai", cair: "cai", trair: "trai", querer: "quer", poder: "pode", saber: "sabe", caber: "cabe", buscar: "busca" };
  function presente3(v) {
    var n = v.toLowerCase();
    if (IRREG3[n]) return IRREG3[n];
    if (/air$/.test(n)) return n.replace(/ir$/, "i");
    return n.replace(/ar$/, "a").replace(/er$/, "e").replace(/ir$/, "e");
  }
  function pedidos(texto, livre, modelo) {
    return String(texto).replace(RE_PEDIDO, function (m0, par, nome, verbo, pos, todo) {
      if (!livre.infinitivo(modelo, verbo)) return m0;
      if (/^pede\s/i.test(m0.trim()) || (/^(?:eu\s+)?pedir\s/i.test(m0.trim()))) return m0;      // "ela pede…", "pedir pro…" sem quem
      if (/(^|[\s.,;])(?:ela|ele|eles|elas|[A-ZÀ-Ý][a-zà-ÿ]+)\s+(?:vai|tem que)\s*$/.test(todo.slice(Math.max(0, pos - 30), pos) + (/^(?:vou|tenho)/i.test(m0) ? "" : ""))) return m0;
      var quem = par ? cap(norm(par) === "mae" ? "mãe" : par.toLowerCase()) : nome;
      if (nome && NAO_PESSOA.test(norm(nome))) return m0;
      // a fala já conta, logo adiante, o que a pessoa fez: "Ela traz." / "…aí ela faz o bolo" / "aí o Tiago traz" / "Ele
      // fala, pode deixar" — então o pedido é passo de quem pede e quem faz já tem os passos dele
      var depois = todo.slice(pos + m0.length, pos + m0.length + 160), raizV = norm(verbo).slice(0, Math.max(3, verbo.length - 3));
      if (new RegExp("(?:^|[\\s.,;!?])(?:ela|ele|" + reEsc(norm(quem)) + ")\\s+(?:me\\s+|ja\\s+|so\\s+|tambem\\s+)?" + reEsc(raizV)).test(norm(depois))) return m0;
      var prox = /^[^.!?]*?[.!?,;]?\s*(?:(?:e|ai|dai|entao|depois)\s+)*(?:o\s+|a\s+)?(\S+)\s+(?:me\s+|ja\s+|so\s+)?(\S+)/.exec(norm(depois).replace(/^[^.!?,;]*/, ""));
      if (prox && (prox[1] === norm(quem) || /^(ela|ele)$/.test(prox[1])) && livre.infinitivo(modelo, prox[2].replace(/[^a-z]/g, ""))) return m0;
      // o pedido fica com quem pede; o que foi pedido vira passo de quem faz: "peço pro Pai. Pai bater…"
      var pede = m0.slice(0, m0.length - verbo.length).replace(/\s+(?:(?:seu|sua|meu|minha|teu|tua|nosso|nossa)\s+)?\S+\s*$/i, "");
      return pede + " " + quem + ". " + quem + " " + presente3(verbo);
    });
  }
  /* Fala corrida sem ponto ("…com palpite da comida procuro na dispensa e procuro na geladeira o que tem…"): cada verbo
     de quem narra (1ª pessoa do singular: "procuro", "pego", "cozinho") começa uma ação nova. Põe ponto antes dele (e
     antes do "eu" que o acompanha). Só em trecho longo sem ponto, como o de pontuar(). */
  var ANTES_NAO_QUEBRA = /^(eu|que|se|nao|não|me|te|lhe|ja|já|tambem|também|so|só|o|a|os|as|um|uma|de|do|da|dos|das|no|na|nos|nas|pro|pra|pro|ao|à|com|sem|em|por|pelo|pela|seu|sua|meu|minha|vou|vai|vamos|quando|onde|como|porque|mas|ou|isso|esse|essa|este|esta|mais|muito|bem|tá|ta|é|e|ser|estar|fica|ficar|pode|era|foi|sem|tipo|cada|todo|toda|aí|ai|daí|dai|então|entao|depois|logo)$/i;
  function quebrarFala(texto, livre, modelo) {
    var t = String(texto);
    var w = t.split(/(\s+)/);
    for (var i = 2; i < w.length; i += 2) {
      var x = w[i], n = x.toLowerCase().replace(/[^a-zà-ÿ]/g, "");
      if (!/(o|ço)$/.test(n) || n.length < 3 || /[.,;:!?]$/.test(w[i - 2])) continue;
      var inf = livre.infinitivo(modelo, n);
      if (!inf || norm(inf) === norm(n)) continue;
      var ant = w[i - 2].toLowerCase().replace(/[^a-zà-ÿ]/g, ""), k = i;
      if (ant === "eu") { k = i - 2; ant = (w[i - 4] || "").toLowerCase().replace(/[^a-zà-ÿ]/g, ""); if (/[.,;:!?]$/.test(w[i - 4] || "")) continue; }
      var tiraE = false;
      if (ant === "e") { k -= 2; tiraE = true; ant = (w[k - 2] || "").toLowerCase().replace(/[^a-zà-ÿ]/g, ""); if (/[.,;:!?]$/.test(w[k - 2] || "")) continue; }
      else if (ANTES_NAO_QUEBRA.test(ant)) continue;
      if (k < 2 || !ant) continue;
      // pelo menos 3 palavras desde o último ponto ("No fim. Eu mando" não), e nada de separar a condição do que ela manda
      // fazer ("se estiver mais de mil reais eu espero")
      var desde = [], z = k - 2;
      while (z >= 0 && desde.length < 12) { if (w[z]) { desde.push(w[z].toLowerCase().replace(/[^a-zà-ÿ]/g, "")); if (/[.!?;]$/.test(w[z - 2] || ".")) break; } z -= 2; }
      if (desde.length < 3 || desde.some(function (p) { return /^(se|senao|senão|caso|quando|enquanto|porque|pra|para)$/.test(p); })) continue;
      if (tiraE) { w[k] = ""; w[k + 1] = ""; }
      w[k - 2] = w[k - 2].replace(/[,]?$/, ".");
      var j = k; while (j < w.length && !w[j]) j += 2;
      if (w[j]) w[j] = w[j].charAt(0).toUpperCase() + w[j].slice(1);
    }
    return w.join("").replace(/\s{2,}/g, " ");
  }
  /* "eu eu uso", "o o pedido": repetição de fala */
  function semGaguejo(t) { return String(t).replace(/(?<![A-Za-zÀ-ÿ])(?:vou|vai|fui|foi)\s+e\s+(?=[a-zà-ÿ])/gi, "").replace(/(?<![A-Za-zÀ-ÿ])([A-Za-zÀ-ÿ]+)(\s+\1(?![A-Za-zÀ-ÿ]))+/g, function (m0, w) { return /^(que|tá|ta|né|não|nao)$/i.test(w) ? m0 : w; }); }
  /* Pergunta que abre a gravação sem ser dirigida a ninguém: "Como é que eu faço a finalização do meu cabelo?",
     "Como é o processo para eu pegar minha bicicleta?", "Como eu faço para escolher um local…?" — vira o título. */
  var RE_PERGUNTA_ABERTURA = /^(?:(?:bom|então|entao|tá|ta|ok)[,.]?\s+)*(?:e\s+)?como\s+(?:é\s+que\s+|que\s+)?(?:(?:eu|a gente|nós|se|você|vocês)\s+)?(?:faço|faz|fazemos|é|funciona|foi|fica|acontece)\s+(?:o\s+processo\s+|o\s+passo\s+a\s+passo\s+)?(?:(?:para|pra)\s+(?:eu\s+|a gente\s+|nós\s+)?)?(.{3,120}?)\s*\?$/i;
  /* "eu preciso decidir", "eu quero andar", "você precisa esperar", "consigo dirigir", "tem que ir": o auxiliar sai e o
     verbo principal fica conjugado ("decide", "anda", "espera"), que é como o leitor treinado reconhece um passo. */
  var RE_AUXILIAR = /(?<![A-Za-zÀ-ÿ])(?:preciso|precisa|precisamos|precisam|quero|quer|queremos|querem|consigo|consegue|conseguimos|conseguem|tenho que|tem que|temos que|têm que|tenho de|tem de|posso|podemos|devo|deve|devemos|vou ter que|vai ter que|vamos ter que)\s+(?:agora\s+|então\s+|já\s+|só\s+|também\s+|sempre\s+)?([a-zà-ÿ]+(?:ar|er|ir|or|ôr|pôr))(?![A-Za-zÀ-ÿ])/gi;
  function semAuxiliar(texto, livre, modelo) {
    return String(texto).replace(RE_AUXILIAR, function (m0, v) {
      var n = norm(v);
      if (/^(ser|estar|ter|haver|ficar|parecer)$/.test(n)) return m0;      // "precisa estar molhado": não é passo
      if (livre.infinitivo(modelo, v) !== n) return m0;
      return presente3(v);
    });
  }
  /* ", Jorge pegou uma parte" / "Eu fiz algumas perguntas, Jorge fez também": outra pessoa começando a agir no meio da
     frase vira frase nova, para não grudar no passo anterior. Só para quem já foi reconhecido como pessoa. */
  function quebrarAntesDePessoa(texto, gente, livre, modelo) {
    gente.forEach(function (n) {
      // (30/11, T9) "e, por último, a dona Neide liga": artigo E título juntos ("a dona", "o seu") também valem
      var re = new RegExp(",\\s+((?:(?:o|a)\\s+)?(?:seu|dona|tia|tio)\\s+|(?:o|a)\\s+)?(" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")\\s+([a-zà-ÿ]+)", "g");
      texto = texto.replace(re, function (m0, art, nome, v) {
        if (DEPOIS_NAO_VERBO.test(v) || !livre.infinitivo(modelo, v)) return m0;
        if (art && globalThis.__tituloVelho && /\s\S+\s+$/.test(art)) return m0;
        // (30/11) cap() tira o espaço: era "Omotorista", "AMarta" e a pessoa deixava de ser reconhecida
        return ". " + (art ? (globalThis.__artigoColado ? cap(art) : cap(art) + " ") : "") + nome + " " + v;
      });
    });
    return texto;
  }
  /* Jeitos de falar que o Whisper transcreve e o leitor não entende (gravação do Grupo Condutor, 29/11):
     - ponto no meio da frase: "precisa da data. que foi determinada" → junta (frase nova não começa com minúscula);
       frase solta começando com "que" sai;
     - conector de abertura: "Primeiro de tudo", "Antes de tudo", "Na sequência", "a primeira coisa que a gente faz é";
     - "a gente da DIRAPS", "nós da equipe" → "a gente" (é quem narra);
     - "pode acontecer da gente se articular" → "a gente se articula". */
  var RE_CONECTOR_INICIO = /(^|[.!?]\s+|,\s*)(?:e\s+)?(?:então,?\s+)?(?:primeiro de tudo|antes de tudo|antes de mais nada|na sequência|em sequência|logo em seguida|a primeira coisa que (?:a gente|eu|nós) (?:faz|faço|fazemos) é|o primeiro passo é|a primeira coisa é)\s*,?\s+/gi;
  function falaWhisper(texto, livre, modelo) {
    var t = String(texto), DESL = (typeof globalThis !== "undefined" && globalThis.__desligarFala) || {};
    function ehInf(v) { var n = norm(v); return !!IRREG3[n] || (/(ar|er|ir|or)$/.test(n) && livre.infinitivo(modelo, v) === n); }
    // frase solta que é só oração relativa ("…da data. que foi determinada na reunião anterior.") sai inteira
    if (!DESL[1]) t = t.replace(/([.!?])\s+que\s[^.!?]*[.!?]/g, "$1");
    // 23 (F1, falas dela, 30/11): abertura da fala — "Agora eu vou explicar para você o processo de…" — não é passo
    if (!DESL[23]) t = t.replace(/(^|[.!?]\s+)(?:bom,?\s+|então,?\s+)?(?:agora,?\s+)?(?:eu\s+)?vou\s+(?:te\s+|lhe\s+)?(?:explicar|contar|falar|mostrar|descrever)\s[^.!?]*[.!?]\s*/gi, "$1");
    // 24: "Ela se esconde debaixo da mesa" — "se" depois do sujeito é pronome, não condição ("ela se tiver" fica)
    if (!DESL[24]) t = t.replace(/(?<![A-Za-zÀ-ÿ])(ela|ele|elas|eles)\s+se\s+(?![a-zà-ÿ]*(?:r|rem)(?![A-Za-zÀ-ÿ]))(?=[a-zà-ÿ])/gi, "$1 ");
    // 26: "O Jorge, por sua vez, vai secar…" — o aposto atrapalha achar a pessoa
    if (!DESL[26]) t = t.replace(/,\s*(?:por sua vez|por outro lado|também)\s*,\s*/gi, " ");
    // 27: "Eu ou Jorge, a gente lava…" — quem faz é "a gente"
    if (!DESL[27]) t = t.replace(/(^|[.!?]\s+)(?:eu ou (?:o |a )?[A-ZÀ-Ú][a-zà-ÿ]+|(?:o |a )?[A-ZÀ-Ú][a-zà-ÿ]+ ou eu),\s+(?=a gente|nós)/gi, "$1");
    // 28: "Quem coleta são as técnicas de enfermagem" → "As técnicas de enfermagem coletam"
    if (!DESL[28]) t = t.replace(/(^|[.!?]\s+)quem\s+([a-zà-ÿ]+[ae])\s+(são|é)\s+((?:os|as|o|a)\s+[^.,;!?]+)/gi, function (m0, p1, v, ser, quem) {
      return livre.infinitivo(modelo, v) ? p1 + quem.charAt(0).toUpperCase() + quem.slice(1) + " " + v + (ser.toLowerCase() === "são" ? "m" : "") : m0; });
    // 29: "vão ser analisadas" → "são analisadas" (passiva com ir)
    if (!DESL[29]) t = t.replace(/(?<![A-Za-zÀ-ÿ])(vão|vai)\s+ser\s+(?=[a-zà-ÿ]+(?:ad|id)[oa]s?(?![A-Za-zÀ-ÿ]))/gi, function (m0, ir, pos, s) { return /(?:que|não)\s+$/i.test(s.slice(Math.max(0, pos - 5), pos)) ? m0 : /ão$/i.test(ir) ? "são " : "é "; });
    // 25: "entra em contato se certificando de que…" — "se" antes de gerúndio é pronome
    if (!DESL[25]) t = t.replace(/(?<![A-Za-zÀ-ÿ])se\s+(?=[a-zà-ÿ]{3,}ndo(?![A-Za-zÀ-ÿ]))/gi, "");
    // "é pesquisar. O local onde…" → "é pesquisar o local onde…" (antes de pôr maiúsculas)
    // (testado em 29/11: emendar "pesquisar. O local" não mudou as gravações e tirou 0,5 da validação cruzada; desligado)
    // (testado em 29/11: juntar toda frase que continua em minúscula piorou o R7-007; ficou só o caso do "que" acima)
    if (!DESL[4]) t = t.replace(RE_CONECTOR_INICIO, function (m0, antes) { return antes; });
    if (!DESL[5]) t = t.replace(/(^|[.!?]\s+)([a-zà-ÿ])/g, function (m0, p1, l) { return p1 + l.toUpperCase(); });
    if (!DESL[6]) t = t.replace(/(?<![A-Za-zÀ-ÿ])((?:[EeAa]\s+)?(?:a gente|nós))\s+d[aoe]s?\s+[A-ZÀ-Ý][\wÀ-ÿ]*(?:\s+[A-ZÀ-Ý][\wÀ-ÿ]*)?/g, "$1");
    // (testado em 29/11: "começa a dar" → "dá" piorou a prosa longa real; desligado)
    if (!DESL[8]) t = t.replace(/(?<![A-Za-zÀ-ÿ])pode acontecer\s+(?:da\s+gente|de\s+a\s+gente|de\s+nós|de\s+eu)\s+(se\s+)?([a-zà-ÿ]+r)(?![A-Za-zÀ-ÿ])/gi, function (m0, se, v) {
      return ehInf(v) ? "a gente " + (se || "") + presente3(v) : m0;
    });
    // (festa, 29/11) "Primeiro, é importante definir a data", "precisa quantificar a comida": no COMEÇO da frase (ou logo
    // depois de um conector), o modal impessoal sai e o verbo fica conjugado. Só aí: no meio da frase isso piorou outras provas.
    // (GPT, 29/11) "experimenta os dois pés, quer dizer, os dois tênis": a correção substitui as últimas palavras antes dela
    // (tantas quantas tem a correção, até 5); "quer dizer"/"ou melhor"/"digo" só — "aliás" fica (ela usa aliás somando coisa).
    if (!DESL[13]) t = t.replace(/([^,.;!?]+),\s*(?:quer dizer|ou melhor|digo),\s*([^,.;!?]+)/gi, function (m0, antes, corr) {
      var c = corr.trim().split(/\s+/), a = antes.split(/(\s+)/), n = Math.min(c.length, 5), tira = 0;
      for (var i = a.length - 1; i >= 0 && tira < n; i--) { if (/\S/.test(a[i])) tira++; a.splice(i, 1); }
      return a.join("").replace(/\s*$/, " ") + corr.trim();
    });
    // "Caso contrário a comissão descreve…" sem vírgula: põe a vírgula, para virar o ramo "Não" e não uma pergunta
    if (!DESL[15]) t = t.replace(/(^|[.!?;]\s+)(caso contrário|do contrário|senão)\s+(?=[a-zà-ÿ])/gi, "$1$2, ");
    // "Nos dois casos o almoxarife guarda…", "De um jeito ou de outro, eu mando…": é a volta ao fluxo principal depois de uma decisão
    if (!DESL[18]) t = t.replace(/(^|[.!?;]\s+)(?:e\s+)?(?:aí,?\s+)?(nos dois casos|em qualquer caso|em todo caso|de todo jeito|de qualquer jeito|de qualquer forma|seja como for|de um jeito ou de outro)\s*,?\s+/gi, "$1Depois, ");
    if (!DESL[9]) t = t.replace(/(^|[.!?;]\s+)((?:(?:primeiro|depois|aí|ai|então|entao|além disso|por último|e)[,]?\s+)?(?:(?:você|a gente|eu|nós)\s+)?)(?:é importante|é preciso|é necessário|precisa|preciso|precisamos|tem que|temos que|tenho que)\s+([a-zà-ÿ]+r)(?![A-Za-zÀ-ÿ])/gi, function (m0, p1, p2, v) {
      return ehInf(v) ? p1 + p2 + presente3(v) : m0;
    });
    // "fique esperando as pessoas chegarem", "fica olhando a fila": ficar + gerúndio → o verbo do gerúndio
    if (!DESL[10]) t = t.replace(/(?<![A-Za-zÀ-ÿ])(?:fique|fica|fico|ficamos|ficar)\s+([a-zà-ÿ]+)(ando|endo|indo)(?![A-Za-zÀ-ÿ])/gi, function (m0, r, g) {
      var v = r + (g === "ando" ? "ar" : g === "endo" ? "er" : "ir");
      return ehInf(v) ? presente3(v) : m0;
    });
    // 19 (T8, 30/11): frase inteira de comentário na fala — "Geralmente o pessoal quer sábado", "Não precisa ficar
    // discutindo…", "Isso dá um trabalho danado…", "Parece muita coisa mas é rapidinho" — não é passo nem decisão.
    if (!DESL[19] && /(?:^|[^A-Za-zÀ-ÿ])(?:eu|a gente|você|né|tá)(?![A-Za-zÀ-ÿ])/i.test(t))
      t = t.replace(/(^|[.!?]\s+)(?:(?:mas|e|aí|então),?\s+)?(?:geralmente|normalmente|não precisa|não adianta|isso (?:dá|evita|cansa|ajuda|é)|parece|a ideia (?:é|era)|nossa|tem gente que|é basicamente|é mais pra|assim ninguém)\b[^.!?]*[.!?]/gi, "$1");
    // 20 (T9, 30/11): "Se a mancha saiu, … Agora, se a mancha não saiu, ela passa…", "Mas se a mensalidade tiver atrasada, …":
    // depois de uma decisão, a frase que abre com "mas se"/"agora, se"/"já se" é o outro lado da mesma pergunta → "Senão, …".
    // 21 (T9, 30/11): aposto entre vírgulas logo depois de quem faz — "o Marcos, que cuida da parte de materiais, separa o
    // tecido" — sai; só quando depois da segunda vírgula vem verbo (senão o "que …" é o próprio passo: "pro farmacêutico, que confere").
    if (!DESL[21]) t = t.replace(/(\s(?:o|a|seu|dona)\s+[A-Za-zÀ-ÿ]+),\s+que\s+[^,.;!?]+,\s+([a-zà-ÿ]+)(?=\s)/g, function (m0, quem, v) {
      return !DEPOIS_NAO_VERBO.test(v) && livre.infinitivo(modelo, v) && !/(?:ar|er|ir)$/.test(v) ? quem + " " + v : m0;
    });
    // (testado em 30/11, T9: tirar o "se" de "confere se …" quando a pergunta vem na frase seguinte piorou T1-081 e T5-013; fora)
    // "E se…" abre pergunta nova; e se a decisão anterior já era o lado "se não", o "mas se" também é pergunta nova.
    if (!DESL[20]) t = t.replace(/(^|[.!?]\s+)(?:(?:mas|agora|já),?\s+)(?:quando|se)\s+([^,.!?]+),\s*/gi, function (m0, p1, cond, pos, s) {
      var ant = s.slice(0, pos).match(/(?:^|[.!?]\s+|,\s*)(?:e\s+|aí,?\s+|então,?\s+)?se\s+(\S+)/gi);
      if (!ant || /\sn[aã]o$/i.test(ant[ant.length - 1])) return m0;
      if (globalThis.__r20neg && !/(?:^|\s)(?:não|nunca|nem)\s/i.test(" " + cond + " ")) return m0;
      return p1 + "Senão, ";
    });
    return falaDela(t, livre, modelo, DESL, ehInf);
  }
  /* Rodada F1 (01/12/2026): erros vistos nas falas dela gravadas no app (vaga de internos, casamento, louça, teste do
     pezinho, software com IA). Cada regra se desliga por __desligarFala[n]. */
  function partInf(p, ehInf) {      // "guardadas" → "guardar", "recebidos" → "receber"
    var m = /^([a-zà-ÿ]+)(ad|id)[oa]s?$/i.exec(p); if (!m) return "";
    if (m[2].toLowerCase() === "ad") return ehInf(m[1] + "ar") ? (m[1] + "ar").toLowerCase() : "";
    return ehInf(m[1] + "er") ? (m[1] + "er").toLowerCase() : ehInf(m[1] + "ir") ? (m[1] + "ir").toLowerCase() : "";
  }
  function primeira(v) { var n = norm(v); return { ir: "vou", ter: "tenho", fazer: "faço", ver: "vejo", pôr: "ponho", por: "ponho", dar: "dou", trazer: "trago", dizer: "digo", ler: "leio", pedir: "peço" }[n] || v.replace(/(ar|er|ir)$/i, "o"); }
  function falaDela(t, livre, modelo, DESL, ehInf) {
    var falado = /(?:^|[^A-Za-zÀ-ÿ])(?:eu|a gente|você|né|tá|nós)(?![A-Za-zÀ-ÿ])/i.test(t);
    // 43 (Y2, 01/12): conversa de vídeo — "Eu sou a Flávia", "meu nome é…", "se inscreva no canal", "o link está na
    // descrição", "no vídeo de hoje…", "deixe seu like" — a frase inteira sai
    if (!DESL[43]) t = t.replace(/(^|[.!?]\s+)[^.!?]*(?:\b(?:eu sou (?:a|o) [A-ZÀ-Ý]|meu nome é|me chamo)|inscrev[ae]|inscrição no canal|sininho|\blike\b|curtir o vídeo|descrição (?:do|deste|desse) vídeo|link na descrição|aqui na descrição|(?:no|neste|nesse|do) vídeo de hoje|(?:neste|nesse) vídeo|(?:meu|nosso|do|no) canal\b)[^.!?]*[.!?]/gi, "$1");
    // 46 (Y2): "Hoje eu vou te ensinar…", "preciso te mostrar o que acontece…" — quem fala anunciando o que vai mostrar
    if (!DESL[46]) t = t.replace(/(^|[.!?]\s+)[^.!?]*\b(?:vou|vamos|preciso|quero)\s+(?:te|lhe|vos|para você|pra você|pra vocês|para vocês)\s+(?:mostrar|ensinar|explicar|falar|contar|dar)\b[^.!?]*[.!?]/gi, "$1");
    // 47: (testado em 01/12: "você vai clicar" → "você clica" ajudou F1 mas piorou Y2-004/009/012; tirada)
    // 44 (Y2, 01/12): pergunta retórica com palavra interrogativa — "Será que eu estou fazendo direito?", "Como é que
    // funciona?", "…e depois faz o que com isso?" — não é decisão. Pergunta de sim/não ("O paciente tem febre?") fica.
    if (!DESL[44]) t = t.replace(/(^|[.!?]\s+)(?:(?:e|mas|aí|então|tá|bom),?\s+)?[^.!?]*(?:\b(?:será que|como|qual|quais|quanto|quantos|quantas|onde|por que|porque|quem|quando|o que)\b|\bque\s+(?:tipo|horas)\b)[^.!?]*\?/gi, function (m0, p1, pos) { return pos === 0 || /\bou não\?$/i.test(m0) ? m0 : p1; });      // a 1ª frase pode ser o título ("Como é que eu faço…?")
    // 30: (testado em 01/12: "Eu quero explicar…" já sai pela RE_ABERTURA; regra tirada)
    // 31: (testado em 01/12: "O processo começa identificando…" → "A gente identifica…" não mudou nenhuma nota; tirada)
    // 32: frase de justificativa ou gosto na fala — "Isso porque a gente precisa do espaço…", "Eu gosto de frio, por isso…"
    if (!DESL[32] && falado) t = t.replace(/(^|[.!?]\s+)(?:(?:mas|e|aí|então),?\s+)?(?:(?:isso\s+)?(?:porque|pois)\s|(?:eu|a gente|nós)\s+(?:gosto|gosta|gostamos|prefiro|preferimos)\s)[^.!?]*[.!?]/gi, "$1");
    // 33: finalidade de quem narra — ", para que a gente possa ter menos trabalho" — não é passo
    if (!DESL[33] && falado) t = t.replace(/,?\s+(?:para|pra)\s+que\s+(?:a gente|eu|nós)\s+(?:possa|possamos|consiga|consigamos|tenha|tenhamos)\s[^.!?]*(?=[.!?]|$)/gi, "");
    // 34: "passo a transcrição para a IA e ela identifica as demandas" — quem recebeu passa a agir: vira frase nova com o
    // nome no lugar do pronome ("A IA identifica…"). Só na entrega ("para/pro/pra o X"); "e ele fica" não é passo.
    // (testado: separar todo "e ela <verbo>" piorou T1-006 e T7-007)
    if (!DESL[34]) t = t.replace(/(\s(?:para|pra|pro)\s+(o|a)\s+([A-Za-zÀ-ÿ]{2,}))\s+e\s+(?:ela|ele)\s+(?:também\s+|já\s+)?([a-zà-ÿ]+)(?=[\s,.;!?])/g, function (m0, antes, art, quem, v) {
      if (DEPOIS_NAO_VERBO.test(v) || !livre.infinitivo(modelo, v) || /(?:ar|er|ir)$/.test(v) || /^(?:fica|está|esta|é|tem|vai|pode)$/i.test(v)) return m0;
      return antes + ". " + cap(art) + " " + quem + " " + v;
    });
    // 35: "tem uma outra IA que revisa", "tem um porteiro que confere" → "A IA revisa", "O porteiro confere"
    if (!DESL[35]) t = t.replace(/(^|[.!?,]\s+|\se\s+)(?:aí\s+|e\s+)?(?:(?:na|no)\s+[^.!?,]{2,30}?\s+)?tem\s+(um|uma)\s+(?:outr[oa]\s+)?([A-Za-zÀ-ÿ]+)\s+que\s+(?:vai\s+)?([a-zà-ÿ]+)(?=[\s,.;!?])/gi, function (m0, p1, art, quem, v) {
      if (DEPOIS_NAO_VERBO.test(v) || !livre.infinitivo(modelo, v)) return m0;
      return p1 + (/[.!?]\s+$|^$/.test(p1) ? cap(art === "um" ? "o" : "a") : (art.toLowerCase() === "um" ? "o" : "a")) + " " + quem + " " + (/(?:ar|er|ir)$/.test(v) ? presente3(v) : v);
    });
    // 36: Whisper recomeçando a frase — "Eu passo E aí, como ela foi transcrita, eu passo a transcrição…": o pedaço antes
    // do "E aí" maiúsculo some quando o mesmo verbo volta logo depois
    if (!DESL[36]) t = t.replace(/(^|[.!?]\s+)((?:[Ee]u|[Aa] gente|[Nn]ós)\s+([a-zà-ÿ]+))\s+E\s+(?:aí|ai|daí),?\s+([^.!?]*)/g, function (m0, p1, frag, v, resto) {
      return new RegExp("(?:^|\\s)" + v + "(?![A-Za-zÀ-ÿ])", "i").test(resto) ? p1 + cap(resto) : m0;
    });
    // 37: lista de etapas na mesma frase — "Eu começo a lavar os talheres, depois eu passo para pires e copos, depois para
    // pratos maiores e por último panelas": cada item vira um passo com o mesmo verbo
    if (!DESL[37]) t = t.replace(/(^|[.!?]\s+)((?:eu|a gente|nós)\s+)(?:começo|começa|começamos)\s+(?:a|por)\s+([a-zà-ÿ]+r)\s+([^.!?]*?,\s*depois\s[^.!?]*)([.!?]|$)/gi, function (m0, p1, suj, v, resto, fim) {
      if (!ehInf(v)) return m0;
      var pedacos = resto.split(/,\s*depois\s+(?:(?:eu|a gente|nós)\s+)?(?:(?:passo|passa|passamos|vou|vai|vamos)\s+)?(?:(?:para|pra|pro)\s+)?|,?\s+e\s+por\s+último\s+|,\s*por\s+último\s+/i).filter(function (x) { return x.trim(); });
      if (pedacos.length < 2) return m0;
      var eu = /^eu/i.test(suj), forma = eu ? primeira(v.toLowerCase()) : presente3(v.toLowerCase());
      return p1 + pedacos.map(function (x, i) { return (i ? "Depois, " + suj.toLowerCase().trim() : cap(suj.toLowerCase())) + " " + forma + " " + x.trim().replace(/,$/, ""); }).join(". ") + (fim || ".");
    });
    // 40: "Nas semanas seguintes, o coordenador…" — marca de tempo no começo da frase virava decisão: é "Depois,"
    if (!DESL[40]) t = t.replace(/(^|[.!?]\s+)(?:e\s+)?(?:n[oa]s?|em|nos)\s+(?:(?:dias|semanas|meses|anos|horas|dia|semana|mês|ano)\s+(?:seguintes?|depois|após|subsequentes?)|(?:próxim[oa]s?|seguintes?)\s+(?:dias|semanas|meses|dia|semana|mês))\s*,\s*/gi, "$1Depois, ");
    // 41: (testado em 01/12: ", a escola vai homologar" → frase nova não mudou nenhuma nota; tirada)
    // 38: decisão sem "se" — "As louças que estão secas serão guardadas. As que não estiverem secas precisam ser secadas e
    // só aí guardadas." → "Se as louças estiverem secas, guarda as louças. Senão, seca as louças. Aí guarda as louças."
    if (!DESL[38]) {
      var RE_A = /(^|[.!?]\s+)(Os|As)\s+([^.!?]{2,40}?)\s+que\s+(?:estão|estiverem|estejam|ficarem|forem)\s+([a-zà-ÿ]+)\s+(?:serão|são|vão ser|precisam ser|devem ser|ficam)\s+(?:imediatamente\s+|logo\s+|já\s+|direto\s+)?([a-zà-ÿ]+)([^.!?]*)[.!?]\s*(Os|As)\s+que\s+não\s+(?:estão|estiverem|estejam|ficarem|forem)\s+\4\s+(?:serão|são|vão ser|precisam ser|devem ser)\s+([a-zà-ÿ]+)(?:\s+e\s+(?:só\s+aí|só\s+então|depois|então|aí)\s+([a-zà-ÿ]+))?([^.!?]*)([.!?]|$)/gi;
      t = t.replace(RE_A, function (m0, p1, art, coisa, estado, part1, resto1, art2, part2, part3, resto2, fim) {
        var v1 = partInf(part1, ehInf), v2 = partInf(part2, ehInf), v3 = part3 ? partInf(part3, ehInf) : "";
        if (!v1 || !v2 || (part3 && !v3)) return m0;
        var obj = art.toLowerCase() + " " + coisa;
        return p1 + "Se " + obj + " estiverem " + estado + ", " + presente3(v1) + " " + obj + resto1 + ". Senão, " + presente3(v2) + " " + obj + (v3 ? ". Aí " + presente3(v3) + " " + obj : "") + resto2 + (fim || ".");
      });
    }
    return t;
  }
  function semConversa(texto, livre, modelo, ent) {
    if (ent) texto = ent.texto;
    if (livre && modelo) texto = falaWhisper(texto, livre, modelo);
    texto = semGaguejo(texto);
    if (livre && modelo) texto = pedidos(texto, livre, modelo);
    var ehCorrida = corrida(texto);
    texto = pontuar(texto, ehCorrida);
    if (ehCorrida && livre && modelo) texto = quebrarFala(texto, livre, modelo);
    texto = siglas(texto);
    // semAuxiliar (auxiliar + infinitivo) foi testada em 29/11 e piorou rotina_real e prosa_longa_real: desligada
    // if (livre && modelo) texto = semAuxiliar(texto, livre, modelo);
    // sobras das quebras: "comprar.. Ele", "frango. Aí. Eu"
    if (ehCorrida) texto = texto.replace(/\.(\s*\.)+/g, ".").replace(/([.!?])\s+(?:Aí|Ai|Daí|Dai|Então|Entao)\.\s+/g, "$1 ");
    if (livre && modelo) texto = semSeReflexivo(texto, livre, modelo);
    var titulo = "", mudou = false;
    var linhas = String(texto).split("\n").map(function (lin, nl) {
      var frases = lin.split(/(?<=[.!?])\s+/);
      var fora = frases.filter(function (f, i) {
        var t = f.trim(), m;
        if (!t) return true;
        if (RE_SOLTA.test(t)) { mudou = true; return false; }
        if (RE_FALA_SOLTA.test(t)) { mudou = true; return false; }
        if (nl === 0 && i === 0 && (m = RE_PERGUNTA_ABERTURA.exec(t))) {
          mudou = true;
          if (!titulo) titulo = assunto(m[1]);
          return false;
        }
        if (nl === 0 && i <= 1 && (m = RE_ABERTURA.exec(t))) {
          mudou = true;
          if (!titulo) titulo = assunto(m[1]);
          return false;
        }
        if (nl === 0 && i <= 2 && (m = RE_ASSIM.exec(t)) && m[1].split(/\s+/).length <= 12) {
          mudou = true;
          if (!titulo) titulo = assunto(m[1]);
          return false;
        }
        return true;
      });
      if (fora.length) { var u = fora.length - 1, sem = fora[u].replace(RE_FECHO, "."); if (sem !== fora[u] && sem.replace(/[.\s]/g, "")) { fora[u] = sem.replace(/\s*\.\.$/, "."); mudou = true; } }
      return fora.join(" ");
    });
    return { texto: mudou ? linhas.join("\n") : texto, titulo: titulo };
  }
  /* "Eu pergunto para a Rebeca se ela tem roupas. Ela avalia o guarda-roupa. Ela separa…": o "Ela"/"Ele" que abre a
     oração antes de um verbo passa a ser o último nome de pessoa citado, para o passo cair na raia certa. Só troca quando
     há um nome de pessoa antes; com "eu" e sem nome, nada muda. */
  function trocarPronomes(texto, livre, modelo) {
    var ultimo = "", trocou = false;
    var partes = String(texto).split(/(\s+)/);
    for (var i = 0; i < partes.length; i += 2) {
      var x = partes[i], n = x.replace(/[^A-Za-zÀ-ÿ]/g, "");
      if (!n) continue;
      if (/^[A-ZÀ-Ý][a-zà-ÿ]{2,}$/.test(n) && !NAO_PESSOA.test(norm(n)) && !TITULO.test(norm(n)) && !livre.infinitivo(modelo, n) && i > 0) {
        // nome no meio da frase (não a primeira palavra, que pode ser só maiúscula de começo)
        var ant = partes[i - 2] || "";
        // 39 (F1, 01/12): "o motorista do hospital de Sobradinho passa… Ele também passa": nome depois de de/em é lugar
        if (!(globalThis.__desligarFala || {})[39] && (/^(de|do|da|dos|das|em|no|na|nos|nas)$/i.test(ant) || /^[A-ZÀ-Ý]/.test(ant) && /^(de|do|da|em|no|na)$/i.test(partes[i - 4] || ""))) continue;      // "em Planal Tin"
        // 45: (testado em 01/12: nome de site e "X do Y" fora da troca de pronome — não mudou nada / piorou T1-055; tirada)
        if (!/[.!?]$/.test(ant) && !/\n/.test(partes[i - 1] || "")) ultimo = n;
        else if (/^(seu|dona|tia|tio)$/i.test(ant.replace(/[^A-Za-zÀ-ÿ]/g, ""))) ultimo = n;
      }
      if (!ultimo || !/^(ela|ele)$/i.test(n)) continue;
      var antes = partes[i - 2] || "", inicio = i === 0 || /[.!?;:,]$/.test(antes) || /\n/.test(partes[i - 1] || "") || /^(e|aí|ai|daí|dai|então|depois)$/i.test(antes);
      if (!inicio) continue;
      var k = i + 2;
      while (partes[k] && /^(me|se|lhe|te|nos|já|também|não|só)$/i.test(partes[k])) k += 2;
      var v = (partes[k] || "").replace(/[,.;:!?]+$/, "");
      if (!v || !/^[a-zà-ÿ]/.test(v) || DEPOIS_NAO_VERBO.test(v) || !livre.infinitivo(modelo, v)) continue;
      partes[i] = x.replace(/^(ela|ele)/i, ultimo); trocou = true;
    }
    return trocou ? partes.join("") : texto;
  }
  function assunto(s) {
    s = String(s || "").replace(/[.:!,\s]+$/, "")
      .replace(/^(?:como\s+(?:é|funciona|foi|fica|faz|se faz|eu faço|a gente faz)\s+|o\s+passo\s+a\s+passo\s+(?:d[oa]s?\s+|pra\s+|para\s+)?|o\s+caminho\s+d[oa]\s+|a\s+rotina\s+d[oa]\s+)/i, "")
      .replace(/\s+(?:funciona|é|fica)\s+assim$/i, "").replace(/\s*,?\s*(?:pra|para)\s+(?:você|vocês|quem)\b.*$/i, "");
    if (!s || s.split(/\s+/).length > 10) return "";
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function lerLivre(texto, leitor, treino, livre, modeloTodo, extraOpc) {
    // fala longa: a limpeza (verbos, pessoas, pedidos) usa o dicionário do modelo de entrevista, que conhece os verbos
    // dos lotes de fala; a leitura em si (livre.ler) escolhe o modelo sozinha a partir de modeloTodo
    var modelo = modeloTodo.entrevista && livre.falaLonga && livre.falaLonga(texto) ? modeloTodo.entrevista : modeloTodo;
    var ent = entrevista(texto), narrador = ent && ent.narrador || "";
    var limpo = semConversa(texto, livre, modelo, ent); texto = trocarPronomes(limpo.texto, livre, modelo);
    if (ent && ent.titulo) limpo.titulo = ent.titulo;
    var extras = [], gente = pessoas(texto, livre, modelo);
    // quem a entrevista chamou ("mãe") é quem narra: não vira raia à parte
    if (narrador) gente = gente.filter(function (n) { return norm(n.c) !== norm(narrador); });
    gente.forEach(function (n) { extras.push(n.cargo ? { v: n.v, c: n.c, cargo: true } : { v: n.v, c: n.c }); });
    // quem narra também é raia quando age ao lado de outras pessoas ("eu peço…", "eu levo…")
    if (gente.length) {
      var euFaz = (texto.match(/(?:^|[\s.,;!?])eu\s+(?:me\s+|já\s+|não\s+|só\s+|também\s+)?[a-zà-ÿ]+/gi) || []).filter(function (m) { return livre.infinitivo(modelo, m.trim().split(/\s+/).pop()); }).length;
      if (euFaz >= 2 || narrador) { extras.push({ v: "eu", c: narrador || "Eu" }); if (!narrador) narrador = "Eu"; }
    }
    gente = gente.map(function (n) { return n.v; });
    texto = quebrarAntesDePessoa(texto, gente, livre, modelo);
    (leitor.treino.setores || []).forEach(function (s) {
      var c = (s.nome || s.sigla).trim();
      if (s.sigla) extras.push({ v: s.sigla, c: c, sig: true });
      if (s.nome) extras.push({ v: s.nome, c: c });
    });
    var padrao = {};
    TREINO_PADRAO.palavras.forEach(function (x) { padrao[norm(x.p) + "|" + x.t] = 1; });
    var proprias = (leitor.treino.palavras || []).filter(function (x) { return !padrao[norm(x.p) + "|" + x.t]; });
    var o = {
      extras: extras.length ? extras : null,
      narrador: narrador || null,
      falaLonga: modelo !== modeloTodo,      // lido com o modelo de entrevista (o texto limpo já não parece fala longa)
      palavras: proprias.length ? function (nome) { var l = new Leitor({ palavras: proprias, setores: [] }), t = l.tipoDe(nome); return t === "tarefa" ? null : t; } : null
    };
    if (extraOpc) for (var c in extraOpc) o[c] = extraOpc[c];      // só para os testes de diagnóstico
    if (typeof globalThis !== "undefined" && globalThis.__verPessoas) console.log("PESSOAS", JSON.stringify(o.extras), "\nTEXTO", texto);
    var lido = livre.ler(modelo, texto, o);
    if (gente.length) {
      var linhas = String(texto).split("\n");
      // "Despertador toca" no começo, sem ninguém responsável: é o que dispara o processo, vira o evento de início
      var p0 = lido.itens[0], l0 = p0 && p0.u && linhas[p0.u.linha] ? linhas[p0.u.linha].trim().replace(/[.;]$/, "") : "";
      if (p0 && p0.k === "tarefa" && !p0.setor && p0.nome.split(" ").length === 1 && l0 && l0.split(/\s+/).length <= 4) { lido.inicio = cap(l0); lido.itens.shift(); }
      // "Rebeca e Jorge tomam café juntos": fica na raia do primeiro, com o nome do outro no quadro
      lido.itens.forEach(function (it) {
        var lt = it.u && linhas[it.u.linha] ? linhas[it.u.linha] : "";
        var m = /^\s*([A-ZÀ-Ý]\w+)\s+e\s+([A-ZÀ-Ý]\w+)\b/.exec(lt);
        if (it.k === "tarefa" && m && gente.indexOf(m[2]) >= 0 && it.nome.indexOf(m[2]) < 0) {
          if (gente.indexOf(m[1]) >= 0) it.setor = m[1];
          it.nome = it.nome.replace(/\s+(juntos|juntas)\b/i, "") + " com " + m[2];
        }
      });
    }
    lido.setores.forEach(function (s) { leitor.registrar(s); });
    leitor.avisos.push("Li o texto como texto livre (classificador treinado, sem IA). Confira os quadros, as raias e as respostas das decisões.");
    /* (GPT, 29/11) "Se couber nos oitenta, eu autorizo… Se passar, eu recuso…": duas condições seguidas, cada uma só com o
       ramo "Sim", são a mesma decisão — a segunda é o "Não" da primeira. Junta quando a 1ª não tem ramo "Não" com passos. */
    // só em fala ("eu", "a gente", "você", "né", "tá"): em texto escrito "Se A, faz X. Se B, faz Y." costuma ser duas decisões
    var falado = /(?:^|[^A-Za-zÀ-ÿ])(?:eu|a gente|você|né|tá)(?![A-Za-zÀ-ÿ])/i.test(texto);
    if (falado && !(typeof globalThis !== "undefined" && globalThis.__desligarFala || {})[14]) (function juntar(l) {
      function sim(d) { var r = (d.ramos || []).filter(function (x) { return x.passos && x.passos.length; }); return r.length === 1 && /^sim$/i.test(r[0].rotulo) ? r[0] : null; }
      for (var i = 0; i + 1 < l.length; i++) {
        var a = l[i], b = l[i + 1];
        if (a.k !== "decisao" || b.k !== "decisao") continue;
        var sa = sim(a), sb = sim(b);
        if (!sa || !sb) continue;
        a.ramos = [sa, { rotulo: "Não", passos: sb.passos }];
        l.splice(i + 1, 1);
      }
    })(lido.itens);
    return { titulo: lido.titulo || limpo.titulo, inicio: lido.inicio || "", itens: lido.itens };
  }

  function gerar(texto, treino, opc) {
    var leitor = new Leitor(treino), lido, modo = opc && opc.modo;
    var falhaLivre = "";
    var livre = raiz.TextoLivre || exigir("./livre.js"), modelo = raiz.ModeloTexto || exigir("./modelo_texto.js");
    texto = limpar(texto);
    // Explicita o sujeito compartilhado em duas ações transitivas de um setor.
    if (modo !== "regras") texto = texto.replace(/(^|[.!?]\s+)((?:A|O) [\p{L}-]+) ((?:confere|consulta) (?:a|o|as|os) [\p{L}-]+) e ((?:encerra|registra|atualiza|arquiva|envia) (?:a|o|as|os) [\p{L}-]+)(?=\s*(?:[.!]|$))/giu,
      function (_, inicio, setor, primeira, segunda) { return inicio + setor + " " + primeira + ". " + setor + " " + segunda; });
    var tab = livre && modelo && modo !== "regras" && livre.lerTabela ? livre.lerTabela(modelo, texto) : null;
    if (tab) {
      tab.setores.forEach(function (s) { leitor.registrar(s); });
      leitor.avisos.push("Li o texto como tabela: cada linha virou um quadro (coluna de atividade = nome; coluna de responsável = raia). As respostas das decisões precisam ser ligadas à mão.");
      lido = { titulo: tab.titulo, inicio: tab.inicio, itens: tab.itens };
    }
    if (!lido && livre && modelo && modo !== "regras" && (modo === "livre" || livre.ehLivre(texto) || pessoas(texto, livre, modelo).length)) {
      try { lido = lerLivre(texto, leitor, treino, livre, modelo, opc && opc.livre); }
      catch (e) { leitor = new Leitor(treino); lido = null; falhaLivre = "A leitura treinada falhou neste texto (" + ((e && e.message) || e) + "); usei a leitura simples, uma frase por quadro."; }
      if (lido && !lido.itens.length) { leitor = new Leitor(treino); lido = null; }
    }
    // no navegador, sem o leitor treinado ou sem o modelo dele (arquivo que não carregou), a pessoa precisa saber
    if (!lido && modo !== "regras" && (!livre || !modelo) && typeof require !== "function") falhaLivre = "O leitor treinado não foi carregado (" + (!livre ? "livre.js" : "modelo_texto.js") + "); usei a leitura simples, uma frase por quadro. Feche e abra o aplicativo com internet.";
    if (!lido) {
      lido = leitor.ler(texto);
      if (falhaLivre) leitor.avisos.unshift(falhaLivre);
      // o tipo que as palavras ensinadas não decidiram fica com o classificador
      if (livre && modelo && modo !== "regras") (function tipar(l) {
        l.forEach(function (it) {
          if (it.k === "tarefa" && it.tipo === "tarefa") it.tipo = livre.tipoDoNome(modelo, it.nome);
          (it.ramos || []).forEach(function (r) { tipar(r.passos || []); });
        });
      })(lido.itens);
    }
    if (!lido.itens.length) return { xml: null, avisos: ["Não encontrei nenhum passo no texto."], passos: 0 };
    var g = posicionar(montar(lido, leitor));
    return {
      xml: xml(g), _lido: lido, avisos: leitor.avisos, passos: g.nos.length, setores: g.setores, leitura: tab ? "tabela" : leitor.avisos.some(function (a) { return /texto livre/.test(a); }) ? "treinada" : "simples",
      resumo: [[g.nos.filter(function (n) { return n.k === "tarefa"; }).length, "tarefa", "tarefas"],
        [g.nos.filter(function (n) { return n.k === "decisao"; }).length, "decisão", "decisões"],
        [g.setores.length, "raia", "raias"]].filter(function (x) { return x[0]; })
        .map(function (x) { return x[0] + " " + (x[0] === 1 ? x[1] : x[2]); }).join(", ")
    };
  }

  var EXEMPLO = [
    "Título: Compra de material pelo PDPAS",
    "Setor de origem: Elaborar memorando de intenção",
    "Diretoria: Despachar a todas as gerências",
    "Gerências: Aguardar 7 dias úteis",
    "Setor de origem: Consolidar as respostas",
    "NPDOC: Há ata vigente?",
    "  Sim: Fim (processo para)",
    "  Não: segue",
    "Setor de origem: Montar o Termo de Referência",
    "GEOF: Fazer a cotação",
    "GEOF: Os preços estão dentro do teto?",
    "  Sim: segue",
    "  Não: Setor de origem: Rever a quantidade; volta para Montar o Termo de Referência",
    "Em paralelo:",
    "  - GEOF: Emitir a ordem de fornecimento",
    "  - Setor de origem: Avisar as unidades",
    "NPDOC: Receber e atestar a entrega"
  ].join("\n");

  var api = { gerar: gerar, TIPOS: TIPOS, TREINO_PADRAO: TREINO_PADRAO, EXEMPLO: EXEMPLO, norm: norm, pessoas: pessoas,
    _limpeza: function (t, livre, modelo) { var e = entrevista(t); return { ent: e, limpo: semConversa(t, livre, modelo, e) }; } };      // só para diagnóstico
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.TextoBPMN = api;
})(typeof window !== "undefined" ? window : globalThis);
