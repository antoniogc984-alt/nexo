const assert = require('assert'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { esMayor, leerManifiesto, extraer } = require('./actualizador');
assert(esMayor('1.0.10', '1.0.9') && esMayor('2.0.0', '1.9.9') && !esMayor('1.0.0', '1.0.0') && !esMayor('0.9.9', '1.0.0') && !esMayor('x', '1.0.0'));
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519'), pub = publicKey.export({ type: 'spki', format: 'pem' });
const bueno = { app: 'nexo', version: '1.2.3', archivo: 'a.nexo', sha256: 'a'.repeat(64), tamano: 5, electron: '1' };
const firma = (m, k = privateKey) => { const b = Buffer.from(JSON.stringify(m)); return JSON.stringify({ datos: b.toString('base64'), firma: crypto.sign(null, b, k).toString('base64') }); };
assert.equal(leerManifiesto(firma(bueno), pub).version, '1.2.3');
assert.throws(() => leerManifiesto(firma(bueno, crypto.generateKeyPairSync('ed25519').privateKey), pub), /firma/);
const f = JSON.parse(firma(bueno)); f.datos = Buffer.from(JSON.stringify({ ...bueno, version: '9.0.0' })).toString('base64');
assert.throws(() => leerManifiesto(JSON.stringify(f), pub), /firma/);
assert.throws(() => leerManifiesto(firma({ ...bueno, archivo: '../x' }), pub), /datos/);
const paquete = l => { const i = Buffer.from(JSON.stringify(l.map(([ruta, t]) => ({ ruta, tam: t.length })))), n = Buffer.alloc(4); n.writeUInt32LE(i.length); return zlib.gzipSync(Buffer.concat([n, i, ...l.map(x => Buffer.from(x[1]))])); };
(async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-act-'));
  await extraer(paquete([['a/b.txt', 'hola'], ['c.txt', '']]), d); assert.equal(fs.readFileSync(path.join(d, 'a', 'b.txt'), 'utf8'), 'hola');
  await assert.rejects(extraer(paquete([['z.txt', 'x'], ['../fuera.txt', 'x']]), d), /dañado/); assert(!fs.existsSync(path.join(d, '..', 'fuera.txt')) && !fs.existsSync(path.join(d, 'z.txt')));
  fs.rmSync(d, { recursive: true }); console.log('actualizador: ok');
})().catch(e => { console.error(e); process.exit(1); });
