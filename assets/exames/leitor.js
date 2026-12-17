/* Aba Leitor de Exames (Ferramentas) do Acompanhamento Odontológico.
   Porte da aba Exames do Painel de Chamada (chamada-monte-serrat, v3.61).
   Abre o .zip baixado do portal Meus Exames do STT (ou arquivos .dcm/.rar),
   mostra as imagens DICOM com o contraste certo e salva em JPG ou PNG na
   resolução original.

   Diferenças para o arquivo do chamada:
   - os caminhos das bibliotecas saem do endereço deste arquivo (assets/exames/),
     e não de /vendor/exames/ e /exames/ na raiz do servidor;
   - o .rar é aberto dentro do worker, e não na página: a página do app tem uma
     política de segurança (CSP) que não deixa rodar WebAssembly nem eval, que o
     node-unrar-js precisa. O worker não herda a CSP da página.

   Privacidade: tudo acontece neste navegador. Nenhum byte do exame vai para o
   servidor, para a internet, para localStorage/IndexedDB/cache, para o estado do
   app, para o backup ou para o console.
   Ao clicar em "Fechar exame" ou sair da aba, o exame é apagado da memória
   (o worker do decodificador é encerrado e as telas são zeradas).
   As bibliotecas ficam em assets/exames/vendor/ e só carregam quando precisam.

   Uso: const leitor = window.LeitorExames.montar(elemento, opcoes)
        leitor.focar()  ao mostrar a aba
        leitor.fechar() ao sair da aba (apaga o exame) */
