/* Fala -> texto dentro do navegador, sem enviar o áudio a lugar nenhum: Transformers.js (ONNX Runtime em WebAssembly)
   com o Whisper multilíngue small (licença Apache-2.0). Desde 30/11 só existe a transcrição Caprichada (pedido dela). */
import { pipeline, env } from "./vendor/tjs/transformers.min.js";

env.allowRemoteModels = true;
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL("./vendor/ort/", import.meta.url).href;
// mais de um núcleo só quando a página está isolada (o sw.js cuida disso); senão o navegador recusa
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;

const TAXA = 16000;

/* corta a gravação em pedaços de até 25 s, procurando o trecho mais silencioso dos últimos 4 s de cada pedaço */
function pedacos(a) {
  const max = 25 * TAXA, busca = 4 * TAXA, janela = TAXA / 5, lista = [];
  let i = 0;
  while (a.length - i > max) {
    let melhor = i + max, menor = Infinity;
    for (let p = i + max - busca; p + janela <= i + max; p += janela / 2) {
      let e = 0; for (let q = p; q < p + janela; q++) e += a[q] * a[q];
      if (e < menor) { menor = e; melhor = Math.floor(p + janela / 2); }
    }
    lista.push(a.subarray(i, melhor)); i = melhor;
  }
  if (a.length - i > TAXA / 4) lista.push(a.subarray(i));
  return lista;
}

/* Whisper small (248 MB): passa do limite de arquivo do GitHub Pages, então é baixado uma vez do Hugging Face
   (onnx-community/whisper-small, Apache-2.0) e fica guardado no navegador; o áudio nunca sai do aparelho. */
let leitor = null;
async function carregar(baixando) {
  if (leitor) return leitor;
  const feito = {}, total = {};
  leitor = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small", {
    dtype: "q8", device: "wasm",
    progress_callback: p => {
      if (p.status !== "progress" || !p.file || !p.total) return;
      feito[p.file] = p.loaded; total[p.file] = p.total;
      const f = Object.values(feito).reduce((x, y) => x + y, 0), t = Object.values(total).reduce((x, y) => x + y, 0);
      if (t > 20e6) baixando(Math.min(99, Math.round(100 * f / t)));
    }
  });
  return leitor;
}

export async function transcrever(amostras, progresso, qual, baixando) {
  progresso = progresso || (() => {}); baixando = baixando || (() => {});
  progresso(3);
  const leitor = await carregar(baixando);
  const partes = pedacos(amostras), textos = [];
  for (let n = 0; n < partes.length; n++) {
    progresso(8 + Math.round(90 * n / partes.length));
    const r = await leitor(partes[n], { language: "portuguese", task: "transcribe" });
    const t = (r && r.text || "").trim();
    if (t) textos.push(t);
  }
  progresso(100);
  return textos.join(" ").replace(/\s+/g, " ").trim();
}
