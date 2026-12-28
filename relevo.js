// Se ejecuta fuera de Nexo: espera a que se cierre, pone la version nueva y la abre.
// Si no arranca en 45 segundos, recupera la anterior.
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const o = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const app = path.join(o.recursos, 'app'), nueva = path.join(o.recursos, 'app-nueva'), anterior = path.join(o.recursos, 'app-anterior');
const anota = t => { try { fs.appendFileSync(path.join(o.dir, 'relevo.log'), `${new Date().toISOString()} ${t}\n`); } catch {} };
const zz = ms => new Promise(r => setTimeout(r, ms));
const vivo = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const borrar = r => { try { fs.rmSync(r, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} };
async function mover(a, b) { // el antivirus o una consola pueden retener archivos un momento
  for (let i = 0; ; i++) { try { return fs.renameSync(a, b); } catch (e) { if (i >= 60) throw e; await zz(500); } }
}
function abrir(senal) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; if (senal) env.NEXO_ARRANQUE_OK = senal;
  const h = spawn(o.exe, o.args, { detached: true, stdio: 'ignore', cwd: path.dirname(o.exe), env }); anota(`abre ${h.pid}`); h.on('error', e => anota(`error al abrir: ${e.message}`)); h.on('exit', c => anota(`salio ${c}`)); h.unref(); return h;
}
const resultado = ok => fs.writeFileSync(path.join(o.dir, 'resultado.json'), JSON.stringify({ ok, version: o.version }));
(async () => {
  for (let i = 0; i < 120 && vivo(o.pid); i++) await zz(250);
  anota(`Nexo cerrado: ${!vivo(o.pid)}`);
  try { borrar(anterior); await mover(app, anterior); }
  catch { borrar(nueva); resultado(false); abrir(); return; }
  try { await mover(nueva, app); }
  catch { await mover(anterior, app); borrar(nueva); resultado(false); abrir(); return; }
  const senal = path.join(o.dir, 'arranque-ok'); resultado(true);
  const h = abrir(senal); let fin = false; h.on('exit', () => { fin = true; });
  for (let i = 0; i < 180 && !fin && !fs.existsSync(senal); i++) await zz(250);
  if (fs.existsSync(senal)) { borrar(anterior); return; }
  if (!fin) { try { execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(h.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }); } catch {} await zz(1000); }
  anota('no arranca, se recupera la anterior');
  const mala = path.join(o.recursos, 'app-fallida'); borrar(mala);
  await mover(app, mala); await mover(anterior, app); anota('recuperada'); borrar(mala); resultado(false); abrir();
})().catch(e => { anota(`fallo: ${e.stack}`); process.exit(1); });
