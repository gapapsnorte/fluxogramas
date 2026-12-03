/* Fluxogramas no celular: gravar -> transcrever -> texto -> fluxograma -> editar -> salvar / enviar.
   A parte nativa (gravação, transcrição, arquivos, compartilhar) vem pelo objeto window.Android (Ponte.kt).
   Sem ele (no navegador do computador, para teste) há um substituto que guarda no localStorage. */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var T = window.TextoBPMN, PT = window.PT_BPMN || {};
  var modeler = null, atual = null, letraDes = 13;   // atual = { id, nome, texto, xml, data }
  var cronometro = null, inicioGrav = 0, gravando = false, anexar = false;

  /* ---------- ponte com o Android ---------- */
  var A = window.Android || window.PonteWeb || (function () {
    var p = "fb:";
    return {
      falso: true,
      guardar: function (k, v) { localStorage.setItem(p + k, v); },
      obter: function (k) { return localStorage.getItem(p + k) || ""; },
      remover: function (k) { localStorage.removeItem(p + k); },
      chaves: function () { var o = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(p) === 0) o.push(k.slice(p.length)); } return JSON.stringify(o); },
      gravarIniciar: function () { return ""; },
      gravarParar: function () {
        var n = 0, t = setInterval(function () { n += 25; window.appEvento("transcricao_progresso", n); if (n >= 100) { clearInterval(t);
          window.appEvento("transcricao_fim", window.__textoDeTeste || "A equipe da UBS recebe o pedido e confere os documentos. Se faltar documento, devolve ao usuário. Depois a gerência autoriza e a farmácia entrega o material."); } }, 150);
      },
      gravarCancelar: function () {},
      enviar: function (nome, mime, b64, modo) {
        var a = document.createElement("a"); a.href = "data:" + mime + ";base64," + b64; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
        window.__ultimoEnvio = { nome: nome, mime: mime, tamanho: b64.length, modo: modo };
      },
      versao: function () { return "navegador"; }
    };
  })();

  /* ---------- pequenos utilitários ---------- */
  function tela(id) { document.querySelectorAll(".tela").forEach(function (t) { t.classList.toggle("ativa", t.id === id); }); }
  var toastT = null;
  function toast(m) { var t = $("#toast"); t.textContent = m; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(function () { t.style.display = "none"; }, 3200); }
  function folha(html) { $("#folhaCx").innerHTML = html; $("#folha").classList.add("ativa"); }
  function fecharFolha() { $("#folha").classList.remove("ativa"); }
  $("#folha").addEventListener("click", function (e) { if (e.target.id === "folha") fecharFolha(); });
  function esc(s) { return String(s || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); }
  function dataCurta(ms) { var d = new Date(ms), z = function (n) { return (n < 10 ? "0" : "") + n; }; return z(d.getDate()) + "/" + z(d.getMonth() + 1) + " " + z(d.getHours()) + ":" + z(d.getMinutes()); }
  function nomeArquivo(n) { return (n || "fluxograma").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 _-]+/g, "").trim().slice(0, 50) || "fluxograma"; }

  /* ---------- projetos guardados ---------- */
  function listar() {
    var ks = []; try { ks = JSON.parse(A.chaves() || "[]"); } catch (e) { }
    return ks.filter(function (k) { return k.indexOf("proj_") === 0; }).map(function (k) { try { return JSON.parse(A.obter(k)); } catch (e) { return null; } })
      .filter(Boolean).sort(function (a, b) { return b.data - a.data; });
  }
  function desenharLista() {
    var l = listar();
    $("#lista").innerHTML = l.length ? l.map(function (p) {
      return "<div class='cartao' data-id='" + esc(p.id) + "'><div class='t'><b>" + esc(p.nome) + "</b><small>" + dataCurta(p.data) + (p.xml ? "" : " · só o texto") + "</small></div><button class='fino' data-apagar='" + esc(p.id) + "'>Apagar</button></div>";
    }).join("") : "<div class='vazio'><img class='fofo ilus' src='img/fofo_fluxo.webp' alt=''>Nenhum fluxograma guardado ainda.<br>Grave um áudio ou escreva o texto para começar.</div>";
  }
  $("#lista").addEventListener("click", function (e) {
    var ap = e.target.getAttribute("data-apagar");
    if (ap) {
      var p = listar().filter(function (x) { return x.id === ap; })[0];
      folha("<h2>Apagar “" + esc(p ? p.nome : "") + "”?</h2><div>Não dá para desfazer.</div><button class='rosa' id='fSim'>Apagar</button><button id='fNao'>Manter</button>");
      $("#fSim").onclick = function () { A.remover("proj_" + ap); fecharFolha(); desenharLista(); };
      $("#fNao").onclick = fecharFolha;
      return;
    }
    var c = e.target.closest(".cartao"); if (!c) return;
    var q = listar().filter(function (x) { return x.id === c.getAttribute("data-id"); })[0]; if (!q) return;
    atual = q; $("#texto").value = q.texto || "";
    if (q.xml) abrirDesenho(q.xml); else { aviso(""); tela("tTexto"); contarErros(); }
  });
  /* Começar a modelar direto, com um desenho em branco (só o Início) e as peças à mostra */
  $("#bModelar").onclick = function () {
    var xml = '<?xml version="1.0" encoding="UTF-8"?><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" id="Defs" targetNamespace="http://bpmn.io/schema/bpmn"><bpmn:process id="Processo_1" isExecutable="false"><bpmn:startEvent id="Inicio_1" name="Início"/></bpmn:process><bpmndi:BPMNDiagram id="D1"><bpmndi:BPMNPlane id="P1" bpmnElement="Processo_1"><bpmndi:BPMNShape id="Inicio_1_di" bpmnElement="Inicio_1"><dc:Bounds x="180" y="160" width="36" height="36"/></bpmndi:BPMNShape></bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>';
    atual = { id: String(Date.now()), nome: "Sem título", texto: "", xml: xml, data: Date.now() };
    $("#texto").value = "";
    abrirDesenho(xml).then(function () { var c = $("#canvas"); if (!c.classList.contains("pecas")) c.classList.add("pecas"); toast("Arraste as peças da lista para o desenho"); });
  };
  /* Abrir um .bpmn importado (do programa do PC, do demo.bpmn.io, etc.) */
  $("#bAbrirBpmn").onclick = function () { var f = $("#fArqBpmn"); f.value = ""; f.click(); };
  $("#fArqBpmn").addEventListener("change", function () { abrirArquivoBpmn(this.files && this.files[0]); });
  function abrirArquivoBpmn(f) {
    if (!f) return;
    var ler = f.text ? f.text() : new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsText(f); });
    ler.then(function (xml) {
      xml = String(xml).replace(/^﻿/, "").trim();
      var doc = new DOMParser().parseFromString(xml, "application/xml");
      if (doc.getElementsByTagName("parsererror").length || !/definitions/i.test(doc.documentElement.localName || "")) { toast("Esse arquivo não parece um .bpmn válido"); return; }
      var nome = f.name.replace(/\.(bpmn|xml)$/i, "") || "Fluxograma importado";
      atual = { id: String(Date.now()), nome: nome, texto: "", xml: xml, data: Date.now() };
      $("#texto").value = "";
      tela("tDesenho");
      return new Promise(function (r) { requestAnimationFrame(r); }).then(function () { criarEditor(); return modeler.importXML(xml); }).then(function (res) {
        return Promise.resolve().then(function () {
          modeler.get("canvas").zoom("fit-viewport", "auto");
          $("#nomeDes").textContent = atual.nome;
          return guardarAtual(true);
        }).then(function () { toast(res && res.warnings && res.warnings.length ? "Aberto, com " + res.warnings.length + " aviso(s) do arquivo" : "Arquivo aberto"); });
      }, function (e) { atual = null; tela("tInicio"); toast("Não consegui abrir: " + (e.message || e)); });
    }).catch(function (e) { toast("Não consegui ler o arquivo: " + (e.message || e)); });
  }
  /* Arrastar o arquivo para qualquer lugar da janela */
  (function () {
    var n = 0, tem = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0; };
    function dica(on) { $("#soltar").classList.toggle("ativa", on); }
    window.addEventListener("dragenter", function (e) { if (!tem(e)) return; e.preventDefault(); n++; dica(true); });
    window.addEventListener("dragover", function (e) { if (tem(e)) e.preventDefault(); });
    window.addEventListener("dragleave", function (e) { if (!tem(e)) return; n = Math.max(0, n - 1); if (!n) dica(false); });
    window.addEventListener("drop", function (e) {
      if (!tem(e)) return; e.preventDefault(); n = 0; dica(false);
      var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) abrirArquivoBpmn(f);
    });
  })();
  function guardarAtual(silencio) {
    if (!atual) return Promise.resolve();
    var pronto = modeler && $("#tDesenho").classList.contains("ativa") ? modeler.saveXML({ format: false }).then(function (r) { atual.xml = r.xml; }) : Promise.resolve();
    return pronto.then(function () {
      atual.texto = $("#texto").value; atual.data = Date.now();
      A.guardar("proj_" + atual.id, JSON.stringify(atual));
      if (!silencio) toast("Guardado no aparelho");
    });
  }
  function novo(texto) { atual = { id: String(Date.now()), nome: "Sem título", texto: texto || "", xml: null, data: Date.now() }; $("#texto").value = atual.texto; aviso(""); }

  /* ---------- gravação e transcrição ---------- */
  function relogio() { var s = Math.floor((Date.now() - inicioGrav) / 1000); $("#tempo").textContent = Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60); }
  function comecarGravacao(juntar) {
    anexar = !!juntar;
    var erro = A.gravarIniciar();
    if (erro === "permissao") { toast("Autorize o uso do microfone e toque em Gravar de novo"); return; }
    if (erro) { toast(erro); return; }
    gravando = true; inicioGrav = Date.now(); relogio(); cronometro = setInterval(relogio, 500);
    $("#bola").classList.add("gravando"); $("#bola").textContent = "●"; $("#barra").style.display = "none";
    $("#tGravar").classList.add("gravando"); $("#ilusGrav").src = "img/fofo_microfone.webp"; pararDicas();
    $("#estado").textContent = "Fale o passo a passo: quem faz o quê, em que ordem, e o que acontece em cada caso.";
    $("#bParar").disabled = false; $("#bParar").textContent = "Parar e transcrever";
    tela("tGravar");
  }
  function pararGravacao() {
    if (!gravando) return;
    gravando = false; clearInterval(cronometro);
    $("#bola").classList.remove("gravando"); $("#bola").textContent = "…";
    $("#tGravar").classList.remove("gravando"); $("#ilusGrav").src = "img/fofo_lapis.webp"; comecarDicas();
    $("#estado").textContent = "Transcrevendo no aparelho. Leva mais ou menos o tempo da gravação; pode deixar a tela aberta.";
    $("#barra").style.display = "block"; $("#barra i").style.width = "2%";
    $("#bParar").disabled = true; $("#bParar").textContent = "Transcrevendo…";
    A.gravarParar();
  }
  window.appEvento = function (tipo, valor) {
    if (tipo === "transcricao_progresso") { $("#barra i").style.width = Math.max(2, Math.min(100, +valor || 0)) + "%"; return; }
    if (tipo === "transcricao_fim" || tipo === "transcricao_erro") pararDicas();
    if (tipo === "transcricao_fim") {
      var txt = String(valor || "").trim();
      if (!anexar || !atual) novo("");
      $("#texto").value = ($("#texto").value.trim() ? $("#texto").value.trim() + "\n" : "") + txt;
      aviso(txt ? "Confira o texto antes de desenhar: a transcrição pode errar nomes e siglas." : "Não consegui entender a gravação. Tente de novo, falando mais perto do aparelho.");
      tela("tTexto"); guardarAtual(true);
      if (txt) contarErros().then(function (n) { if (n) aviso("Achei " + n + (n === 1 ? " palavra que pode ter saído errada" : " palavras que podem ter saído erradas") + " na transcrição: toque em “✨ Revisar” para conferir."); });
      return;
    }
    if (tipo === "transcricao_erro") { toast("Não foi possível transcrever: " + valor); tela(atual ? "tTexto" : "tInicio"); return; }
    if (tipo === "voltar") return voltar();
    if (tipo === "aviso") toast(String(valor));
    if (tipo === "modelo_baixando") { $("#estado").textContent = "Baixando o modelo caprichado (só desta vez, uns 250 MB): " + valor + "%. Depois funciona sem internet."; $("#barra i").style.width = Math.max(2, +valor || 0) + "%"; return; }
    if (tipo === "gravado") $("#estado").textContent = "Gravação de " + valor + " recebida. Transcrevendo no aparelho; pode levar alguns minutos, deixe a tela aberta.";
  };
  $("#bGravar").onclick = function () { comecarGravacao(false); };
  $("#bMaisAudio").onclick = function () { comecarGravacao(true); };
  $("#bParar").onclick = pararGravacao;
  $("#bGravarVoltar").onclick = function () { if (gravando) { gravando = false; clearInterval(cronometro); } A.gravarCancelar(); tela(anexar && atual ? "tTexto" : "tInicio"); };

  /* ---------- texto -> fluxograma ---------- */
  function aviso(m) { var a = $("#aviso"); a.textContent = m || ""; a.style.display = m ? "block" : "none"; }
  /* ---------- autocorreção com sugestão (30/11): a pessoa decide cada troca ---------- */
  function pessoal() { try { return JSON.parse(A.obter("dic_pessoal") || "{}"); } catch (e) { return {}; } }
  var veroPronto = null;
  function carregarVero() {
    if (window.VeroPT) return Promise.resolve();
    return veroPronto || (veroPronto = new Promise(function (ok) {
      var s = document.createElement("script"); s.src = "vero.js"; s.onload = ok; s.onerror = ok; document.head.appendChild(s);
    }));
  }
  function achados() { return window.Corretor ? Corretor.revisar($("#texto").value, window.DicionarioPT, { pessoal: pessoal() }) : []; }
  function contarErros() {
    return carregarVero().then(function () {
      var n = achados().length;
      $("#bRevisar").textContent = n ? "✨ Revisar " + n + (n === 1 ? " palavra" : " palavras") : "✨ Revisar palavras";
      return n;
    });
  }
  function abrirRevisao() {
    $("#bRevisar").disabled = true;
    carregarVero().then(function () {
      $("#bRevisar").disabled = false;
      var lista = achados();
      if (!lista.length) { $("#folha").classList.remove("ativa"); contarErros(); toast("Nenhuma palavra estranha por aqui ✨"); return; }
      folha("<h2>Revisar palavras</h2><div style='color:var(--suave);font-size:14px;margin-top:-4px'>Toque na palavra certa, ou em “manter” se a original estiver certa.</div>" +
        lista.map(function (x, i) {
          return "<div class='revItem'><div class='revFrase'>" + esc(x.antes) + "<mark>" + esc(x.palavra) + "</mark>" + esc(x.depois) + "</div><div class='revOpcoes'>" +
            x.sugestoes.map(function (s, k) { return "<button class='revSug' data-i='" + i + "' data-k='" + k + "'>" + esc(s) + "</button>"; }).join("") +
            "<button class='revManter' data-i='" + i + "'>manter</button></div></div>";
        }).join("") +
        "<div class='paletas' style='margin-top:6px'><button class='forte' id='bRevTodas'>Trocar todas pela 1ª sugestão</button><button id='bRevFechar'>Fechar</button></div>");
      function trocar(escolhas) {
        $("#texto").value = Corretor.aplicar($("#texto").value, escolhas);
        if (atual) guardarAtual(true);
        abrirRevisao();
      }
      [].forEach.call(document.querySelectorAll(".revSug"), function (b) {
        b.onclick = function () { var x = lista[+b.getAttribute("data-i")]; trocar([{ ini: x.ini, fim: x.fim, por: x.sugestoes[+b.getAttribute("data-k")] }]); };
      });
      [].forEach.call(document.querySelectorAll(".revManter"), function (b) {
        b.onclick = function () { var p = pessoal(); p[lista[+b.getAttribute("data-i")].palavra.toLowerCase()] = 1; A.guardar("dic_pessoal", JSON.stringify(p)); abrirRevisao(); };
      });
      $("#bRevTodas").onclick = function () { trocar(lista.map(function (x) { return { ini: x.ini, fim: x.fim, por: x.sugestoes[0] }; })); };
      $("#bRevFechar").onclick = function () { $("#folha").classList.remove("ativa"); contarErros(); };
    });
  }
  $("#bRevisar").onclick = abrirRevisao;
  var digitando = null;
  $("#texto").addEventListener("input", function () { clearTimeout(digitando); digitando = setTimeout(contarErros, 900); });

  $("#bEscrever").onclick = function () { novo(""); tela("tTexto"); contarErros(); };
  $("#bTextoVoltar").onclick = function () { guardarSeTiverTexto(); desenharLista(); tela("tInicio"); };
  function guardarSeTiverTexto() { if (atual && ($("#texto").value.trim() || atual.xml)) guardarAtual(true); }
  $("#bDesenhar").onclick = function () {
    var texto = $("#texto").value.trim();
    if (!texto) { aviso("Escreva ou grave o texto primeiro."); return; }
    var r;
    try { r = T.gerar(texto, T.TREINO_PADRAO, {}); } catch (e) { aviso("Não consegui ler este texto: " + e.message); return; }
    if (!r.xml) { aviso((r.avisos || []).join(" ") || "Não encontrei nenhum passo no texto."); return; }
    if (atual.xml) {
      folha("<h2>Desenhar de novo?</h2><div>O desenho atual, com os ajustes que você fez à mão, será trocado pelo que sair do texto.</div><button class='forte' id='fSim'>Desenhar de novo</button><button id='fNao'>Ficar com o desenho atual</button>");
      $("#fSim").onclick = function () { fecharFolha(); abrirDesenho(r.xml, r); festa(); };
      $("#fNao").onclick = function () { fecharFolha(); abrirDesenho(atual.xml); };
    } else { abrirDesenho(r.xml, r); festa(); }
  };

  /* ---------- editor ---------- */
  function traduz(modelo, troca) { var s = PT[modelo] || modelo; return s.replace(/{([^}]+)}/g, function (_, k) { return (troca || {})[k] || "{" + k + "}"; }); }
  function criarEditor() {
    if (modeler) return;
    var L = parseInt(A.obter("letra"), 10); if (!(L >= 8 && L <= 22)) L = 13; letraDes = L;
    modeler = new BpmnJS({ container: $("#canvas"), textRenderer: { defaultStyle: { fontSize: L }, externalStyle: { fontSize: L - 1 } }, additionalModules: [{ translate: ["value", traduz] }].concat(window.FBEdicao.modulos) });
    window.FBEdicao.usar(modeler, L, toast);
    modeler.on("commandStack.changed", function () { clearTimeout(criarEditor.t); criarEditor.t = setTimeout(function () { guardarAtual(true); }, 1500); });
    window.fbModeler = modeler;
    toque($("#canvas"));
  }
  function abrirDesenho(xml, r) {
    tela("tDesenho");
    return new Promise(function (resolve) { requestAnimationFrame(resolve); }).then(function () { criarEditor(); return modeler.importXML(xml); }).then(function () {
      modeler.get("canvas").zoom("fit-viewport", "auto");
      if (r) {
        var m = /<bpmn:participant[^>]*name="([^"]+)"/.exec(xml) || /<bpmn:process[^>]*name="([^"]+)"/.exec(xml);
        if (atual.nome === "Sem título" && m && m[1] && m[1] !== "Processo") atual.nome = m[1];
        atual.xml = xml; atual.leitura = r.leitura || "";
        var falha = (r.avisos || []).filter(function (x) { return /falhou|não foi carregado/.test(x); })[0];
        if (falha) { folha("<h2>Leitura simples</h2><div>" + esc(falha) + "</div><button class='forte' id='fOk'>Entendi</button>"); $("#fOk").onclick = fecharFolha; }
        else toast(r.resumo || "Fluxograma desenhado");
      }
      $("#nomeDes").textContent = atual.nome;
      return guardarAtual(true);
    }).catch(function (e) { tela("tTexto"); aviso("Falha ao abrir ou guardar o desenho: " + (e.message || e)); });
  }
  function selecionado() { var s = modeler.get("selection").get(); return s.length === 1 ? s[0] : null; }
  $("#bDesfazer").onclick = function () { modeler.get("commandStack").undo(); };
  $("#bRefazer").onclick = function () { modeler.get("commandStack").redo(); };
  $("#bPecas").onclick = function () { var c = $("#canvas"); c.classList.toggle("pecas"); if (c.classList.contains("pecas")) toast("Arraste uma peça da lista para o desenho. Toque em “Peças novas” de novo para esconder."); };
  $("#bAjustar").onclick = function () { modeler.get("canvas").zoom("fit-viewport", "auto"); };
  /* Cor dos quadros: os mesmos três conjuntos do programa do PC (pastel, sério, vivo), com fundo e borda casados */
  var PALETAS = {
    pastel: [["Azul", "#dbeafe", "#1f5fa8"], ["Verde", "#dcf5e6", "#13915a"], ["Amarelo", "#fff3c4", "#a87900"], ["Laranja", "#ffe4cc", "#b85c00"],
      ["Vermelho", "#fde0dd", "#c0392b"], ["Roxo", "#ece3fb", "#6b3fb5"], ["Rosa", "#fde2ef", "#b03a78"], ["Cinza", "#eef0f3", "#5b6575"]],
    serio: [["Azul", "#e8eef6", "#1f5fa8"], ["Verde", "#e3efe9", "#0f6b45"], ["Ocre", "#f4ecd6", "#7a5a00"], ["Terra", "#f3e3da", "#8f3d12"],
      ["Vinho", "#f1dedc", "#8f1d1d"], ["Índigo", "#e6e2ee", "#4a3a78"], ["Petróleo", "#dcebed", "#1c5f6b"], ["Grafite", "#e5e7eb", "#1d2430"]],
    vivo: [["Azul", "#a9cdf5", "#0f3a6b"], ["Verde", "#9fdcbb", "#0a5c39"], ["Amarelo", "#ffe066", "#6b5500"], ["Laranja", "#ffbf80", "#8a4500"],
      ["Vermelho", "#f5a39e", "#8f1d1d"], ["Roxo", "#c9b3f2", "#48278a"], ["Rosa", "#f5a8cd", "#8f2a5c"], ["Cinza", "#c5cbd3", "#374151"]]
  };
  var NOMES_PALETA = { pastel: "Pastel", serio: "Sério", vivo: "Vivo" };
  function quadrosDoDesenho() {
    return modeler.get("elementRegistry").filter(function (e) { return !e.labelTarget && /^bpmn:(.*Task|.*Event|.*Gateway|SubProcess|CallActivity)$/.test(e.type); });
  }
  function abrirCores(paleta) {
    paleta = PALETAS[paleta] ? paleta : (A.obter("paleta") || "pastel");
    var sel = modeler.get("selection").get().filter(function (e) { return !e.labelTarget; });
    var h = "<h2>Cor</h2><div style='color:var(--suave);font-size:14px;margin-top:-4px'>" +
      (sel.length ? (sel.length === 1 ? "Para o quadro tocado." : "Para os " + sel.length + " itens escolhidos.") : "Nenhum quadro tocado: escolha a cor e toque em “Pintar todos”, ou feche e toque num quadro.") + "</div>" +
      "<div class='paletas'>" + Object.keys(PALETAS).map(function (k) { return "<button data-p='" + k + "'" + (k === paleta ? " class='escolhida'" : "") + ">" + NOMES_PALETA[k] + "</button>"; }).join("") + "</div>" +
      "<div class='amostras'>" + PALETAS[paleta].map(function (c, i) { return "<button data-c='" + i + "' style='background:" + c[1] + ";border-color:" + c[2] + ";color:" + c[2] + "'>" + c[0] + "</button>"; }).join("") +
      "<button class='sem' data-c='sem'>Sem cor</button></div>" +
      "<button id='fTodos'>Pintar todos os quadros com a última cor</button>";
    folha(h);
    var ultima = null;
    function aplicar(alvo, c) {
      if (!alvo.length) { toast("Toque num quadro primeiro, ou use “Pintar todos”"); return false; }
      modeler.get("modeling").setColor(alvo, c ? { fill: c[1], stroke: c[2] } : { fill: undefined, stroke: undefined });
      return true;
    }
    [].forEach.call(document.querySelectorAll(".paletas button"), function (b) {
      b.onclick = function () { A.guardar("paleta", b.getAttribute("data-p")); abrirCores(b.getAttribute("data-p")); };
    });
    [].forEach.call(document.querySelectorAll(".amostras button"), function (b) {
      b.onclick = function () {
        var k = b.getAttribute("data-c"), c = k === "sem" ? null : PALETAS[paleta][+k];
        ultima = { c: c };
        if (sel.length) { if (aplicar(sel, c)) fecharFolha(); }
        else toast((c ? c[0] : "Sem cor") + " escolhida. Agora toque em “Pintar todos”.");
      };
    });
    $("#fTodos").onclick = function () {
      if (!ultima) { toast("Escolha uma cor primeiro"); return; }
      if (aplicar(quadrosDoDesenho(), ultima.c)) { fecharFolha(); toast("Pronto. “Desfazer” volta como estava."); }
    };
  }
  /* Tamanho e letra: as mesmas opções do programa do PC (edicao.js é cópia do app.js dele) */
  function trocarLetra(d) {
    var nova = Math.min(22, Math.max(8, letraDes + d)); if (nova === letraDes) return;
    modeler.saveXML({ format: false }).then(function (r) {
      A.guardar("letra", String(nova)); modeler.destroy(); modeler = null; $("#canvas").innerHTML = "";
      criarEditor(); return modeler.importXML(r.xml);
    }).then(function () { modeler.get("canvas").zoom("fit-viewport", "auto"); toast("Letra em " + nova + " pontos. O “desfazer” recomeça daqui."); })
      .catch(function (e) { toast("Não consegui mudar a letra: " + (e.message || e)); });
  }
  $("#bTam").onclick = function () {
    var E = window.FBEdicao, sel = E.selecionados().length;
    folha("<h2>Tamanho e letra</h2><div style='color:var(--suave);font-size:14px'>" + (sel ? sel + " selecionado(s)" : "Nada selecionado: vale para todos os elementos") + "</div>" +
      "<b>Tamanho dos quadros</b><div class='paletas'><button data-o='t-'>−</button><button data-o='t+'>+</button><button data-o='P'>P</button><button data-o='M'>M</button><button data-o='G'>G</button></div>" +
      "<div class='paletas'><button data-o='cx'>Caixas ao texto</button><button data-o='ig'>Igualar</button></div>" +
      "<b>Letra do desenho</b><div class='paletas'><button data-o='l-'>A −</button><button data-o='l+'>A +</button></div>" +
      "<b>Título da raia</b><div class='paletas'><button data-o='r-'>−</button><button data-o='r+'>+</button><button data-o='ra'>Ao tamanho</button></div>" +
      "<b>Cor só do fundo / só da borda</b><div class='paletas'><input type='color' id='cFundo' value='#dbeafe'><input type='color' id='cBorda' value='#1f5fa8'></div>" +
      "<button class='forte' id='fOk'>Pronto</button>");
    $("#fOk").onclick = fecharFolha;
    $("#cFundo").onchange = function () { E.pintar({ fill: this.value }); };
    $("#cBorda").onchange = function () { E.pintar({ stroke: this.value }); };
    $("#folhaCx").querySelectorAll("button[data-o]").forEach(function (b) {
      b.onclick = function () {
        var o = b.getAttribute("data-o");
        if (o === "t-") E.escala(1 / 1.15); else if (o === "t+") E.escala(1.15);
        else if (o === "P" || o === "M" || o === "G") E.tamanho(o);
        else if (o === "cx") E.caixasAoTexto(); else if (o === "ig") E.igualar();
        else if (o === "l-") { fecharFolha(); trocarLetra(-1); } else if (o === "l+") { fecharFolha(); trocarLetra(1); }
        else if (o === "r-") E.letraRaia(-1); else if (o === "r+") E.letraRaia(1); else if (o === "ra") E.titulosAoTamanho();
      };
    });
  };
  $("#bCor").onclick = function () { abrirCores(); };
  $("#bRenomear").onclick = function () {
    var el = selecionado(); if (!el) { toast("Toque num quadro primeiro"); return; }
    folha("<h2>Nome do quadro</h2><input id='fNome' value=\"" + esc(el.businessObject.name || "") + "\"><button class='forte' id='fOk'>Trocar o nome</button>");
    setTimeout(function () { $("#fNome").focus(); }, 80);
    $("#fOk").onclick = function () { modeler.get("modeling").updateLabel(el, $("#fNome").value.trim()); fecharFolha(); };
  };
  $("#bApagar").onclick = function () {
    var s = modeler.get("selection").get(); if (!s.length) { toast("Toque num quadro primeiro"); return; }
    modeler.get("modeling").removeElements(s.slice()); toast("Apagado. “Desfazer” traz de volta.");
  };
  $("#bTexto").onclick = function () { guardarAtual(true).then(function () { tela("tTexto"); contarErros(); }); };
  $("#bDesenhoVoltar").onclick = function () { guardarAtual(true).then(function () { desenharLista(); tela("tInicio"); }); };
  $("#bSalvar").onclick = function () {
    folha("<h2>Guardar com que nome?</h2><input id='fNome' value=\"" + esc(atual.nome === "Sem título" ? "" : atual.nome) + "\" placeholder='Nome do fluxograma'><button class='forte' id='fOk'>Guardar</button>");
    setTimeout(function () { $("#fNome").focus(); }, 80);
    $("#fOk").onclick = function () { atual.nome = $("#fNome").value.trim() || "Sem título"; $("#nomeDes").textContent = atual.nome; fecharFolha(); guardarAtual(); };
  };

  /* ---------- toque: o editor só entende mouse; aqui o dedo vira mouse, e dois dedos movem e ampliam ---------- */
  function toque(cont) {
    var um = null, dois = null, ultToque = 0, ultAlvo = null, moveu = false;
    function rato(tipo, t, alvo, extra) {
      var o = { bubbles: true, cancelable: true, view: window, clientX: t.clientX, clientY: t.clientY, screenX: t.screenX, screenY: t.screenY, button: 0, buttons: tipo === "mouseup" ? 0 : 1, detail: (extra && extra.detail) || 1 };
      (alvo || document.elementFromPoint(t.clientX, t.clientY) || cont).dispatchEvent(new MouseEvent(tipo, o));
    }
    function dist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
    function meio(a, b) { return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; }
    cont.addEventListener("touchstart", function (e) {
      if (e.target.closest("input,textarea,[contenteditable]")) return;
      e.preventDefault();
      if (e.touches.length === 1) { um = e.touches[0]; moveu = false; rato("mousemove", um, e.target); rato("mousedown", um, e.target); }
      else if (e.touches.length === 2) {
        if (um) { rato("mouseup", um); um = null; }
        var c = modeler.get("canvas");
        dois = { d: dist(e.touches[0], e.touches[1]), m: meio(e.touches[0], e.touches[1]), z: c.zoom() };
      }
    }, { passive: false });
    cont.addEventListener("touchmove", function (e) {
      if (e.target.closest("input,textarea,[contenteditable]")) return;
      e.preventDefault();
      if (dois && e.touches.length === 2) {
        var c = modeler.get("canvas"), m = meio(e.touches[0], e.touches[1]), r = cont.getBoundingClientRect();
        c.scroll({ dx: m.x - dois.m.x, dy: m.y - dois.m.y });
        var z = Math.max(0.2, Math.min(4, dois.z * dist(e.touches[0], e.touches[1]) / dois.d));
        c.zoom(z, { x: m.x - r.left, y: m.y - r.top });
        dois.m = m;
      } else if (um && e.touches.length === 1) {
        var t = e.touches[0];
        if (Math.hypot(t.clientX - um.clientX, t.clientY - um.clientY) > 4) moveu = true;
        um = t; rato("mousemove", t);
      }
    }, { passive: false });
    function fim(e) {
      if (e.target.closest("input,textarea,[contenteditable]")) return;
      e.preventDefault();
      if (dois && e.touches.length < 2) dois = null;
      if (um && e.touches.length === 0) {
        var t = e.changedTouches[0], alvo = document.elementFromPoint(t.clientX, t.clientY) || cont;
        rato("mouseup", t, alvo);
        if (!moveu) {
          rato("click", t, alvo);
          var agora = Date.now();
          if (agora - ultToque < 350 && ultAlvo === alvo) rato("dblclick", t, alvo, { detail: 2 });
          ultToque = agora; ultAlvo = alvo;
        }
        um = null;
      }
    }
    cont.addEventListener("touchend", fim, { passive: false });
    cont.addEventListener("touchcancel", fim, { passive: false });
  }

  /* ---------- enviar: imagem, PDF ou arquivo do editor ---------- */
  function imagem(mime, k) {
    return modeler.saveSVG().then(function (r) {
      return new Promise(function (ok, falha) {
        var img = new Image();
        img.onload = function () {
          var max = 6000, borda = 16;
          if (img.width * k > max || img.height * k > max) k = Math.min(max / img.width, max / img.height);
          var c = document.createElement("canvas");
          c.width = Math.ceil((img.width + 2 * borda) * k); c.height = Math.ceil((img.height + 2 * borda) * k);
          var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high";
          g.drawImage(img, borda * k, borda * k, img.width * k, img.height * k);
          ok({ dados: c.toDataURL(mime, 0.92).split(",")[1], w: c.width, h: c.height });
        };
        img.onerror = function () { falha(new Error("não foi possível montar a imagem")); };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(r.svg);
      });
    });
  }
  /* PDF em A4 deitado ou em pé conforme o desenho. Desenho comprido demais para caber legível numa folha (fluxo com raias
     e muitos passos) sai em várias folhas deitadas, em sequência, com um pedaço repetido na emenda. */
  function pdf(jpg) {
    var bin = atob(jpg.dados), deitado = jpg.w >= jpg.h, W = deitado ? 842 : 595, H = deitado ? 595 : 842, m = 24, f = 1;
    var esc2 = Math.min((W - 2 * m) / jpg.w, (H - 2 * m) / jpg.h);
    // legível: uns 6 quadros por folha (cada quadro tem 180 px no desenho e a imagem sai a 2,5x)
    var legivel = Math.min((W - 2 * m) / (6.5 * 180 * 2.5), (H - 2 * m) / jpg.h);
    if (deitado && legivel > esc2 * 1.4) f = Math.min(8, Math.ceil(jpg.w * legivel / (W - 2 * m) - 0.05));
    var paginas = [];
    if (f <= 1) {
      var w = jpg.w * esc2, h = jpg.h * esc2;
      paginas.push("q " + w.toFixed(2) + " 0 0 " + h.toFixed(2) + " " + ((W - w) / 2).toFixed(2) + " " + ((H - h) / 2).toFixed(2) + " cm /Im0 Do Q");
    } else {
      var util = W - 2 * m, sobra = 30, s = Math.min(legivel, (util * f - sobra * (f - 1)) / jpg.w), wi = jpg.w * s, hi = jpg.h * s, passo = (wi - util) / (f - 1);
      for (var p = 0; p < f; p++) {
        var x0 = m - p * passo, y0 = (H - hi) / 2 + 10;
        paginas.push("q " + m + " " + m + " " + util + " " + (H - 2 * m) + " re W n " + wi.toFixed(2) + " 0 0 " + hi.toFixed(2) + " " + x0.toFixed(2) + " " + y0.toFixed(2) + " cm /Im0 Do Q" +
          " BT /F1 9 Tf " + (W - m - 60) + " " + (m - 14) + " Td (folha " + (p + 1) + " de " + f + ") Tj ET");
      }
    }
    var objs = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      "<< /Type /XObject /Subtype /Image /Width " + jpg.w + " /Height " + jpg.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + bin.length + " >>\nstream\n" + bin + "\nendstream"];
    var kids = [];
    paginas.forEach(function (c) {
      objs.push("<< /Length " + c.length + " >>\nstream\n" + c + "\nendstream");
      objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /XObject << /Im0 4 0 R >> /Font << /F1 3 0 R >> >> /Contents " + (objs.length) + " 0 R >>");
      kids.push(objs.length + " 0 R");
    });
    objs[1] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + kids.length + " >>";
    var out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", pos = [];
    objs.forEach(function (o, i) { pos.push(out.length); out += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
    var xref = out.length;
    out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + pos.map(function (p) { return ("0000000000" + p).slice(-10) + " 00000 n \n"; }).join("");
    out += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
    return btoa(out);
  }
  function enviar(tipo, modo) {
    var nome = nomeArquivo(atual.nome), feito;
    if (tipo === "png") feito = imagem("image/png", 2).then(function (i) { A.enviar(nome + ".png", "image/png", i.dados, modo); });
    else if (tipo === "pdf") feito = imagem("image/jpeg", 2.5).then(function (i) { A.enviar(nome + ".pdf", "application/pdf", pdf(i), modo); });
    else if (tipo === "txt") feito = Promise.resolve().then(function () {
      var t = $("#texto").value + String.fromCharCode(10, 10) + "[Fluxogramas " + A.versao() + "; leitura " + (atual.leitura || "?") + "]";
      A.enviar(nome + ".txt", "text/plain", btoa(unescape(encodeURIComponent(t))), modo);
    });
    else feito = modeler.saveXML({ format: true }).then(function (r) { A.enviar(nome + ".bpmn", "application/xml", btoa(unescape(encodeURIComponent(r.xml))), modo); });
    return feito.then(function () { if (modo === "baixar") toast("Salvo na pasta Download do aparelho"); }, function (e) { toast("Não deu certo: " + e.message); });
  }
  $("#bEnviar").onclick = function () {
    folha("<h2>Enviar ou salvar</h2>" +
      "<button class='forte' data-t='pdf' data-m='compartilhar'>Enviar em PDF (WhatsApp, e-mail…)</button>" +
      "<button data-t='png' data-m='compartilhar'>Enviar como imagem</button>" +
      "<button data-t='bpmn' data-m='compartilhar'>Enviar o arquivo editável (.bpmn)</button>" +
      "<button data-t='txt' data-m='compartilhar'>Enviar o texto transcrito</button>" +
      "<button data-t='pdf' data-m='baixar'>Salvar o PDF no aparelho</button>" +
      "<button data-t='png' data-m='baixar'>Salvar a imagem no aparelho</button>");
    $("#folhaCx").onclick = function (e) { var b = e.target.closest("button[data-t]"); if (!b) return; fecharFolha(); enviar(b.getAttribute("data-t"), b.getAttribute("data-m")); };
  };

  /* ---------- botão Voltar do Android ---------- */
  function voltar() {
    if ($("#folha").classList.contains("ativa")) { fecharFolha(); return true; }
    if ($("#tDesenho").classList.contains("ativa")) { $("#bDesenhoVoltar").click(); return true; }
    if ($("#tTexto").classList.contains("ativa")) { $("#bTextoVoltar").click(); return true; }
    if ($("#tGravar").classList.contains("ativa")) { if (!$("#bParar").disabled) $("#bGravarVoltar").click(); return true; }
    return false;
  }
  window.appVoltar = voltar;

  desenharLista();
  /* ---------- coisas fofas (30/11): saudação, dicas, festa; "modo sério" desliga ---------- */
  function aplicarSerio() {
    var serio = A.obter("serio") === "1";
    document.body.classList.toggle("serio", serio);
    $("#bSerio").textContent = serio ? "Modo sério ligado · voltar ao fofo" : "Prefere sem desenhos? Modo sério";
  }
  $("#bSerio").onclick = function () { A.guardar("serio", A.obter("serio") === "1" ? "0" : "1"); aplicarSerio(); };
  aplicarSerio();
  (function () {
    var h = new Date().getHours();
    $("#saudacao").textContent = h < 5 ? "Trabalhando tarde, hein? 🌙" : h < 12 ? "Bom dia! ☀️ O que vamos desenhar hoje?" : h < 18 ? "Boa tarde! 🌷 O que vamos desenhar hoje?" : "Boa noite! 🌙 O que vamos desenhar hoje?";
  })();
  var DICAS = ["Dica: diga quem faz cada passo (“a enfermeira confere…”) e cada pessoa ganha a sua faixa.",
    "Dica: “se tiver vaga…, se não…” vira uma pergunta com dois caminhos.",
    "Dica: “enquanto a farmácia separa, a equipe avisa…” vira passos ao mesmo tempo.",
    "Dica: depois de transcrever, toque em ✨ Revisar para conferir as palavras.",
    "Dica: dá para gravar mais um pedaço e juntar ao texto com “● Gravar mais”.",
    "Dica: no desenho, toque num quadro para renomear, mudar a cor ou apagar."];
  var dicaT = null, dicaN = Math.floor(Math.random() * DICAS.length);
  function comecarDicas() {
    var d = $("#dica"); d.style.display = "block";
    function mostrar() { d.textContent = DICAS[dicaN++ % DICAS.length]; }
    mostrar(); clearInterval(dicaT); dicaT = setInterval(mostrar, 7000);
  }
  function pararDicas() { clearInterval(dicaT); $("#dica").style.display = "none"; }
  function festa() {
    if (document.body.classList.contains("serio")) return;
    var f = $("#festa"), cores = ["#B9A5E0", "#F4A9C0", "#A8DCC8", "#FBE7A8"];
    [].forEach.call(f.querySelectorAll("i"), function (x) { x.remove(); });
    for (var k = 0; k < 26; k++) {
      var c = document.createElement("i"), ang = Math.random() * 2 * Math.PI, raio = 120 + Math.random() * 160;
      c.style.background = cores[k % 4]; c.style.setProperty("--x", Math.round(Math.cos(ang) * raio) + "px"); c.style.setProperty("--y", Math.round(Math.sin(ang) * raio) + "px");
      f.appendChild(c);
    }
    f.classList.add("ativa"); setTimeout(function () { f.classList.remove("ativa"); }, 1700);
  }

  $("#versao").textContent = "versão " + A.versao() + (window.TextoLivre && window.ModeloTexto ? "" : " · leitor treinado NÃO carregou");
  window.fb = { enviar: enviar, pdf: pdf, imagem: imagem, listar: listar };
})();
