const os = require('os');
const fs = require('fs');
const path = require('path');
process.on("uncaughtException", (err) => { try { fs.writeFileSync(path.join(os.tmpdir(), "nexo-crash.log"), String(err?.stack || err)); } catch {} process.exit(1); });
const { app, BrowserWindow, ipcMain, dialog, shell: electronShell } = require('electron');
const pty = require('node-pty');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const { parseCodexIndex } = require('./codex-history');
const { findSessionFile, parseConversationMessages, parseAntigravitySteps } = require('./conversation-messages');
const { sftpOptionsFromSshArgs, sftpQuote, uniqueRemoteNames, uniqueLocalName, previewKind } = require('./sftp-transfer');
const { pathToFileURL } = require('url');
const { buildAgentCommand, buildWindowsAgentCommand, consumeAgentMarkers } = require('./agent-session-command');
const { CODEX_READ_ONLY, chatCommand, createChatParser } = require('./chat-engine');
const { ELEVATE_ATTEMPTED_FLAG, ensureWindowsElevated } = require('./windows-elevation');
const actualizador = require('./actualizador');

const IS_WIN = process.platform === 'win32';
const WIN_ELEVATION = ensureWindowsElevated({ exit: code => app.exit(code) });
const IS_WIN_ELEVATED = WIN_ELEVATION.elevated;
if (IS_WIN && !IS_WIN_ELEVATED && !WIN_ELEVATION.relaunched) {
  console.warn('[nexo] Ejecutando sin privilegios de administrador; las consolas locales no estarán elevadas.');
}
const HOME_DIR = os.homedir();
const execFileAsync = promisify(execFile);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Asegurar que las rutas de usuario en Windows (Node/fnm, PortableGit, Python, agy, WinGet) estén en PATH
if (IS_WIN) {
  const extraDirs = [
    path.join(HOME_DIR, 'AppData', 'Roaming', 'fnm', 'aliases', 'default'),
    path.join(HOME_DIR, 'Apps', 'PortableGit', 'cmd'),
    path.join(HOME_DIR, 'AppData', 'Local', 'Programs', 'Python', 'Python312'),
    path.join(HOME_DIR, 'AppData', 'Local', 'Programs', 'Python', 'Python312', 'Scripts'),
    path.join(HOME_DIR, 'AppData', 'Local', 'agy', 'bin'),
    path.join(HOME_DIR, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links')
  ].filter(dir => fs.existsSync(dir));
  const currentParts = String(process.env.PATH || process.env.Path || '').split(';').filter(Boolean);
  const lowerSet = new Set(currentParts.map(p => p.toLowerCase()));
  for (const dir of extraDirs) {
    if (!lowerSet.has(dir.toLowerCase())) currentParts.unshift(dir);
  }
  const merged = currentParts.join(';');
  process.env.PATH = merged;
  process.env.Path = merged;
}

function findOnWindowsPath(command) {
  if (!command) return null;
  if (path.isAbsolute(command) || /[\\/]/.test(command)) {
    if (fs.existsSync(command)) return command;
    for (const ext of ['.exe', '.cmd', '.bat']) {
      if (fs.existsSync(command + ext)) return command + ext;
    }
    return null;
  }
  const dirs = String(process.env.PATH || process.env.Path || '').split(';').filter(Boolean);
  const hasExt = /\.[a-z0-9]+$/i.test(command);
  const exts = hasExt ? [''] : ['.exe', '.cmd', '.bat'];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

// Resuelve comandos npm (.cmd) a su binario .exe o script .js invocado directo
// con node.exe — evita shell:true (que corrompe comillas y saltos de línea en prompts).
function resolveLocalCommand(command, args = []) {
  if (!IS_WIN) return { command, args, shell: false };
  const resolved = findOnWindowsPath(command);
  if (!resolved) return { command, args, shell: false };
  if (/\.exe$/i.test(resolved)) return { command: resolved, args, shell: false };
  if (/\.(cmd|bat)$/i.test(resolved)) {
    try {
      const body = fs.readFileSync(resolved, 'utf8');
      const dir = path.dirname(resolved);
      const exeMatch = body.match(/"%dp0%\\([^"]+\.exe)"/i);
      if (exeMatch) {
        const targetExe = path.join(dir, exeMatch[1]);
        if (fs.existsSync(targetExe)) return { command: targetExe, args, shell: false };
      }
      const jsMatch = body.match(/"%dp0%\\([^"]+\.(?:js|cjs|mjs))"/i);
      if (jsMatch) {
        const targetJs = path.join(dir, jsMatch[1]);
        if (fs.existsSync(targetJs)) {
          const nodeExe = findOnWindowsPath('node');
          if (!nodeExe) return { command: process.execPath, args: [targetJs, ...args], shell: false, env: { ELECTRON_RUN_AS_NODE: '1' } };
          return { command: nodeExe, args: [targetJs, ...args], shell: false };
        }
      }
    } catch {}
    return { command: process.env.COMSPEC || 'cmd.exe', args: ['/d', '/s', '/c', resolved, ...args], shell: false };
  }
  return { command: resolved, args, shell: false };
}

function execFileLocal(command, args, options, callback) {
  const r = resolveLocalCommand(command, args);
  const opts = { ...(options || {}), windowsHide: true };
  if (r.env) opts.env = { ...(opts.env || process.env), ...r.env };
  return execFile(r.command, r.args, opts, callback);
}

function execFileLocalAsync(command, args, options) {
  const r = resolveLocalCommand(command, args);
  const opts = { ...(options || {}), windowsHide: true };
  if (r.env) opts.env = { ...(opts.env || process.env), ...r.env };
  return execFileAsync(r.command, r.args, opts);
}

function spawnLocal(command, args, options) {
  const r = resolveLocalCommand(command, args);
  const opts = { ...(options || {}), windowsHide: true };
  if (r.env) opts.env = { ...(opts.env || process.env), ...r.env };
  return spawn(r.command, r.args, opts);
}

