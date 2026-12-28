function sftpOptionsFromSshArgs(args) {
  const options = [];
  const takesValue = new Set(['-i', '-F', '-J', '-l', '-o', '-P']);
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '-p' && args[index + 1]) {
      options.push('-o', `Port=${args[++index]}`);
    } else if (takesValue.has(arg) && args[index + 1]) {
      options.push(arg, args[++index]);
    } else if (['-4', '-6', '-C', '-v'].includes(arg) || /^-o\S+/.test(arg)) {
      options.push(arg);
    }
  }
  return options;
}

function sftpQuote(value) {
  if (/[\r\n]/.test(value)) throw new Error('El nombre del archivo contiene un salto de línea.');
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function uniqueRemoteNames(paths, basename) {
  const used = new Set();
  return paths.map(file => {
    const original = basename(file);
    let candidate = original;
    let number = 2;
    while (used.has(candidate)) candidate = `${number++}-${original}`;
    used.add(candidate);
    return candidate;
  });
}

// Extensiones de "entregables" que un agente suele generar para el usuario.
const DOWNLOADABLE_EXT = 'xlsx|xlsm|xls|csv|tsv|ods|pdf|docx|doc|odt|rtf|pptx|ppt|odp|txt|md|json|xml|html|zip|tar\\.gz|tgz|7z|rar|png|jpe?g|gif|webp|svg|mp3|wav|mp4|mov|sql|log';
const PATH_IN_CODE = new RegExp(`^(?:~|\\.{0,2}/|[\\w.-])[^\\n\`<>|]*\\.(?:${DOWNLOADABLE_EXT})$`, 'i');
const PATH_IN_TEXT = new RegExp(`(?:~|\\.{0,2})?/?(?:[\\w.@+-]+/)*[\\w.@+-]+\\.(?:${DOWNLOADABLE_EXT})(?![\\w/])`, 'gi');

// Rutas de archivos descargables mencionadas en la respuesta del agente.
// Dentro de `código` se aceptan espacios; en texto suelto, no.
function downloadablePaths(text, limit = 12) {
  const found = [];
  const add = value => {
    const clean = String(value || '').trim().replace(/^['"(]+|['"),.:;]+$/g, '');
    if (!clean || /^[a-z]+:\/\//i.test(clean) || found.includes(clean)) return;
    found.push(clean);
  };
  const source = String(text || '');
  // Enlaces file:///ruta (p. ej. [reporte.pdf](file:///srv/reporte.pdf)) → /ruta.
  for (const match of source.matchAll(/file:\/\/(\/[^\s)<>"'`\]]+)/gi)) {
    let decoded = match[1];
    try { decoded = decodeURIComponent(decoded); } catch {}
    if (PATH_IN_CODE.test(decoded)) add(decoded);
  }
  for (const match of source.matchAll(/`([^`\n]+)`/g)) {
    if (PATH_IN_CODE.test(match[1].trim())) add(match[1]);
  }
  const outside = source.replace(/\[[^\]\n]*\]\(file:\/\/[^)\n]*\)/gi, ' ')
    .replace(/`[^`\n]*`/g, ' ').replace(/\b[a-z]+:\/\/\S+/gi, ' ');
  for (const match of outside.matchAll(PATH_IN_TEXT)) add(match[0]);
  return found.slice(0, limit);
}

// "reporte.xlsx" → "reporte (2).xlsx" si ya existe en la carpeta destino.
function uniqueLocalName(name, exists) {
  if (!exists(name)) return name;
  const match = name.match(/^(.*?)((?:\.tar)?\.[^.]+)?$/);
  const stem = match[1] || name;
  const ext = match[2] || '';
  for (let number = 2; ; number++) {
    const candidate = `${stem} (${number})${ext}`;
    if (!exists(candidate)) return candidate;
  }
}

// Cómo se muestra la vista previa de un archivo según su extensión.
const PREVIEW_KINDS = [
  ['image', /\.(png|jpe?g|gif|webp|svg)$/i],
  ['pdf', /\.pdf$/i],
  ['sheet', /\.(xlsx|xlsm|xls|ods)$/i],
  ['document', /\.(docx|doc|odt|rtf|pptx|ppt|odp)$/i],
  ['table', /\.(csv|tsv)$/i],
  ['markdown', /\.md$/i],
  ['html', /\.html?$/i],
  ['text', /\.(txt|json|xml|sql|log)$/i],
  ['audio', /\.(mp3|wav)$/i],
  ['video', /\.(mp4|mov)$/i],
  ['archive', /\.(zip|tar\.gz|tgz)$/i]
];
function previewKind(name) {
  const match = PREVIEW_KINDS.find(([, pattern]) => pattern.test(String(name || '')));
  return match ? match[0] : null;
}

// Separa CSV/TSV en filas respetando comillas ("a,b" es una sola celda).
function parseDelimited(text, delimiter = ',', maxRows = 500) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let index = 0; index < text.length && rows.length < maxRows; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if ((cell || row.length) && rows.length < maxRows) { row.push(cell); rows.push(row); }
  return rows;
}

// También se carga como <script> en el renderer (downloadablePaths, previewKind, parseDelimited).
if (typeof module !== 'undefined') {
  module.exports = { sftpOptionsFromSshArgs, sftpQuote, uniqueRemoteNames, downloadablePaths, uniqueLocalName, previewKind, parseDelimited };
}
