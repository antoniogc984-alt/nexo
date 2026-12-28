const { execFileSync } = require('child_process');

const ELEVATE_ATTEMPTED_FLAG = '--nexo-elevate-attempted';
const NO_ELEVATE_FLAG = '--no-elevate';

function psSingleQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

// Comilla compatible con CommandLineToArgvW de Windows para Start-Process -ArgumentList
function quoteWinArg(value) {
  const str = String(value);
  if (str.length === 0) return '""';
  if (!/[\s"&|<>^()]/.test(str)) return str;
  const escaped = str.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1');
  return `"${escaped}"`;
}

function isWindowsElevated({ platform = process.platform, execSyncFn = execFileSync } = {}) {
  if (platform !== 'win32') return true;
  try {
    execSyncFn('fltmc', [], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      try {
        const out = execSyncFn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'
          ],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
        );
        return String(out || '').trim().toLowerCase() === 'true';
      } catch {
        return false;
      }
    }
    return false;
  }
}

function buildElevatePowerShellCommand(execPath, args = [], cwd = '') {
  const parts = [
    'Start-Process',
    '-FilePath', psSingleQuote(execPath)
  ];
  if (args.length) {
    const argString = args.map(quoteWinArg).join(' ');
    parts.push('-ArgumentList', psSingleQuote(argString));
  }
  if (cwd) {
    parts.push('-WorkingDirectory', psSingleQuote(cwd));
  }
  parts.push('-Verb', 'RunAs');
  return parts.join(' ');
}

function defaultSpawnElevate(execPath, args, cwd) {
  const command = buildElevatePowerShellCommand(execPath, args, cwd);
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', command],
    { stdio: 'ignore', windowsHide: true }
  );
  return true;
}

function ensureWindowsElevated({
  platform = process.platform,
  argv = process.argv,
  execPath = process.execPath,
  cwd = process.cwd(),
  env = process.env,
  isElevated = isWindowsElevated,
  spawnElevate = defaultSpawnElevate,
  exit = code => process.exit(code)
} = {}) {
  if (platform !== 'win32') {
    return { elevated: true, relaunched: false };
  }
  if (env.NEXO_NO_ELEVATE === '1' || argv.includes(NO_ELEVATE_FLAG)) {
    return { elevated: isElevated(), relaunched: false, skipped: true };
  }
  if (isElevated()) {
    return { elevated: true, relaunched: false };
  }
  if (argv.includes(ELEVATE_ATTEMPTED_FLAG)) {
    return { elevated: false, relaunched: false };
  }

  const forwardArgs = [...argv.slice(1), ELEVATE_ATTEMPTED_FLAG];
  try {
    spawnElevate(execPath, forwardArgs, cwd);
    exit(0);
    return { elevated: false, relaunched: true };
  } catch (error) {
    return { elevated: false, relaunched: false, error };
  }
}

module.exports = {
  ELEVATE_ATTEMPTED_FLAG,
  NO_ELEVATE_FLAG,
  psSingleQuote,
  quoteWinArg,
  isWindowsElevated,
  buildElevatePowerShellCommand,
  ensureWindowsElevated
};