(function () {
  'use strict';

  // Pasta deste arquivo (sem o ?v=), para achar as bibliotecas e o worker ao lado.
  const AQUI = (document.currentScript && document.currentScript.src) ? new URL('./', document.currentScript.src).href : new URL('./assets/exames/', location.href).href;
  const VENDOR = AQUI + 'vendor/';
  const WORKER = AQUI + 'decodificador.js';
  const PORTAL = 'https://meus-exames-stt.hubrasil.gov.br/';

  // ------------------------------------------------------------------ mensagens
  const ERROS = {
    'nao-reconhecido': ['Arquivo não reconhecido', 'Este arquivo não é um exame de imagem que o leitor consiga abrir. Use o arquivo .zip baixado do portal Meus Exames, do jeito que ele veio, ou arquivos .dcm.'],
    'zip-sem-imagens': ['Nenhuma imagem dentro do .zip', 'O arquivo foi aberto, mas não tem nenhuma imagem de exame (DICOM). Confira no portal Meus Exames se baixou o exame certo e tente de novo.'],
    'zip-corrompido': ['Arquivo incompleto', 'O arquivo parece incompleto ou danificado, o que costuma acontecer quando o download é interrompido. Baixe o exame de novo no portal Meus Exames.'],
    'zip-senha': ['Arquivo com senha', 'Este .zip está protegido por senha e o leitor não abre arquivos assim. Baixe o exame de novo no portal Meus Exames.'],
    'zip-metodo': ['Compactação não suportada', 'O .zip usa um tipo de compactação que o navegador não abre. Descompacte o arquivo no computador e arraste para cá a pasta DICOM ou os arquivos .dcm.'],
    'rar-erro': ['Não foi possível abrir o .rar', 'O arquivo .rar está danificado ou num formato que o leitor não abre. Descompacte no computador (botão direito do mouse › Extrair aqui) e arraste para cá a pasta DICOM, ou baixe o exame de novo no portal, em .zip.'],
    'rar-senha': ['Arquivo com senha', 'Este .rar está protegido por senha e o leitor não abre arquivos assim.'],
    'outro-compactado': ['Formato de arquivo não suportado', 'O leitor abre arquivos .zip, .rar e .dcm. Este parece ser um .7z ou .gz: descompacte no computador e arraste para cá a pasta DICOM ou os arquivos .dcm.'],
    'sem-imagem': ['Exame sem imagem', 'O arquivo é do tipo DICOM, mas não traz imagem (pode ser um laudo ou um índice). Abra o exame completo baixado do portal Meus Exames.'],
    'compressao': ['Formato de imagem não suportado', 'A imagem está gravada num formato que este leitor ainda não abre ({0}). Para ver este exame, use o visualizador do portal Meus Exames.'],
    'dicom-ilegivel': ['Não foi possível ler a imagem', 'O arquivo do exame parece danificado. Baixe o exame de novo no portal Meus Exames.'],
    'decodificar': ['Não foi possível abrir a imagem', 'A imagem parece danificada ou usa um recurso que o leitor ainda não conhece. Baixe o exame de novo ou use o visualizador do portal Meus Exames.'],
    'bibliotecas': ['O leitor não carregou por completo', 'Recarregue a página (tecla F5) e tente de novo.'],
    'navegador': ['Navegador desatualizado', 'Este leitor precisa de uma versão recente do Chrome ou do Edge. Atualize o navegador e tente de novo.'],
    'memoria': ['Exame grande demais', 'O computador ficou sem memória para abrir este exame. Feche outras abas e programas e tente de novo.'],
    'generico': ['Não foi possível abrir o arquivo', 'Algo deu errado ao abrir este exame. Tente de novo; se continuar, baixe o exame outra vez no portal Meus Exames.'],
  };
  class ErroLeitor extends Error {
    constructor(codigo, extra) { super(codigo); this.codigo = codigo; this.extra = extra || ''; }
  }
  function textoErro(e) {
    let cod = e && e.codigo;
    if (!cod && e && (e.name === 'RangeError' || /memory|allocation|Array buffer/i.test(String(e.message)))) cod = 'memoria';
    const [titulo, corpo] = ERROS[cod] || ERROS.generico;
    return { titulo, corpo: corpo.replace('{0}', (e && e.extra) || 'desconhecido') };
  }

  // -------------------------------------------------------- transfer syntaxes
  const TS_NATIVOS = new Set(['1.2.840.10008.1.2', '1.2.840.10008.1.2.1', '1.2.840.10008.1.2.2', '1.2.840.10008.1.2.1.99']);
  const TS_BIG = '1.2.840.10008.1.2.2', TS_DEFLATE = '1.2.840.10008.1.2.1.99';
  const TS_TIPO = {
    '1.2.840.10008.1.2.4.90': 'j2k', '1.2.840.10008.1.2.4.91': 'j2k',
    '1.2.840.10008.1.2.4.57': 'jll', '1.2.840.10008.1.2.4.70': 'jll',
    '1.2.840.10008.1.2.4.50': 'jpeg', '1.2.840.10008.1.2.4.51': 'jpeg',
    '1.2.840.10008.1.2.5': 'rle',
  };
  const TS_NOME = {
    '1.2.840.10008.1.2.4.80': 'JPEG-LS', '1.2.840.10008.1.2.4.81': 'JPEG-LS',
    '1.2.840.10008.1.2.4.92': 'JPEG 2000 parte 2', '1.2.840.10008.1.2.4.93': 'JPEG 2000 parte 2',
    '1.2.840.10008.1.2.4.201': 'HTJ2K', '1.2.840.10008.1.2.4.202': 'HTJ2K', '1.2.840.10008.1.2.4.203': 'HTJ2K',
    '1.2.840.10008.1.2.4.100': 'vídeo', '1.2.840.10008.1.2.4.101': 'vídeo', '1.2.840.10008.1.2.4.102': 'vídeo',
    '1.2.840.10008.1.2.4.103': 'vídeo', '1.2.840.10008.1.2.4.104': 'vídeo', '1.2.840.10008.1.2.4.105': 'vídeo',
    '1.2.840.10008.1.2.4.106': 'vídeo', '1.2.840.10008.1.2.4.107': 'vídeo', '1.2.840.10008.1.2.4.108': 'vídeo',
  };
  const nomeTs = (ts) => TS_NOME[ts] || (ts ? 'código ' + ts : 'desconhecido');

  const MODALIDADES = {
    CR: 'Radiografia', DX: 'Radiografia digital', PX: 'Radiografia panorâmica', IO: 'Radiografia intraoral',
    MG: 'Mamografia', CT: 'Tomografia', MR: 'Ressonância magnética', US: 'Ultrassom', XA: 'Angiografia',
    RF: 'Fluoroscopia', NM: 'Medicina nuclear', PT: 'PET', BMD: 'Densitometria óssea', ES: 'Endoscopia',
    XC: 'Fotografia', OP: 'Retinografia', SC: 'Imagem capturada', OT: 'Outro', OPT: 'Tomografia de coerência óptica',
    SM: 'Lâmina digital', ECG: 'Eletrocardiograma', DOC: 'Documento',
  };

  // ------------------------------------------------------- arquivos e pastas
  // Ficam de fora sem nem abrir: o visualizador Weasis que vem no zip do STT e
  // tipos que nunca são imagem DICOM. O resto é conferido pelo "DICM" no byte 128.
  const EXT_FORA = new Set('exe jar dll so dylib sh bat cmd inf ini txt htm html xml xsl xsd css js json properties cfg conf png gif ico jpg jpeg bmp svg pdf md class jnlp mf lic log zip rar 7z gz tar icns ttf otf woff woff2 sf rsa dsa pack xz lzma cer url lnk db'.split(' '));
  function ignorarCaminho(caminho) {
    const partes = String(caminho || '').toLowerCase().split(/[\\/]+/).filter(Boolean);
    if (partes.some((p) => p === 'weasis' || p === '__macosx')) return true;
    const arq = partes[partes.length - 1] || '';
    if (!arq || arq.startsWith('._') || arq === 'dicomdir' || arq === 'thumbs.db' || arq === 'desktop.ini') return true;
    const ponto = arq.lastIndexOf('.');
    return ponto > 0 && EXT_FORA.has(arq.slice(ponto + 1));
  }
  const temDICM = (b) => b.length >= 132 && b[128] === 0x44 && b[129] === 0x49 && b[130] === 0x43 && b[131] === 0x4d;
  function detectar(b) {
    if (temDICM(b)) return 'dicom';
    if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5 || b[2] === 7)) return 'zip';
    if (b.length >= 6 && b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21 && b[4] === 0x1a && b[5] === 0x07) return 'rar';
    if (b.length >= 6 && b[0] === 0x37 && b[1] === 0x7a && b[2] === 0xbc && b[3] === 0xaf) return 'outro';
    if (b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b) return 'outro';
    return null;
  }

  // Lê o que foi solto na aba, entrando em pastas (quem já descompactou o zip
  // pode arrastar a pasta inteira). Precisa pegar as entradas ainda no evento.
  function entradasDoDrop(dt) {
    const ents = [];
    for (const it of Array.from(dt.items || [])) {
      if (it.kind !== 'file') continue;
      const e = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
      if (e) ents.push(e);
    }
    return { ents, arquivos: Array.from(dt.files || []) };
  }
  async function arquivosDasEntradas({ ents, arquivos }) {
    if (!ents.length || !ents.some((e) => e.isDirectory)) return arquivos.map((a) => ({ arquivo: a, caminho: a.name }));
    const saida = [];
    const umArquivo = (e) => new Promise((ok, falha) => e.file(ok, falha));
    const lote = (r) => new Promise((ok, falha) => r.readEntries(ok, falha));
    async function visitar(e, caminho) {
      if (e.isFile) { saida.push({ arquivo: await umArquivo(e), caminho: caminho + e.name }); return; }
      if (!e.isDirectory || /^(weasis|__macosx)$/i.test(e.name)) return;
      const r = e.createReader();
      for (let l = await lote(r); l.length; l = await lote(r)) for (const f of l) await visitar(f, caminho + e.name + '/');
    }
    for (const e of ents) await visitar(e, '');
    return saida;
  }

  // ---------------------------------------------------------------------- zip
  // Leitor de zip próprio: a descompactação usa o DecompressionStream do
  // navegador (deflate), sem biblioteca. Usa o diretório central, porque o zip
  // do STT grava os tamanhos depois dos dados (bit 3).
  function streamDe(bytes) { return new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } }); }
  async function inflar(comp, tamanho, soDicom) {
    const leitor = streamDe(comp).pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    let saida = new Uint8Array(Math.max(tamanho || 0, 1024)), usado = 0, conferido = !soDicom;
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        if (usado + value.length > saida.length) {
          const maior = new Uint8Array(Math.max(saida.length * 2, usado + value.length));
          maior.set(saida.subarray(0, usado)); saida = maior;
        }
        saida.set(value, usado); usado += value.length;
        if (!conferido && usado >= 132) {
          if (!temDICM(saida)) { leitor.cancel().catch(() => {}); return null; }
          conferido = true;
        }
      }
    } catch (e) { throw new ErroLeitor('zip-corrompido'); }
    if (!conferido) return null;
    return usado === saida.length ? saida : saida.slice(0, usado);
  }
  async function abrirZip(buf, aoAvancar, vivo) {
    if (typeof DecompressionStream === 'undefined') throw new ErroLeitor('navegador');
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), n = buf.length;
    let fim = -1;
    for (let i = n - 22; i >= Math.max(0, n - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    if (fim < 0) throw new ErroLeitor('zip-corrompido');
    let total = dv.getUint16(fim + 10, true), cd = dv.getUint32(fim + 16, true);
    if ((total === 0xffff || cd === 0xffffffff) && fim >= 20 && dv.getUint32(fim - 20, true) === 0x07064b50) {
      const z = Number(dv.getBigUint64(fim - 12, true));
      if (z + 56 <= n && dv.getUint32(z, true) === 0x06064b50) { total = Number(dv.getBigUint64(z + 32, true)); cd = Number(dv.getBigUint64(z + 48, true)); }
    }
    const lista = [];
    const utf8 = new TextDecoder('utf-8'), antigo = new TextDecoder('ibm866');
    for (let i = 0, p = cd; i < total; i++) {
      if (p + 46 > n || dv.getUint32(p, true) !== 0x02014b50) throw new ErroLeitor('zip-corrompido');
      const flags = dv.getUint16(p + 8, true), metodo = dv.getUint16(p + 10, true);
      let tamC = dv.getUint32(p + 20, true), tamU = dv.getUint32(p + 24, true), local = dv.getUint32(p + 42, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const nome = (flags & 0x800 ? utf8 : antigo).decode(buf.subarray(p + 46, p + 46 + nl));
      if (tamU === 0xffffffff || tamC === 0xffffffff || local === 0xffffffff) {
        for (let q = p + 46 + nl, qf = q + xl; q + 4 <= qf;) {
          const id = dv.getUint16(q, true), sz = dv.getUint16(q + 2, true);
          if (id === 1) {
            let r = q + 4;
            if (tamU === 0xffffffff) { tamU = Number(dv.getBigUint64(r, true)); r += 8; }
            if (tamC === 0xffffffff) { tamC = Number(dv.getBigUint64(r, true)); r += 8; }
            if (local === 0xffffffff) local = Number(dv.getBigUint64(r, true));
            break;
          }
          q += 4 + sz;
        }
      }
      lista.push({ nome, flags, metodo, tamC, tamU, local });
      p += 46 + nl + xl + cl;
    }
    const candidatos = lista.filter((e) => !e.nome.endsWith('/') && !ignorarCaminho(e.nome));
    const achados = [];
    let comSenha = 0, metodoEstranho = 0;
    for (let i = 0; i < candidatos.length; i++) {
      if (!vivo()) return [];
      aoAvancar(i, candidatos.length, achados.length);
      const e = candidatos[i];
      if (e.local + 30 > n || dv.getUint32(e.local, true) !== 0x04034b50) throw new ErroLeitor('zip-corrompido');
      const ini = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
      if (ini + e.tamC > n) throw new ErroLeitor('zip-corrompido');
      if (e.flags & 1) { comSenha++; continue; }
      const comp = buf.subarray(ini, ini + e.tamC);
      let bytes = null;
      if (e.metodo === 0) bytes = temDICM(comp) ? comp.slice() : null;
      else if (e.metodo === 8) bytes = await inflar(comp.slice(), e.tamU, true);
      else { metodoEstranho++; continue; }
      if (bytes) achados.push({ bytes, caminho: e.nome });
    }
    aoAvancar(candidatos.length, candidatos.length, achados.length);
    if (!achados.length && comSenha) throw new ErroLeitor('zip-senha');
    if (!achados.length && metodoEstranho) throw new ErroLeitor('zip-metodo');
    return achados;
  }

  // -------------------------------------------------- carregar as bibliotecas
  const wasmGuardado = new Map(); // só bytes das bibliotecas, nunca do exame
  function fontesPadrao() {
    const abs = (p) => new URL(p, location.href).href;
    return {
      script: (arq) => abs(VENDOR + arq),
      scriptsWorker: () => [abs(VENDOR + 'openjpegwasm_decode.js'), abs(VENDOR + 'jpeg-lossless.js')],
      worker: () => abs(WORKER),
      wasm: async (arq) => {
        const r = await fetch(abs(VENDOR + arq), { credentials: 'same-origin' });
        if (!r.ok) throw new ErroLeitor('bibliotecas');
        return r.arrayBuffer();
      },
    };
  }
  async function obterWasm(fontes, arq) {
    if (!wasmGuardado.has(arq)) {
      const p = Promise.resolve().then(() => fontes.wasm(arq));
      wasmGuardado.set(arq, p);
      p.catch(() => wasmGuardado.delete(arq));
    }
    try { return await wasmGuardado.get(arq); } catch (e) { throw new ErroLeitor('bibliotecas'); }
  }
  const scriptsCarregando = new Map();
  function carregarGlobal(fontes, global, arq) {
    if (window[global]) return Promise.resolve();
    if (!scriptsCarregando.has(arq)) {
      scriptsCarregando.set(arq, new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = fontes.script(arq); s.async = true;
        s.onload = () => (window[global] ? ok() : falha(new ErroLeitor('bibliotecas')));
        s.onerror = () => { scriptsCarregando.delete(arq); s.remove(); falha(new ErroLeitor('bibliotecas')); };
        document.head.appendChild(s);
      }));
    }
    return scriptsCarregando.get(arq);
  }

  // Worker que decodifica JPEG 2000 e JPEG Lossless. Encerrar o worker devolve
  // toda a memória do WebAssembly, então ele é recriado a cada exame.
  function criarDecodificador(fontes) {
    let w = null, pronto = null, seq = 0;
    const pend = new Map();
    function enviar(msg, transf) {
      return new Promise((ok, falha) => { const id = ++seq; pend.set(id, { ok, falha }); w.postMessage(Object.assign({ id }, msg), transf || []); });
    }
    function iniciar() {
      if (pronto) return pronto;
      pronto = (async () => {
        const wasm = await obterWasm(fontes, 'openjpegwasm_decode.wasm');
        try { w = new Worker(fontes.worker()); } catch (e) { throw new ErroLeitor('bibliotecas'); }
        w.onmessage = (ev) => {
          const m = ev.data || {}, p = pend.get(m.id);
          if (!p) return;
          pend.delete(m.id);
          if (m.ok) p.ok(m); else p.falha(new ErroLeitor(m.codigo === 'bibliotecas' ? 'bibliotecas' : 'decodificar'));
        };
        w.onerror = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); for (const p of pend.values()) p.falha(new ErroLeitor('bibliotecas')); pend.clear(); };
        await enviar({ tipo: 'iniciar', scripts: fontes.scriptsWorker(), wasm: wasm.slice(0) });
      })();
      pronto.catch(() => { pronto = null; });
      return pronto;
    }
    return {
      async decodificar(tipo, dados) { await iniciar(); const c = dados.slice(); return enviar({ tipo, dados: c }, [c.buffer]); },
      encerrar() {
        if (w) w.terminate();
        w = null; pronto = null;
        for (const p of pend.values()) p.falha(new ErroLeitor('cancelado'));
        pend.clear();
      },
    };
  }

  // -------------------------------------------------------------------- dicom
  function decodificadorTexto(ds) {
    const cs = String(ds.string('x00080005') || '').toUpperCase();
    let nome = 'windows-1252';
    if (cs.includes('192')) nome = 'utf-8';
    else if (/IR 101\b/.test(cs)) nome = 'iso-8859-2';
    else if (/IR 148\b/.test(cs)) nome = 'iso-8859-9';
    else if (/GB18030|GBK/.test(cs)) nome = 'gb18030';
    try { return new TextDecoder(nome); } catch (e) { return new TextDecoder('windows-1252'); }
  }
  function texto(ds, tag, dec) {
    const el = ds.elements[tag];
    if (!el || !el.length) return '';
    return dec.decode(ds.byteArray.subarray(el.dataOffset, el.dataOffset + el.length)).replace(/[\0\s]+$/, '').trim();
  }
  function numeros(ds, tag) {
    const el = ds.elements[tag];
    if (!el || !el.length) return [];
    return String(ds.string(tag) || '').split('\\').map(Number).filter((v) => Number.isFinite(v));
  }
  function nomePaciente(pn) {
    const grupo = String(pn || '').split('=')[0];
    if (!grupo.includes('^')) return grupo.replace(/\s+/g, ' ').trim();
    const [familia, dado, meio, prefixo, sufixo] = grupo.split('^').map((s) => s.trim());
    return [prefixo, dado, meio, familia, sufixo].filter(Boolean).join(' ').replace(/\s+/g, ' ');
  }
  function lerData(s) {
    const m = String(s || '').replace(/\./g, '').match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m || m[2] === '00' || m[3] === '00') return null;
    return { iso: `${m[1]}-${m[2]}-${m[3]}`, br: `${m[3]}/${m[2]}/${m[1]}` };
  }
  function lerHora(s) {
    const m = String(s || '').replace(/:/g, '').match(/^(\d{2})(\d{2})?/);
    if (!m || +m[1] > 23 || (m[2] && +m[2] > 59)) return '';
    return `${m[1]}:${m[2] || '00'}`;
  }
  // Quando a imagem foi feita: aquisição, depois conteúdo, série e estudo.
  function momentoDoExame(ds) {
    const dt = String(ds.string('x0008002a') || '').trim();
    if (lerData(dt)) return Object.assign(lerData(dt), { hora: lerHora(dt.slice(8)) });
    for (const [d, h] of [['x00080022', 'x00080032'], ['x00080023', 'x00080033'], ['x00080021', 'x00080031'], ['x00080020', 'x00080030']]) {
      const data = lerData(ds.string(d));
      if (data) return Object.assign(data, { hora: lerHora(ds.string(h)) });
    }
    return null;
  }
  function lerIdade(campo, nasc, exame) {
    const m = String(campo || '').trim().match(/^(\d{1,3})\s*([DWMY])$/i);
    if (m && +m[1] > 0) {
      const n = +m[1], u = m[2].toUpperCase();
      return n + ' ' + { D: ['dia', 'dias'], W: ['semana', 'semanas'], M: ['mês', 'meses'], Y: ['ano', 'anos'] }[u][n === 1 ? 0 : 1];
    }
    if (!nasc || !exame) return '';
    const [a1, m1, d1] = nasc.iso.split('-').map(Number), [a2, m2, d2] = exame.iso.split('-').map(Number);
    const meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
    if (meses < 0 || meses > 1560) return '';
    if (meses >= 24) return Math.floor(meses / 12) + ' anos';
    return meses + (meses === 1 ? ' mês' : ' meses');
  }
  const SEXOS = { M: 'Masculino', F: 'Feminino', O: 'Outro' };
  // BodyPartExamined. Na panorâmica (PX) a região não é mostrada: já está no nome do exame.
  const REGIOES = {
    SKULL: 'Crânio', HEAD: 'Cabeça', BRAIN: 'Encéfalo', FACE: 'Face', SINUS: 'Seios da face', TMJ: 'ATM', JAW: 'Mandíbula e maxila',
    MANDIBLE: 'Mandíbula', MAXILLA: 'Maxila', TOOTH: 'Dente', TEETH: 'Dentes', NECK: 'Pescoço', CSPINE: 'Coluna cervical',
    TSPINE: 'Coluna torácica', LSPINE: 'Coluna lombar', SSPINE: 'Sacro', SPINE: 'Coluna', CHEST: 'Tórax', THORAX: 'Tórax', BREAST: 'Mama',
    ABDOMEN: 'Abdome', PELVIS: 'Pelve', HIP: 'Quadril', SHOULDER: 'Ombro', CLAVICLE: 'Clavícula', ELBOW: 'Cotovelo', ARM: 'Braço',
    FOREARM: 'Antebraço', WRIST: 'Punho', HAND: 'Mão', FINGER: 'Dedo', KNEE: 'Joelho', LEG: 'Perna', FEMUR: 'Fêmur', ANKLE: 'Tornozelo',
    FOOT: 'Pé', HEEL: 'Calcanhar', WHOLEBODY: 'Corpo inteiro',
  };

  // CPF e Cartão SUS (CNS) conferidos pelo dígito verificador, para não chamar
  // de CPF um número de prontuário qualquer.
  function cpfValido(d) {
    if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
    const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === +d[9] && dv(10) === +d[10];
  }
  function cnsValido(d) {
    if (!/^[1-2789]\d{14}$/.test(d)) return false;
    let s = 0;
    for (let i = 0; i < 15; i++) s += +d[i] * (15 - i);
    return s % 11 === 0;
  }
  // Documentos do paciente: PatientID, OtherPatientIDs e a sequência de outros
  // IDs. No STT o PatientID costuma ser o CNS. Texto livre (comentários) fica de
  // fora: um CPF ali pode ser do responsável, não do paciente.
  function documentosDoPaciente(ds, dec) {
    const cands = [];
    const tipo = (s) => `${texto(s, 'x00100021', dec)} ${texto(s, 'x00100022', dec)}`;
    const pid = texto(ds, 'x00100020', dec);
    if (pid) cands.push({ valor: pid, emissor: tipo(ds), principal: true });
    texto(ds, 'x00101000', dec).split('\\').forEach((v) => { if (v.trim()) cands.push({ valor: v.trim(), emissor: '' }); });
    const seq = ds.elements.x00101002;
    if (seq && seq.items) {
      seq.items.forEach((it) => { const v = texto(it.dataSet, 'x00100020', dec); if (v) cands.push({ valor: v, emissor: tipo(it.dataSet) }); });
    }
    const cpfs = [], cnss = [];
    let registro = '';
    for (const c of cands) {
      const d = c.valor.replace(/[\s.\-/]/g, ''), digitos = /^\d+$/.test(d);
      if (digitos && d.length === 11 && (cpfValido(d) || /cpf/i.test(c.emissor))) {
        const v = `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
        if (!cpfs.includes(v)) cpfs.push(v);
      } else if (digitos && d.length === 15 && (cnsValido(d) || /cns|cart/i.test(c.emissor))) {
        const v = `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7, 11)} ${d.slice(11)}`;
        if (!cnss.includes(v)) cnss.push(v);
      } else if (c.principal && c.valor.length <= 24 && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(c.valor)) {
        registro = c.valor;
      }
    }
    return [...cpfs.map((v) => ({ rotulo: 'CPF', valor: v })), ...cnss.map((v) => ({ rotulo: 'CNS', valor: v })),
      ...(registro ? [{ rotulo: 'Registro', valor: registro }] : [])];
  }

  // Dados que vão no painel lateral e no cabeçalho da imagem salva (só os que existem).
  function camposDoExame(item, posicao) {
    const c = [];
    const add = (rotulo, valor) => { if (valor) c.push({ rotulo, valor }); };
    item.documentos.forEach((d) => add(d.rotulo, d.valor));
    if (item.nascimento) add('Nascimento', item.nascimento.br + (item.idade ? ` (${item.idade})` : ''));
    else add('Idade', item.idade);
    add('Sexo', item.sexo);
    // "Radiografia panorâmica (PX)" e a descrição "Panorâmica" não se repetem
    const simples = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const exame = [];
    for (const v of [item.modalidadeNome ? `${item.modalidadeNome} (${item.modalidade})` : item.modalidade, item.descricao, item.regiao]) {
      if (v && !exame.some((k) => simples(k).includes(simples(v)) || simples(v).includes(simples(k)))) exame.push(v);
    }
    add('Exame', exame.join(' · '));
    if (item.momento) add('Data do exame', item.momento.br + (item.momento.hora ? ` às ${item.momento.hora}` : ''));
    add('Instituição', item.instituicao);
    add('Solicitante', item.solicitante);
    add('Nº do pedido', item.pedido);
    if (posicao && posicao.total > 1) add('Imagem', `${posicao.indice + 1} de ${posicao.total}`);
    if (posicao && item.quadros > 1) add('Quadro', `${item.quadro + 1} de ${item.quadros}`);
    return c;
  }

  // ------------------------------------------------- cabeçalho da imagem salva
  // Faixa preta em cima da imagem com o nome e os dados do exame. A imagem fica
  // intacta embaixo; em imagens estreitas a folha ganha laterais pretas para o
  // texto continuar legível.
  const FOLHA_MIN = 900;
  const FONTE_CAB = '"Segoe UI", Arial, "Helvetica Neue", "Liberation Sans", sans-serif';
  const AVISO_CAB = 'Imagem para consulta. Não substitui o visualizador diagnóstico.';
  function caber(g, s, max) {
    if (g.measureText(s).width <= max) return s;
    let a = 0, b = s.length;
    while (a < b) { const m = (a + b + 1) >> 1; if (g.measureText(s.slice(0, m).trimEnd() + '…').width <= max) a = m; else b = m - 1; }
    return s.slice(0, a).trimEnd() + '…';
  }
  function desenharCabecalho(cv, item, largura, posicao) {
    const f = Math.max(13, Math.min(48, Math.round(largura / 72)));
    const fNome = Math.round(f * 1.4), fAviso = Math.round(f * 0.74);
    const pad = Math.round(f * 0.95), util = largura - 2 * pad, gap = Math.round(f * 1.6), sep = Math.round(f * 0.4);
    const fonte = (peso, t) => `${peso} ${t}px ${FONTE_CAB}`;
    const g = cv.getContext('2d');
    // medir e quebrar em linhas antes de dar tamanho à tela
    g.font = fonte(700, fNome);
    const nome = caber(g, item.paciente || 'Paciente não informado', util);
    const lNome = g.measureText(nome).width;
    g.font = fonte(400, fAviso);
    const lAviso = g.measureText(AVISO_CAB).width;
    const avisoAoLado = lNome + 2 * f + lAviso <= util;
    const linhas = [];
    let x = 0;
    for (const c of camposDoExame(item, posicao)) {
      g.font = fonte(400, f);
      const lr = g.measureText(c.rotulo).width;
      g.font = fonte(600, f);
      const valor = caber(g, c.valor, Math.max(f * 4, util - lr - sep));
      const l = lr + sep + g.measureText(valor).width;
      if (!linhas.length || (x > 0 && x + gap + l > util)) { linhas.push([]); x = 0; }
      const px = x === 0 ? 0 : x + gap;
      linhas[linhas.length - 1].push({ rotulo: c.rotulo, valor, x: px, lr });
      x = px + l;
    }
    const passo = Math.round(f * 1.55);
    let y = pad + Math.round(fNome * 0.95);
    const yNome = y;
    y += Math.round(f * 0.4);
    const yLinhas = linhas.map(() => (y += passo));
    const yAviso = avisoAoLado ? 0 : (y += Math.round(fAviso * 1.75));
    const linhaBase = Math.max(1, Math.round(f / 14));
    cv.width = largura;
    cv.height = y + Math.round(f * 0.45) + pad;

    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#3d4354';
    g.fillRect(0, cv.height - linhaBase, cv.width, linhaBase);
    g.textBaseline = 'alphabetic';
    g.font = fonte(700, fNome); g.fillStyle = '#ffffff'; g.textAlign = 'left';
    g.fillText(nome, pad, yNome);
    linhas.forEach((linha, i) => {
      for (const c of linha) {
        g.font = fonte(400, f); g.fillStyle = '#a4abbd';
        g.fillText(c.rotulo, pad + c.x, yLinhas[i]);
        g.font = fonte(600, f); g.fillStyle = '#ffffff';
        g.fillText(c.valor, pad + c.x + c.lr + sep, yLinhas[i]);
      }
    });
    g.font = fonte(400, fAviso); g.fillStyle = '#8e96aa';
    if (avisoAoLado) { g.textAlign = 'right'; g.fillText(AVISO_CAB, largura - pad, yNome); g.textAlign = 'left'; }
    else g.fillText(caber(g, AVISO_CAB, util), pad, yAviso);
    return cv.height;
  }

  async function inflarTudo(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new ErroLeitor('navegador');
    const r = await inflar(bytes.slice(), bytes.length * 3, false);
    if (!r) throw new ErroLeitor('dicom-ilegivel');
    return r;
  }

  async function criarItem(bytes) {
    const dp = window.dicomParser;
    let ds, ts;
    try {
      const meta = dp.readPart10Header(bytes);
      const elTs = meta.elements.x00020010;
      ts = elTs ? dp.readFixedString(bytes, elTs.dataOffset, elTs.length).replace(/[\0\s]+$/, '').trim() : '';
      if (ts === TS_DEFLATE) {
        const inflado = await inflarTudo(bytes.subarray(meta.position));
        ds = dp.parseDicom(bytes, { inflater: () => inflado });
      } else {
        ds = dp.parseDicom(bytes);
      }
    } catch (e) {
      if (e instanceof ErroLeitor) throw e;
      throw new ErroLeitor('dicom-ilegivel');
    }
    const pd = ds.elements.x7fe00010;
    if (!pd) return null; // DICOMDIR, laudo, relatório estruturado...
    const dec = decodificadorTexto(ds);
    const data = lerData(ds.string('x00080020')) || lerData(ds.string('x00080021')) || lerData(ds.string('x00080022')) || lerData(ds.string('x00080023'));
    const larg = numeros(ds, 'x00281051'), cent = numeros(ds, 'x00281050');
    const modalidade = String(ds.string('x00080060') || '').trim().toUpperCase();
    const momento = momentoDoExame(ds), nascimento = lerData(ds.string('x00100030'));
    const parte = String(ds.string('x00180015') || '').trim().toUpperCase().replace(/\s+/g, '');
    return {
      bytes, ds, ts,
      linhas: ds.uint16('x00280010') || 0,
      colunas: ds.uint16('x00280011') || 0,
      quadros: Math.max(1, parseInt(ds.string('x00280008'), 10) || 1),
      amostras: ds.uint16('x00280002') || 1,
      bitsAloc: ds.uint16('x00280100') || 16,
      bitsArm: ds.uint16('x00280101') || ds.uint16('x00280100') || 16,
      bitAlto: ds.uint16('x00280102'),
      comSinal: ds.uint16('x00280103') === 1,
      fotometria: String(ds.string('x00280004') || 'MONOCHROME2').trim().toUpperCase(),
      planar: ds.uint16('x00280006') || 0,
      inclinacao: numeros(ds, 'x00281053')[0] || 1,
      intercepto: numeros(ds, 'x00281052')[0] || 0,
      janela: cent.length && larg.length && larg[0] >= 1 ? { c: cent[0], w: larg[0] } : null,
      sigmoide: String(ds.string('x00281056') || '').trim().toUpperCase() === 'SIGMOID',
      paciente: nomePaciente(texto(ds, 'x00100010', dec)),
      data,
      modalidade,
      modalidadeNome: MODALIDADES[modalidade] || '',
      instituicao: texto(ds, 'x00080080', dec),
      descricao: texto(ds, 'x00081030', dec) || texto(ds, 'x0008103e', dec),
      documentos: documentosDoPaciente(ds, dec),
      nascimento,
      idade: lerIdade(ds.string('x00101010'), nascimento, momento || data),
      sexo: SEXOS[String(ds.string('x00100040') || '').trim().toUpperCase()] || '',
      momento,
      regiao: modalidade === 'PX' ? '' : (REGIOES[parte] || ''),
      solicitante: nomePaciente(texto(ds, 'x00080090', dec)) || nomePaciente(texto(ds, 'x00321032', dec)),
      pedido: texto(ds, 'x00080050', dec),
      serie: parseInt(ds.string('x00200011'), 10) || 0,
      instancia: parseInt(ds.string('x00200013'), 10) || 0,
      cache: null, cacheQuadro: -1, miniatura: null, erro: null,
      ajuste: { brilho: 0, contraste: 0 }, quadro: 0,
    };
  }

  // ------------------------------------------------------------ decodificação
  function quadroComprimido(item, q) {
    const dp = window.dicomParser, ds = item.ds, pd = ds.elements.x7fe00010;
    if (!pd.encapsulatedPixelData || !pd.fragments || !pd.fragments.length) throw new ErroLeitor('dicom-ilegivel');
    if (item.quadros === 1) return dp.readEncapsulatedPixelDataFromFragments(ds, pd, 0, pd.fragments.length);
    if (pd.basicOffsetTable && pd.basicOffsetTable.length) return dp.readEncapsulatedImageFrame(ds, pd, q);
    if (pd.fragments.length === item.quadros) return dp.readEncapsulatedPixelDataFromFragments(ds, pd, q, 1);
    return dp.readEncapsulatedImageFrame(ds, pd, q, dp.createJPEGBasicOffsetTable(ds, pd));
  }

  function inverterBytes(b, tam) {
    for (let i = 0; i + tam <= b.length; i += tam) {
      if (tam === 2) { const t = b[i]; b[i] = b[i + 1]; b[i + 1] = t; }
      else { let t = b[i]; b[i] = b[i + 3]; b[i + 3] = t; t = b[i + 1]; b[i + 1] = b[i + 2]; b[i + 2] = t; }
    }
  }
  // Mantém só os bits que guardam a imagem (o resto pode ter sobreposições) e
  // estende o sinal quando a imagem é com sinal.
  function ajustarBits(px, item) {
    const ba = px.BYTES_PER_ELEMENT * 8, bs = item.bitsArm;
    if (!bs || bs >= ba || ba > 16) return px;
    const alto = item.bitAlto >= bs - 1 && item.bitAlto < ba ? item.bitAlto : bs - 1;
    const desl = alto + 1 - bs, mascara = (1 << bs) - 1, sinal = 1 << (bs - 1);
    const fonte = ba === 16 ? new Uint16Array(px.buffer, px.byteOffset, px.length) : new Uint8Array(px.buffer, px.byteOffset, px.length);
    for (let i = 0; i < fonte.length; i++) {
      let v = (fonte[i] >>> desl) & mascara;
      if (item.comSinal && v & sinal) v -= sinal * 2;
      px[i] = v;
    }
    return px;
  }

  function imagemMono(w, h, px, item) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < px.length; i++) { const v = px[i]; if (v < min) min = v; if (v > max) max = v; }
    if (!Number.isFinite(min)) { min = 0; max = 0; }
    let m = item.inclinacao, b = item.intercepto;
    if (max - min > 65535 || !(px instanceof Uint8Array || px instanceof Int8Array || px instanceof Uint16Array || px instanceof Int16Array)) {
      // Faixa grande (32 bits): reduz para 16 bits mantendo os valores reais pela inclinação.
      const passo = Math.max(1, (max - min) / 65535), novo = new Uint16Array(px.length);
      let novoMax = 0;
      for (let i = 0; i < px.length; i++) { const v = Math.round((px[i] - min) / passo); novo[i] = v; if (v > novoMax) novoMax = v; }
      b = b + m * min; m = m * passo; px = novo; min = 0; max = novoMax;
    }
    return { largura: w, altura: h, cor: false, px, min, max, m, b };
  }

  function ybrParaRgb(y, cb, cr, o, i) {
    const r = y + 1.402 * (cr - 128), g = y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128), bl = y + 1.772 * (cb - 128);
    o[i] = r; o[i + 1] = g; o[i + 2] = bl; o[i + 3] = 255;
  }
  // bytes de 8 bits por amostra, 3 amostras, entrelaçado (planar 0) ou em planos (planar 1)
  function imagemCor(w, h, b8, planar, foto) {
    const n = w * h, o = new Uint8ClampedArray(n * 4), ybr = foto === 'YBR_FULL';
    for (let i = 0; i < n; i++) {
      const a = planar ? b8[i] : b8[i * 3], c = planar ? b8[n + i] : b8[i * 3 + 1], d = planar ? b8[2 * n + i] : b8[i * 3 + 2];
      if (ybr) ybrParaRgb(a, c, d, o, i * 4);
      else { o[i * 4] = a; o[i * 4 + 1] = c; o[i * 4 + 2] = d; o[i * 4 + 3] = 255; }
    }
    return { largura: w, altura: h, cor: true, rgba: o };
  }
  function imagemYbr422(w, h, b8) {
    const o = new Uint8ClampedArray(w * h * 4);
    for (let i = 0, p = 0; i + 1 < w * h; i += 2, p += 4) {
      ybrParaRgb(b8[p], b8[p + 2], b8[p + 3], o, i * 4);
      ybrParaRgb(b8[p + 1], b8[p + 2], b8[p + 3], o, (i + 1) * 4);
    }
    return { largura: w, altura: h, cor: true, rgba: o };
  }
  function lerLutPaleta(ds, desc, dados) {
    const d = [ds.uint16(desc, 0), ds.uint16(desc, 1), ds.uint16(desc, 2)];
    const el = ds.elements[dados];
    if (!el) throw new ErroLeitor('compressao', 'cores por paleta');
    const qtd = d[0] || 65536, n16 = Math.floor(el.length / 2);
    const vals = new Uint16Array(qtd);
    for (let i = 0; i < qtd && i < n16; i++) vals[i] = ds.uint16(dados, i);
    const oito = d[2] === 8 || Array.prototype.every.call(vals, (v) => v < 256);
    return { primeiro: d[1], qtd, vals, oito };
  }
  function imagemPaleta(w, h, px, ds) {
    const luts = ['x00281101', 'x00281102', 'x00281103'].map((t, i) => lerLutPaleta(ds, t, ['x00281201', 'x00281202', 'x00281203'][i]));
    const o = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      for (let c = 0; c < 3; c++) {
        const L = luts[c], k = Math.min(L.qtd - 1, Math.max(0, px[i] - L.primeiro)), v = L.vals[k];
        o[i * 4 + c] = L.oito ? v : v >> 8;
      }
      o[i * 4 + 3] = 255;
    }
    return { largura: w, altura: h, cor: true, rgba: o };
  }

  // Monta a imagem a partir dos bytes "crus" (sem compressão, ou já
  // descompactados do RLE), em little endian.
  function imagemDeBytes(item, bruto, w, h, planar) {
    const spp = item.amostras, ba = item.bitsAloc;
    if (spp === 1) {
      let px;
      if (ba === 8) px = item.comSinal ? new Int8Array(bruto.buffer, bruto.byteOffset, w * h) : bruto.subarray(0, w * h);
      else if (ba === 16) px = item.comSinal ? new Int16Array(bruto.buffer, bruto.byteOffset, w * h) : new Uint16Array(bruto.buffer, bruto.byteOffset, w * h);
      else if (ba === 32) px = item.comSinal ? new Int32Array(bruto.buffer, bruto.byteOffset, w * h) : new Uint32Array(bruto.buffer, bruto.byteOffset, w * h);
      else throw new ErroLeitor('compressao', `imagem de ${ba} bits`);
      px = ajustarBits(px, item);
      if (item.fotometria === 'PALETTE COLOR') return imagemPaleta(w, h, px, item.ds);
      return imagemMono(w, h, px, item);
    }
    if (spp === 3) {
      let b8 = bruto;
      if (ba === 16) {
        const u16 = new Uint16Array(bruto.buffer, bruto.byteOffset, w * h * 3), desl = Math.max(0, item.bitsArm - 8);
        b8 = new Uint8Array(u16.length);
        for (let i = 0; i < u16.length; i++) b8[i] = u16[i] >> desl;
      } else if (ba !== 8) throw new ErroLeitor('compressao', `cor de ${ba} bits`);
      if (item.fotometria === 'YBR_FULL_422' && !planar) return imagemYbr422(w, h, b8);
      return imagemCor(w, h, b8, planar, item.fotometria);
    }
    throw new ErroLeitor('compressao', `${spp} canais de cor`);
  }

  function decodificarNativo(item, q) {
    const ds = item.ds, pd = ds.elements.x7fe00010, w = item.colunas, h = item.linhas;
    if (item.bitsAloc === 1) throw new ErroLeitor('compressao', 'imagem de 1 bit');
    const porQuadro = w * h * item.amostras * (item.bitsAloc / 8);
    const ini = pd.dataOffset + q * porQuadro;
    if (!porQuadro || ini + porQuadro > ds.byteArray.length) throw new ErroLeitor('dicom-ilegivel');
    const bruto = ds.byteArray.slice(ini, ini + porQuadro); // cópia alinhada
    if (item.ts === TS_BIG && item.bitsAloc > 8) inverterBytes(bruto, item.bitsAloc / 8);
    return imagemDeBytes(item, bruto, w, h, item.planar);
  }

  // RLE do DICOM: cada byte de cada amostra vem num segmento PackBits.
  function decodificarRle(item, quadro) {
    const w = item.colunas, h = item.linhas, n = w * h, bps = item.bitsAloc / 8, spp = item.amostras;
    const dv = new DataView(quadro.buffer, quadro.byteOffset, quadro.byteLength);
    const nseg = dv.getUint32(0, true);
    if (nseg !== bps * spp) throw new ErroLeitor('dicom-ilegivel');
    const saida = new Uint8Array(n * bps * spp); // planos por amostra, little endian
    for (let s = 0; s < nseg; s++) {
      const amostra = Math.floor(s / bps), byte = bps - 1 - (s % bps);
      let p = dv.getUint32(4 + s * 4, true);
      const fim = s + 1 < nseg ? dv.getUint32(8 + s * 4, true) : quadro.length;
      let k = 0;
      while (k < n && p < fim) {
        const c = (quadro[p++] << 24) >> 24;
        if (c >= 0) { for (let j = 0; j <= c && k < n; j++, k++) saida[(amostra * n + k) * bps + byte] = quadro[p++]; }
        else if (c > -128) { const v = quadro[p++]; for (let j = 0; j < 1 - c && k < n; j++, k++) saida[(amostra * n + k) * bps + byte] = v; }
      }
    }
    return imagemDeBytes(item, saida, w, h, 1);
  }

  async function decodificarJpegNativo(item, quadro) {
    if (item.bitsArm > 8) throw new ErroLeitor('compressao', 'JPEG de 12 bits');
    let bmp;
    try {
      bmp = await createImageBitmap(new Blob([quadro], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    } catch (e) { throw new ErroLeitor('decodificar'); }
    const w = bmp.width, h = bmp.height, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0); bmp.close();
    const rgba = ctx.getImageData(0, 0, w, h).data;
    cv.width = cv.height = 0;
    if (item.amostras === 1) {
      const px = new Uint8Array(w * h);
      for (let i = 0; i < px.length; i++) px[i] = rgba[i * 4];
      return imagemMono(w, h, px, Object.assign({}, item, { comSinal: false }));
    }
    return { largura: w, altura: h, cor: true, rgba };
  }

  function imagemDoWorker(item, r) {
    const w = r.largura, h = r.altura;
    if (r.componentes === 1) {
      let px = r.bits > 8 ? (r.comSinal ? new Int16Array(r.buffer) : new Uint16Array(r.buffer)) : (r.comSinal ? new Int8Array(r.buffer) : new Uint8Array(r.buffer));
      if (!r.comSinal && item.comSinal && r.bits > 8) {
        // JPEG Lossless devolve o padrão de bits: estende o sinal pela precisão.
        const s16 = new Int16Array(r.buffer), bs = r.precisao || item.bitsArm, sinal = 1 << (bs - 1);
        for (let i = 0; i < s16.length; i++) { const v = s16[i] & ((1 << bs) - 1); s16[i] = v & sinal ? v - sinal * 2 : v; }
        px = s16;
      }
      if (item.fotometria === 'PALETTE COLOR') return imagemPaleta(w, h, px, item.ds);
      return imagemMono(w, h, px, item);
    }
    if (r.componentes === 3) {
      let b8 = new Uint8Array(r.buffer);
      if (r.bits > 8) { const u = new Uint16Array(r.buffer), d = Math.max(0, (r.precisao || r.bits) - 8); b8 = new Uint8Array(u.length); for (let i = 0; i < u.length; i++) b8[i] = u[i] >> d; }
      return imagemCor(w, h, b8, 0, 'RGB');
    }
    throw new ErroLeitor('compressao', `${r.componentes} canais de cor`);
  }

  async function decodificarQuadro(item, q, dec) {
    const pd = item.ds.elements.x7fe00010;
    let tipo = TS_TIPO[item.ts];
    if (!tipo && (TS_NATIVOS.has(item.ts) || (!TS_NOME[item.ts] && !pd.encapsulatedPixelData))) tipo = 'nativo';
    if (!tipo) throw new ErroLeitor('compressao', nomeTs(item.ts));
    if (!item.linhas || !item.colunas) throw new ErroLeitor('dicom-ilegivel');
    if (tipo === 'nativo') return decodificarNativo(item, q);
    let quadro;
    try { quadro = quadroComprimido(item, q); } catch (e) { throw e instanceof ErroLeitor ? e : new ErroLeitor('dicom-ilegivel'); }
    if (tipo === 'rle') return decodificarRle(item, quadro);
    if (tipo === 'jpeg') return decodificarJpegNativo(item, quadro);
    return imagemDoWorker(item, await dec.decodificar(tipo, quadro));
  }

  // ---------------------------------------------------- janela e brilho/contraste
  function histograma(img) {
    const hist = new Uint32Array(img.max - img.min + 1), px = img.px, min = img.min;
    for (let i = 0; i < px.length; i++) hist[px[i] - min]++;
    return hist;
  }
  function percentil(hist, total, p) {
    const alvo = total * p;
    for (let i = 0, acc = 0; i < hist.length; i++) { acc += hist[i]; if (acc >= alvo) return i; }
    return hist.length - 1;
  }
  // Janela inicial: a do arquivo, quando existe e cai sobre a imagem; senão,
  // automática pelos percentis 1% e 99% (evita imagem toda branca ou preta).
  function janelaInicial(item, img) {
    const hist = histograma(img), n = img.px.length;
    let lo = (percentil(hist, n, 0.01) + img.min) * img.m + img.b, hi = (percentil(hist, n, 0.99) + img.min) * img.m + img.b;
    if (lo > hi) [lo, hi] = [hi, lo];
    if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
    const auto = { c: (lo + hi) / 2, w: hi - lo, origem: 'auto' };
    const j = item.janela;
    if (j && j.w >= 1 && j.c + j.w / 2 > lo && j.c - j.w / 2 < hi) return { c: j.c, w: j.w, origem: 'arquivo' };
    return auto;
  }
  function janelaComAjuste(base, aj) {
    return { c: base.c - (aj.brilho / 100) * base.w * 0.6, w: Math.max(1e-6, base.w * Math.pow(2, -aj.contraste / 35)) };
  }
  function lutMono(img, jan, inverter, sigmoide) {
    const n = img.max - img.min + 1, lut = new Uint32Array(n), c = jan.c, w = jan.w;
    for (let i = 0; i < n; i++) {
      const v = (i + img.min) * img.m + img.b;
      let y = sigmoide ? 255 / (1 + Math.exp(-4 * (v - c) / w)) : ((v - c) / w + 0.5) * 255;
      y = y < 0 ? 0 : y > 255 ? 255 : y;
      let g = Math.round(y);
      if (inverter) g = 255 - g;
      lut[i] = (0xff000000 | (g << 16) | (g << 8) | g) >>> 0;
    }
    return lut;
  }
  function lutCor(aj) {
    const t = new Uint8ClampedArray(256), f = Math.pow(2, aj.contraste / 35), d = aj.brilho * 1.28;
    for (let i = 0; i < 256; i++) t[i] = (i - 128) * f + 128 + d;
    return t;
  }
  function pintarEm(dados32, img, item, base) {
    const aj = item.ajuste;
    if (!img.cor) {
      const lut = lutMono(img, janelaComAjuste(base, aj), item.fotometria === 'MONOCHROME1', item.sigmoide);
      const px = img.px, min = img.min;
      for (let i = 0, n = px.length; i < n; i++) dados32[i] = lut[px[i] - min];
    } else {
      const t = lutCor(aj), s = img.rgba, o = new Uint8ClampedArray(dados32.buffer);
      for (let i = 0, n = s.length; i < n; i += 4) { o[i] = t[s[i]]; o[i + 1] = t[s[i + 1]]; o[i + 2] = t[s[i + 2]]; o[i + 3] = 255; }
    }
  }

  // Nome do arquivo salvo: NOME_PACIENTE_AAAA-MM-DD_MODALIDADE.jpg, sem acentos.
  function limparNome(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }
  function nomeArquivo(item, indice, total, ext) {
    const partes = [limparNome(item.paciente) || 'PACIENTE', item.data ? item.data.iso : 'SEM-DATA', limparNome(item.modalidade) || 'IMAGEM'];
    let nome = partes.join('_');
    if (total > 1) nome += '_' + (indice + 1);
    if (item.quadros > 1) nome += '_Q' + (item.quadro + 1);
    return nome + '.' + ext;
  }

  // --------------------------------------------------------------- interface
  const ICONES = {
    filme: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="10" width="48" height="44" rx="6"/><path d="M32 18v28"/><path d="M22 23c4 2 6 2 10 0 4 2 6 2 10 0"/><path d="M21 30c4 2.5 7 2.5 11 0 4 2.5 7 2.5 11 0"/><path d="M22 37c4 2 6 2 10 0 4 2 6 2 10 0"/><path d="M26 46h12"/></svg>',
    baixar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 19.5h14"/></svg>',
    fechar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>',
    cadeado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 018 0v3"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6h.01"/></svg>',
    ajustar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V5h4"/><path d="M20 9V5h-4"/><path d="M4 15v4h4"/><path d="M20 15v4h-4"/></svg>',
    restaurar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
  };

  const MODELO = `
<div class="lx-topo">
  <div class="lx-titulo">
    <h1>Leitor de Exames</h1>
    <p class="lx-sub" data-ref="sub">Abra o exame de imagem baixado do STT e salve a imagem em JPG.</p>
  </div>
  <div class="lx-acoes" data-ref="acoes" hidden>
    <button type="button" class="lx-btn lx-fantasma" data-acao="fechar">${ICONES.fechar}Fechar exame</button>
    <button type="button" class="lx-btn" data-acao="png">Salvar como PNG</button>
    <button type="button" class="lx-btn lx-salvar" data-acao="jpg">${ICONES.baixar}Salvar como JPG</button>
  </div>
</div>
<div class="lx-vazio" data-ref="vazio">
  <div class="lx-erro" data-ref="erro" role="alert" hidden><b data-ref="erroTitulo"></b><p data-ref="erroCorpo"></p></div>
  <div class="lx-solta" data-ref="solta">
    ${ICONES.filme}
    <h2>Arraste aqui o arquivo do exame</h2>
    <p>O arquivo <b>.zip</b> baixado do portal Meus Exames, do jeito que veio. Também abre <b>.dcm</b>, <b>.rar</b> e a pasta já descompactada.</p>
    <button type="button" class="lx-btn lx-salvar lx-grande" data-acao="escolher">Escolher arquivo</button>
    <input type="file" data-ref="entrada" multiple hidden tabindex="-1" aria-hidden="true">
  </div>
  <ol class="lx-passos">
    <li><b>Baixe o exame</b> no portal <a href="${PORTAL}" target="_blank" rel="noopener noreferrer">Meus Exames do STT</a>.</li>
    <li><b>Arraste o arquivo</b> para o quadro acima, sem descompactar.</li>
    <li><b>Clique em Salvar como JPG</b> para guardar a imagem no computador.</li>
  </ol>
  <p class="lx-privado">${ICONES.cadeado}<span>O exame é aberto só neste computador. Nada é enviado pela internet nem fica guardado: ao fechar o exame ou sair da aba, ele é apagado da memória.</span></p>
</div>
<div class="lx-exame" data-ref="exame" hidden>
  <div class="lx-palco" data-ref="palco" tabindex="0" aria-label="Imagem do exame. Roda do mouse aproxima ou afasta, arrastar move, botão direito ajusta brilho e contraste.">
    <div class="lx-folha" data-ref="folha" hidden><canvas class="lx-cab" data-ref="cab" hidden></canvas><canvas class="lx-tela" data-ref="tela"></canvas></div>
    <p class="lx-dica" data-ref="dica">Roda do mouse: zoom · Arrastar: mover · Botão direito: brilho e contraste</p>
    <div class="lx-msg-img" data-ref="msgImg" hidden><b></b><p></p></div>
    <div class="lx-ferr" role="toolbar" aria-label="Zoom e ajustes">
      <button type="button" data-acao="menos" aria-label="Afastar" title="Afastar">−</button>
      <span class="lx-zoom" data-ref="zoom" aria-live="polite">100%</span>
      <button type="button" data-acao="mais" aria-label="Aproximar" title="Aproximar">+</button>
      <button type="button" data-acao="ajustar">${ICONES.ajustar}<span>Ajustar à tela</span></button>
      <button type="button" data-acao="restaurar" title="Volta o zoom, o brilho e o contraste ao início">${ICONES.restaurar}<span>Restaurar</span></button>
    </div>
  </div>
  <aside class="lx-lado">
    <section class="lx-cartao lx-dados">
      <h2>Dados do exame</h2>
      <label class="lx-chave"><input type="checkbox" data-ref="comCab" checked><span>Salvar com cabeçalho preto com os dados do paciente</span></label>
      <dl data-ref="dLista"></dl>
    </section>
    <section class="lx-cartao lx-ajustes">
      <h2>Brilho e contraste</h2>
      <label class="lx-faixa"><span>Brilho <output data-ref="vBrilho">0</output></span>
        <input type="range" min="-100" max="100" step="1" value="0" data-ref="brilho"></label>
      <label class="lx-faixa"><span>Contraste <output data-ref="vContraste">0</output></span>
        <input type="range" min="-100" max="100" step="1" value="0" data-ref="contraste"></label>
      <label class="lx-faixa" data-ref="faixaQuadro" hidden><span>Quadro <output data-ref="vQuadro">1</output></span>
        <input type="range" min="1" max="1" step="1" value="1" data-ref="quadro"></label>
    </section>
    <section class="lx-cartao lx-imagens" data-ref="imagens" hidden>
      <h2 data-ref="imagensTitulo">Imagens</h2>
      <div class="lx-miniaturas" data-ref="miniaturas"></div>
    </section>
    <p class="lx-aviso">${ICONES.info}<span>Imagem para consulta. Não substitui o visualizador diagnóstico.</span></p>
  </aside>
</div>
<div class="lx-carregando" data-ref="carregando" hidden role="status" aria-live="polite">
  <div class="lx-carta"><div class="lx-giro" aria-hidden="true"></div><b data-ref="cTitulo">Abrindo o exame…</b><p data-ref="cTexto"></p><div class="lx-barra" data-ref="barra"><i></i></div></div>
</div>
<div class="lx-solte" data-ref="solte" hidden>Solte o arquivo para abrir</div>
<div class="lx-toast" data-ref="toast" role="status" aria-live="polite"></div>`;

  function montar(raiz, opcoes) {
    opcoes = opcoes || {};
    const fontes = Object.assign(fontesPadrao(), opcoes.fontes || {});
    const salvarArquivo = opcoes.salvarArquivo || baixarArquivo;
    const urls = new Set();

    raiz.classList.add('lx');
    raiz.tabIndex = -1;
    raiz.innerHTML = MODELO;
    const r = {};
    raiz.querySelectorAll('[data-ref]').forEach((el) => { r[el.dataset.ref] = el; });
    const ctx = r.tela.getContext('2d');

    const estado = {
      gen: 0, fase: 'vazio', itens: [], atual: -1, img: null, base: null,
      dados: null, dados32: null, vista: { s: 1, x: 0, y: 0, ajustado: true }, folha: null,
      pintura: 0, ocupado: false, dec: null, miniFila: null, rar: null,
    };

    // ---------- fases da tela
    function fase(qual) {
      estado.fase = qual;
      raiz.dataset.fase = qual;
      r.vazio.hidden = qual === 'exame';
      r.exame.hidden = qual !== 'exame';
      r.acoes.hidden = qual !== 'exame';
      r.sub.textContent = qual === 'exame'
        ? 'Exame aberto só neste computador. Para abrir outro, arraste o arquivo para cá.'
        : 'Abra o exame de imagem baixado do STT e salve a imagem em JPG.';
    }
    function mostrarErro(e) {
      const t = textoErro(e);
      r.erroTitulo.textContent = t.titulo; r.erroCorpo.textContent = t.corpo; r.erro.hidden = false;
    }
    function carregando(sim, titulo, textoAux, pct) {
      r.carregando.hidden = !sim;
      if (!sim) return;
      if (titulo) r.cTitulo.textContent = titulo;
      r.cTexto.textContent = textoAux || '';
      r.barra.classList.toggle('indef', pct == null);
      r.barra.firstElementChild.style.width = pct == null ? '' : Math.round(pct * 100) + '%';
    }
    let toastTempo = 0;
    function toast(msg, ms, nome) {
      r.toast.textContent = '';
      const [antes, depois] = msg.split('{nome}');
      r.toast.append(antes);
      if (nome != null) { const b = document.createElement('b'); b.textContent = nome; r.toast.append(b, depois || ''); }
      r.toast.classList.add('aberto');
      clearTimeout(toastTempo); toastTempo = setTimeout(() => r.toast.classList.remove('aberto'), ms || 4200);
    }
    const quadroLivre = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));

    // ---------- abrir arquivos
    async function abrir(lista) {
      if (!lista || !lista.length) return;
      liberar();
      const gen = ++estado.gen, vivo = () => gen === estado.gen;
      r.erro.hidden = true;
      carregando(true, 'Abrindo o exame…', 'Lendo o arquivo', 0.04);
      await quadroLivre();
      try {
        if (!window.dicomParser) await carregarGlobal(fontes, 'dicomParser', 'dicomParser.min.js');
        const achados = [];
        let viuZip = false, viuOutro = false, viuRar = false;
        const unico = lista.length === 1;
        for (let i = 0; i < lista.length; i++) {
          const { arquivo, caminho } = lista[i];
          if (!unico && ignorarCaminho(caminho || arquivo.name)) continue;
          const tipo = detectar(new Uint8Array(await arquivo.slice(0, 132).arrayBuffer()));
          if (!vivo()) return;
          if (!unico) carregando(true, 'Abrindo o exame…', `Procurando as imagens (${i + 1} de ${lista.length} arquivos)`, 0.05 + 0.55 * (i / lista.length));
          if (tipo === 'dicom') achados.push({ bytes: new Uint8Array(await arquivo.arrayBuffer()) });
          else if (tipo === 'zip') {
            viuZip = true;
            const buf = new Uint8Array(await arquivo.arrayBuffer());
            if (!vivo()) return;
            const deZip = await abrirZip(buf, (k, n, a) => carregando(true, 'Abrindo o exame…',
              a ? `Descompactando: ${a} ${a === 1 ? 'imagem encontrada' : 'imagens encontradas'}` : 'Descompactando', 0.08 + 0.52 * (n ? k / n : 1)), vivo);
            achados.push(...deZip);
          } else if (tipo === 'rar') {
            viuRar = true;
            carregando(true, 'Abrindo o exame…', 'Descompactando o .rar', null);
            achados.push(...await abrirRar(new Uint8Array(await arquivo.arrayBuffer()), fontes));
          } else if (tipo === 'outro') viuOutro = true;
          if (!vivo()) return;
        }
        if (!achados.length) {
          if (viuZip || viuRar) throw new ErroLeitor('zip-sem-imagens');
          throw new ErroLeitor(viuOutro ? 'outro-compactado' : 'nao-reconhecido');
        }
        carregando(true, 'Abrindo o exame…', 'Lendo os dados do exame', 0.62);
        const itens = [];
        let ilegiveis = 0, primeiroErro = null;
        for (const a of achados) {
          try { const it = await criarItem(a.bytes); if (it) itens.push(it); }
          catch (e) { ilegiveis++; primeiroErro = primeiroErro || e; }
          a.bytes = null;
          if (!vivo()) return;
        }
        if (!itens.length) throw primeiroErro || new ErroLeitor('sem-imagem');
        itens.sort((a, b) => (a.serie - b.serie) || (a.instancia - b.instancia));
        estado.itens = itens;
        estado.dec = criarDecodificador(fontes);
        carregando(true, 'Abrindo o exame…', itens.length > 1 ? `Preparando a imagem 1 de ${itens.length}` : 'Preparando a imagem', null);
        await quadroLivre();
        await selecionar(0, gen, true);
        if (!vivo()) return;
        if (itens.length === 1 && itens[0].erro) throw itens[0].erro;
        carregando(false);
        if (ilegiveis) toast(`${ilegiveis} ${ilegiveis === 1 ? 'arquivo do exame não pôde ser lido e ficou' : 'arquivos do exame não puderam ser lidos e ficaram'} de fora.`, 6000);
        gerarMiniaturas(gen);
      } catch (e) {
        if (!vivo() || (e && e.codigo === 'cancelado')) return;
        if (!(e instanceof ErroLeitor)) console.warn('Leitor de Exames:', e && e.name, e && e.message);
        liberar();
        carregando(false);
        fase('vazio');
        mostrarErro(e);
      }
    }

    // O .rar é aberto num worker só para ele, encerrado logo depois. No chamada
    // isso roda na página; aqui não dá, porque a CSP do app bloqueia o WebAssembly
    // e o eval do node-unrar-js. O worker devolve só os arquivos com "DICM".
    async function abrirRar(buf, fontes) {
      const wasm = await obterWasm(fontes, 'unrar.wasm').catch(() => { throw new ErroLeitor('rar-erro'); });
      let w;
      try { w = new Worker(fontes.worker()); } catch (e) { throw new ErroLeitor('rar-erro'); }
      try {
        const r = await new Promise((ok, falha) => {
          estado.rar = { w, falha };
          w.onmessage = (ev) => ok(ev.data || {});
          w.onerror = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); falha(new ErroLeitor('rar-erro')); };
          const dados = buf.buffer.byteLength === buf.length ? buf.buffer : buf.slice().buffer, bin = wasm.slice(0);
          w.postMessage({ tipo: 'rar', script: fontes.script('unrar.js'), wasm: bin, dados, fora: [...EXT_FORA] }, [dados, bin]);
        });
        if (!r.ok) throw new ErroLeitor(r.codigo === 'rar-senha' ? 'rar-senha' : 'rar-erro');
        return (r.arquivos || []).map((a) => ({ bytes: new Uint8Array(a.buffer), caminho: a.caminho }));
      } finally {
        w.terminate();
        if (estado.rar && estado.rar.w === w) estado.rar = null;
      }
    }

    // ---------- mostrar uma imagem
    async function obterImagem(item, gen) {
      if (item.cache && item.cacheQuadro === item.quadro) return item.cache;
      const img = await decodificarQuadro(item, item.quadro, estado.dec);
      if (gen !== estado.gen) return null;
      item.cache = img; item.cacheQuadro = item.quadro;
      item.base = img.cor ? null : janelaInicial(item, img);
      limitarCache(item);
      return img;
    }
    // Guarda os pixels de no máximo ~300 MB de imagens; o resto é refeito ao voltar.
    function limitarCache(manter) {
      let total = 0;
      const tam = (it) => (it.cache ? (it.cache.cor ? it.cache.rgba.length : it.cache.px.byteLength) : 0);
      for (const it of estado.itens) total += tam(it);
      for (const it of estado.itens) {
        if (total <= 300e6) break;
        if (it === manter || it === estado.itens[estado.atual] || !it.cache) continue;
        total -= tam(it); it.cache = null; it.cacheQuadro = -1;
      }
    }

    let fila = Promise.resolve();
    function emFila(fn) { const p = fila.then(fn, fn); fila = p.catch(() => {}); return p; }

    async function selecionar(i, gen, primeira) {
      gen = gen == null ? estado.gen : gen;
      const item = estado.itens[i];
      if (!item) return;
      estado.atual = i;
      marcarMiniatura();
      fase('exame');
      mostrarDados(item);
      if (!primeira && !item.cache) carregando(true, 'Abrindo a imagem…', estado.itens.length > 1 ? `Imagem ${i + 1} de ${estado.itens.length}` : '', null);
      let img = null;
      try {
        img = await emFila(() => obterImagem(item, gen));
        item.erro = null;
      } catch (e) {
        if (e && e.codigo === 'cancelado') return;
        item.erro = e instanceof ErroLeitor ? e : new ErroLeitor(e && e.name === 'RangeError' ? 'memoria' : 'decodificar');
        if (!(e instanceof ErroLeitor)) console.warn('Leitor de Exames:', e && e.name, e && e.message);
      }
      if (gen !== estado.gen || estado.atual !== i) return;
      if (!primeira) carregando(false);
      if (!img) { mostrarSemImagem(item.erro); return; }
      mostrarImagem(item, img);
    }

    function mostrarSemImagem(e) {
      estado.img = null;
      estado.folha = null;
      r.tela.width = r.tela.height = 0;
      r.cab.width = r.cab.height = 0;
      r.folha.hidden = true;
      mostrarTamanho();
      const t = textoErro(e);
      r.msgImg.querySelector('b').textContent = t.titulo;
      r.msgImg.querySelector('p').textContent = t.corpo;
      r.msgImg.hidden = false;
      habilitar(false);
    }
    function habilitar(sim) {
      raiz.querySelectorAll('[data-acao="jpg"],[data-acao="png"],[data-acao="mais"],[data-acao="menos"],[data-acao="ajustar"],[data-acao="restaurar"]').forEach((b) => { b.disabled = !sim; });
      r.brilho.disabled = r.contraste.disabled = !sim;
    }

    // A folha mostrada no palco é a mesma que vai para o arquivo: cabeçalho
    // (se marcado) em cima e a imagem na resolução original embaixo.
    function montarFolha() {
      const item = estado.itens[estado.atual], img = estado.img;
      if (!item || !img) return false;
      const com = r.comCab.checked;
      const w = com ? Math.max(img.largura, FOLHA_MIN) : img.largura;
      const hc = com ? desenharCabecalho(r.cab, item, w, { indice: estado.atual, total: estado.itens.length }) : 0;
      if (!com) r.cab.width = r.cab.height = 0;
      r.cab.hidden = !com;
      const ox = Math.round((w - img.largura) / 2);
      r.tela.style.marginLeft = ox ? ox + 'px' : '';
      r.folha.style.width = w + 'px';
      r.folha.hidden = false;
      const antes = estado.folha;
      estado.folha = { w, h: hc + img.altura, ox, hc };
      mostrarTamanho();
      return !antes || antes.w !== w || antes.h !== estado.folha.h;
    }
    function mostrarTamanho() {
      const dd = estado.ddTamanho, img = estado.img, f = estado.folha;
      if (!dd) return;
      if (!img) { dd.textContent = ''; return; }
      dd.textContent = `${img.largura} × ${img.altura} pixels`;
      if (f && f.hc) {
        const s = document.createElement('small');
        s.textContent = `Salva com cabeçalho: ${f.w} × ${f.h}`;
        dd.append(s);
      }
    }

    function mostrarImagem(item, img) {
      r.msgImg.hidden = true;
      const mudouTamanho = r.tela.width !== img.largura || r.tela.height !== img.altura;
      if (mudouTamanho) { r.tela.width = img.largura; r.tela.height = img.altura; }
      if (!estado.dados || estado.dados.width !== img.largura || estado.dados.height !== img.altura) {
        estado.dados = ctx.createImageData(img.largura, img.altura);
        estado.dados32 = new Uint32Array(estado.dados.data.buffer);
      }
      estado.img = img;
      estado.base = item.base;
      atualizarControles(item);
      pintarAgora();
      const mudouFolha = montarFolha();
      habilitar(true);
      if (estado.ultimo === item && !mudouTamanho && !mudouFolha && !estado.vista.ajustado) aplicarVista(); else ajustar();
      estado.ultimo = item;
    }

    function mostrarDados(item) {
      // Resumo curto, para o brilho e o contraste caberem na tela; o cabeçalho
      // sobre a imagem mostra todos os dados.
      const resumo = camposDoExame(item).filter((c) => ['Data do exame', 'Exame', 'Instituição'].includes(c.rotulo));
      const linhas = [{ rotulo: 'Paciente', valor: item.paciente || 'Não informado' }, ...resumo];
      if (!item.momento) linhas.splice(1, 0, { rotulo: 'Data do exame', valor: 'Não informada' });
      linhas.push({ rotulo: 'Tamanho', valor: item.colunas && item.linhas ? `${item.colunas} × ${item.linhas} pixels` : '', tamanho: true });
      r.dLista.replaceChildren(...linhas.map((l) => {
        const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = l.rotulo; dd.textContent = l.valor;
        if (l.tamanho) { div.className = 'lx-tamanho'; estado.ddTamanho = dd; }
        div.append(dt, dd);
        return div;
      }));
      const multi = item.quadros > 1;
      r.faixaQuadro.hidden = !multi;
      if (multi) { r.quadro.max = String(item.quadros); r.quadro.value = String(item.quadro + 1); r.vQuadro.textContent = `${item.quadro + 1} de ${item.quadros}`; }
    }
    function atualizarControles(item) {
      r.brilho.value = String(item.ajuste.brilho); r.vBrilho.textContent = String(item.ajuste.brilho);
      r.contraste.value = String(item.ajuste.contraste); r.vContraste.textContent = String(item.ajuste.contraste);
    }

    function pintarAgora() {
      cancelAnimationFrame(estado.pintura); estado.pintura = 0;
      const item = estado.itens[estado.atual], img = estado.img;
      if (!item || !img || !estado.dados) return;
      pintarEm(estado.dados32, img, item, estado.base);
      ctx.putImageData(estado.dados, 0, 0);
    }
    function agendarPintura() {
      if (!estado.pintura) estado.pintura = requestAnimationFrame(() => { estado.pintura = 0; pintarAgora(); });
    }

    // ---------- miniaturas (quando há mais de uma imagem)
    function criarMiniaturas() {
      r.miniaturas.replaceChildren();
      const n = estado.itens.length;
      r.imagens.hidden = n < 2;
      r.imagensTitulo.textContent = `Imagens (${n})`;
      if (n < 2) return;
      estado.itens.forEach((it, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'lx-mini'; b.dataset.indice = String(i);
        b.setAttribute('aria-label', `Mostrar a imagem ${i + 1}`);
        const caixa = document.createElement('span'); caixa.className = 'lx-mini-img';
        const legenda = document.createElement('span'); legenda.className = 'lx-mini-txt';
        legenda.textContent = `Imagem ${i + 1}`;
        b.append(caixa, legenda);
        b.addEventListener('click', () => { if (estado.atual !== i) selecionar(i); });
        r.miniaturas.appendChild(b);
        it.botao = b;
      });
      marcarMiniatura();
    }
    function marcarMiniatura() {
      estado.itens.forEach((it, i) => { if (it.botao) it.botao.setAttribute('aria-pressed', String(i === estado.atual)); });
    }
    let cvTemp = null;
    function desenharMiniatura(item, img) {
      if (!item.botao) return;
      const caixa = item.botao.firstElementChild;
      const esc = Math.min(1, 240 / img.largura, 150 / img.altura);
      const mini = document.createElement('canvas');
      mini.width = Math.max(1, Math.round(img.largura * esc)); mini.height = Math.max(1, Math.round(img.altura * esc));
      cvTemp = cvTemp || document.createElement('canvas');
      cvTemp.width = img.largura; cvTemp.height = img.altura;
      const tctx = cvTemp.getContext('2d'), dados = tctx.createImageData(img.largura, img.altura);
      pintarEm(new Uint32Array(dados.data.buffer), img, { ajuste: { brilho: 0, contraste: 0 }, fotometria: item.fotometria, sigmoide: item.sigmoide }, item.base);
      tctx.putImageData(dados, 0, 0);
      const mctx = mini.getContext('2d');
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(cvTemp, 0, 0, mini.width, mini.height);
      cvTemp.width = cvTemp.height = 0;
      if (item.miniatura) item.miniatura.width = item.miniatura.height = 0;
      item.miniatura = mini;
      caixa.replaceChildren(mini);
    }
    async function gerarMiniaturas(gen) {
      criarMiniaturas();
      if (estado.itens.length < 2) return;
      for (const it of estado.itens) {
        if (gen !== estado.gen) return;
        try {
          const img = it.cache || await emFila(() => obterImagem(it, gen));
          if (gen !== estado.gen) return;
          if (img) desenharMiniatura(it, img);
        } catch (e) {
          if (e && e.codigo === 'cancelado') return;
          it.erro = e instanceof ErroLeitor ? e : new ErroLeitor('decodificar');
          if (it.botao) { it.botao.classList.add('falhou'); it.botao.firstElementChild.textContent = 'Não abriu'; }
        }
        await quadroLivre();
      }
    }

    // ---------- zoom e posição
    function escalaAjuste() {
      const f = estado.folha;
      if (!estado.img || !f) return 1;
      const pw = r.palco.clientWidth, ph = r.palco.clientHeight;
      return Math.min(pw / f.w, ph / f.h) * 0.97 || 1;
    }
    function aplicarVista() {
      const v = estado.vista;
      r.folha.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.s})`;
      r.zoom.textContent = Math.round(v.s * 100) + '%';
      r.tela.classList.toggle('pixelado', v.s >= 3);
    }
    function ajustar() {
      const f = estado.folha;
      if (!estado.img || !f) return;
      const s = escalaAjuste(), pw = r.palco.clientWidth, ph = r.palco.clientHeight;
      estado.vista = { s, x: (pw - f.w * s) / 2, y: (ph - f.h * s) / 2, ajustado: true };
      aplicarVista();
    }
    function zoomEm(fator, px, py) {
      const v = estado.vista;
      if (!estado.img) return;
      const fit = escalaAjuste(), ns = Math.min(Math.max(v.s * fator, Math.min(fit * 0.5, 0.05)), Math.max(10, fit * 4));
      if (px == null) { px = r.palco.clientWidth / 2; py = r.palco.clientHeight / 2; }
      estado.vista = { s: ns, x: px - (px - v.x) * (ns / v.s), y: py - (py - v.y) * (ns / v.s), ajustado: false };
      aplicarVista();
    }
    function restaurar() {
      const item = estado.itens[estado.atual];
      if (!item) return;
      item.ajuste = { brilho: 0, contraste: 0 };
      atualizarControles(item);
      pintarAgora();
      ajustar();
    }
    function mudarAjuste(brilho, contraste) {
      const item = estado.itens[estado.atual];
      if (!item || !estado.img) return;
      item.ajuste = { brilho: Math.round(Math.max(-100, Math.min(100, brilho))), contraste: Math.round(Math.max(-100, Math.min(100, contraste))) };
      atualizarControles(item);
      agendarPintura();
    }

    // ---------- salvar
    function baixarArquivo(blob, nome) {
      const url = URL.createObjectURL(blob);
      urls.add(url);
      const a = document.createElement('a');
      a.href = url; a.download = nome; a.rel = 'noopener'; a.hidden = true;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { URL.revokeObjectURL(url); urls.delete(url); }, 15000);
      return 'baixado';
    }
    async function salvar(tipo) {
      const item = estado.itens[estado.atual];
      if (!item || !estado.img || estado.ocupado) return;
      estado.ocupado = true;
      const botao = raiz.querySelector(`[data-acao="${tipo}"]`), rotulo = botao.innerHTML;
      botao.disabled = true; botao.textContent = 'Salvando…';
      let folha = null;
      try {
        pintarAgora();
        let origem = r.tela;
        const f = estado.folha;
        if (f && f.hc && r.comCab.checked) {
          folha = document.createElement('canvas');
          folha.width = f.w; folha.height = f.h;
          const g = folha.getContext('2d');
          g.fillStyle = '#000'; g.fillRect(0, 0, f.w, f.h);
          g.drawImage(r.cab, 0, 0);
          g.drawImage(r.tela, f.ox, f.hc);
          origem = folha;
        }
        const blob = await new Promise((ok) => origem.toBlob(ok, tipo === 'png' ? 'image/png' : 'image/jpeg', 0.92));
        if (folha) folha.width = folha.height = 0;
        if (!blob) throw new Error('toBlob');
        const nome = nomeArquivo(item, estado.atual, estado.itens.length, tipo);
        const res = await salvarArquivo(blob, nome);
        if (res === 'baixado') toast('Imagem salva: {nome}. Procure na pasta Downloads.', 6000, nome);
        else if (res === true || res === 'salvo') toast('Imagem salva: {nome}', 5000, nome);
        else if (res === 'indisponivel') toast('Nesta tela não é possível salvar arquivos.', 5000);
      } catch (e) {
        toast('Não foi possível salvar a imagem. Tente de novo.', 5000);
      } finally {
        if (folha) folha.width = folha.height = 0;
        botao.innerHTML = rotulo; botao.disabled = false; estado.ocupado = false;
      }
    }

    // ---------- liberar tudo da memória
    function liberar() {
      estado.gen++;
      cancelAnimationFrame(estado.pintura); estado.pintura = 0;
      if (estado.dec) estado.dec.encerrar();
      estado.dec = null;
      if (estado.rar) { estado.rar.w.terminate(); estado.rar.falha(new ErroLeitor('cancelado')); estado.rar = null; }
      for (const it of estado.itens) {
        if (it.miniatura) it.miniatura.width = it.miniatura.height = 0;
        it.bytes = it.ds = it.cache = it.miniatura = it.botao = it.base = null;
        it.paciente = it.instituicao = it.descricao = it.solicitante = it.pedido = '';
        it.documentos = []; it.nascimento = it.momento = null;
      }
      estado.itens = []; estado.atual = -1; estado.img = null; estado.base = null; estado.ultimo = null;
      estado.dados = null; estado.dados32 = null; estado.folha = null; estado.ddTamanho = null;
      fila = Promise.resolve();
      r.tela.width = r.tela.height = 0;
      r.cab.width = r.cab.height = 0;
      r.folha.hidden = true;
      if (cvTemp) cvTemp.width = cvTemp.height = 0;
      r.miniaturas.replaceChildren();
      r.dLista.replaceChildren();
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
      r.entrada.value = '';
      r.msgImg.hidden = true;
    }
    function fechar() {
      liberar();
      carregando(false);
      r.erro.hidden = true;
      fase('vazio');
    }

    // ---------- eventos
    raiz.addEventListener('click', (e) => {
      const b = e.target.closest('[data-acao]');
      if (!b || !raiz.contains(b) || b.disabled) return;
      const a = b.dataset.acao;
      if (a === 'escolher') r.entrada.click();
      else if (a === 'fechar') fechar();
      else if (a === 'jpg' || a === 'png') salvar(a);
      else if (a === 'mais') zoomEm(1.25);
      else if (a === 'menos') zoomEm(0.8);
      else if (a === 'ajustar') ajustar();
      else if (a === 'restaurar') restaurar();
    });
    r.solta.addEventListener('click', (e) => { if (!e.target.closest('button,a')) r.entrada.click(); });
    r.entrada.addEventListener('change', () => {
      const lista = Array.from(r.entrada.files || []).map((a) => ({ arquivo: a, caminho: a.name }));
      r.entrada.value = '';
      abrir(lista);
    });

    let arrastos = 0;
    const temArquivos = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    raiz.addEventListener('dragenter', (e) => { if (!temArquivos(e)) return; e.preventDefault(); arrastos++; r.solte.hidden = false; });
    raiz.addEventListener('dragover', (e) => { if (!temArquivos(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    raiz.addEventListener('dragleave', (e) => { if (!temArquivos(e)) return; arrastos = Math.max(0, arrastos - 1); if (!arrastos) r.solte.hidden = true; });
    function receberDrop(e) {
      if (!temArquivos(e)) return false;
      e.preventDefault(); arrastos = 0; r.solte.hidden = true;
      const ents = entradasDoDrop(e.dataTransfer);
      arquivosDasEntradas(ents).then(abrir, () => abrir(ents.arquivos.map((a) => ({ arquivo: a, caminho: a.name }))));
      return true;
    }
    raiz.addEventListener('drop', (e) => { if (receberDrop(e)) e.stopPropagation(); });

    r.comCab.addEventListener('change', () => { if (estado.img && montarFolha()) ajustar(); });
    r.brilho.addEventListener('input', () => mudarAjuste(+r.brilho.value, +r.contraste.value));
    r.contraste.addEventListener('input', () => mudarAjuste(+r.brilho.value, +r.contraste.value));
    r.quadro.addEventListener('input', () => {
      const item = estado.itens[estado.atual];
      if (!item) return;
      item.quadro = Math.max(0, Math.min(item.quadros - 1, +r.quadro.value - 1));
      r.vQuadro.textContent = `${item.quadro + 1} de ${item.quadros}`;
      clearTimeout(estado.tQuadro);
      estado.tQuadro = setTimeout(() => selecionar(estado.atual), 60);
    });

    // Mouse e toque no palco: arrastar move, botão direito (ou Shift) ajusta
    // brilho/contraste, roda do mouse e pinça dão zoom.
    const ponteiros = new Map();
    let gesto = null;
    const esconderDica = () => { r.dica.hidden = true; };
    r.palco.addEventListener('contextmenu', (e) => e.preventDefault());
    r.palco.addEventListener('wheel', (e) => {
      if (!estado.img) return;
      e.preventDefault(); esconderDica();
      const ret = r.palco.getBoundingClientRect(), dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      zoomEm(Math.exp(-dy * 0.0016), e.clientX - ret.left, e.clientY - ret.top);
    }, { passive: false });
    r.palco.addEventListener('pointerdown', (e) => {
      if (!estado.img || e.target.closest('.lx-ferr')) return;
      e.preventDefault(); esconderDica();
      r.palco.focus({ preventScroll: true });
      try { r.palco.setPointerCapture(e.pointerId); } catch (err) { /* sem captura */ }
      ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const item = estado.itens[estado.atual];
      if (ponteiros.size === 2) {
        const [a, b] = [...ponteiros.values()];
        gesto = { tipo: 'pinca', d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
      } else if (ponteiros.size === 1) {
        const janela = e.button === 2 || (e.button === 0 && e.shiftKey);
        gesto = { tipo: janela ? 'janela' : 'mover', x: e.clientX, y: e.clientY, vx: estado.vista.x, vy: estado.vista.y, b: item.ajuste.brilho, k: item.ajuste.contraste };
        r.palco.classList.add(janela ? 'ajustando' : 'arrastando');
      }
    });
    r.palco.addEventListener('pointermove', (e) => {
      if (!gesto || !ponteiros.has(e.pointerId)) return;
      ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gesto.tipo === 'pinca' && ponteiros.size >= 2) {
        const [a, b] = [...ponteiros.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, ret = r.palco.getBoundingClientRect();
        zoomEm(d / gesto.d, (a.x + b.x) / 2 - ret.left, (a.y + b.y) / 2 - ret.top);
        gesto.d = d;
      } else if (gesto.tipo === 'mover') {
        estado.vista.x = gesto.vx + (e.clientX - gesto.x); estado.vista.y = gesto.vy + (e.clientY - gesto.y);
        estado.vista.ajustado = false; aplicarVista();
      } else if (gesto.tipo === 'janela') {
        mudarAjuste(gesto.b - (e.clientY - gesto.y) * 0.4, gesto.k + (e.clientX - gesto.x) * 0.4);
      }
    });
    const soltar = (e) => {
      ponteiros.delete(e.pointerId);
      if (!ponteiros.size) { gesto = null; r.palco.classList.remove('arrastando', 'ajustando'); }
      else if (gesto && gesto.tipo === 'pinca') gesto = null;
    };
    r.palco.addEventListener('pointerup', soltar);
    r.palco.addEventListener('pointercancel', soltar);
    r.palco.addEventListener('keydown', (e) => {
      if (!estado.img && !(e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return;
      if (e.key === '+' || e.key === '=') { zoomEm(1.25); e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { zoomEm(0.8); e.preventDefault(); }
      else if (e.key === '0') { ajustar(); e.preventDefault(); }
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && estado.itens.length > 1) {
        const n = estado.itens.length, i = (estado.atual + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
        selecionar(i); e.preventDefault();
      }
    });
    const obs = new ResizeObserver(() => { if (estado.img && estado.vista.ajustado) ajustar(); });
    obs.observe(r.palco);
    window.addEventListener('pagehide', liberar);

    fase('vazio');
    return {
      focar() { raiz.focus({ preventScroll: true }); },
      fechar,
      // Para a página repassar um arquivo solto fora do quadro da aba (senão o navegador o abriria).
      receberDrop,
      abrirArquivos: (arquivos) => abrir(Array.from(arquivos).map((a) => ({ arquivo: a, caminho: a.name }))),
    };
  }

  window.LeitorExames = {
    montar,
    // funções internas expostas para testes no navegador (console ou Playwright)
    _teste: { detectar, ignorarCaminho, nomePaciente, lerData, lerHora, lerIdade, cpfValido, cnsValido, camposDoExame, desenharCabecalho, limparNome, nomeArquivo, janelaInicial, janelaComAjuste, lutMono, abrirZip, criarItem, decodificarQuadro },
  };
})();
