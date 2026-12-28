const SAFE_MODEL = /^[\w.+:() -]+$/;
const SAFE_ID = /^[\w.:-]+$/;

function cleanModel(model) {
  return model && model !== 'default' && SAFE_MODEL.test(model) ? model : '';
}

// A prompt that starts with "-" would be parsed as a CLI flag.
function positionalPrompt(prompt) {
  const text = String(prompt || '');
  return text.startsWith('-') ? ` ${text}` : text;
}

// En Windows, el aislamiento "elevated" de Codex usa otro usuario que no ve muchas
// carpetas ni el Node de cada usuario. "unelevated" también impide escribir y sí lee.
const CODEX_READ_ONLY = ['--sandbox', 'read-only', ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : [])];
const CLAUDE_READ_ONLY = [
  '--permission-mode', 'default',
  '--allowedTools', ['Read', 'Grep', 'Glob', ...['git status', 'git diff', 'git log', 'git show', 'npm test', 'npm run test', 'node --test', 'node --check', 'pytest', 'python -m pytest', 'cargo test', 'go test', 'ls'].flatMap(cmd => [`Bash(${cmd}:*)`, `PowerShell(${cmd}:*)`])].join(','),
  '--disallowedTools', 'Edit,Write,MultiEdit,NotebookEdit'
];

// readOnly: el agente lee y comprueba, pero no puede cambiar archivos (cowork)
function chatCommand(agentId, { prompt, conversationId, model, readOnly = false } = {}) {
  const text = positionalPrompt(prompt);
  const id = conversationId && SAFE_ID.test(conversationId) ? conversationId : '';
  const safeModel = cleanModel(model);

  if (agentId === 'claude') {
    const args = ['-p', text, '--output-format', 'stream-json', '--verbose', '--include-partial-messages', ...(readOnly ? CLAUDE_READ_ONLY : ['--dangerously-skip-permissions'])];
    if (safeModel) args.push('--model', safeModel);
    if (id) args.push('--resume', id);
    return { command: 'claude', args };
  }
  if (agentId === 'codex') {
    const flags = ['--json', '--skip-git-repo-check', ...(readOnly ? CODEX_READ_ONLY : ['--dangerously-bypass-approvals-and-sandbox'])];
    if (safeModel) flags.push('-m', safeModel);
    const args = id && !readOnly ? ['exec', 'resume', id, ...flags, text] : ['exec', ...flags, text];
    return { command: 'codex', args };
  }
  if (agentId === 'antigravity') {
    const args = ['-p', text, '--output-format', 'stream-json', ...(readOnly ? ['--mode', 'plan'] : ['--dangerously-skip-permissions'])];
    if (safeModel) args.push('--model', safeModel);
    if (id) args.push('--conversation', id);
    return { command: 'agy', args };
  }
  return null;
}

function firstString(value) {
  if (!value || typeof value !== 'object') return '';
  for (const entry of Object.values(value)) {
    if (typeof entry === 'string' && entry.trim()) return entry;
  }
  return '';
}

function oneLine(value, max = 160) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function toolKind(name) {
  const n = String(name || '').toLowerCase();
  if (/bash|shell|command|exec|terminal/.test(n)) return 'shell';
  if (/edit|write|patch|replace|file_change|create|notebook/.test(n)) return 'edit';
  if (/grep|glob|search_|find|list_dir|ls\b|codebase/.test(n)) return 'search';
  if (/read|view|open|cat\b/.test(n)) return 'read';
  if (/web|fetch|url|browser|http/.test(n)) return 'web';
  if (/todo|task|plan|agent/.test(n)) return 'plan';
  return 'other';
}

function claudeToolDetail(name, input = {}) {
  if (!input || typeof input !== 'object') return '';
  if (input.command) return input.command;
  if (input.file_path) return input.file_path;
  if (input.notebook_path) return input.notebook_path;
  if (input.pattern) return input.path ? `${input.pattern} · ${input.path}` : input.pattern;
  if (input.url) return input.url;
  if (input.query) return input.query;
  if (input.description) return input.description;
  if (Array.isArray(input.todos)) return `${input.todos.length} tareas`;
  return firstString(input);
}

