import { basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, drawSelection, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { python } from '@codemirror/lang-python';
import { markdown } from '@codemirror/lang-markdown';
import { LSPClient, languageServerExtensions } from '@codemirror/lsp-client';

const lspHandlers = new Map();
window.electronAPI.onLspMessage(({ key, message }) => {
  for (const handler of lspHandlers.get(key) || []) handler(message);
});

function lspServersFor(language) {
  if (language.startsWith('JavaScript') || language.startsWith('TypeScript')) return ['typescript'];
  if (language === 'JSON') return ['json'];
  if (language === 'Python') return ['python', 'ruff'];
  return [];
}

function lspLanguageId(language) {
  return ({ 'JavaScript': 'javascript', 'JavaScript JSX': 'javascriptreact', 'TypeScript': 'typescript', 'TypeScript JSX': 'typescriptreact', JSON: 'json', Python: 'python' })[language];
}

function languageExtension(name) {
  if (name.startsWith('TypeScript')) return javascript({ typescript: true, jsx: name.includes('JSX') });
  if (name.startsWith('JavaScript')) return javascript({ jsx: name.includes('JSX') });
  if (name === 'HTML' || name === 'Vue' || name === 'Svelte') return html();
  if (name === 'CSS' || name === 'SCSS') return css();
  if (name === 'JSON') return json();
  if (name === 'Python') return python();
  if (name === 'Markdown') return markdown();
  return [];
}

const nexoHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: '#C495D9' },
  { tag: [tags.string, tags.special(tags.string)], color: '#A9C181' },
  { tag: [tags.number, tags.bool, tags.null], color: '#D5A870' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#626A62', fontStyle: 'italic' },
  { tag: [tags.tagName, tags.typeName, tags.className], color: '#DD876F' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#78B8D8' },
  { tag: [tags.definition(tags.variableName), tags.variableName], color: '#D5D4CF' },
  { tag: [tags.propertyName, tags.attributeName], color: '#D7B978' },
  { tag: [tags.punctuation, tags.bracket], color: '#8B8A85' },
  { tag: [tags.heading, tags.strong], color: '#D7B978', fontWeight: '600' },
  { tag: tags.link, color: '#72B8A5', textDecoration: 'underline' },
  { tag: tags.invalid, color: '#E06C75', textDecoration: 'underline wavy' }
]);

const nexoTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: '#09090A', color: '#D5D4CF', fontSize: '12px' },
  '.cm-scroller': { fontFamily: "'JetBrainsMono Nerd Font','Geist Mono',monospace", lineHeight: '1.65', overflow: 'auto' },
  '.cm-content': { padding: '14px 0 40px', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 18px 0 8px' },
  '.cm-gutters': { backgroundColor: '#09090A', color: '#3F3F3B', borderRight: '1px solid rgba(255,255,255,.035)' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '46px', padding: '0 11px 0 8px' },
  '.cm-activeLineGutter': { backgroundColor: 'rgba(255,255,255,.025)', color: '#85847E' },
  '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,.018)' },
  '&.cm-focused': { outline: 'none' },
  '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent)' },
  '.cm-panels': { backgroundColor: '#111113', color: '#D5D4CF' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid rgba(255,255,255,.1)' },
  '.cm-searchMatch': { backgroundColor: 'rgba(216,182,106,.22)', outline: '1px solid rgba(216,182,106,.48)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'rgba(185,168,244,.28)' },
  '.cm-tooltip': { border: '1px solid rgba(255,255,255,.12)', backgroundColor: '#151517', color: '#D5D4CF' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'rgba(185,168,244,.18)', color: '#F2F1EC' }
}, { dark: true });

