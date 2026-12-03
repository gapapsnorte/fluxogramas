/* Opções de edição do programa do PC (tamanho, letra do título da raia, caixas ao texto, igualar, cor), copiadas de web/app.js
   para o app do celular/online. Uso: FBEdicao.modulos (additionalModules do BpmnJS), FBEdicao.usar(modeler, letra, aviso)
   depois de criar o editor, e as funções (escala, tamanho, caixasAoTexto, igualar, letraRaia, titulosAoTamanho, pintar). */
(function () {
  "use strict";
  var modeler = null, letra = 12, msg = function () {};
  var TAM = {
    P: { tarefa: [80, 60], evento: 28, losango: 40 },
    M: { tarefa: [100, 80], evento: 36, losango: 50 },
    G: { tarefa: [140, 100], evento: 48, losango: 64 }
  };

  function ehFixo(e) { return !e || e.type === "label" || e.waypoints || /Participant$|Lane$/.test(e.type); }
  function ehRedondo(e) { return /Event$|Gateway$/.test(e.type); }
  // todo elemento pode ser redimensionado pelas alças (o padrão do bpmn-js só deixa piscinas, subprocessos e anotações)
  function RedimTudo(eventBus) {
    eventBus.on("commandStack.shape.resize.canExecute", 1500, function (ev) {
      var c = ev.context, e = c.shape;
      if (ehFixo(e) || e.type === "bpmn:SubProcess" || e.type === "bpmn:TextAnnotation" || e.type === "bpmn:Group") return;
      if (c.newBounds && (c.newBounds.width < 20 || c.newBounds.height < 20)) return false;
      return true;
    });
    // círculos e losangos continuam com largura = altura
    eventBus.on("commandStack.shape.resize.preExecute", 2000, function (ev) {
      var c = ev.context, b = c.newBounds;
      if (!ehRedondo(c.shape) || !b || b.width === b.height) return;
      var l = Math.max(b.width, b.height);
      c.newBounds = { x: Math.round(b.x + (b.width - l) / 2), y: Math.round(b.y + (b.height - l) / 2), width: l, height: l };
    });
  }
  RedimTudo.$inject = ["eventBus"];

  // letra própria no título de cada raia (gravada no .bpmn, em dc:Font do rótulo da raia); sem ela vale a letra do desenho
  function ehRaia(e) { return !!e && /Participant$|Lane$/.test(e.type) && !!e.di && e.di.isHorizontal !== false; }
  function tamTitulo(e) { var l = e && e.di && e.di.label, f = l && l.labelStyle && l.labelStyle.font; return f && f.size ? f.size : null; }
  function FonteRaia(bpmnFactory) { this._f = bpmnFactory; }
  FonteRaia.$inject = ["bpmnFactory"];
  function tira(lista, x) { var i = lista ? lista.indexOf(x) : -1; if (i >= 0) lista.splice(i, 1); }
  FonteRaia.prototype.execute = function (c) {
    var di = c.elemento.di, diag = di.$parent && di.$parent.$parent, f = this._f;
    var label = di.label || f.create("bpmndi:BPMNLabel"), velho = label.labelStyle;
    // só sai da lista do diagrama o estilo criado aqui para este elemento: o de outro programa pode servir a várias formas
    var proprio = !!velho && velho.id === "LabelStyle_" + c.elemento.id;
    c.antes = { label: di.label, estilo: velho, diag: diag, tirou: proprio };
    if (proprio) tira(diag.labelStyle, velho);
    if (c.tam) {
      c.novo = f.create("bpmndi:BPMNLabelStyle", { id: "LabelStyle_" + c.elemento.id, font: f.create("dc:Font", { size: c.tam }) });
      (diag.labelStyle = diag.labelStyle || []).push(c.novo);
      label.labelStyle = c.novo;
    } else label.labelStyle = undefined;
    di.label = label;
    return [c.elemento];
  };
  FonteRaia.prototype.revert = function (c) {
    var di = c.elemento.di, diag = c.antes.diag;
    tira(diag.labelStyle, c.novo);
    if (c.antes.estilo && c.antes.tirou) (diag.labelStyle = diag.labelStyle || []).push(c.antes.estilo);
    if (c.antes.label) c.antes.label.labelStyle = c.antes.estilo;
    di.label = c.antes.label;
    return [c.elemento];
  };
  // desenha o título da raia com a letra escolhida (tela e exportações usam o mesmo desenho)
  function TituloRaia(eventBus, bpmnRenderer, textRenderer) {
    eventBus.on("render.shape", 2000, function (ev, ctx) {
      var c = ctx || ev, el = c.element, tam = ehRaia(el) && tamTitulo(el);
      if (!tam) return;
      var g = bpmnRenderer.drawShape(c.gfx, el, c.attrs), fill = "";
      Array.prototype.slice.call(c.gfx.querySelectorAll("text")).forEach(function (t) { fill = fill || t.style.fill || t.getAttribute("fill") || ""; t.parentNode.removeChild(t); });
      var estilo = { fontSize: tam }; if (fill) estilo.fill = fill;
      var t = textRenderer.createText(el.businessObject.name || "", { box: { height: 30, width: el.height }, align: "center-middle", style: estilo });
      t.setAttribute("transform", "translate(0," + el.height + ") rotate(270)");
      c.gfx.appendChild(t);
      return g;
    });
  }
  TituloRaia.$inject = ["eventBus", "bpmnRenderer", "textRenderer"];
  // ao editar o título de uma raia, a caixa de digitação fica na horizontal (na raia o texto é desenhado de lado)
  function EditorRaia(labelEditingProvider, canvas) {
    var orig = labelEditingProvider.getEditingBBox;
    labelEditingProvider.getEditingBBox = function (e) {
      var r = orig.apply(this, arguments);
      if (!ehRaia(e)) return r;
      var z = canvas.zoom(), i = canvas.getAbsoluteBBox(e), alt = 64 * z, larg = Math.max(240 * z, Math.min(420 * z, i.width - 60 * z));
      r.bounds.x = i.x + 40 * z; r.bounds.y = i.y + i.height / 2 - alt / 2; r.bounds.width = larg; r.bounds.height = alt;
      r.style.transform = null;
      r.style.fontSize = Math.max(letra, 12) * z + "px";
      r.style.textAlign = "left";
      return r;
    };
  }
  EditorRaia.$inject = ["labelEditingProvider", "canvas"];
  var EXTRAS = { __init__: ["tituloRaia", "editorRaia"], tituloRaia: ["type", TituloRaia], editorRaia: ["type", EditorRaia] };

  // várias mudanças de uma vez contam como um só "desfazer"
  function Lote() {}
  Lote.prototype.preExecute = function (ctx) { ctx.fn(); };
  function selecionados() {
    var vistos = {}, saida = [];
    modeler.get("selection").get().forEach(function (e) {
      if (e.type === "label" && e.labelTarget) e = e.labelTarget;
      if (!vistos[e.id]) { vistos[e.id] = 1; saida.push(e); }
    });
    return saida;
  }
  function formas(lista) { return lista.filter(function (e) { return !ehFixo(e); }); }
  function alvoTamanho() {
    var s = formas(selecionados());
    if (s.length) return s;
    return modeler.get("elementRegistry").filter(function (e) { return !ehFixo(e) && /Task$|Event$|Gateway$|CallActivity$/.test(e.type); });
  }
  function lote(fn) {
    var sel = modeler.get("selection"), antes = sel.get().slice();
    modeler.get("commandStack").execute("fb.lote", { fn: fn });
    sel.select(antes.filter(function (e) { return modeler.get("elementRegistry").get(e.id); }));
  }
  function redimensionar(e, w, h) {
    var min = ehRedondo(e) ? 20 : 30;
    w = Math.max(min, Math.round(w)); h = Math.max(min, Math.round(h));
    if (ehRedondo(e)) w = h = Math.max(w, h);
    if (w === e.width && h === e.height) return;
    modeler.get("modeling").resizeShape(e, { x: Math.round(e.x + (e.width - w) / 2), y: Math.round(e.y + (e.height - h) / 2), width: w, height: h });
  }
  function escala(f) {
    var a = alvoTamanho();
    if (!a.length) return msg("Não há elementos para redimensionar.");
    lote(function () { a.forEach(function (e) { redimensionar(e, e.width * f, e.height * f); }); });
  }
  function tamanho(letraTam) {
    var t = TAM[letraTam], plano = [];
    alvoTamanho().forEach(function (e) {
      var d = /Event$/.test(e.type) ? [t.evento, t.evento] : /Gateway$/.test(e.type) ? [t.losango, t.losango]
        : (/Task$|CallActivity$/.test(e.type) || (e.type === "bpmn:SubProcess" && e.collapsed)) ? t.tarefa : null;
      if (d && (d[0] !== e.width || d[1] !== e.height)) plano.push([e, d]);
    });
    if (!plano.length) return msg("Os elementos já estão nesse tamanho.");
    lote(function () { plano.forEach(function (x) { redimensionar(x[0], x[1][0], x[1][1]); }); });
  }
  // Tarefas com texto que transborda crescem em altura (e um pouco em largura) até o texto caber. Nunca encolhem.
  var medidor = document.createElement("canvas").getContext("2d");
  function linhasDe(texto, largura, fonte) {
    medidor.font = (fonte || letra) + "px Arial, Helvetica, sans-serif";
    var n = 0;
    String(texto).split(String.fromCharCode(10)).forEach(function (par) {
      var atual = "";
      par.split(/\s+/).forEach(function (p) {
        var tenta = atual ? atual + " " + p : p;
        if (atual && medidor.measureText(tenta).width > largura) { n++; atual = p; } else atual = tenta;
        var lp = medidor.measureText(p).width;
        if (lp > largura) n += Math.ceil(lp / largura) - 1;      // palavra mais larga que a caixa quebra no meio
      });
      n++;
    });
    return n;
  }
  function caixasAoTexto() {
    var reg = modeler.get("elementRegistry"), modeling = modeler.get("modeling");
    var nos = reg.filter(function (e) { return !ehFixo(e) && /Task$|Event$|Gateway$|SubProcess$|CallActivity$/.test(e.type); });
    var alvo = nos.filter(function (e) { return /Task$|CallActivity$/.test(e.type) && e.businessObject.name; }), mudou = 0, refazer = {};
    // espaço livre ao lado da caixa (só conta quem está na mesma altura): a caixa só alarga se sobrar folga para a seta
    function livre(e, lado) {
      var melhor = 1e9;
      nos.forEach(function (o) {
        if (o === e || o.y >= e.y + e.height || o.y + o.height <= e.y) return;
        var d = lado < 0 ? e.x - (o.x + o.width) : o.x - (e.x + e.width);
        if (d >= 0 && d < melhor) melhor = d;
      });
      return melhor;
    }
    var plano = [];
    alvo.forEach(function (e) {
      var nome = e.businessObject.name;
      if (linhasDe(nome, e.width - 16) * letra * 1.25 + 20 <= e.height) return;      // já cabe
      var extra = Math.max(0, Math.min(24, Math.min(livre(e, -1), livre(e, 1)) - 18)), w = e.width + 2 * extra;
      var h = Math.max(e.height, Math.ceil(linhasDe(nome, w - 16) * letra * 1.25 + 24));
      if (w !== e.width || h !== e.height) plano.push({ e: e, x: Math.round(e.x - extra), y: Math.round(e.y - (h - e.height) / 2), w: w, h: h });
    });
    if (!plano.length) return msg("Todos os textos já cabem nas tarefas.");
    lote(function () {
      plano.forEach(function (q) {
        modeling.resizeShape(q.e, { x: q.x, y: q.y, width: q.w, height: q.h });
        mudou++;
        q.e.incoming.concat(q.e.outgoing).forEach(function (c) { refazer[c.id] = c; });
      });
      // setas de quem cresceu: refeitas; as que ligam duas caixas na mesma altura voltam a ser retas
      Object.keys(refazer).forEach(function (id) {
        var c = refazer[id], a = c.source, b = c.target;
        modeling.layoutConnection(c);
        var ya = a.y + a.height / 2, yb = b.y + b.height / 2;
        if (Math.abs(ya - yb) < 6 && a.x + a.width <= b.x && /SequenceFlow$/.test(c.type))
          modeling.updateWaypoints(c, [{ x: Math.round(a.x + a.width), y: Math.round(ya) }, { x: Math.round(b.x), y: Math.round(ya) }]);
      });
    });
    msg(mudou + " tarefa(s) aumentada(s) para o texto caber.", "ok");
  }
  // título das raias: A−/A+ mudam a letra das raias selecionadas (ou de todas, sem seleção); "Ao tamanho" escolhe a maior que cabe
  function raiasAlvo() {
    var s = selecionados().filter(ehRaia);
    return s.length ? s : modeler.get("elementRegistry").filter(ehRaia);
  }
  function letraRaia(d) {
    var a = raiasAlvo();
    if (!a.length) return msg("Este desenho não tem raias.");
    var cs = modeler.get("commandStack");
    lote(function () {
      a.forEach(function (e) {
        var n = Math.min(24, Math.max(6, (tamTitulo(e) || letra) + d));
        cs.execute("fb.fonteRaia", { elemento: e, tam: n === letra ? null : n });
      });
    });
    msg("Título da raia: " + (a.length > 1 ? a.length + " raias" : "1 raia") + " com letra " + Math.min(24, Math.max(6, (tamTitulo(a[0]) || letra))) + ".", "ok");
  }
  function titulosAoTamanho() {
    var a = raiasAlvo(), cs = modeler.get("commandStack"), plano = [];
    if (!a.length) return msg("Este desenho não tem raias.");
    a.forEach(function (e) {
      var nome = e.businessObject.name || "", n = letra;
      while (n > 6 && linhasDe(nome, e.height - 12, n) * n * 1.2 > 24) n--;
      var novo = n === letra ? null : n;
      if (novo !== tamTitulo(e)) plano.push([e, novo]);
    });
    if (!plano.length) return msg("Os títulos das raias já cabem.", "ok");
    lote(function () { plano.forEach(function (x) { cs.execute("fb.fonteRaia", { elemento: x[0], tam: x[1] }); }); });
    msg(plano.length + " título(s) de raia ajustado(s) para caber.", "ok");
  }
  function igualar() {
    var s = formas(selecionados());
    if (s.length < 2) return;
    var w = s[0].width, h = s[0].height;
    lote(function () { s.slice(1).forEach(function (e) { if (ehRedondo(e) === ehRedondo(s[0])) redimensionar(e, w, h); }); });
  }
  function pintar(cores) {
    var s = selecionados();
    if (!s.length) return msg("Selecione o que quer pintar.");
    modeler.get("modeling").setColor(s, cores);
  }
  window.FBEdicao = {
    modulos: [{ __init__: ["redimTudo"], redimTudo: ["type", RedimTudo] }, EXTRAS],
    usar: function (m, l, aviso) {
      modeler = m; letra = l || 12; if (aviso) msg = aviso;
      m.get("commandStack").registerHandler("fb.lote", Lote);
      m.get("commandStack").registerHandler("fb.fonteRaia", FonteRaia);
    },
    letra: function (l) { letra = l; },
    selecionados: function () { return selecionados(); },
    formas: function () { return formas(selecionados()); },
    escala: escala, tamanho: tamanho, caixasAoTexto: caixasAoTexto, igualar: igualar, letraRaia: letraRaia, titulosAoTamanho: titulosAoTamanho, pintar: pintar
  };
})();