function toolResultText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(part => (typeof part === 'string' ? part : part?.text || '')).filter(Boolean).join('\n');
  }
  return '';
}

function clip(text, max = 4000) {
  const value = String(text || '');
  return value.length > max ? `${value.slice(0, max)}\n…` : value;
}

function createClaudeParser(emit) {
  const blocks = new Map();
  let streamedText = false;
  let done = false;

  return {
    push(event) {
      if (event.type === 'system' && event.subtype === 'init' && event.session_id) {
        emit({ type: 'session', id: event.session_id });
        return;
      }
      if (event.type === 'stream_event') {
        const inner = event.event || {};
        if (inner.type === 'message_start') { streamedText = false; blocks.clear(); return; }
        if (inner.type === 'content_block_start') {
          const block = inner.content_block || {};
          blocks.set(inner.index, block);
          if (block.type === 'tool_use') {
            emit({ type: 'tool', id: block.id, name: block.name, kind: toolKind(block.name), detail: '', status: 'running' });
          } else if (block.type === 'thinking') {
            emit({ type: 'thinking' });
          } else if (block.type === 'text') {
            emit({ type: 'text', delta: '', newBlock: true });
          }
          return;
        }
        if (inner.type === 'content_block_delta' && inner.delta?.type === 'text_delta' && inner.delta.text) {
          streamedText = true;
          emit({ type: 'text', delta: inner.delta.text });
        }
        return;
      }
      if (event.type === 'assistant') {
        for (const part of event.message?.content || []) {
          if (part.type === 'tool_use') {
            emit({ type: 'tool', id: part.id, name: part.name, kind: toolKind(part.name), detail: oneLine(claudeToolDetail(part.name, part.input)), status: 'running' });
          } else if (part.type === 'text' && part.text && !streamedText) {
            emit({ type: 'text', delta: part.text, newBlock: true });
          }
        }
        return;
      }
      if (event.type === 'user') {
        const content = event.message?.content;
        if (!Array.isArray(content)) return;
        for (const part of content) {
          if (part.type !== 'tool_result') continue;
          emit({ type: 'tool', id: part.tool_use_id, status: part.is_error ? 'error' : 'done', output: clip(toolResultText(part.content)) });
        }
        return;
      }
      if (event.type === 'result') {
        done = true;
        const ok = event.subtype === 'success' && !event.is_error;
        emit({ type: 'done', ok, text: event.result || '', error: ok ? '' : (event.result || (event.errors || []).join('\n') || 'El agente no pudo completar la respuesta.') });
      }
    },
    get done() { return done; }
  };
}