function create(parent, callbacks = {}) {
  const documents = new Map();
  const languages = new Map();
  const lspClients = new Map();
  let lspRoot = null;
  let activeId = null;
  let pullTimer = null;

  // Algunos servidores (p. ej. TypeScript 7 nativo) solo publican
  // diagnósticos bajo demanda (textDocument/diagnostic) en lugar de push.
  function pullDiagnostics(id = activeId, language = languages.get(id)) {
    if (!id) return;
    const filePath = id.slice(id.indexOf('::') + 2);
    const uri = encodeURI(`file://${filePath}`);
    for (const server of lspServersFor(language || '')) {
      const client = lspClients.get(server);
      if (!client?.serverCapabilities?.diagnosticProvider) continue;
      try { client.sync(); } catch {}
      client.request('textDocument/diagnostic', { textDocument: { uri } })
        .then(result => {
          if (result?.kind === 'unchanged') return;
          callbacks.onDiagnostics?.(server, { uri, diagnostics: result?.items || [] });
        })
        .catch(() => {});
    }
  }
  function schedulePull(delay = 700) {
    clearTimeout(pullTimer);
    const id = activeId;
    pullTimer = setTimeout(() => pullDiagnostics(id), delay);
  }
  const saveKey = keymap.of([{
    key: 'Mod-s',
    preventDefault: true,
    run: () => { callbacks.onSave?.(); return true; }
  }, indentWithTab]);

  function createState(doc, language, filePath) {
    const lspPlugins = lspServersFor(language)
      .filter(server => lspClients.has(server))
      .map(server => lspClients.get(server).plugin(encodeURI(`file://${filePath}`), lspLanguageId(language)));
    return EditorState.create({
      doc: doc || '',
      extensions: [
      basicSetup,
      EditorState.tabSize.of(2),
      saveKey,
      drawSelection(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      languageExtension(language || 'Texto'),
      syntaxHighlighting(nexoHighlight),
      nexoTheme,
      lspPlugins,
      EditorView.updateListener.of(update => {
        if (activeId && update.docChanged) { callbacks.onChange?.(activeId, update.state.doc.toString()); schedulePull(); }
        if (update.docChanged || update.selectionSet) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          callbacks.onCursor?.(activeId, line.number, head - line.from + 1);
        }
      })
    ]
  });
  }

  const view = new EditorView({ state: createState('', 'Texto'), parent });
  return {
    openDocument(id, value, language) {
      if (activeId) documents.set(activeId, view.state);
      if (!documents.has(id)) {
        const filePath = id.slice(id.indexOf('::') + 2);
        documents.set(id, createState(value, language, filePath));
        languages.set(id, language);
      }
      activeId = id;
      view.setState(documents.get(id));
      view.focus();
      schedulePull(900);
    },
    closeDocument(id) {
      documents.delete(id);
      languages.delete(id);
      if (activeId === id) activeId = null;
    },
    getValue(id = activeId) {
      if (id === activeId) return view.state.doc.toString();
      return documents.get(id)?.doc.toString() || '';
    },
    setValue(value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value || '' }, selection: { anchor: 0 }, scrollIntoView: true });
    },
    goTo(lineNumber, column = 1, length = 0) {
      const line = view.state.doc.line(Math.max(1, Math.min(lineNumber || 1, view.state.doc.lines)));
      const anchor = Math.min(line.to, line.from + Math.max(0, column - 1));
      const head = Math.min(line.to, anchor + Math.max(0, length));
      view.dispatch({
        selection: { anchor, head },
        effects: EditorView.scrollIntoView(anchor, { y: 'center' })
      });
      view.focus();
    },
    activeDocument: () => activeId,
    async configureLanguageServers(rootPath, connectionId) {
      if (lspRoot !== `${connectionId || 'local'}::${rootPath}`) {
        await window.electronAPI.stopLsps();
        lspClients.clear();
        lspHandlers.clear();
      }
      lspRoot = `${connectionId || 'local'}::${rootPath}`;
      const results = {};
      await Promise.all(['typescript', 'json', 'python', 'ruff'].map(async server => {
        try {
          const started = await window.electronAPI.startLsp({ server, rootPath, connectionId });
          if (!started?.ok) { results[server] = started?.error || 'no disponible'; return; }
          const handlers = [];
          lspHandlers.set(started.key, handlers);
          handlers.push(message => {
            try {
              const payload = JSON.parse(message);
              if (payload.method === 'textDocument/publishDiagnostics') {
                callbacks.onDiagnostics?.(server, payload.params);
              }
            } catch {}
          });
          const transport = {
            send(message) { window.electronAPI.sendLsp({ key: started.key, message }); },
            subscribe(handler) { handlers.push(handler); },
            unsubscribe(handler) { const index = handlers.indexOf(handler); if (index >= 0) handlers.splice(index, 1); }
          };
          const client = new LSPClient({
            rootUri: encodeURI(`file://${rootPath}`), timeout: 8000,
            sanitizeHTML: html => html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*(['"]).*?\1/gi, ''),
            extensions: languageServerExtensions()
          }).connect(transport);
          await client.initializing;
          lspClients.set(server, client);
          results[server] = 'activo';
        } catch (error) { results[server] = error.message || 'no disponible'; }
      }));
      callbacks.onLspStatus?.(results);
      schedulePull(300);
      return results;
    },
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}

window.NexoCodeEditor = { create };
