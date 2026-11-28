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
      if (p.k === "fim") { ligar(pontas, no("fim", p.nome)); return []; }
      if (p.k === "volta") {
        var alvo = achar(p.alvo, p.exato);
        if (alvo && pontas.some(function (q) { return q.de === alvo; })) alvo = null;      // "voltar" para o próprio passo não é laço
        if (alvo) { pontas.forEach(function (q) { lig.push({ id: "F" + (lig.length + 1), de: q.de, para: alvo, rotulo: q.rotulo || "", volta: true }); }); return []; }
        if (!p.exato) leitor.avisos.push("Não achei o passo \"" + p.alvo + "\" para voltar; virou uma tarefa.");
        p = { k: "tarefa", nome: cap(p.bruto), setor: null, tipo: "tarefa" };
      }
      if (p.k === "decisao") leitor.avisos.push("A decisão \"" + p.nome + "\" ficou sem respostas próprias: escreva as respostas (Sim:/Não:) em linhas logo abaixo dela.");
      var n = no(p.k === "decisao" ? "decisao" : "tarefa", p.nome, p.setor, { tipo: p.tipo, num: p.num });
      ligar(pontas, n);
      return [{ de: n }];
    }

    var ini = no("inicio", lido.inicio), pontas = [{ de: ini }];
    lido.itens.forEach(function (it) {
      if (!pontas.length) {
        // tudo antes terminou em Fim ou em volta: o que vem depois não tem de onde sair
        if (!depoisDoFim) leitor.avisos.push("Há passos escritos depois de um Fim (ou de uma volta) e eles ficaram de fora: \"" + (it.nome || "Em paralelo") + "\" em diante.");
        depoisDoFim = true;
        return;
      }
      if (it.k === "decisao" && it.ramos) {
        var g = no("decisao", it.nome, it.setor, { num: it.num });
        ligar(pontas, g);
        pontas = [];
        if (!it.ramos.length) {
          leitor.avisos.push("A decisão \"" + it.nome + "\" ficou sem respostas: escreva Sim:/Não: nas linhas logo abaixo (outros rótulos pedem recuo).");
          pontas = [{ de: g }];
          return;
        }
        it.ramos.forEach(function (r) {
          var pr = [{ de: g, rotulo: r.rotulo }];
          r.passos.forEach(function (p) { pr = simples(p, pr); });
          pontas = pontas.concat(pr);
        });
        if (it.ramos.length === 1) {
          var unico = norm(it.ramos[0].rotulo);
          pontas.push({ de: g, rotulo: unico === "sim" ? "Não" : unico === "nao" ? "Sim" : "" });
        }
        return;
      }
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
  function pessoas(texto, livre, modelo) {
    var cont = {}, suj = {};
    String(texto).split(/\n|(?<=[.!?;])\s+/).forEach(function (fr) {
      var w = fr.trim().split(/\s+/).filter(Boolean);
      w.forEach(function (x, i) {
        var nome = x.replace(/[^A-Za-zÀ-ÿ]/g, "");
        if (!/^[A-ZÀ-Ý][a-zà-ÿ]{2,}$/.test(nome) || NAO_PESSOA.test(norm(nome))) return;
        if (livre.infinitivo(modelo, nome)) return;
        cont[nome] = (cont[nome] || 0) + 1;
        // sujeito: no começo da frase (ou "A e B" no começo) e seguido de palavra que não é artigo nem preposição
        // sujeito: no começo da frase ("A e B" também) e logo antes de um verbo: "Rebeca desliga", "Rebeca e Jorge tomam"
        var ini = i === 0 || (i === 2 && /^e$/i.test(w[1]) && /^[A-ZÀ-Ý]/.test(w[0]));
        var k = i + 1;
        if (/^e$/i.test(w[k] || "") && /^[A-ZÀ-Ý]/.test(w[k + 1] || "")) k += 2;
        var prox = (w[k] || "").replace(/[,.;:]$/, "");
        if (ini && prox && /^[a-zà-ÿ]/.test(prox) && !DEPOIS_NAO_VERBO.test(prox) && livre.infinitivo(modelo, prox)) suj[nome] = (suj[nome] || 0) + 1;
      });
    });
    return Object.keys(suj).filter(function (n) { return suj[n] >= 2; });
  }

  function lerLivre(texto, leitor, treino, livre, modelo, extraOpc) {
    var extras = [], gente = pessoas(texto, livre, modelo);
    gente.forEach(function (n) { extras.push({ v: n, c: n }); });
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
      palavras: proprias.length ? function (nome) { var l = new Leitor({ palavras: proprias, setores: [] }), t = l.tipoDe(nome); return t === "tarefa" ? null : t; } : null
    };
    if (extraOpc) for (var c in extraOpc) o[c] = extraOpc[c];      // só para os testes de diagnóstico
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
    return { titulo: lido.titulo, inicio: lido.inicio || "", itens: lido.itens };
  }

  function gerar(texto, treino, opc) {
    var leitor = new Leitor(treino), lido, modo = opc && opc.modo;
    var falhaLivre = "";
    var livre = raiz.TextoLivre || exigir("./livre.js"), modelo = raiz.ModeloTexto || exigir("./modelo_texto.js");
    texto = limpar(texto);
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
      xml: xml(g), avisos: leitor.avisos, passos: g.nos.length, setores: g.setores, leitura: tab ? "tabela" : leitor.avisos.some(function (a) { return /texto livre/.test(a); }) ? "treinada" : "simples",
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

  var api = { gerar: gerar, TIPOS: TIPOS, TREINO_PADRAO: TREINO_PADRAO, EXEMPLO: EXEMPLO, norm: norm, pessoas: pessoas };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  raiz.TextoBPMN = api;
})(typeof window !== "undefined" ? window : globalThis);
