// Actualizaciones de Nexo. Solo acepta versiones firmadas con la clave privada del autor:
// la firma se comprueba con la clave publica de actualizaciones.json antes de usar nada.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { promisify } = require('util');
const { spawn } = require('child_process');

const CADA = 4 * 60 * 60 * 1000;
const MAX_MANIFIESTO = 256 * 1024;
const MAX_PAQUETE = 300 * 1024 * 1024;

const partes = v => { const m = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(String(v)); return m && m.slice(1).map(Number); };
function esMayor(a, b) {
  const x = partes(a), y = partes(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// Devuelve los datos de la version solo si la firma es valida
function leerManifiesto(texto, clavePublica) {
  const { datos, firma } = JSON.parse(texto);
  const bytes = Buffer.from(String(datos), 'base64');
  if (!crypto.verify(null, bytes, clavePublica, Buffer.from(String(firma), 'base64'))) throw new Error('La firma de la actualización no es válida.');
  const m = JSON.parse(bytes.toString('utf8'));
  if (m.app !== 'nexo' || !partes(m.version) || !/^[\w.-]+$/.test(m.archivo) || !/^[0-9a-f]{64}$/.test(m.sha256)
    || !Number.isInteger(m.tamano) || m.tamano <= 0 || m.tamano > MAX_PAQUETE) throw new Error('Los datos de la actualización no son válidos.');
  return m;
}

// Paquete: gzip de [largo del indice, 4 bytes][indice JSON][contenidos seguidos]
async function extraer(comprimido, destino) {
  const b = await promisify(zlib.gunzip)(comprimido, { maxOutputLength: 1024 * 1024 * 1024 });
  const n = b.readUInt32LE(0), indice = JSON.parse(b.subarray(4, 4 + n).toString('utf8'));
  const raiz = path.resolve(destino) + path.sep;
  let pos = 4 + n; const lista = [];
  for (const { ruta, tam } of indice) {
    const f = path.resolve(destino, ruta);
    if (!f.startsWith(raiz) || !Number.isInteger(tam) || tam < 0 || pos + tam > b.length) throw new Error('El paquete está dañado.');
    lista.push([f, b.subarray(pos, pos + tam)]);
    pos += tam;
  }
  if (pos !== b.length) throw new Error('El paquete está dañado.');
  for (const d of new Set(lista.map(x => path.dirname(x[0])))) fs.mkdirSync(d, { recursive: true });
  // Varias escrituras a la vez y sin bloquear la ventana
  let i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => { while (i < lista.length) { const [f, c] = lista[i++]; await fs.promises.writeFile(f, c); } }));
}

let opciones, config, disponible = null, estado = { fase: 'nada' }, ocupado = false, avisada = null;