function createCodexParser(emit) {
  let done = false;
  let lastError = '';

  function item(event) {
    const it = event.item || {};
    const finished = event.type === 'item.completed';
    if (it.type === 'agent_message') {
      if (finished && it.text) emit({ type: 'text', delta: it.text, newBlock: true });
      return;
    }
    if (it.type === 'reasoning') {
      emit({ type: 'thinking', text: oneLine(it.text, 120) });
      return;
    }
    if (it.type === 'command_execution') {
      const command = String(it.command || '')
        .replace(/^\/bin\/(?:ba)?sh -lc\s+/, '')
        .replace(/^(?:powershell(?:\.exe)?|pwsh(?:\.exe)?)\s+(?:-[\w-]+\s+)*-Command\s+/i, '')
        .replace(/^cmd(?:\.exe)?\s+\/[sc]\s+/i, '')
        .replace(/^(['"])(.*)\1$/s, '$2');
      const succeeded = it.exit_code === 0 || (it.exit_code == null && it.status === 'completed');
      const status = !finished ? 'running' : succeeded ? 'done' : 'error';
      emit({ type: 'tool', id: it.id, name: 'Shell', kind: 'shell', detail: oneLine(command), status, output: finished ? clip(it.aggregated_output) : undefined });
      return;
    }
    if (it.type === 'file_change') {
      const files = (it.changes || []).map(change => `${change.kind === 'add' ? '+' : change.kind === 'delete' ? '−' : '~'} ${change.path}`);
      emit({ type: 'tool', id: it.id, name: 'Editar', kind: 'edit', detail: oneLine(files.join(', ')), status: finished ? (it.status === 'failed' ? 'error' : 'done') : 'running', output: files.join('\n') });
      return;
    }
    if (it.type === 'mcp_tool_call') {
      emit({ type: 'tool', id: it.id, name: `${it.server || 'mcp'}.${it.tool || ''}`, kind: 'other', detail: oneLine(firstString(it.arguments)), status: finished ? (it.status === 'failed' ? 'error' : 'done') : 'running' });
      return;
    }
    if (it.type === 'web_search') {
      emit({ type: 'tool', id: it.id, name: 'Web', kind: 'web', detail: oneLine(it.query), status: finished ? 'done' : 'running' });
      return;
    }
    if (it.type === 'todo_list') {
      const items = it.items || [];
      emit({ type: 'tool', id: it.id, name: 'Plan', kind: 'plan', detail: `${items.filter(entry => entry.completed).length}/${items.length} pasos`, status: finished ? 'done' : 'running', output: items.map(entry => `${entry.completed ? '✓' : '○'} ${entry.text}`).join('\n') });
      return;
    }
    if (it.type === 'error' && it.message) lastError = it.message;
  }

  return {
    push(event) {
      if (event.type === 'thread.started' && event.thread_id) { emit({ type: 'session', id: event.thread_id }); return; }
      if (event.type === 'turn.started') { emit({ type: 'thinking' }); return; }
      if (event.type?.startsWith('item.')) { item(event); return; }
      if (event.type === 'error') { lastError = event.message || lastError; return; }
      if (event.type === 'turn.completed') { done = true; emit({ type: 'done', ok: true }); return; }
      if (event.type === 'turn.failed') {
        done = true;
        emit({ type: 'done', ok: false, error: event.error?.message || lastError || 'Codex no pudo completar la respuesta.' });
      }
    },
    get done() { return done; },
    get lastError() { return lastError; }
  };
}

function createAntigravityParser(emit) {
  let done = false;
  let lastTextStep = null;

  return {
    push(event) {
      if (event.event === 'init' && event.conversation_id) { emit({ type: 'session', id: event.conversation_id }); return; }
      if (event.event === 'step_update') {
        const step = event.step_update || {};
        if (step.step_type === 'agent_response') {
          if (step.text_delta) {
            emit({ type: 'text', delta: step.text_delta, newBlock: lastTextStep !== step.step_index });
            lastTextStep = step.step_index;
          } else if (step.state === 'ACTIVE') {
            emit({ type: 'thinking' });
          }
          return;
        }
        if (step.step_type === 'tool') {
          const info = step.tool_info || {};
          const name = step.tool_name || info.name || 'tool';
          const failed = /ERROR|FAIL|CANCEL/.test(step.state || '');
          emit({
            type: 'tool', id: `agy-${step.step_index}`, name, kind: toolKind(name),
            detail: oneLine(firstString(info.parameters)),
            status: step.state === 'DONE' ? 'done' : failed ? 'error' : 'running',
            output: step.state === 'DONE' || failed ? clip(info.output) : undefined
          });
        }
        return;
      }
      if (event.event === 'result') {
        done = true;
        const result = event.result || {};
        const ok = result.status === 'SUCCESS';
        emit({ type: 'done', ok, text: result.response || '', error: ok ? '' : (result.error || result.status || 'Antigravity no pudo completar la respuesta.') });
      }
    },
    get done() { return done; }
  };
}

function createChatParser(agentId, emit) {
  const parser = agentId === 'claude' ? createClaudeParser(emit)
    : agentId === 'codex' ? createCodexParser(emit)
    : agentId === 'antigravity' ? createAntigravityParser(emit)
    : null;
  if (!parser) throw new Error(`Agente sin modo chat: ${agentId}`);
  let pending = '';
  return {
    write(chunk) {
      pending += chunk;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try { parser.push(JSON.parse(trimmed)); } catch { /* línea no JSON del CLI */ }
      }
    },
    flush() {
      if (pending.trim().startsWith('{')) {
        try { parser.push(JSON.parse(pending.trim())); } catch {}
      }
      pending = '';
    },
    get done() { return parser.done; },
    get lastError() { return parser.lastError || ''; }
  };
}

module.exports = { CODEX_READ_ONLY, chatCommand, createChatParser, toolKind };
