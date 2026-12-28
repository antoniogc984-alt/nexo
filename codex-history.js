const fs = require('fs');
const path = require('path');

const SESSION_ID_PATTERN = /([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/i;

function isTechnicalCodexTitle(title) {
  return /^(?:use|select|switch(?:\s+to)?)(?:\s+model)?\s+(?:gpt|codex|o\d)[\w.-]*(?:\s+model)?$/i
    .test(String(title || '').trim());
}

function isActualUserMessage(text) {
  const value = String(text || '').trim();
  return value
    && !value.startsWith('<environment_context>')
    && !/^\/model(?:\s|$)/i.test(value);
}

function firstActualUserMessage(content) {
  for (const line of String(content || '').split('\n')) {
    if (!line.trim()) continue;

    try {
      const entry = JSON.parse(line);
      const payload = entry.type === 'response_item' ? entry.payload : null;
      if (payload?.type !== 'message' || payload.role !== 'user') continue;

      for (const part of payload.content || []) {
        if (part.type === 'input_text' && isActualUserMessage(part.text)) {
          return part.text.trim();
        }
      }
    } catch {}
  }

  return '';
}

function titleFromMessage(message, maxLength = 52) {
  const normalized = String(message || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;

  const candidate = normalized.slice(0, maxLength + 1);
  const lastSpace = candidate.lastIndexOf(' ');
  const cutoff = lastSpace >= Math.floor(maxLength * 0.65) ? lastSpace : maxLength;
  return `${normalized.slice(0, cutoff).trim()}…`;
}

function indexSessionFiles(rootDir) {
  const filesById = new Map();
  const pending = [rootDir];

  while (pending.length) {
    const directory = pending.pop();
    let entries = [];
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); } catch { continue; }

    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        pending.push(fullPath);
        continue;
      }

      const match = entry.name.match(SESSION_ID_PATTERN);
      if (match) filesById.set(match[1], fullPath);
    }
  }

  return filesById;
}

function parseCodexIndex(content, sessionsDir = null) {
  const latestById = new Map();

  for (const line of String(content || '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const item = JSON.parse(line);
      if (!item.id || !item.thread_name) continue;
      const previous = latestById.get(item.id);
      if (!previous || new Date(item.updated_at) >= new Date(previous.updated_at)) {
        latestById.set(item.id, item);
      }
    } catch {}
  }

  const technicalItems = [...latestById.values()].filter(item => isTechnicalCodexTitle(item.thread_name));
  const sessionFiles = sessionsDir && technicalItems.length ? indexSessionFiles(sessionsDir) : new Map();

  return [...latestById.values()]
    .map(item => {
      let title = item.thread_name;
      if (isTechnicalCodexTitle(title)) {
        let message = '';
        const sessionFile = sessionFiles.get(item.id);
        try { message = firstActualUserMessage(fs.readFileSync(sessionFile, 'utf8')); } catch {}
        title = message ? titleFromMessage(message) : 'Nueva conversación';
      }
      return { id: item.id, title, date: item.updated_at };
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 40);
}

module.exports = {
  firstActualUserMessage,
  isTechnicalCodexTitle,
  parseCodexIndex,
  titleFromMessage
};
