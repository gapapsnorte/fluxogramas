/* Fala -> texto dentro do navegador, sem enviar o áudio a lugar nenhum: Transformers.js (ONNX Runtime em WebAssembly)
   com o modelo Whisper "base" multilíngue (licença Apache-2.0), servido da própria página (pasta modelos/). */
import { pipeline, env } from "./vendor/tjs/transformers.min.js";

env.allowRemoteModels = false;
env.allowLocalModels = true;
// caminho sem "https://": com endereço completo a biblioteca não confere se os arquivos existem e deixa de carregar o leitor de áudio
env.localModelPath = new URL("./modelos/", import.meta.url).pathname;
env.backends.onnx.wasm.wasmPaths = new URL("./vendor/ort/", import.meta.url).href;
// mais de um núcleo só quando a página está isolada (o sw.js cuida disso); senão o navegador recusa
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;

const TAXA = 16000;
let leitor = null;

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

export async function transcrever(amostras, progresso) {
  progresso = progresso || (() => {});
  if (!leitor) {
    progresso(3);
    leitor = await pipeline("automatic-speech-recognition", "whisper-base", { dtype: "q8", device: "wasm" });
  }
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