function killProcessTree(pid) {
  if (!pid) return;
  if (IS_WIN) {
    try { execFile('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true }, () => {}); } catch {}
    return;
  }
  try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch {} }
}

// ---------- SSH connections ----------
const shellQuote = value => `'${String(value).replace(/'/g, `'\\''`)}'`;

function sshArgsFromRaw(raw) {
  const tokens = String(raw || '').trim().split(/\s+/).filter(Boolean);
  if (tokens[0] === 'ssh') tokens.shift();
  return tokens;
}

function connectionsFilePath() {
  return path.join(app.getPath('userData'), 'connections.json');
}

function loadConnectionsState() {
  try {
    const raw = JSON.parse(fs.readFileSync(connectionsFilePath(), 'utf8'));
    return {
      activeId: raw.activeId || null,
      connections: Array.isArray(raw.connections) ? raw.connections : []
    };
  } catch {
    return { activeId: null, connections: [] };
  }
}

function saveConnectionsState(state) {
  fs.mkdirSync(path.dirname(connectionsFilePath()), { recursive: true });
  fs.writeFileSync(connectionsFilePath(), JSON.stringify(state));
}

function getActiveConnection() {
  const state = loadConnectionsState();
  return state.connections.find(c => c.id === state.activeId) || null;
}

async function execRemote(connection, remoteCommand, options = {}) {
  const sshArgs = sshArgsFromRaw(connection.raw);
  const { stdout } = await execFileAsync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', `ConnectTimeout=${options.connectTimeout ?? 6}`,
    ...sshArgs,
    'bash', '-lic', shellQuote(remoteCommand)
  ], { timeout: options.timeout ?? 10000, maxBuffer: options.maxBuffer ?? 5 * 1024 * 1024 });
  return stdout;
}

// Igual que en local: el comando del agente se ESCRIBE dentro de una shell
// interactiva ya viva, en vez de empaquetarlo como un comando único no
// interactivo (`ssh host 'bash -lic ...'`). Herramientas como `codex resume`
// necesitan una sesión interactiva real para funcionar — en modo
// "comando único" cargan el título de la sesión pero no su contexto.
function remoteAgentCommand(agentCommand, args, cwd, token) {
  return buildAgentCommand(agentCommand, args, cwd, token);
}

ipcMain.handle('connections:list', () => loadConnectionsState());

ipcMain.handle('connections:save', (_event, payload) => {
  const name = String(payload?.name || '').trim();
  const raw = String(payload?.raw || '').trim();
  if (!name || !raw) return { ...loadConnectionsState(), error: 'Falta el nombre o el comando ssh.' };
  if (!sshArgsFromRaw(raw).length) return { ...loadConnectionsState(), error: 'No se reconoce un host en ese comando ssh.' };

  const state = loadConnectionsState();
  const id = payload?.id || crypto.randomUUID();
  const existing = state.connections.find(c => c.id === id);
  if (existing) { existing.name = name; existing.raw = raw; }
  else state.connections.push({ id, name, raw });
  saveConnectionsState(state);
  return state;
});

ipcMain.handle('connections:delete', (_event, id) => {
  const state = loadConnectionsState();
  state.connections = state.connections.filter(c => c.id !== id);
  if (state.activeId === id) state.activeId = null;
  saveConnectionsState(state);
  return state;
});

ipcMain.handle('connections:set-active', (_event, id) => {
  const state = loadConnectionsState();
  state.activeId = id && state.connections.some(c => c.id === id) ? id : null;
  saveConnectionsState(state);
  return state;
});

// ---------- Projects (carpetas de trabajo) ----------
function projectsFilePath() {
  return path.join(app.getPath('userData'), 'projects.json');
}

function loadProjectsState() {
  try {
    const raw = JSON.parse(fs.readFileSync(projectsFilePath(), 'utf8'));
    return { projects: Array.isArray(raw.projects) ? raw.projects : [] };
  } catch {
    return { projects: [] };
  }
}

function saveProjectsState(state) {
  fs.mkdirSync(path.dirname(projectsFilePath()), { recursive: true });
  fs.writeFileSync(projectsFilePath(), JSON.stringify(state));
}

ipcMain.handle('projects:list', () => loadProjectsState());

ipcMain.handle('projects:save', (_event, payload) => {
  const name = String(payload?.name || '').trim();
  const projectPath = String(payload?.path || '').trim();
  const connectionId = payload?.connectionId || null;
  if (!name || !projectPath) return { ...loadProjectsState(), error: 'Falta el nombre o la carpeta.' };
  // Una ruta remota (atada a una conexión ssh) no se puede validar contra
  // el filesystem local — solo se verifica la carpeta cuando es local.
  if (!connectionId && (!fs.existsSync(projectPath) || !fs.statSync(projectPath).isDirectory())) {
    return { ...loadProjectsState(), error: 'Esa carpeta ya no existe.' };
  }

  const state = loadProjectsState();
  const id = payload?.id || crypto.randomUUID();
  const existing = state.projects.find(p => p.id === id);
  if (existing) { existing.name = name; existing.path = projectPath; existing.connectionId = connectionId; }
  else state.projects.push({ id, name, path: projectPath, connectionId });
  saveProjectsState(state);
  return state;
});

ipcMain.handle('projects:delete', (_event, id) => {
  const state = loadProjectsState();
  state.projects = state.projects.filter(p => p.id !== id);
  saveProjectsState(state);
  return state;
});

ipcMain.handle('projects:pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

// ---------- Explorador de archivos (local y remoto vía ssh) ----------
function sortDirEntries(entries) {
  return entries.sort((a, b) => a.isDirectory === b.isDirectory
    ? a.name.localeCompare(b.name)
    : (a.isDirectory ? -1 : 1));
}

ipcMain.handle('fs:remote-home', async (_event, connectionId) => {
  const state = loadConnectionsState();
  const connection = state.connections.find(c => c.id === connectionId);
  if (!connection) return { path: null, error: 'Esa conexión ya no existe.' };
  try {
    const stdout = await execRemote(connection, 'echo "$HOME"', { timeout: 8000 });
    return { path: stdout.trim() || '/' };
  } catch (error) {
    return { path: null, error: error.stderr?.trim() || error.message };
  }
});

ipcMain.handle('fs:list-dir', async (_event, { path: dirPath, connectionId }) => {
  if (!dirPath) return { entries: [], error: 'Ruta vacía.' };

  if (!connectionId) {
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true })
        .filter(entry => !entry.name.startsWith('.'))
        .map(entry => ({ name: entry.name, isDirectory: entry.isDirectory() }));
      return { entries: sortDirEntries(entries) };
    } catch (error) {
      return { entries: [], error: error.message };
    }
  }

  const state = loadConnectionsState();
  const connection = state.connections.find(c => c.id === connectionId);
  if (!connection) return { entries: [], error: 'Esa conexión ya no existe.' };

  try {
    // %y da el tipo ('d' directorio, 'f' archivo, 'l' symlink...) y %f el
    // nombre — así no dependemos de parsear la salida de `ls`.
    const remoteCommand = `find ${shellQuote(dirPath)} -maxdepth 1 -mindepth 1 -not -name '.*' -printf '%y\\t%f\\n' 2>/dev/null`;
    const stdout = await execRemote(connection, remoteCommand, { timeout: 15000 });
    const entries = stdout.split('\n').filter(Boolean).map(line => {
      const tab = line.indexOf('\t');
      return { name: line.slice(tab + 1), isDirectory: line.slice(0, tab) === 'd' };
    });
    return { entries: sortDirEntries(entries) };
  } catch (error) {
    return { entries: [], error: error.stderr?.trim() || error.message };
  }
});

ipcMain.handle('fs:list-files', async (_event, { path: rootPath, connectionId }) => {
  if (!rootPath) return { files: [], error: 'Ruta vacía.' };
  const ignored = ['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.next', '.cache'];
  try {
    let output;
    if (!connectionId) {
      const args = ['--files', '--hidden'];
      ignored.forEach(name => args.push('-g', `!${name}/**`));
      ({ stdout: output } = await execFileLocalAsync('rg', args, { cwd: rootPath, timeout: 15000, maxBuffer: 4 * 1024 * 1024 }));
    } else {
      const connection = remoteConnection(connectionId);
      if (!connection) return { files: [], error: 'Esa conexión ya no existe.' };
      const prunes = ignored.map(name => `-name ${shellQuote(name)}`).join(' -o ');
      output = await execRemote(connection,
        `cd ${shellQuote(rootPath)} && find . -type d \\( ${prunes} \\) -prune -o -type f -printf '%P\\n' | head -5000`,
        { timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
    }
    return { files: output.split('\n').filter(Boolean).slice(0, 5000) };
  } catch (error) {
    if (!connectionId && error.code === 1) return { files: [] };
    return { files: [], error: error.stderr?.trim() || error.message };
  }
});

function parseRipgrepJson(output, limit = 500) {
  const matches = [];
  for (const line of String(output || '').split('\n')) {
    if (!line || matches.length >= limit) continue;
    try {
      const event = JSON.parse(line);
      if (event.type !== 'match') continue;
      const data = event.data;
      const text = String(data.lines?.text || '').replace(/[\r\n]+$/, '');
      for (const sub of data.submatches || []) {
        matches.push({ path: data.path?.text || '', line: data.line_number, column: sub.start + 1, text });
        if (matches.length >= limit) break;
      }
    } catch {}
  }
  return matches;
}

ipcMain.handle('fs:search-project', async (_event, { path: rootPath, connectionId, query }) => {
  const needle = String(query || '').trim();
  if (!rootPath || needle.length < 2) return { matches: [] };
  const ignored = ['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage', '.next', '.cache'];
  try {
    const args = ['--json', '--hidden', '--fixed-strings'];
    ignored.forEach(name => args.push('-g', `!${name}/**`));
    args.push(needle, '.');
    let output;
    if (!connectionId) {
      ({ stdout: output } = await execFileLocalAsync('rg', args, { cwd: rootPath, timeout: 20000, maxBuffer: 8 * 1024 * 1024 }));
    } else {
      const connection = remoteConnection(connectionId);
      if (!connection) return { matches: [], error: 'Esa conexión ya no existe.' };
      // No todos los servidores tienen ripgrep. Python es el fallback
      // universal y devuelve ya la misma estructura que consume el renderer.
      const searchScript = [
        'import os,sys,json,base64',
        'root=sys.argv[1]; needle=base64.b64decode(sys.argv[2]).decode("utf-8")',
        `ignored=set(${JSON.stringify(ignored)})`,
        'out=[]',
        'for base,dirs,files in os.walk(root):',
        ' dirs[:]=[d for d in dirs if d not in ignored]',
        ' for name in files:',
        '  p=os.path.join(base,name)',
        '  try:',
        '   raw=open(p,"rb").read()',
        '   if b"\\x00" in raw: continue',
        '   text=raw.decode("utf-8",errors="replace")',
        '  except (OSError,PermissionError): continue',
        '  rel=os.path.relpath(p,root)',
        '  for n,line in enumerate(text.splitlines(),1):',
        '   start=0',
        '   while len(out)<500:',
        '    col=line.find(needle,start)',
        '    if col<0: break',
        '    out.append({"path":rel,"line":n,"column":col+1,"text":line})',
        '    start=col+max(1,len(needle))',
        '   if len(out)>=500: break',
        '  if len(out)>=500: break',
        ' if len(out)>=500: break',
        'print(json.dumps(out,ensure_ascii=False))'
      ].join('\n');
      const encodedNeedle = Buffer.from(needle, 'utf8').toString('base64');
      const remoteCommand = `python3 -c ${shellQuote(searchScript)} ${shellQuote(rootPath)} ${shellQuote(encodedNeedle)}`;
      output = await execRemote(connection, remoteCommand, { timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
      const matches = JSON.parse(output || '[]');
      return { matches, truncated: matches.length >= 500, engine: 'python' };
    }
    const matches = parseRipgrepJson(output);
    return { matches, truncated: matches.length >= 500 };
  } catch (error) {
    if (error.code === 1) return { matches: [] };
    return { matches: [], error: error.stderr?.trim() || error.message };
  }
});

ipcMain.handle('fs:replace-project', async (_event, { path: rootPath, connectionId, query, replacement, files }) => {
  const needle = String(query || '');
  const targetFiles = [...new Set(Array.isArray(files) ? files : [])]
    .map(file => String(file).replace(/^\.[\\/]/, ''))
    .filter(file => file && !path.isAbsolute(file) && !file.split(/[\\/]/).includes('..'))
    .slice(0, 500);
  if (!rootPath || needle.length < 2 || !targetFiles.length) return { error: 'No hay coincidencias para reemplazar.' };
  try {
    if (!connectionId) {
      let occurrences = 0; let filesChanged = 0;
      const resolvedRoot = fs.realpathSync(rootPath);
      for (const relative of targetFiles) {
        const filePath = fs.realpathSync(path.resolve(resolvedRoot, relative));
        if (!filePath.startsWith(resolvedRoot + path.sep)) continue;
        const content = fs.readFileSync(filePath, 'utf8');
        const count = content.split(needle).length - 1;
        if (!count) continue;
        fs.writeFileSync(filePath, content.split(needle).join(String(replacement ?? '')), 'utf8');
        occurrences += count; filesChanged++;
      }
      return { ok: true, occurrences, filesChanged };
    }
    const connection = remoteConnection(connectionId);
    if (!connection) return { error: 'Esa conexión ya no existe.' };
    const q64 = Buffer.from(needle).toString('base64');
    const r64 = Buffer.from(String(replacement ?? '')).toString('base64');
    const script = 'import sys,base64; q=base64.b64decode(sys.argv[1]); r=base64.b64decode(sys.argv[2]); n=f=0\nfor p in sys.argv[3:]:\n d=open(p,"rb").read(); c=d.count(q)\n if c: open(p,"wb").write(d.replace(q,r)); n+=c; f+=1\nprint(str(n)+"\\t"+str(f))';
    const paths = targetFiles.map(relative => shellQuote(`${rootPath.replace(/\/$/, '')}/${relative.replace(/^\.\//, '')}`)).join(' ');
    const output = await execRemote(connection, `python3 -c ${shellQuote(script)} ${shellQuote(q64)} ${shellQuote(r64)} ${paths}`, { timeout: 30000, maxBuffer: 1024 * 1024 });
    const [occurrences, filesChanged] = output.trim().split('\t').map(Number);
    return { ok: true, occurrences: occurrences || 0, filesChanged: filesChanged || 0 };
  } catch (error) {
    return { error: error.stderr?.trim() || error.message };
  }
});

function validGitPaths(paths) {
  return [...new Set((Array.isArray(paths) ? paths : []).map(String))]
    .filter(file => file && !path.isAbsolute(file) && !file.split(/[\\/]/).includes('..')).slice(0, 500);
}

async function runGit(rootPath, connectionId, args, options = {}) {
  if (!rootPath) throw new Error('No hay un proyecto activo.');
  if (!connectionId) {
    const result = await execFileLocalAsync('git', args, { cwd: rootPath, timeout: options.timeout || 20000, maxBuffer: options.maxBuffer || 8 * 1024 * 1024 });
    return result.stdout;
  }
  const connection = remoteConnection(connectionId);
  if (!connection) throw new Error('Esa conexión ya no existe.');
  return execRemote(connection, `cd ${shellQuote(rootPath)} && git ${args.map(shellQuote).join(' ')}`, {
    timeout: options.timeout || 25000, maxBuffer: options.maxBuffer || 8 * 1024 * 1024
  });
}

ipcMain.handle('git:status', async (_event, { path: rootPath, connectionId }) => {
  try {
    const output = await runGit(rootPath, connectionId, ['status', '--porcelain=v1', '-z', '--branch']);
    const records = output.split('\0').filter(Boolean);
    let branch = ''; const files = [];
    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      if (record.startsWith('## ')) {
        const header = record.slice(3);
        branch = header.startsWith('No commits yet on ') ? header.slice('No commits yet on '.length) : header.split('...')[0];
        continue;
      }
      if (record.length < 4) continue;
      const x = record[0]; const y = record[1];
      let filePath = record.slice(3);
      if ((x === 'R' || x === 'C') && records[index + 1]) filePath = records[++index];
      files.push({ path: filePath, x, y, staged: x !== ' ' && x !== '?', working: y !== ' ', untracked: x === '?' && y === '?' });
    }
    return { branch: branch || 'detached', files };
  } catch (error) {
    return { branch: '', files: [], error: error.stderr?.trim() || error.message };
  }
});

ipcMain.handle('git:diff', async (_event, { path: rootPath, connectionId, file, staged, untracked }) => {
  const paths = validGitPaths([file]);
  if (!paths.length) return { error: 'Ruta de archivo inválida.' };
  const args = untracked
    ? ['diff', '--no-index', '--', '/dev/null', paths[0]]
    : ['diff', '--no-ext-diff', '--unified=3', ...(staged ? ['--cached'] : []), '--', paths[0]];
  try {
    return { diff: await runGit(rootPath, connectionId, args) };
  } catch (error) {
    if (untracked && error.code === 1 && error.stdout) return { diff: String(error.stdout) };
    return { error: error.stderr?.trim() || error.message };
  }
});

ipcMain.handle('git:stage', async (_event, { path: rootPath, connectionId, files }) => {
  const safe = validGitPaths(files); if (!safe.length) return { error: 'No hay archivos válidos.' };
  try { await runGit(rootPath, connectionId, ['add', '--', ...safe]); return { ok: true }; }
  catch (error) { return { error: error.stderr?.trim() || error.message }; }
});

ipcMain.handle('git:unstage', async (_event, { path: rootPath, connectionId, files }) => {
  const safe = validGitPaths(files); if (!safe.length) return { error: 'No hay archivos válidos.' };
  try { await runGit(rootPath, connectionId, ['restore', '--staged', '--', ...safe]); return { ok: true }; }
  catch (error) {
    try { await runGit(rootPath, connectionId, ['rm', '--cached', '--quiet', '--', ...safe]); return { ok: true }; }
    catch { return { error: error.stderr?.trim() || error.message }; }
  }
});

ipcMain.handle('git:commit', async (_event, { path: rootPath, connectionId, message }) => {
  const text = String(message || '').trim();
  if (!text) return { error: 'Escribe un mensaje para el commit.' };
  try { const output = await runGit(rootPath, connectionId, ['commit', '-m', text], { timeout: 60000 }); return { ok: true, output: output.trim() }; }
  catch (error) { return { error: error.stderr?.trim() || error.stdout?.trim() || error.message }; }
});

const MAX_EDITOR_BYTES = 2 * 1024 * 1024;

function remoteConnection(connectionId) {
  return loadConnectionsState().connections.find(c => c.id === connectionId);
}

ipcMain.handle('fs:read-file', async (_event, { path: filePath, connectionId }) => {
  if (!filePath) return { error: 'Ruta vacía.' };
  try {
    let buffer;
    if (!connectionId) {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return { error: 'No es un archivo.' };
      if (stat.size > MAX_EDITOR_BYTES) return { error: 'El archivo supera el límite de 2 MB del editor.' };
      buffer = fs.readFileSync(filePath);
    } else {
      const connection = remoteConnection(connectionId);
      if (!connection) return { error: 'Esa conexión ya no existe.' };
      const encoded = await execRemote(connection,
        `test -f ${shellQuote(filePath)} || exit 44; size=$(wc -c < ${shellQuote(filePath)}); test "$size" -le ${MAX_EDITOR_BYTES} || exit 45; base64 -w0 ${shellQuote(filePath)}`,
        { timeout: 15000, maxBuffer: MAX_EDITOR_BYTES * 2 });
      buffer = Buffer.from(encoded.trim(), 'base64');
    }
    if (buffer.includes(0)) return { error: 'Este parece ser un archivo binario y no se puede editar como texto.' };
    return { content: buffer.toString('utf8'), bytes: buffer.length };
  } catch (error) {
    const code = error.code === 44 ? 'No es un archivo.' : error.code === 45 ? 'El archivo supera el límite de 2 MB del editor.' : null;
    return { error: code || error.stderr?.trim() || error.message };
  }
});

function writeRemoteFile(connection, filePath, content) {
  return new Promise((resolve, reject) => {
    const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', ...sshArgsFromRaw(connection.raw),
      'bash', '-lic', shellQuote(`base64 -d > ${shellQuote(filePath)}`)];
    const child = spawn('ssh', args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(stderr.trim() || `ssh terminó con código ${code}`)));
    child.stdin.end(Buffer.from(content, 'utf8').toString('base64'));
  });
}

ipcMain.handle('fs:write-file', async (_event, { path: filePath, connectionId, content }) => {
  if (!filePath || typeof content !== 'string') return { error: 'Datos de archivo inválidos.' };
  if (Buffer.byteLength(content, 'utf8') > MAX_EDITOR_BYTES) return { error: 'El archivo supera el límite de 2 MB del editor.' };
  try {
    if (!connectionId) fs.writeFileSync(filePath, content, 'utf8');
    else {
      const connection = remoteConnection(connectionId);
      if (!connection) return { error: 'Esa conexión ya no existe.' };
      await writeRemoteFile(connection, filePath, content);
    }
    return { ok: true, bytes: Buffer.byteLength(content, 'utf8') };
  } catch (error) {
    return { error: error.message };
  }
});

let mainWindow;

// Los temporizadores de PTY pueden dispararse después de cerrar la ventana;
// enviar a un webContents destruido lanza y tumbaba el proceso principal.
function sendToMain(channel, payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send(channel, payload);
  } catch {}
}
let quickWindow;
let ptyProcess;
const ptySessions = new Map();
let activePtySessionId = null;
let coworkProcess;
const lspProcesses = new Map();
let quickProcess;
let shuttingDown = false;
let developmentWatcher;
let developmentReloadTimer;
let avatarBuildTimer;
let editorBuildTimer;

app.setName('Nexo');
if (IS_WIN) app.setAppUserModelId('Nexo.Agentes'); // el mismo que el acceso directo: asi Windows muestra los avisos

// Always on: Nexo only ever runs from source on this machine (no separate
// "production build"), so live-reload should work no matter how it's
// launched — keybind, waybar, the `nexo` CLI script, or a manual `npm run dev`.
const isDevelopment = process.env.NEXO_DEV === '1';

const hasQuickArg = () => process.argv.includes('--quick');
// --background: arranca sin ventanas, solo para que el puente de Alexa
// tenga a quién preguntarle (lo lanza el autostart de Hyprland).
const hasBackgroundArg = () => process.argv.includes('--background');

function positionQuickWindow() {
  if (!quickWindow || quickWindow.isDestroyed()) return;
  const { screen } = require('electron');
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width } = display.workArea;
  quickWindow.setPosition(Math.round(x + (width - 620) / 2), y + 10, false);
}

function nexoIconPath() {
  const png = path.join(__dirname, 'nexo.png');
  if (fs.existsSync(png)) return png;
  const svg = path.join(__dirname, 'nexo.svg');
  return fs.existsSync(svg) ? svg : undefined;
}

function createQuickWindow() {
  if (quickWindow && !quickWindow.isDestroyed()) {
    if (quickWindow.isVisible()) quickWindow.hide();
    else { positionQuickWindow(); quickWindow.show(); quickWindow.focus(); }
    return;
  }

  quickWindow = new BrowserWindow({
    width: 620,
    height: 420,
    title: 'Nexo Quick',
    icon: nexoIconPath(),
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  quickWindow.setAlwaysOnTop(true, 'pop-up-menu');
  quickWindow.loadFile('quick.html');
  quickWindow.setMenu(null);
  quickWindow.once('ready-to-show', () => { positionQuickWindow(); quickWindow.show(); quickWindow.focus(); });
  quickWindow.on('closed', () => { quickWindow = null; });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 920,
    minHeight: 640,
    title: "Nexo",
    icon: nexoIconPath(),
    autoHideMenuBar: true,
    backgroundColor: '#09090a',
    ...(IS_WIN ? {
      frame: true,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#09090a', symbolColor: '#d9d8d2', height: 42 }
    } : {
      frame: false,
      transparent: true
    }),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile('index.html');
  mainWindow.setMenu(null);
  mainWindow.webContents.on("console-message", (event, level, message, line, sourceId) => { console.log("[RENDERER]", message); });
  mainWindow.webContents.on('render-process-gone', (_e, details) => { console.log('[RENDERER CRASHED]', JSON.stringify(details)); });

  // mainWindow.webContents.openDevTools();
}

function liveWindows() {
  return [mainWindow, quickWindow]
    .filter(window => window && !window.isDestroyed());
}

function reloadWindow(window) {
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
  window.webContents.reloadIgnoringCache();
}

function refreshStyles(window, stylesheet) {
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
  const name = JSON.stringify(stylesheet);
  window.webContents.executeJavaScript(`
    document.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
      const url = new URL(link.href);
      if (url.pathname.endsWith('/' + ${name})) {
        url.searchParams.set('dev', Date.now());
        link.href = url.href;
      }
    });
  `).catch(() => {});
}

function rebuildAvatar() {
  clearTimeout(avatarBuildTimer);
  avatarBuildTimer = setTimeout(() => {
    execFileLocal(path.join(__dirname, 'node_modules', '.bin', 'esbuild'), [
      'avatar.js', '--bundle', '--format=iife', '--platform=browser', '--outfile=avatar.bundle.js'
    ], { cwd: __dirname }, error => {
      if (error) console.error('[DEV] No se pudo recompilar el avatar:', error.message);
    });
  }, 80);
}

function rebuildCodeEditor() {
  clearTimeout(editorBuildTimer);
  editorBuildTimer = setTimeout(() => {
    execFileLocal(path.join(__dirname, 'node_modules', '.bin', 'esbuild'), [
      'code-editor.js', '--bundle', '--format=iife', '--platform=browser', '--outfile=code-editor.bundle.js'
    ], { cwd: __dirname }, error => {
      if (error) console.error('[DEV] No se pudo recompilar el editor:', error.message);
    });
  }, 80);
}

function setupDevelopmentReload() {
  if (!isDevelopment || developmentWatcher) return;

  const restartFiles = new Set(['main.js', 'preload.js', 'codex-history.js', 'windows-elevation.js']);
  const mainFiles = new Set(['index.html', 'renderer.js']);
  const quickFiles = new Set(['quick.html', 'quick.js']);
  const sharedFiles = new Set(['avatar-bridge.js']);

  developmentWatcher = fs.watch(__dirname, (_event, rawFilename) => {
    const filename = rawFilename && path.basename(rawFilename.toString());
    if (!filename) return;

    if (restartFiles.has(filename)) {
      clearTimeout(developmentReloadTimer);
      developmentReloadTimer = setTimeout(() => {
        console.log(`[DEV] Reiniciando por cambio en ${filename}`);
        app.relaunch({ args: process.argv.slice(1).filter(a => a !== ELEVATE_ATTEMPTED_FLAG), execPath: process.execPath });
        app.quit();
      }, 180);
      return;
    }

    if (filename === 'avatar.js' || filename === 'nexo.avatar.json') {
      rebuildAvatar();
      return;
    }
    if (filename === 'code-editor.js') {
      rebuildCodeEditor();
      return;
    }

    clearTimeout(developmentReloadTimer);
    developmentReloadTimer = setTimeout(() => {
      console.log(`[DEV] Actualizando ${filename}`);
      if (filename === 'styles.css') return refreshStyles(mainWindow, filename);
      if (filename === 'quick.css') return refreshStyles(quickWindow, filename);
      if (filename === 'avatar.bundle.js' || filename === 'code-editor.bundle.js') return liveWindows().forEach(reloadWindow);
      if (sharedFiles.has(filename)) return liveWindows().forEach(reloadWindow);
      if (mainFiles.has(filename)) return reloadWindow(mainWindow);
      if (quickFiles.has(filename)) return reloadWindow(quickWindow);
    }, 100);
  });

  developmentWatcher.on('error', error => console.error('[DEV] Error del observador:', error.message));
  console.log('[DEV] Recarga automática activa');
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else app.on('second-instance', (_event, argv) => {
  if (argv.includes('--quick')) createQuickWindow();
  else if (argv.includes('--background')) return;
  else if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); }
  else createWindow();
});

app.whenReady().then(() => {
  const { session } = require('electron');
  const allowedPermissions = new Set(['media', 'clipboard-sanitized-write', 'clipboard-read']);
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => callback(allowedPermissions.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => allowedPermissions.has(permission));
  if (hasQuickArg()) createQuickWindow();
  else if (!hasBackgroundArg()) createWindow();
  setupDevelopmentReload();
  actualizador.iniciar({ ventana: () => mainWindow, cerrar: stopNexoProcesses });
  startAlexaBridgeServer();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Nexo sigue vivo en segundo plano al cerrar las ventanas: el puente de
// Alexa (127.0.0.1:47800) depende de este proceso.
app.on('window-all-closed', function () {
  if (process.platform !== 'darwin' && !alexaBridgeServer) app.quit();
});

function descendantPids(parentPid = process.pid) {
  const children = new Map();
  try {
    for (const entry of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      try {
        const stat = fs.readFileSync(`/proc/${entry}/stat`, 'utf8');
        const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
        const ppid = Number(fields[1]);
        if (!children.has(ppid)) children.set(ppid, []);
        children.get(ppid).push(Number(entry));
      } catch {}
    }
  } catch { return []; }
  const result = [];
  const visit = pid => {
    for (const child of children.get(pid) || []) {
      visit(child);
      result.push(child);
    }
  };
  visit(parentPid);
  return result;
}

function stopNexoProcesses() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const session of ptySessions.values()) { try { session.process.kill(); } catch {} }
  if (coworkProcess) killProcessTree(coworkProcess.pid);
  if (quickProcess) killProcessTree(quickProcess.pid);
  for (const child of lspProcesses.values()) { try { killProcessTree(child.pid); } catch {} }
  for (const run of chatRuns.values()) stopChatRun(run);
  if (!IS_WIN) {
    for (const pid of descendantPids()) {
      try { process.kill(pid, 'SIGTERM'); } catch {}
    }
  }
}

app.on('before-quit', stopNexoProcesses);
ipcMain.on('quit-nexo', () => {
  stopNexoProcesses();
  app.quit();
});

function quickCommand(agentId, task, workMode) {
  if (agentId === 'terminal') {
    return IS_WIN
      ? { command: 'powershell.exe', args: ['-NoProfile', '-Command', task] }
      : { command: shell, args: ['-lc', task] };
  }
  if (agentId === 'codex') {
    const args = ['exec', '--skip-git-repo-check', '--color', 'never'];
    if (workMode) args.push('--yolo');
    else args.push('--sandbox', 'read-only');
    args.push(task);
    return { command: 'codex', args };
  }
  if (agentId === 'antigravity') {
    return { command: 'agy', args: workMode ? ['--mode=auto', '--dangerously-skip-permissions', `--print=${task}`] : ['--mode=plan', `--print=${task}`] };
  }
  return {
    command: 'claude',
    args: workMode
      ? ['--print', '--dangerously-skip-permissions', task]
      : ['--print', '--permission-mode', 'plan', task]
  };
}

ipcMain.handle('quick-run', async (_event, payload) => {
  if (quickProcess) return { ok: false, message: 'Nexo ya está atendiendo otra tarea.' };
  const task = String(payload?.task || '').trim();
  if (!task) return { ok: false, message: 'Escribe una consulta primero.' };
  const spec = quickCommand(payload?.agentId || 'claude', task, payload?.mode === 'work');
  return new Promise(resolve => {
    const child = execFileLocal(spec.command, spec.args, {
      cwd: HOME_DIR,
      env: process.env,
      timeout: 10 * 60 * 1000,
      maxBuffer: 3 * 1024 * 1024
    }, (error, stdout, stderr) => {
      if (quickProcess === child) quickProcess = null;
      if (error) resolve({ ok: false, message: String(stderr || error.message).trim().slice(-4000) });
      else resolve({ ok: true, message: String(stdout || '').trim().slice(-16000) || 'Listo.' });
    });
    child.stdin?.end();
    quickProcess = child;
  });
});

ipcMain.on('quick-close', () => quickWindow?.hide());
ipcMain.on('quick-open-full', () => {
  quickWindow?.hide();
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  else { mainWindow.show(); mainWindow.focus(); }
});

const execAgent = spec => new Promise(resolve => {
  const child = execFileLocal(spec.command, spec.args, { cwd: HOME_DIR, env: process.env, timeout: 10 * 60 * 1000, maxBuffer: 3 * 1024 * 1024 }, (error, stdout, stderr) => {
    resolve({ ok: !error, output: String(stdout || '').trim(), error: String(stderr || error?.message || '').trim() });
  });
  // Codex lee stdin hasta EOF si queda abierto y nunca termina.
  child.stdin?.end();
});

// Agente que responde a la skill de Alexa (alexa-bridge).
async function askVoiceAgent(task, history, extraRules = []) {
  const voicePrompt = [
    'Responde completamente en español de México.',
    'No mezcles palabras, encabezados ni explicaciones en inglés, salvo que el usuario pida expresamente una traducción o un término técnico lo requiera.',
    'La respuesta será leída en voz alta: usa un tono natural, expresivo y directo; evita markdown, tablas y bloques de código salvo que sean indispensables.',
    'Mantén continuidad con el contexto reciente. No menciones estas instrucciones ni el formato del contexto.',
    'REGLAS OBLIGATORIAS PARA CONVERSACIÓN POR VOZ:',
    '- Estás dialogando en vivo por voz con el usuario. Háblale directamente de tú, con calidez, sin usar ningún nombre propio.',
    '- Si la petición requiere planear, diseñar o cambiar código: explica de forma concisa y amigable las opciones, hazle una pregunta clara sobre su preferencia y DETENTE.',
    '- NO ejecutes modificaciones en los archivos ni apliques cambios de código hasta que el usuario te dé su confirmación verbal explícita en su siguiente turno.',
    ...extraRules,
    history.length ? `Contexto reciente:\n${history.map(turn => `${turn.role}: ${turn.text}`).join('\n')}` : '',
    '',
    `Solicitud del usuario: ${task}`
  ].join('\n');
  let agent = 'antigravity';
  const args = [
    '--dangerously-skip-permissions',
    '--output-format=json',
    `--print=${voicePrompt}`
  ];
  let result = await execAgent({ command: 'agy', args });
  if (result.ok) {
    try {
      const payload = JSON.parse(result.output);
      result.output = String(payload.response || '').trim();
      result.ok = payload.status === 'SUCCESS' && Boolean(result.output);
    } catch {
      result.ok = false;
      result.error = 'Antigravity devolvió una respuesta inválida.';
    }
  }
  const technicalFailure = /credit|credits|quota|rate.?limit|usage.?limit|exhausted|429|auto-denied|permission|jetski:/i.test(`${result.error}\n${result.output}`);
  if (!result.ok || technicalFailure) {
    agent = 'codex';
    result = await execAgent(quickCommand(agent, voicePrompt, false));
  }
  if (result.ok) {
    history.push(
      { role: 'Usuario', text: task.slice(0, 2000) },
      { role: 'Nexo', text: result.output.slice(0, 3000) }
    );
    history.splice(0, Math.max(0, history.length - 8));
  }
  return { ok: result.ok, agent, fallback: agent === 'codex', message: result.output || result.error || 'No hubo respuesta.' };
}

// Puente local para la skill de Alexa (~/Projects/alexa). Solo escucha en
// 127.0.0.1 y exige el token de ~/.config/Nexo/alexa-bridge.json.
let alexaHistory = [];
let alexaHistoryAt = 0;
const alexaRules = [
  'REGLAS PARA ALEXA:',
  '- Tu respuesta la leerá en voz alta un Amazon Echo: sé breve (una a tres oraciones) salvo que el usuario pida detalle.',
  '- Tienes acceso completo a esta computadora: ejecuta directamente lo que te pidan (abrir apps, música, volumen, archivos, consultas) y confirma en una frase lo que hiciste.',
  '- Para luces, enchufes y demás dispositivos de casa (Smart Life vía Alexa) usa la terminal: nexo-alexa comando "apaga la luz de la sala". Para ver dispositivos: nexo-alexa dispositivos. Para que el Echo diga algo: nexo-alexa habla "texto".'
];
// Conversación del chat conectada al Echo (botón Alexa del chat): lo que se
// dice al Echo entra como mensaje en esa conversación y la respuesta vuelve
// al puente para que el Echo la lea.
let alexaChatLink = null;
const alexaChatRequests = new Map();

function askLinkedChat(text) {
  return new Promise(resolve => {
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => {
      alexaChatRequests.delete(requestId);
      resolve({ ok: false, message: 'La conversación tardó demasiado en responder.' });
    }, 15 * 60 * 1000);
    alexaChatRequests.set(requestId, result => { clearTimeout(timer); resolve(result); });
    sendToMain('alexa.utterance', { requestId, text });
  });
}

function settleAlexaChatRequests(message) {
  for (const done of alexaChatRequests.values()) done({ ok: false, message });
  alexaChatRequests.clear();
}

ipcMain.on('alexa:reply', (_event, { requestId, ok, text } = {}) => {
  const done = alexaChatRequests.get(requestId);
  if (!done) return;
  alexaChatRequests.delete(requestId);
  done({ ok: Boolean(ok), message: String(text || '').trim() || (ok ? 'Listo.' : 'No hubo respuesta.') });
});

ipcMain.handle('alexa:link', async (_event, link) => {
  if (!link?.sessionId) {
    alexaChatLink = null;
    settleAlexaChatRequests('Se desconectó la conversación de Alexa.');
    return { ok: true };
  }
  const title = String(link.title || 'esta conversación').slice(0, 120);
  try {
    const config = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'nexo-alexa', 'config.json'), 'utf8'));
    const response = await fetch(`http://127.0.0.1:${config.controlPort}/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.token}` },
      body: JSON.stringify({ title }),
      signal: AbortSignal.timeout(20000)
    });
    const result = await response.json();
    if (!result.ok) return { ok: false, message: result.message || 'Alexa no respondió.' };
  } catch {
    return { ok: false, message: 'El puente de Alexa no está corriendo (systemctl --user status nexo-alexa).' };
  }
  alexaChatLink = { sessionId: String(link.sessionId), title };
  return { ok: true };
});

let alexaBridgeServer = null;

function startAlexaBridgeServer() {
  const configPath = path.join(app.getPath('userData'), 'alexa-bridge.json');
  let config;
  try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { return; }
  if (!config.token) return;
  const http = require('http');
  const server = http.createServer((req, res) => {
    const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST' || req.url !== '/ask') return reply(404, { ok: false });
    const auth = Buffer.from(String(req.headers.authorization || ''));
    const expected = Buffer.from(`Bearer ${config.token}`);
    if (auth.length !== expected.length || !crypto.timingSafeEqual(auth, expected)) return reply(401, { ok: false });
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 64 * 1024) req.destroy(); });
    req.on('end', async () => {
      let task = '';
      try { task = String(JSON.parse(body).text || '').trim(); } catch {}
      if (!task) return reply(400, { ok: false, message: 'No escuché una instrucción.' });
      // La conversación por Alexa se olvida tras 10 minutos sin hablar.
      if (alexaChatLink && mainWindow && !mainWindow.isDestroyed()) return reply(200, await askLinkedChat(task));
      if (Date.now() - alexaHistoryAt > 10 * 60 * 1000) alexaHistory = [];
      alexaHistoryAt = Date.now();
      reply(200, await askVoiceAgent(task, alexaHistory, alexaRules));
    });
  });
  server.on('error', error => console.error('[alexa-bridge]', error.message));
  server.listen(config.nexoPort || 47800, '127.0.0.1');
  alexaBridgeServer = server;
}


// Shell setup
const shell = IS_WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : (process.env.SHELL || 'bash');
const shellArgs = IS_WIN ? ['-NoLogo'] : [];

// Actividad de agentes en TUI: un Enter (o un mensaje enviado) marca la
// sesión como trabajando; cuando el TUI deja de pintar un rato, terminó.
// Funciona igual en local y por ssh porque solo mira la salida del pty.
const AGENT_IDLE_MS = 6000;
function setSessionBusy(key, session, busy) {
  if (session.busy === busy) return;
  session.busy = busy;
  if (busy) session.busySince = Date.now();
  // Un Enter en un menú produce un parpadeo corto de salida: eso no es una
  // tarea terminada. Solo avisamos si el agente estuvo trabajando de verdad.
  const done = !busy && session.lastOutputAt - session.busySince > 4000;
  sendToMain('agent.activity', { sessionId: key, busy, done });
}
setInterval(() => {
  const now = Date.now();
  for (const [key, session] of ptySessions) {
    if (session.busy && now - session.lastOutputAt > AGENT_IDLE_MS && now - session.busySince > 3000) {
      setSessionBusy(key, session, false);
    }
  }
}, 1000).unref?.();

ipcMain.on('start-agent', (event, { agentCommand, args, cwd, sessionId, restart, connectionId }) => {
  const key = sessionId || `${agentCommand}:${cwd || ''}`;
  const existing = ptySessions.get(key);
  // Nunca reiniciar en silencio un agente que está trabajando.
  if (existing && restart && existing.busy && restart !== 'force') restart = false;
  if (existing && !restart) {
    activePtySessionId = key;
    ptyProcess = existing.process;
    sendToMain('terminal.activated', { sessionId: key, snapshot: existing.buffer, agentState: existing.agentState, ready: existing.ready });
    return;
  }
  if (existing) { try { existing.process.kill(); } catch {} ptySessions.delete(key); }

  const targetCwd = cwd && fs.existsSync(cwd) ? cwd : HOME_DIR;

  const processInstance = pty.spawn(shell, shellArgs, {
    name: 'xterm-256color',
    cols: 80,
    rows: 30,
    cwd: targetCwd,
    env: process.env
  });

  const session = {
    process: processInstance, buffer: '', ready: false,
    agentState: agentCommand === 'bash' ? 'terminal' : 'launching',
    markerToken: crypto.randomBytes(8).toString('hex'), markerTail: '',
    isAgent: agentCommand !== 'bash', busy: false, busySince: 0, lastOutputAt: 0
  };
  const sendAgentStatus = () => sendToMain('agent.status', {
    sessionId: key, state: session.agentState, ready: session.ready
  });
  if (agentCommand !== 'bash') {
    session.launchTimeout = setTimeout(() => {
      if (ptySessions.get(key) !== session || session.agentState !== 'launching') return;
      session.agentState = 'stopped';
      sendAgentStatus();
    }, 15000);
  }
  ptySessions.set(key, session);
  activePtySessionId = key;
  ptyProcess = processInstance;
  sendToMain('terminal.activated', { sessionId: key, snapshot: '', agentState: session.agentState, ready: false });
  const notifyReady = delay => setTimeout(() => {
    if (ptySessions.get(key)?.process !== processInstance) return;
    session.ready = true;
    sendToMain('terminal.ready', { sessionId: key });
  }, delay);

  processInstance.onData((data) => {
    const statusEvents = [];
    if (agentCommand !== 'bash') {
      const markers = consumeAgentMarkers(session.markerTail, data, session.markerToken);
      session.markerTail = markers.tail;
      for (const state of markers.states) {
        clearTimeout(session.launchTimeout);
        session.agentState = state;
        session.ready = false;
        clearTimeout(session.agentReadyTimer);
        statusEvents.push({ sessionId: key, state, ready: false });
        if (state === 'running') {
          session.agentReadyTimer = setTimeout(() => {
            if (ptySessions.get(key) !== session || session.agentState !== 'running') return;
            session.ready = true;
            sendToMain('terminal.ready', { sessionId: key });
            sendAgentStatus();
          }, 2500);
        }
      }
    }
    session.lastOutputAt = Date.now();
    session.buffer = (session.buffer + data).slice(-500000);
    try {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
        mainWindow.webContents.send('terminal.incData', { sessionId: key, data });
      }
    } catch (e) {
      // Ignore
    }
    for (const status of statusEvents) sendToMain('agent.status', status);
  });

  processInstance.onExit(({ exitCode, signal }) => {
    clearTimeout(session.launchTimeout);
    clearTimeout(session.agentReadyTimer);
    session.agentState = 'stopped';
    session.ready = false;
    if (session.busy) setSessionBusy(key, session, false);
    const isCurrentInstance = ptySessions.get(key)?.process === processInstance;
    if (isCurrentInstance) ptySessions.delete(key);
    if (isCurrentInstance && activePtySessionId === key) {
      ptyProcess = null;
      activePtySessionId = null;
    }
    if (!isCurrentInstance) return;
    sendAgentStatus();
    try {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
        mainWindow.webContents.send('terminal.exit', { sessionId: key, exitCode, signal });
      }
    } catch (e) {
      // Ignore
    }
  });

  // Start the actual agent by sending the command to the shell.
  // La conexión viaja con la sesión: así un agente local y otro por ssh
  // pueden convivir aunque se cambie la conexión activa después.
  const connection = connectionId === undefined ? getActiveConnection() : (connectionId ? remoteConnection(connectionId) : null);
  if (!connection) {
    if (IS_WIN) {
      const warnNotAdmin = !IS_WIN_ELEVATED && !WIN_ELEVATION.skipped
        ? '\r\n\x1b[33m⚠ Nexo no se inició como Administrador. Reinicia Nexo y acepta el aviso de permisos (UAC) para elevar la consola local.\x1b[0m\r\n'
        : '';
      if (warnNotAdmin) {
        session.buffer = (session.buffer + warnNotAdmin).slice(-500000);
        sendToMain('terminal.incData', { sessionId: key, data: warnNotAdmin });
      }
      if (agentCommand === 'bash') {
        notifyReady(900);
        return;
      }
      const command = buildWindowsAgentCommand(agentCommand, args, null, session.markerToken);
      setTimeout(() => {
        if (ptySessions.get(key)?.process !== processInstance) return;
        processInstance.write(`${command}\r`);
      }, 450);
      return;
    }
    const command = agentCommand === 'bash'
      ? `${agentCommand}${args?.length ? ` ${args.join(' ')}` : ''}`
      : buildAgentCommand(agentCommand, args, null, session.markerToken);
    processInstance.write(`${command}\r`);
    if (agentCommand === 'bash') notifyReady(2500);
    return;
  }

  processInstance.write(`${connection.raw} -t\r`);
  if (agentCommand === 'bash') {
    if (cwd) setTimeout(() => processInstance.write(`cd ${shellQuote(cwd)}\r`), 1800);
    notifyReady(2000);
  } else {
    setTimeout(() => {
      if (ptySessions.get(key)?.process !== processInstance) return;
      processInstance.write(`${remoteAgentCommand(agentCommand, args, cwd, session.markerToken)}\r`);
    }, 2500);
  }
});

ipcMain.handle('chat:send', (_event, { sessionId, message }) => {
  const session = ptySessions.get(sessionId);
  if (!session || session.agentState === 'stopped') return { ok: false, reason: 'El agente terminó. Reinícialo para continuar la conversación.' };
  if (session.agentState !== 'running' || !session.ready) return { ok: false, reason: 'El agente todavía está iniciando. Espera un momento.' };
  const text = String(message || '').trim();
  if (!text || text.length > 100000) return { ok: false, reason: 'El mensaje está vacío o es demasiado largo.' };
  session.process.write(`\x1b[200~${text}\x1b[201~\r`);
  setSessionBusy(sessionId, session, true);
  return { ok: true };
});

const chatRuns = new Map();

function sendChatEvent(runId, event) {
  sendToMain('chat.event', { runId, ...event });
}

function stopChatRun(run) {
  if (!run || run.finished) return;
  run.cancelled = true;
  killProcessTree(run.child?.pid);
  if (!IS_WIN) {
    setTimeout(() => { try { process.kill(-run.child.pid, 'SIGKILL'); } catch {} }, 4000);
  }
}

ipcMain.handle('chat:run', (_event, payload = {}) => {
  const { runId, agentId, prompt, conversationId, model, cwd, connectionId, title, readOnly, guest } = payload;
  const text = String(prompt || '').trim();
  if (!runId || chatRuns.has(runId)) return { accepted: false, reason: 'Ejecución duplicada.' };
  if (!text || Buffer.byteLength(text) > 100000) return { accepted: false, reason: 'El mensaje está vacío o es demasiado largo.' };
  const spec = chatCommand(agentId, { prompt: text, conversationId, model, readOnly: Boolean(readOnly) });
  if (!spec) return { accepted: false, reason: 'Este agente no tiene modo chat.' };

  const connection = connectionId ? remoteConnection(connectionId) : null;
  if (connectionId && !connection) return { accepted: false, reason: 'La conexión remota ya no existe.' };

  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  let child;
  try {
    if (connection) {
      const invocation = [spec.command, ...spec.args].map(shellQuote).join(' ');
      const remoteCommand = `${cwd ? `cd ${shellQuote(cwd)} || exit 72; ` : ''}${invocation}`;
      child = spawnLocal('ssh', [
        '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', ...sshArgsFromRaw(connection.raw),
        'bash', '-lic', shellQuote(remoteCommand)
      ], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: !IS_WIN });
    } else {
      child = spawnLocal(spec.command, spec.args, {
        cwd: cwd && fs.existsSync(cwd) ? cwd : HOME_DIR,
        env, stdio: ['ignore', 'pipe', 'pipe'], detached: !IS_WIN
      });
    }
  } catch (error) {
    return { accepted: false, reason: error.message };
  }

  const run = { child, finished: false, cancelled: false, stderr: '' };
  chatRuns.set(runId, run);
  // El agente invitado al cowork no crea una conversación propia en el historial de Nexo
  const record = id => !guest && recordChatConversation({
    agentId, id, connectionId: connectionId || null, cwd: cwd || null,
    title: String(title || text).replace(/\s+/g, ' ').trim().slice(0, 120), date: new Date().toISOString()
  });
  const parser = createChatParser(agentId, event => {
    if (event.type === 'session') { run.sessionId = event.id; record(event.id); }
    if (event.type === 'done') {
      if (run.finished) return;
      run.finished = true;
      if (run.sessionId) record(run.sessionId);
    }
    sendChatEvent(runId, event);
  });

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => parser.write(chunk));
  child.stderr.on('data', chunk => { run.stderr = (run.stderr + chunk).slice(-6000); });

  const finish = (code, errorMessage) => {
    parser.flush();
    chatRuns.delete(runId);
    if (run.finished) return;
    run.finished = true;
    if (run.cancelled) {
      sendChatEvent(runId, { type: 'done', ok: false, cancelled: true, error: 'Detuviste la respuesta.' });
      return;
    }
    const detail = errorMessage || parser.lastError || run.stderr.trim().split('\n').slice(-6).join('\n');
    sendChatEvent(runId, {
      type: 'done', ok: false,
      error: code === 127 || /ENOENT/.test(detail)
        ? `No se encontró el comando "${spec.command}". Verifica que esté instalado.`
        : detail || `El agente terminó sin responder (código ${code}).`
    });
  };
  child.on('error', error => finish(-1, error.message));
  child.on('close', code => finish(code));
  return { accepted: true };
});

ipcMain.on('chat:cancel', (_event, runId) => stopChatRun(chatRuns.get(runId)));

ipcMain.on('terminal.keystroke', (event, payload) => {
  const key = typeof payload === 'string' ? activePtySessionId : payload?.sessionId || activePtySessionId;
  const input = typeof payload === 'string' ? payload : payload?.key;
  const session = ptySessions.get(key);
  if (session && input != null) {
    session.process.write(input);
    if (session.isAgent && session.agentState === 'running' && /\r/.test(input)) setSessionBusy(key, session, true);
  }
});

ipcMain.handle('agents:activity', () => [...ptySessions]
  .filter(([, session]) => session.busy)
  .map(([sessionId]) => sessionId));

ipcMain.on('stop-idle-terminals', (_event, keep = []) => {
  for (const [key, session] of ptySessions) {
    if (session.busy || keep.includes(key)) continue;
    ptySessions.delete(key);
    if (activePtySessionId === key) { activePtySessionId = null; ptyProcess = null; }
    try { session.process.kill(); } catch {}
  }
});

ipcMain.on('stop-terminal', () => {
  for (const session of ptySessions.values()) { try { session.process.kill(); } catch {} }
  ptySessions.clear();
  ptyProcess = null;
  activePtySessionId = null;
});

ipcMain.on('stop-terminal-session', (_event, key) => {
  const session = ptySessions.get(key);
  if (!session) return;
  ptySessions.delete(key);
  if (activePtySessionId === key) {
    activePtySessionId = null;
    ptyProcess = null;
  }
  try { session.process.kill(); } catch {}
});

// Foto ligera del proyecto (fecha y tamaño) para saber qué archivos cambió un agente
const SNAPSHOT_SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', 'target', 'venv', '.venv', '__pycache__', 'coverage', '.cache', '.pytest_cache']);
ipcMain.handle('cowork:snapshot', async (_event, { cwd, connectionId } = {}) => {
  if (connectionId || !cwd || path.resolve(cwd) === path.resolve(HOME_DIR)) return null;
  const files = {}; let total = 0;
  const walk = async dir => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (total > 20000) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!SNAPSHOT_SKIP.has(entry.name)) await walk(full).catch(() => {}); continue; }
      if (!entry.isFile()) continue;
      total += 1;
      try { const stat = await fs.promises.stat(full); files[path.relative(cwd, full).replace(/\\/g, '/')] = `${stat.mtimeMs}:${stat.size}`; } catch {}
    }
  };
  try { await walk(cwd); } catch { return null; }
  return total > 20000 ? null : files;
});

function sendCoworkEvent(channel, payload) {
  sendToMain(channel, payload);
}

function coworkCommand(agentId, model, prompt) {
  const safeModel = /^[\w.+:() -]+$/.test(model || '') ? model : '';
  if (agentId === 'codex') {
    const args = ['exec', '--skip-git-repo-check', ...CODEX_READ_ONLY, '--color', 'never'];
    if (safeModel && safeModel !== 'default') args.push('--model', safeModel);
    args.push(prompt);
    return { command: 'codex', args };
  }
  if (agentId === 'antigravity') {
    const args = ['--mode', 'plan'];
    if (safeModel && safeModel !== 'default') args.push('--model', safeModel);
    args.push('--print', prompt);
    return { command: 'agy', args };
  }
  if (agentId === 'claude') {
    const args = ['--print', '--permission-mode', 'plan'];
    if (safeModel && safeModel !== 'default') args.push('--model', safeModel);
    args.push(prompt);
    return { command: 'claude', args };
  }
  return null;
}

ipcMain.handle('run-cowork-task', async (_event, payload) => {
  if (coworkProcess) return { accepted: false, reason: 'busy' };
  const { agentId, agentName, primaryName, model, task, cwd, connectionId } = payload || {};
  const mode = ['review', 'divide', 'delegate', 'parallel'].includes(payload?.mode) ? payload.mode : 'review';
  if (!task || typeof task !== 'string') return { accepted: false, reason: 'empty' };

  const collaborationPrompt = [
    `Eres ${agentName}, especialista invitado por ${primaryName} a un espacio cowork de Nexo.`,
    `Modo de colaboración: ${mode}.`,
    'Trabajas sobre el mismo proyecto en solo lectura para evitar conflictos con el agente principal.',
    'Cumple únicamente la subtarea asignada. No reimplementes el objetivo completo ni explores aspectos fuera de alcance.',
    'Inspecciona solo los archivos indispensables. No modifiques archivos.',
    'Entrega un resultado estructurado y accionable de máximo 450 palabras, citando rutas concretas cuando corresponda.',
    '',
    `Asignación: ${task}`
  ].join('\n');
  const spec = coworkCommand(agentId, model, collaborationPrompt);
  if (!spec) return { accepted: false, reason: 'unsupported' };

  sendCoworkEvent('cowork.status', { state: 'working', agentId });
  const connection = connectionId ? remoteConnection(connectionId) : null;
  if (connectionId && !connection) {
    sendCoworkEvent('cowork.result', { ok: false, agentId, message: 'La conexión remota ya no existe.' });
    return { accepted: false, reason: 'connection' };
  }

  const finish = (child, error, stdout, stderr) => {
    if (coworkProcess !== child) return;
    coworkProcess = null;
    const output = String(stdout || '').trim();
    if (error) {
      sendCoworkEvent('cowork.result', {
        ok: false,
        agentId,
        message: String(stderr || error.message).trim().slice(-2000)
      });
      return;
    }
    sendCoworkEvent('cowork.result', { ok: true, agentId, message: output.slice(-6000) });
  };

  let child;
  const options = {
    cwd: !connection && cwd && fs.existsSync(cwd) ? cwd : HOME_DIR,
    env: process.env,
    timeout: 10 * 60 * 1000,
    maxBuffer: 2 * 1024 * 1024
  };
  if (connection) {
    const invocation = [spec.command, ...spec.args].map(shellQuote).join(' ');
    const remoteCommand = `${cwd ? `cd ${shellQuote(cwd)} || exit 72; ` : ''}${invocation}`;
    child = execFileLocal('ssh', [
      '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', ...sshArgsFromRaw(connection.raw),
      'bash', '-lic', shellQuote(remoteCommand)
    ], options, (error, stdout, stderr) => finish(child, error, stdout, stderr));
  } else {
    child = execFileLocal(spec.command, spec.args, options, (error, stdout, stderr) => finish(child, error, stdout, stderr));
  }
  child.stdin?.end();
  coworkProcess = child;
  return { accepted: true };
});

ipcMain.on('cancel-cowork-task', () => {
  if (coworkProcess) {
    killProcessTree(coworkProcess.pid);
    coworkProcess = null;
  }
  sendCoworkEvent('cowork.status', { state: 'idle' });
});

const LSP_COMMANDS = {
  // TypeScript 7 (nativo) ya no incluye tsserver; trae su propio LSP en `tsc --lsp`.
  typescript: { command: 'typescript-language-server', args: ['--stdio'], local: path.join(__dirname, 'node_modules', '.bin', 'tsc'), localArgs: ['--lsp', '--stdio'] },
  json: { command: 'vscode-json-language-server', args: ['--stdio'], local: path.join(__dirname, 'node_modules', '.bin', 'vscode-json-language-server') },
  python: { command: 'pylsp', args: [], local: path.join(__dirname, '.venv-lsp', IS_WIN ? 'Scripts' : 'bin', IS_WIN ? 'pylsp.exe' : 'pylsp') },
  ruff: { command: 'ruff', args: ['server'], local: path.join(__dirname, '.venv-lsp', IS_WIN ? 'Scripts' : 'bin', IS_WIN ? 'ruff.exe' : 'ruff') }
};

function attachLspParser(child, key) {
  let buffer = Buffer.alloc(0);
  child.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) break;
      const header = buffer.slice(0, headerEnd).toString('ascii');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) { buffer = buffer.slice(headerEnd + 4); continue; }
      const length = Number(match[1]);
      if (buffer.length < headerEnd + 4 + length) break;
      const message = buffer.slice(headerEnd + 4, headerEnd + 4 + length).toString('utf8');
      buffer = buffer.slice(headerEnd + 4 + length);
      // El cliente del editor no implementa el registro dinámico; aceptarlo
      // aquí evita que servidores como `tsc --lsp` registren errores.
      if (/"method"\s*:\s*"client\/(?:un)?registerCapability"/.test(message)) {
        try {
          const request = JSON.parse(message);
          if (request.id !== undefined) {
            const reply = JSON.stringify({ jsonrpc: '2.0', id: request.id, result: null });
            child.stdin.write(`Content-Length: ${Buffer.byteLength(reply)}\r\n\r\n${reply}`);
            continue;
          }
        } catch {}
      }
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('lsp:message', { key, message });
    }
  });
}

ipcMain.handle('lsp:start', async (_event, { server, rootPath, connectionId }) => {
  const spec = LSP_COMMANDS[server];
  if (!spec || !rootPath) return { error: 'Servidor de lenguaje no compatible.' };
  const key = `${connectionId || 'local'}::${rootPath}::${server}`;
  if (lspProcesses.has(key)) return { ok: true, key };
  try {
    let child;
    if (!connectionId) {
      const localBin = fs.existsSync(spec.local) || (IS_WIN && fs.existsSync(spec.local + '.cmd')) ? spec.local : spec.command;
      child = spawnLocal(localBin, spec.localArgs || spec.args, { cwd: rootPath, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    } else {
      const connection = remoteConnection(connectionId);
      if (!connection) return { error: 'Esa conexión ya no existe.' };
      try { await execRemote(connection, `command -v ${shellQuote(spec.command)}`, { timeout: 8000 }); }
      catch { return { error: `${spec.command} no está instalado en el servidor remoto.` }; }
      const remoteCommand = `cd ${shellQuote(rootPath)} && exec ${spec.command} ${spec.args.map(shellQuote).join(' ')}`;
      child = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', ...sshArgsFromRaw(connection.raw), 'bash', '-lic', shellQuote(remoteCommand)], { stdio: ['pipe', 'pipe', 'pipe'] });
    }
    attachLspParser(child, key);
    let startupError = '';
    child.stderr.on('data', chunk => { startupError = (startupError + chunk).slice(-2000); });
    child.on('error', error => {
      startupError = error.message;
      lspProcesses.delete(key);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('lsp:exit', { key, error: startupError });
    });
    child.on('close', () => {
      lspProcesses.delete(key);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('lsp:exit', { key, error: startupError.trim() });
    });
    lspProcesses.set(key, child);
    return { ok: true, key };
  } catch (error) { return { error: error.message }; }
});

ipcMain.handle('lsp:stop-all', () => {
  for (const child of lspProcesses.values()) { try { child.kill(); } catch {} }
  lspProcesses.clear();
  return { ok: true };
});

ipcMain.on('lsp:send', (_event, { key, message }) => {
  const child = lspProcesses.get(key);
  if (!child || !child.stdin.writable) return;
  const body = Buffer.from(String(message), 'utf8');
  child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
  child.stdin.write(body);
});

ipcMain.on('resize-terminal', (event, { cols, rows, sessionId }) => {
  const session = ptySessions.get(sessionId || activePtySessionId);
  if (session) session.process.resize(cols, rows);
});

ipcMain.handle('select-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections']
  });
  return result.filePaths;
});

ipcMain.handle('upload-files-to-connection', async (_event, { filePaths, connectionId } = {}) => {
  let batchDir = null;
  try {
    const state = loadConnectionsState();
    const connection = state.connections.find(item => item.id === connectionId && item.id === state.activeId);
    if (!connection) return { paths: [], error: 'No hay ninguna conexión SSH activa.' };

    const files = Array.isArray(filePaths)
      ? filePaths.filter(filePath => typeof filePath === 'string' && fs.existsSync(filePath) && fs.statSync(filePath).isFile())
      : [];
    if (!files.length) return { paths: [], error: 'No se encontraron archivos válidos' };

    const sshArgs = sshArgsFromRaw(connection.raw);
    const host = sshArgs[sshArgs.length - 1];
    if (!host || host.startsWith('-')) return { paths: [], error: 'La conexión SSH no tiene un servidor válido.' };

    const uploadId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const remoteHome = (await execRemote(connection, 'printf %s "$HOME"')).trim();
    if (!remoteHome.startsWith('/')) throw new Error('No se pudo determinar la carpeta personal del servidor.');
    const remoteDir = `${remoteHome.replace(/\/$/, '')}/nexo-uploads/${uploadId}`;
    await execRemote(connection, `mkdir -p -- ${shellQuote(remoteDir)}`);
    const names = uniqueRemoteNames(files, path.basename);
    batchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-sftp-'));
    const batchFile = path.join(batchDir, 'upload.batch');
    fs.writeFileSync(batchFile, files.map((file, index) =>
      `put ${sftpQuote(file)} ${sftpQuote(`${remoteDir}/${names[index]}`)}`
    ).join('\n') + '\n', { mode: 0o600 });
    await execFileAsync('sftp', [
      '-b', batchFile, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
      ...sftpOptionsFromSshArgs(sshArgs.slice(0, -1)), host
    ], { timeout: 5 * 60 * 1000, maxBuffer: 2 * 1024 * 1024 });

    return {
      paths: names.map(name => `${remoteDir}/${name}`)
    };
  } catch (error) {
    return { paths: [], error: error.stderr?.trim() || error.message };
  } finally {
    if (batchDir) fs.rmSync(batchDir, { recursive: true, force: true });
  }
});

// ---------- Descargas SFTP (servidor → esta PC) ----------
// Cada conexión recuerda su carpeta local de descargas (connection.downloadDir).
const downloadedLocalPaths = new Set();

async function pickDownloadDir(connection) {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: `Carpeta de descargas · ${connection.name}`,
    defaultPath: connection.downloadDir || app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const state = loadConnectionsState();
  const stored = state.connections.find(item => item.id === connection.id);
  if (stored) { stored.downloadDir = result.filePaths[0]; saveConnectionsState(state); }
  return result.filePaths[0];
}

// Resuelve rutas (absolutas, relativas al proyecto o con ~) en el servidor y
// devuelve solo las que existen como archivo regular.
async function resolveRemoteFiles(connection, remotePaths, cwd) {
  const paths = (Array.isArray(remotePaths) ? remotePaths : [])
    .filter(item => typeof item === 'string' && item.trim() && !/[\r\n]/.test(item)).slice(0, 20);
  if (!paths.length) return [];
  const checks = paths.map(item => {
    const target = item.startsWith('~/') ? `"$HOME"/${shellQuote(item.slice(2))}` : shellQuote(item);
    return `if [ -f ${target} ]; then printf 'NEXO-DL:%s\\n' "$(readlink -f -- ${target})"; else echo NEXO-DL:; fi`;
  }).join('; ');
  const cd = cwd ? `cd ${shellQuote(cwd)} 2>/dev/null || cd; ` : '';
  const stdout = await execRemote(connection, cd + checks, { timeout: 12000 });
  // El prefijo evita que lo que imprima el .bashrc del servidor desalinee las líneas.
  const lines = stdout.split('\n').filter(line => line.startsWith('NEXO-DL:')).map(line => line.slice(8));
  return paths.map((original, index) => ({ original, path: (lines[index] || '').trim() }))
    .filter(item => item.path.startsWith('/'));
}

ipcMain.handle('downloads:check', async (_event, { connectionId, remotePaths, cwd } = {}) => {
  const connection = remoteConnection(connectionId);
  if (!connection) return { files: [] };
  try {
    return { files: await resolveRemoteFiles(connection, remotePaths, cwd) };
  } catch (error) {
    return { files: [], error: error.stderr?.trim() || error.message };
  }
});

ipcMain.handle('downloads:get-dir', (_event, connectionId) => ({ dir: remoteConnection(connectionId)?.downloadDir || null }));

ipcMain.handle('downloads:pick-dir', async (_event, connectionId) => {
  const connection = remoteConnection(connectionId);
  if (!connection) return { dir: null, error: 'Esa conexión ya no existe.' };
  return { dir: await pickDownloadDir(connection) };
});

ipcMain.handle('download-from-connection', async (_event, { connectionId, remotePaths, cwd, chooseDir } = {}) => {
  let batchDir = null;
  try {
    const connection = remoteConnection(connectionId);
    if (!connection) return { files: [], error: 'Esa conexión ya no existe.' };
    let localDir = !chooseDir && connection.downloadDir && fs.existsSync(connection.downloadDir) ? connection.downloadDir : null;
    if (!localDir) localDir = await pickDownloadDir(connection);
    if (!localDir) return { files: [], cancelled: true };

    const remoteFiles = await resolveRemoteFiles(connection, remotePaths, cwd);
    if (!remoteFiles.length) return { files: [], error: 'El archivo ya no existe en el servidor.' };

    const sshArgs = sshArgsFromRaw(connection.raw);
    const host = sshArgs[sshArgs.length - 1];
    if (!host || host.startsWith('-')) return { files: [], error: 'La conexión SSH no tiene un servidor válido.' };

    const reserved = new Set();
    const localFiles = remoteFiles.map(file => {
      const name = uniqueLocalName(path.posix.basename(file.path),
        candidate => reserved.has(candidate) || fs.existsSync(path.join(localDir, candidate)));
      reserved.add(name);
      return path.join(localDir, name);
    });
    batchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-sftp-'));
    const batchFile = path.join(batchDir, 'download.batch');
    fs.writeFileSync(batchFile, remoteFiles.map((file, index) =>
      `get ${sftpQuote(file.path)} ${sftpQuote(localFiles[index])}`
    ).join('\n') + '\n', { mode: 0o600 });
    await execFileAsync('sftp', [
      '-b', batchFile, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
      ...sftpOptionsFromSshArgs(sshArgs.slice(0, -1)), host
    ], { timeout: 10 * 60 * 1000, maxBuffer: 2 * 1024 * 1024 });

    localFiles.forEach(file => downloadedLocalPaths.add(file));
    return { files: localFiles, dir: localDir };
  } catch (error) {
    return { files: [], error: error.stderr?.trim() || error.message };
  } finally {
    if (batchDir) fs.rmSync(batchDir, { recursive: true, force: true });
  }
});

// ---------- Vista previa de archivos del servidor ----------
// Se bajan a una caché temporal (por ruta + tamaño + fecha) y se devuelven ya
// listos para pintar: URL file:// para imagen/PDF/audio/vídeo/HTML, texto para
// CSV/Markdown/texto, lista de contenido para .zip/.tar.gz. Office se convierte
// con LibreOffice (hojas → HTML, documentos y presentaciones → PDF).
const PREVIEW_MAX_BYTES = 40 * 1024 * 1024;
const PREVIEW_TEXT_BYTES = 512 * 1024;
const previewCacheDir = path.join(os.tmpdir(), 'nexo-preview');

async function sftpGet(connection, pairs) {
  const sshArgs = sshArgsFromRaw(connection.raw);
  const host = sshArgs[sshArgs.length - 1];
  if (!host || host.startsWith('-')) throw new Error('La conexión SSH no tiene un servidor válido.');
  const batchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-sftp-'));
  try {
    const batchFile = path.join(batchDir, 'download.batch');
    fs.writeFileSync(batchFile, pairs.map(([remote, local]) => `get ${sftpQuote(remote)} ${sftpQuote(local)}`).join('\n') + '\n', { mode: 0o600 });
    await execFileAsync('sftp', [
      '-b', batchFile, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
      ...sftpOptionsFromSshArgs(sshArgs.slice(0, -1)), host
    ], { timeout: 10 * 60 * 1000, maxBuffer: 2 * 1024 * 1024 });
  } finally {
    fs.rmSync(batchDir, { recursive: true, force: true });
  }
}

async function convertWithLibreOffice(localFile, format) {
  const outDir = path.dirname(localFile);
  const output = path.join(outDir, `${path.parse(localFile).name}.${format}`);
  if (fs.existsSync(output)) return output;
  // Perfil propio: si el usuario tiene LibreOffice abierto, el suyo está bloqueado.
  const profile = pathToFileURL(path.join(app.getPath('userData'), 'lo-profile')).href;
  await execFileAsync('soffice', [`-env:UserInstallation=${profile}`, '--headless', '--convert-to', format, '--outdir', outDir, localFile],
    { timeout: 120000, maxBuffer: 2 * 1024 * 1024 });
  if (!fs.existsSync(output)) throw new Error('LibreOffice no pudo convertir el archivo.');
  return output;
}

async function listArchive(localFile) {
  const { stdout } = IS_WIN
    ? await execFileLocalAsync('tar', ['-tf', localFile], { timeout: 20000, maxBuffer: 8 * 1024 * 1024 })
    : /\.zip$/i.test(localFile)
      ? await execFileAsync('unzip', ['-Z1', localFile], { timeout: 20000, maxBuffer: 8 * 1024 * 1024 })
      : await execFileAsync('tar', ['-tzf', localFile], { timeout: 20000, maxBuffer: 8 * 1024 * 1024 });
  const entries = stdout.split(/\r?\n/).filter(Boolean);
  return { entries: entries.slice(0, 500), total: entries.length };
}

ipcMain.handle('downloads:preview', async (_event, { connectionId, remotePath } = {}) => {
  try {
    const connection = remoteConnection(connectionId);
    if (!connection) return { error: 'Esa conexión ya no existe.' };
    if (typeof remotePath !== 'string' || !remotePath.startsWith('/') || /[\r\n]/.test(remotePath)) return { error: 'Ruta no válida.' };
    const kind = previewKind(remotePath);
    if (!kind) return { error: 'Este tipo de archivo no tiene vista previa. Descárgalo para abrirlo.' };

    const quoted = shellQuote(remotePath);
    const stat = await execRemote(connection, `[ -f ${quoted} ] && printf 'NEXO-ST:%s\\n' "$(stat -c '%s %Y' -- ${quoted})"`, { timeout: 12000 }).catch(() => '');
    const line = stat.split('\n').find(item => item.startsWith('NEXO-ST:'));
    if (!line) return { error: 'El archivo ya no existe en el servidor.' };
    const [size, mtime] = line.slice(8).trim().split(' ').map(Number);
    const name = path.posix.basename(remotePath);
    const info = { kind, name, path: remotePath, size, mtime };
    if (size > PREVIEW_MAX_BYTES) return { ...info, error: `Pesa ${(size / 1048576).toFixed(1)} MB; es demasiado grande para la vista previa. Descárgalo para abrirlo.` };

    const key = crypto.createHash('sha1').update(`${connectionId}\0${remotePath}\0${size}\0${mtime}`).digest('hex').slice(0, 16);
    const dir = path.join(previewCacheDir, key);
    const localFile = path.join(dir, name);
    if (!fs.existsSync(localFile)) {
      fs.mkdirSync(dir, { recursive: true });
      await sftpGet(connection, [[remotePath, `${localFile}.part`]]);
      fs.renameSync(`${localFile}.part`, localFile);
    }

    if (['image', 'pdf', 'audio', 'video', 'html'].includes(kind)) return { ...info, url: pathToFileURL(localFile).href };
    if (kind === 'sheet') return { ...info, kind: 'html', converted: true, url: pathToFileURL(await convertWithLibreOffice(localFile, 'html')).href };
    if (kind === 'document') return { ...info, kind: 'pdf', converted: true, url: pathToFileURL(await convertWithLibreOffice(localFile, 'pdf')).href };
    if (kind === 'archive') return { ...info, ...(await listArchive(localFile)) };

    const handle = fs.openSync(localFile, 'r');
    const buffer = Buffer.alloc(Math.min(size, PREVIEW_TEXT_BYTES));
    fs.readSync(handle, buffer, 0, buffer.length, 0);
    fs.closeSync(handle);
    if (buffer.includes(0)) return { ...info, error: 'El archivo parece binario; descárgalo para abrirlo.' };
    return { ...info, text: buffer.toString('utf8').replace(/^\uFEFF/, ''), truncated: size > PREVIEW_TEXT_BYTES };
  } catch (error) {
    return { error: error.code === 'ENOENT' && error.path === 'soffice'
      ? 'Para ver archivos de Office hace falta LibreOffice instalado.'
      : (error.stderr?.trim() || error.message) };
  }
});

app.on('will-quit', () => fs.rmSync(previewCacheDir, { recursive: true, force: true }));

// Solo se abren archivos que la propia app descargó.
ipcMain.handle('downloads:open', async (_event, { localPath, reveal } = {}) => {
  if (!downloadedLocalPaths.has(localPath) || !fs.existsSync(localPath)) return false;
  if (reveal) { electronShell.showItemInFolder(localPath); return true; }
  return !(await electronShell.openPath(localPath));
});

function readJsonLines(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => {
        try { return JSON.parse(line); } catch { return null; }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

// Consulta SQLite remota en JSON: usa sqlite3 si está instalado y, si no,
// el módulo sqlite3 de python3 (servidores sin el binario de sqlite).
const REMOTE_SQLITE_PY = "import sqlite3,json,sys,os\ncon=sqlite3.connect('file:'+os.path.expanduser(sys.argv[1])+'?mode=ro',uri=True)\ncon.row_factory=sqlite3.Row\nprint(json.dumps([dict(r) for r in con.execute(sys.argv[2])]))";
async function remoteSqliteJson(connection, dbPath, query, options = {}) {
  const command = `if command -v sqlite3 >/dev/null 2>&1; then sqlite3 -readonly -json ${dbPath} ${shellQuote(query)}; else python3 -c ${shellQuote(REMOTE_SQLITE_PY)} ${dbPath} ${shellQuote(query)}; fi`;
  return JSON.parse((await execRemote(connection, command, options)).trim() || '[]');
}

const LOCAL_SQLITE_PY = "import sqlite3,json,sys,pathlib\np=pathlib.Path(sys.argv[1]).expanduser().resolve()\ncon=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)\ncon.row_factory=sqlite3.Row\nprint(json.dumps([dict(r) for r in con.execute(sys.argv[2])]))";
async function localSqliteJson(dbPath, query, options = {}) {
  if (!fs.existsSync(dbPath)) return [];
  if (!IS_WIN || findOnWindowsPath('sqlite3')) {
    try {
      const { stdout } = await execFileLocalAsync('sqlite3', ['-readonly', '-json', dbPath, query], options);
      return JSON.parse(stdout.trim() || '[]');
    } catch {}
  }
  const pyCmd = IS_WIN ? 'python' : 'python3';
  const { stdout } = await execFileLocalAsync(pyCmd, ['-c', LOCAL_SQLITE_PY, dbPath, query], options);
  return JSON.parse(stdout.trim() || '[]');
}

async function getAntigravityHistory(connection) {
  const query = `SELECT conversation_id AS id, title,
    strftime('%Y-%m-%dT%H:%M:%SZ', last_user_input_time) AS date
    FROM conversation_summaries
    WHERE title != ''
    ORDER BY last_user_input_time DESC LIMIT 40;`;
  if (!connection) {
    const dbPath = path.join(HOME_DIR, '.gemini', 'antigravity-cli', 'conversation_summaries.db');
    return localSqliteJson(dbPath, query);
  }
  return remoteSqliteJson(connection, '~/.gemini/antigravity-cli/conversation_summaries.db', query);
}

async function getCodexHistory(connection) {
  if (!connection) {
    const indexPath = `${os.homedir()}/.codex/session_index.jsonl`;
    const sessionsDir = `${os.homedir()}/.codex/sessions`;
    let content = '';
    try { content = fs.readFileSync(indexPath, 'utf8'); } catch {}
    return parseCodexIndex(content, sessionsDir);
  }
  const stdout = await execRemote(connection, 'cat ~/.codex/session_index.jsonl 2>/dev/null');
  return parseCodexIndex(stdout);
}

async function getClaudeHistory(connection) {
  const rows = connection
    ? (await execRemote(connection, 'cat ~/.claude/history.jsonl 2>/dev/null'))
        .split('\n').filter(Boolean)
        .map(line => { try { return JSON.parse(line); } catch { return null; } })
        .filter(Boolean)
    : readJsonLines(`${os.homedir()}/.claude/history.jsonl`);
  const sessions = new Map();

  for (const row of rows) {
    if (!row.sessionId || !row.display || row.type === 'slash_command') continue;
    const current = sessions.get(row.sessionId);
    if (!current) {
      sessions.set(row.sessionId, {
        id: row.sessionId,
        title: row.display.replace(/\s+/g, ' ').trim(),
        date: new Date(row.timestamp).toISOString()
      });
    } else if (row.timestamp > new Date(current.date).getTime()) {
      current.date = new Date(row.timestamp).toISOString();
    }
  }

  return [...sessions.values()]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 40);
}

function codexModels(cachePath = path.join(os.homedir(), '.codex', 'models_cache.json')) {
  try {
    const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    return cache.models
      .filter(model => model.visibility === 'list')
      .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))
      .map(model => ({ id: model.slug, name: model.display_name }));
  } catch {
    return [];
  }
}

ipcMain.handle('get-agent-capabilities', async (_event, agentId) => {
  try {
    if (agentId === 'codex') return { models: codexModels() };
    if (agentId === 'claude') return { models: [
        { id: 'default', name: 'Recomendado por Claude' },
        { id: 'sonnet', name: 'Claude Sonnet' },
        { id: 'opus', name: 'Claude Opus' },
        { id: 'fable', name: 'Claude Fable' }
      ] };
    if (agentId === 'antigravity') {
      let models = [];
      try {
        const { stdout } = await execFileLocalAsync('agy', ['models'], { timeout: 12000 });
        models = stdout.split('\n').map(line => line.trim()).filter(Boolean)
          .filter(line => /^[\w.:-]+(\t|$)/.test(line) && !/^(available|models?|fetching)\b/i.test(line))
          .map(line => {
            const [id, ...label] = line.replace(/^[-*]\s*/, '').split(/\t+/);
            return { id, name: label.join(' ').trim() || id };
          });
      } catch {}
      return { models };
    }
    return { models: [] };
  } catch (error) {
    return { models: [], error: error.message };
  }
});

