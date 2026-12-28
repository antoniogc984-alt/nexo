const fs = require('fs');
const path = require('path');

function findSessionFile(root, id) {
  if (!/^[\w-]{8,80}$/.test(String(id))) return null;
  const pending = [root];
  while (pending.length) {
    const dir = pending.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const filename = path.join(dir, entry.name);
      if (entry.isDirectory()) pending.push(filename);
      else if (entry.name === `${id}.jsonl` || entry.name.endsWith(`-${id}.jsonl`)) return filename;
    }
  }
  return null;
}

function contentText(content, types) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(part => types.includes(part?.type))
    .map(part => part.text || '').filter(Boolean).join('\n').trim();
}

function parseConversationMessages(agentId, source, conversationId = null) {
  const messages = [];
  const seen = new Set();
  for (const line of String(source || '').split('\n')) {
    if (!line) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    let role = '';
    let text = '';
    if (agentId === 'codex' && row.type === 'response_item' && row.payload?.type === 'message') {
      role = row.payload.role;
      text = contentText(row.payload.content, role === 'user' ? ['input_text'] : ['output_text']);
      if (role === 'user' && (text.startsWith('<environment_context>') || /^\/model(?:\s|$)/i.test(text))) continue;
      if (role === 'assistant' && row.payload.channel && row.payload.channel !== 'final' && row.payload.channel !== 'commentary') continue;
    } else if (agentId === 'antigravity' && row.conversationId === conversationId) {
      role = 'user';
      text = row.display || '';
    } else if (agentId === 'claude' && (row.type === 'user' || row.type === 'assistant') && !row.isSidechain) {
      role = row.type;
      text = contentText(row.message?.content ?? row.message, ['text']);
      if (row.isMeta || text.startsWith('<local-command-')) continue;
    }
    if (!['user', 'assistant'].includes(role) || !text) continue;
    const key = `${role}:${row.message?.id || row.uuid || ''}:${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const previous = messages.at(-1);
    if (role === 'assistant' && previous?.role === 'assistant') {
      if (previous.text.includes(text)) continue;
      previous.text = text.includes(previous.text) ? text.slice(0, 30000) : `${previous.text}\n\n${text}`.slice(-30000);
      continue;
    }
    messages.push({ role, text: text.slice(0, 30000), date: row.timestamp || null });
  }
  return messages.slice(-1000);
}

// Antigravity guarda cada conversación en conversations/<id>.db (SQLite) con un
// protobuf por paso: tipo 14 = mensaje del usuario (campo 19.2) y tipo 15 =
// respuesta del agente (campo 20.1). Solo leemos esos campos de texto.
function protoFields(buf) {
  const fields = [];
  let pos = 0;
  const varint = () => {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      if (pos >= buf.length) throw new Error('varint');
      byte = buf[pos++];
      result += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    return result;
  };
  while (pos < buf.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    const wire = key % 8;
    if (wire === 0) varint();
    else if (wire === 1) pos += 8;
    else if (wire === 5) pos += 4;
    else if (wire === 2) {
      const length = varint();
      fields.push({ field, value: buf.subarray(pos, pos + length) });
      pos += length;
    } else break;
  }
  return fields;
}

function protoString(buf, pathFields) {
  let current = buf;
  for (const field of pathFields) {
    let found = null;
    try { found = protoFields(current).find(entry => entry.field === field); } catch { return ''; }
    if (!found) return '';
    current = found.value;
  }
  return current.toString('utf8');
}

function parseAntigravitySteps(rows) {
  const messages = [];
  for (const row of rows || []) {
    const payload = Buffer.from(String(row.hex || ''), 'hex');
    let role = '';
    let text = '';
    if (Number(row.type) === 14) { role = 'user'; text = protoString(payload, [19, 2]); }
    else if (Number(row.type) === 15) { role = 'assistant'; text = protoString(payload, [20, 1]); }
    text = text.trim();
    if (!role || !text) continue;
    const previous = messages.at(-1);
    if (role === 'assistant' && previous?.role === 'assistant') {
      previous.text = `${previous.text}\n\n${text}`.slice(-30000);
      continue;
    }
    messages.push({ role, text: text.slice(0, 30000), date: null });
  }
  return messages.slice(-1000);
}

module.exports = { findSessionFile, parseConversationMessages, parseAntigravitySteps };
