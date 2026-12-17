/* Leitor de Exames: decodificador que roda num Web Worker, fora da tela.
   Abre JPEG 2000 (OpenJPEG em WebAssembly) e JPEG Lossless (JS puro) sem travar
   a página. Não acessa a rede: as bibliotecas e o .wasm chegam pela mensagem
   "iniciar". Ao fechar o exame, o painel encerra este worker (terminate), o que
   devolve toda a memória do WebAssembly, inclusive os pixels decodificados. */
'use strict';
let fabrica = null, wasm = null, oj = null;
const silencio = () => {};

/* Acompanhamento Odontológico: este worker também abre o .rar (mensagem "rar").
   No chamada o .rar é aberto na página, mas a CSP da página do app bloqueia o
   WebAssembly e o eval do node-unrar-js; o worker não herda essa CSP. O leitor
   cria um worker só para o .rar e o encerra logo depois. */
const temDICM = (b) => b.length >= 132 && b[128] === 0x44 && b[129] === 0x49 && b[130] === 0x43 && b[131] === 0x4d;
// Mesma regra do ignorarCaminho do leitor.js; a lista de extensões vem na mensagem.
function ignorarCaminho(caminho, fora) {
  const partes = String(caminho || '').toLowerCase().split(/[\\/]+/).filter(Boolean);
  if (partes.some((p) => p === 'weasis' || p === '__macosx')) return true;
  const arq = partes[partes.length - 1] || '';
  if (!arq || arq.startsWith('._') || arq === 'dicomdir' || arq === 'thumbs.db' || arq === 'desktop.ini') return true;
  const ponto = arq.lastIndexOf('.');
  return ponto > 0 && (fora || []).includes(arq.slice(ponto + 1));
}
async function abrirRar(m) {
  try {
    if (!self.Unrar) importScripts(m.script);
    const ext = await self.Unrar.abrir({ wasmBinary: m.wasm, data: m.dados });
    const { files } = ext.extract({ files: (fh) => !fh.flags.directory && !ignorarCaminho(fh.name, m.fora) });
    const arquivos = [], transf = [];
    for (const f of files) {
      const b = f.extraction;
      if (b && temDICM(b)) { const c = b.slice(); arquivos.push({ caminho: f.fileHeader.name, buffer: c.buffer }); transf.push(c.buffer); }
    }
    self.postMessage({ ok: true, arquivos }, transf);
  } catch (e) {
    const t = String((e && (e.reason || e.message)) || e);
    self.postMessage({ ok: false, codigo: /PASSWORD/i.test(t) ? 'rar-senha' : 'rar-erro' });
  }
}

self.onmessage = async (ev) => {
  const m = ev.data || {};
  if (m.tipo === 'rar') return abrirRar(m);
  if (m.tipo === 'iniciar') {
    try {
      if (m.scripts && m.scripts.length) importScripts(...m.scripts);
      wasm = m.wasm || null;
      fabrica = self.OpenJPEGWASM || null;
      self.postMessage({ id: m.id, ok: true });
    } catch (e) {
      self.postMessage({ id: m.id, ok: false, codigo: 'bibliotecas', erro: String((e && e.message) || e) });
    }
    return;
  }
  try {
    const dados = m.dados; // Uint8Array com o quadro comprimido
    if (m.tipo === 'j2k') {
      if (!fabrica || !wasm) throw new Error('decodificador JPEG 2000 indisponível');
      if (!oj) oj = await fabrica({ wasmBinary: wasm.slice(0), print: silencio, printErr: silencio });
      const dec = new oj.J2KDecoder();
      try {
        dec.getEncodedBuffer(dados.length).set(dados);
        dec.decode();
        const fi = dec.getFrameInfo();
        const saida = dec.getDecodedBuffer().slice(); // copia para fora do heap do wasm
        self.postMessage({
          id: m.id, ok: true, largura: fi.width, altura: fi.height, bits: fi.bitsPerSample,
          componentes: fi.componentCount, comSinal: !!fi.isSigned, buffer: saida.buffer,
        }, [saida.buffer]);
      } finally { dec.delete(); }
      return;
    }
    if (m.tipo === 'jll') {
      if (!self.JpegLossless) throw new Error('decodificador JPEG Lossless indisponível');
      const dec = new self.JpegLossless.Decoder();
      const copia = dados.slice();
      const saida = dec.decompress(copia.buffer, 0, copia.byteLength);
      const buf = saida instanceof ArrayBuffer ? saida : saida.buffer.slice(saida.byteOffset, saida.byteOffset + saida.byteLength);
      self.postMessage({
        id: m.id, ok: true, largura: dec.xDim || dec.frame.dimX, altura: dec.yDim || dec.frame.dimY,
        bits: dec.numBytes === 1 ? 8 : 16, precisao: dec.frame.precision,
        componentes: dec.numComp || dec.frame.numComp, comSinal: false, buffer: buf,
      }, [buf]);
      return;
    }
    throw new Error('tipo desconhecido');
  } catch (e) {
    self.postMessage({ id: m.id, ok: false, codigo: 'decodificar', erro: String((e && e.message) || e) });
  }
};