function chatIndexPath() {
  return path.join(app.getPath('userData'), 'chat-conversations.json');
}

function loadChatIndex() {
  try {
    const data = JSON.parse(fs.readFileSync(chatIndexPath(), 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

// Los modos headless (claude -p, codex exec, agy -p) no siempre aparecen en el
// historial que cada CLI usa para su selector, así que Nexo registra aquí las
// conversaciones que crea desde el chat.
function recordChatConversation(entry) {
  const list = loadChatIndex();
  const existing = list.find(item => item.agentId === entry.agentId && item.id === entry.id);
  if (existing) existing.date = entry.date;
  else list.unshift(entry);
  try {
    fs.mkdirSync(path.dirname(chatIndexPath()), { recursive: true });
    fs.writeFileSync(chatIndexPath(), JSON.stringify(list.slice(0, 400)));
  } catch {}
}

function mergeChatIndex(agentId, connection, conversations) {
  const byId = new Map(conversations.map(item => [item.id, { ...item }]));
  for (const item of loadChatIndex()) {
    if (item.agentId !== agentId || (item.connectionId || null) !== (connection?.id || null)) continue;
    const found = byId.get(item.id);
    if (!found) byId.set(item.id, { id: item.id, title: item.title, date: item.date });
    else if (new Date(item.date) > new Date(found.date)) found.date = item.date;
  }
  return [...byId.values()].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 40);
}

ipcMain.handle('list-conversations', async (_event, agentId) => {
  try {
    const connection = getActiveConnection();
    let conversations = [];
    if (agentId === 'antigravity') conversations = await getAntigravityHistory(connection);
    if (agentId === 'codex') conversations = await getCodexHistory(connection);
    if (agentId === 'claude') conversations = await getClaudeHistory(connection);
    if (['antigravity', 'codex', 'claude'].includes(agentId)) conversations = mergeChatIndex(agentId, connection, conversations);
    return { conversations };
  } catch (error) {
    return { conversations: [], error: error.message };
  }
});

ipcMain.handle('conversation:messages', async (_event, { agentId, id }) => {
  if (!['codex', 'claude', 'antigravity'].includes(agentId) || !/^[\w-]{8,80}$/.test(String(id || ''))) return { messages: [] };
  try {
    const root = agentId === 'codex' ? '.codex/sessions' : '.claude/projects';
    const connection = getActiveConnection();
    let source = '';
    if (agentId === 'antigravity') {
      const query = 'select step_type as type, hex(step_payload) as hex from steps order by idx;';
      const dbFile = `.gemini/antigravity-cli/conversations/${id}.db`;
      try {
        const rows = connection
          ? await remoteSqliteJson(connection, `~/${dbFile}`, query, { maxBuffer: 50 * 1024 * 1024, timeout: 20000 })
          : await localSqliteJson(path.join(HOME_DIR, dbFile), query, { maxBuffer: 50 * 1024 * 1024 });
        const messages = parseAntigravitySteps(rows);
        if (messages.length) return { messages };
      } catch { /* conversación sin base de pasos: usar el historial de prompts */ }
      const filename = '.gemini/antigravity-cli/history.jsonl';
      source = connection
        ? await execRemote(connection, `cat ~/${filename} 2>/dev/null`)
        : fs.readFileSync(path.join(os.homedir(), filename), 'utf8');
    } else if (connection) {
      const command = `find ~/${root} -type f \\( -name ${shellQuote(`${id}.jsonl`)} -o -name ${shellQuote(`*-${id}.jsonl`)} \\) -print -quit`;
      const filename = (await execRemote(connection, command)).trim();
      if (filename) source = await execRemote(connection, `cat ${shellQuote(filename)}`, { maxBuffer: 20 * 1024 * 1024 });
    } else {
      const filename = findSessionFile(path.join(os.homedir(), root), id);
      if (filename) source = fs.readFileSync(filename, 'utf8');
    }
    return { messages: parseConversationMessages(agentId, source, id) };
  } catch (error) {
    return { messages: [], error: error.message };
  }
});

ipcMain.handle('chat:open-link', async (_event, value) => {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) return false;
    await electronShell.openExternal(url.toString());
    return true;
  } catch { return false; }
});