const rutaApp = () => __dirname;
const rutaNueva = () => path.join(path.dirname(rutaApp()), 'app-nueva');
const borrar = r => fs.rmSync(r, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

function cambia(nuevo) {
  estado = nuevo;
  const v = opciones.ventana();
  try { if (v && !v.isDestroyed()) v.webContents.send('actualizacion:estado', estado); } catch {}
}
const base = () => config.base || `https://github.com/${config.repo}/releases`;

async function pedir(url, limite, avance) {
  const { net } = require('electron');
  const corte = new AbortController();
  let reloj; const vivo = () => { clearTimeout(reloj); reloj = setTimeout(() => corte.abort(), 30000); };
  vivo();
  try {
    const r = await net.fetch(url, { signal: corte.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`El servidor respondió ${r.status}.`);
    const trozos = []; let total = 0;
    for await (const t of r.body) {
      vivo(); total += t.length;
      if (total > limite) throw new Error('La descarga es más grande de lo esperado.');
      trozos.push(Buffer.from(t)); avance?.(total);
    }
    return Buffer.concat(trozos);
  } finally { clearTimeout(reloj); }
}

async function buscar(manual = false) {
  const { app, Notification } = require('electron');
  if (ocupado || !config) return estado;
  ocupado = true;
  if (manual) cambia({ fase: 'buscando' });
  try {
    const m = leerManifiesto((await pedir(`${base()}/latest/download/version.json`, MAX_MANIFIESTO)).toString('utf8'), config.clavePublica);
    if (!esMayor(m.version, app.getVersion())) { disponible = null; cambia(manual ? { fase: 'aldia', version: app.getVersion() } : { fase: 'nada' }); return estado; }
    disponible = m;
    // Si cambia Electron hace falta el instalador completo
    const completa = m.electron !== process.versions.electron;
    cambia({ fase: 'disponible', version: m.version, notas: String(m.notas || '').slice(0, 2000), mb: Math.max(1, Math.round(m.tamano / 1048576)), completa });
    const v = opciones.ventana();
    if (avisada !== m.version && Notification.isSupported() && !(v && !v.isDestroyed() && v.isFocused())) {
      const n = new Notification({ title: 'Actualización de Nexo disponible', body: `Versión ${m.version}. Abre Nexo para instalarla.` });
      n.on('click', () => { const w = opciones.ventana(); if (w && !w.isDestroyed()) { w.show(); w.focus(); } });
      n.show();
    }
    avisada = m.version;
  } catch (e) {
    console.warn('[actualizador]', e.message);
    if (manual) cambia({ fase: 'error', mensaje: 'No se pudo comprobar si hay una versión nueva. Revisa tu conexión e inténtalo otra vez.' });
  } finally { ocupado = false; }
  return estado;
}

async function instalar() {
  const { app, shell } = require('electron');
  if (ocupado || !disponible) return;
  const m = disponible;
  if (m.electron !== process.versions.electron) { shell.openExternal(`${base()}/latest`); return; }
  ocupado = true;
  try {
    let ultimo = -1;
    cambia({ fase: 'descargando', version: m.version, porcentaje: 0 });
    const paquete = await pedir(`${base()}/download/v${m.version}/${m.archivo}`, m.tamano, n => {
      const p = Math.floor(100 * n / m.tamano); if (p !== ultimo) { ultimo = p; cambia({ fase: 'descargando', version: m.version, porcentaje: p }); }
    });
    if (paquete.length !== m.tamano || crypto.createHash('sha256').update(paquete).digest('hex') !== m.sha256) throw new Error('La descarga no coincide con la versión publicada.');
    cambia({ fase: 'instalando', version: m.version });
    borrar(rutaNueva()); await extraer(paquete, rutaNueva());
    if (JSON.parse(fs.readFileSync(path.join(rutaNueva(), 'package.json'), 'utf8')).version !== m.version) throw new Error('El paquete no contiene la versión anunciada.');

    // Un proceso aparte cambia las carpetas cuando Nexo se cierre, y deshace el cambio si no arranca
    const dir = path.join(app.getPath('userData'), 'actualizacion');
    borrar(dir); fs.mkdirSync(dir, { recursive: true });
    const guion = path.join(dir, 'relevo.js'), orden = path.join(dir, 'orden.json');
    fs.copyFileSync(path.join(rutaApp(), 'relevo.js'), guion);
    fs.writeFileSync(orden, JSON.stringify({ pid: process.pid, exe: process.execPath, args: process.argv.slice(1), recursos: path.dirname(rutaApp()), dir, version: m.version }));
    await new Promise((si, no) => {
      const h = spawn(process.execPath, [guion, orden], { detached: true, stdio: 'ignore', windowsHide: true, cwd: dir, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
      h.once('error', no); h.once('spawn', () => { h.unref(); si(); });
    });
    opciones.cerrar(); app.exit(0);
  } catch (e) {
    console.warn('[actualizador]', e.message);
    try { borrar(rutaNueva()); } catch {}
    cambia({ fase: 'error', mensaje: `No se pudo actualizar. ${e.message} Nexo sigue en la versión ${app.getVersion()}.` });
  } finally { ocupado = false; }
}

function iniciar(o) {
  const { app, ipcMain } = require('electron');
  opciones = o;
  try { config = JSON.parse(fs.readFileSync(path.join(rutaApp(), 'actualizaciones.json'), 'utf8')); } catch { config = null; }
  ipcMain.handle('actualizacion:estado', () => ({ ...estado, actual: app.getVersion() }));
  ipcMain.handle('actualizacion:buscar', () => buscar(true));
  ipcMain.handle('actualizacion:instalar', () => instalar());

  // Avisa al relevo de que esta version arranca bien
  const senal = process.env.NEXO_ARRANQUE_OK; delete process.env.NEXO_ARRANQUE_OK;
  const listo = () => { if (senal) { try { fs.writeFileSync(senal, app.getVersion()); } catch {} } };
  const v = o.ventana();
  if (v && !v.isDestroyed()) v.webContents.once('did-finish-load', () => setTimeout(listo, 1500)); else listo();

  const res = path.join(app.getPath('userData'), 'actualizacion', 'resultado.json');
  try { const r = JSON.parse(fs.readFileSync(res, 'utf8')); fs.rmSync(res); estado = r.ok ? { fase: 'hecha', version: app.getVersion() } : { fase: 'error', mensaje: `La versión ${r.version} no arrancó bien. Se ha recuperado la ${app.getVersion()}.` }; } catch {}
  setTimeout(() => { if (estado.fase !== 'error') buscar(); }, estado.fase === 'hecha' ? 60000 : 8000);
  setInterval(() => { if (estado.fase === 'nada' || estado.fase === 'aldia' || estado.fase === 'hecha') buscar(); }, CADA).unref?.();
}

module.exports = { iniciar, esMayor, leerManifiesto, extraer };
