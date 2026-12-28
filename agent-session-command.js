const shellQuote = value => `'${String(value).replace(/'/g, `'\\''`)}'`;
const psQuote = value => `'${String(value).replace(/'/g, `''`)}'`;

function buildAgentCommand(agentCommand, args, cwd, token) {
  if (!/^[a-zA-Z][\w-]*$/.test(agentCommand) || !/^[a-f0-9]{16}$/.test(token)) {
    throw new Error('Comando de agente no válido.');
  }
  const start = `printf '\\033]777;nexo:${token}:running\\007'`;
  const stop = `printf '\\033]777;nexo:${token}:stopped\\007'`;
  const invocation = `${agentCommand}${args?.length ? ` ${args.join(' ')}` : ''}`;
  const run = `if command -v ${agentCommand} >/dev/null 2>&1; then ${start}; ${invocation}; ${stop}; else echo "⚠ Nexo: '${agentCommand}' no está instalado en este servidor."; ${stop}; fi`;
  return cwd
    ? `if cd ${shellQuote(cwd)}; then ${run}; else echo "⚠ Nexo: no se encontró la carpeta del proyecto en este servidor."; ${stop}; fi`
    : run;
}

function buildWindowsAgentCommand(agentCommand, args, cwd, token) {
  if (!/^[a-zA-Z][\w-]*$/.test(agentCommand) || !/^[a-f0-9]{16}$/.test(token)) {
    throw new Error('Comando de agente no válido.');
  }
  const start = `[Console]::Write("$([char]27)]777;nexo:${token}:running$([char]7)")`;
  const stop = `[Console]::Write("$([char]27)]777;nexo:${token}:stopped$([char]7)")`;
  const argPart = args?.length ? ` ${args.map(a => (/^[\w./:=+-]+$/.test(String(a)) ? a : psQuote(a))).join(' ')}` : '';
  const run = `if (Get-Command ${agentCommand} -ErrorAction SilentlyContinue) { ${start}; & ${agentCommand}${argPart}; ${stop} } else { Write-Host "⚠ Nexo: '${agentCommand}' no está instalado en este equipo."; ${stop} }`;
  return cwd
    ? `if (Test-Path -LiteralPath ${psQuote(cwd)}) { Set-Location -LiteralPath ${psQuote(cwd)}; ${run} } else { Write-Host "⚠ Nexo: no se encontró la carpeta del proyecto."; ${stop} }`
    : run;
}

function consumeAgentMarkers(tail, data, token) {
  const scanned = tail + data;
  const marker = new RegExp(`\\x1b\\]777;nexo:${token}:(running|stopped)\\x07`, 'g');
  const states = [];
  for (const match of scanned.matchAll(marker)) {
    if (match.index + match[0].length > tail.length) states.push(match[1]);
  }
  return { states, tail: scanned.slice(-100) };
}

module.exports = { buildAgentCommand, buildWindowsAgentCommand, consumeAgentMarkers };
