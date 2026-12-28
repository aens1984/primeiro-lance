// Leitor do instrutor: transforma frases em áudio dentro de um Web Worker, no próprio aparelho.
// texto → fonemas (eSpeak NG) → números → onda sonora (voz Piper "cadu", executada pelo ONNX Runtime).
// Recebe { carregar: true }, { id, frase } ou { calar: true }; devolve { progresso }, { preparando }, { pronto } ou { falhou }, e { id, onda } ou { id, erro }.
import * as ort from './ort.wasm.bundle.min.mjs';
import { initialize, setVoice, getPhonemes } from './espeak/dist/espeak.mjs';

const VERSAO = 'cadu-1'; // mude ao trocar o modelo ou o ONNX Runtime, para descartar a cópia guardada
const ARQUIVOS = { 'ort-wasm-simd-threaded.wasm': 14848852, 'cadu.onnx': 31996030 }; // bytes depois de decodificados
const EM_TEXTO = { 'cadu.onnx': ['cadu.onnx.1.txt', 'cadu.onnx.2.txt'] }; // base64, em partes
const TOTAL = Object.values(ARQUIVOS).reduce((a, b) => a + b);
const url = nome => new URL('./' + nome, import.meta.url).href;

// ---------- cópia guardada no aparelho (IndexedDB), para baixar uma vez só ----------
const pedido = r => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
async function guarda() {
  const r = indexedDB.open('pl-instrutor-voz', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('arquivos');
  return pedido(r);
}
async function guardado(nome) {
  try { const db = await guarda(), v = await pedido(db.transaction('arquivos').objectStore('arquivos').get(VERSAO + '/' + nome)); db.close(); return v?.byteLength === ARQUIVOS[nome] ? v : null; } catch { return null; }
}
async function guardar(nome, bytes) {
  try {
    const db = await guarda(), loja = db.transaction('arquivos', 'readwrite').objectStore('arquivos');
    for (const k of await pedido(loja.getAllKeys())) if (!k.startsWith(VERSAO + '/')) loja.delete(k);
    await pedido(loja.put(bytes, VERSAO + '/' + nome)); db.close();
  } catch { /* sem espaço: baixa de novo na próxima vez */ }
}

// Decodifica base64 aos pedaços, conforme chega: não junta o texto inteiro na memória do celular.
const VALOR = new Uint8Array(128).fill(255);
[...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].forEach((c, i) => (VALOR[c.charCodeAt(0)] = i));
function base64() {
  let acumulado = 0, bits = 0;
  return texto => {
    const saida = new Uint8Array(Math.ceil((texto.length * 3) / 4) + 1);
    let n = 0;
    for (const c of texto) {
      const v = VALOR[c & 127];
      if (v === 255) continue; // "=" do fim
      acumulado = ((acumulado << 6) | v) & 0xffffff; bits += 6;
      if (bits >= 8) { bits -= 8; saida[n++] = (acumulado >> bits) & 255; }
    }
    return saida.subarray(0, n);
  };
}

const recebidos = {};
let avisado = -1;
function progresso(nome, n) {
  recebidos[nome] = n;
  const p = Math.min(99, Math.floor(100 * Object.values(recebidos).reduce((a, b) => a + b) / TOTAL));
  if (p !== avisado) postMessage({ progresso: avisado = p });
}
async function obter(nome) {
  const pronto = await guardado(nome);
  if (pronto) { recebidos[nome] = ARQUIVOS[nome]; return pronto; }
  const bytes = new Uint8Array(ARQUIVOS[nome]);
  let n = 0;
  for (const parte of EM_TEXTO[nome] || [nome]) {
    const r = await fetch(url(parte));
    if (!r.ok) throw new Error(parte + ': ' + r.status);
    const leitura = r.body.getReader(), decodificar = EM_TEXTO[nome] ? base64() : b => b;
    for (;;) {
      const { done, value } = await leitura.read();
      if (done) break;
      const trecho = decodificar(value);
      if (n + trecho.length > bytes.length) throw new Error(nome + ': tamanho inesperado');
      bytes.set(trecho, n); n += trecho.length; progresso(nome, n);
    }
  }
  if (n !== bytes.length) throw new Error(nome + ': arquivo incompleto');
  await guardar(nome, bytes.buffer);
  return bytes.buffer;
}

let sessao, config;
async function carregar() {
  const [wasm, modelo, c] = await Promise.all([
    obter('ort-wasm-simd-threaded.wasm'), obter('cadu.onnx'), fetch(url('cadu.json')).then(r => r.json()),
    fetch(url('espeak/dist/data/data.1.txt')).then(r => { if (!r.ok) throw new Error('eSpeak: ' + r.status); return r.arrayBuffer(); }).then(async b => {
      await initialize({ wasm: url('espeak/dist/wasm/espeak-ng.wasm'), manifest: url('espeak/dist/data/manifest.json'), data: new Blob([base64()(new Uint8Array(b))]) });
      await setVoice('pt-br');
    }),
  ]);
  config = c;
  postMessage({ preparando: true });
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.logLevel = 'error';
  sessao = await ort.InferenceSession.create(new Uint8Array(modelo), { executionProviders: ['wasm'] });
}

// O mesmo preparo que o Piper faz: fonemas separados um a um, ditongos juntos e um espaço vazio (0) entre eles.
function fonemas(frase) {
  let s = '';
  for (const c of getPhonemes(frase)) s += c.phonemes.replace(/\([^)]+\)/g, '') + c.terminator + (c.isSentenceEnd ? '' : ' ');
  const letras = [...s.trimEnd().normalize('NFD')], juntos = new Set(config.vowel_clusters.map(v => v.join('')));
  const ids = [...config.phoneme_id_map['^'], 0];
  for (let i = 0; i < letras.length; i++) {
    const par = letras[i] + (letras[i + 1] || ''), f = juntos.has(par) ? (i++, par) : letras[i];
    if (config.phoneme_id_map[f]) ids.push(...config.phoneme_id_map[f], 0);
  }
  return [...ids, ...config.phoneme_id_map.$];
}
async function sintetizar(frase) {
  const ids = fonemas(frase), { noise_scale, length_scale, noise_w } = config.inference;
  const r = await sessao.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', [BigInt(ids.length)], [1]),
    scales: new ort.Tensor('float32', [noise_scale, length_scale, noise_w], [3]),
  });
  const onda = Float32Array.from(r[sessao.outputNames[0]].data);
  let pico = 0.01;
  for (const x of onda) pico = Math.max(pico, Math.abs(x));
  for (let i = 0; i < onda.length; i++) onda[i] *= 0.9 / pico;
  return onda;
}

let fila = [], trabalhando = false;
async function trabalhar() {
  if (trabalhando || !sessao) return;
  trabalhando = true;
  while (fila.length) {
    const { id, frase } = fila.shift();
    try { const onda = await sintetizar(frase); postMessage({ id, onda, taxa: config.audio.sample_rate }, [onda.buffer]); }
    catch (e) { postMessage({ id, erro: String(e) }); }
    await new Promise(r => setTimeout(r)); // deixa chegar um eventual "calar"
  }
  trabalhando = false;
}
onmessage = ({ data }) => {
  if (data.carregar) carregar().then(() => { postMessage({ pronto: true }); trabalhar(); }, e => postMessage({ falhou: String(e) }));
  else if (data.calar) fila = [];
  else { fila.push(data); trabalhar(); }
};
