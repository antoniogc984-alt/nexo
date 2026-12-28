const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  startAgent: (agentCommand, args, cwd, sessionId, restart = false, connectionId) => ipcRenderer.send('start-agent', { agentCommand, args, cwd, sessionId, restart, connectionId }),
  onAgentActivity: (callback) => ipcRenderer.on('agent.activity', (_event, data) => callback(data)),
  getAgentActivity: () => ipcRenderer.invoke('agents:activity'),
  stopIdleTerminals: (keep) => ipcRenderer.send('stop-idle-terminals', keep),
  onTerminalData: (callback) => ipcRenderer.on('terminal.incData', (event, data) => callback(data)),
  onTerminalActivated: (callback) => ipcRenderer.on('terminal.activated', (event, data) => callback(data)),
  onTerminalReady: (callback) => ipcRenderer.on('terminal.ready', (event, data) => callback(data)),
  onTerminalExit: (callback) => ipcRenderer.on('terminal.exit', (event, data) => callback(data)),
  sendKeystroke: (key, sessionId) => ipcRenderer.send('terminal.keystroke', { key, sessionId }),
  sendChatMessage: (message, sessionId) => ipcRenderer.invoke('chat:send', { message, sessionId }),
  runChat: (payload) => ipcRenderer.invoke('chat:run', payload),
  cancelChat: (runId) => ipcRenderer.send('chat:cancel', runId),
  onChatEvent: (callback) => ipcRenderer.on('chat.event', (_event, data) => callback(data)),
  onAgentStatus: (callback) => ipcRenderer.on('agent.status', (_event, status) => callback(status)),
  stopTerminal: () => ipcRenderer.send('stop-terminal'),
  stopTerminalSession: (sessionId) => ipcRenderer.send('stop-terminal-session', sessionId),
  resizeTerminal: (cols, rows, sessionId) => ipcRenderer.send('resize-terminal', { cols, rows, sessionId }),
  selectFile: () => ipcRenderer.invoke('select-file'),
  uploadFilesToConnection: (filePaths, connectionId) => ipcRenderer.invoke('upload-files-to-connection', { filePaths, connectionId }),
  downloadFromConnection: (payload) => ipcRenderer.invoke('download-from-connection', payload),
  checkRemoteDownloads: (payload) => ipcRenderer.invoke('downloads:check', payload),
  getDownloadDir: (connectionId) => ipcRenderer.invoke('downloads:get-dir', connectionId),
  pickDownloadDir: (connectionId) => ipcRenderer.invoke('downloads:pick-dir', connectionId),
  previewRemoteFile: (payload) => ipcRenderer.invoke('downloads:preview', payload),
  openDownload: (localPath, reveal = false) => ipcRenderer.invoke('downloads:open', { localPath, reveal }),
  onFilesDropped: (callback) => window.addEventListener('drop', event => {
    if (!event.target.closest?.('#agent-chat') || !event.dataTransfer?.files?.length) return;
    event.preventDefault();
    const paths = [...event.dataTransfer.files].map(file => {
      try { return webUtils.getPathForFile(file); } catch { return ''; }
    }).filter(Boolean);
    if (paths.length) callback(paths);
  }, true),
  quitNexo: () => ipcRenderer.send('quit-nexo'),
  listConversations: (agentId) => ipcRenderer.invoke('list-conversations', agentId),
  getConversationMessages: (agentId, id) => ipcRenderer.invoke('conversation:messages', { agentId, id }),
  openChatLink: (url) => ipcRenderer.invoke('chat:open-link', url),
  getAgentCapabilities: (agentId) => ipcRenderer.invoke('get-agent-capabilities', agentId),
  coworkSnapshot: (payload) => ipcRenderer.invoke('cowork:snapshot', payload),
  runCoworkTask: (payload) => ipcRenderer.invoke('run-cowork-task', payload),
  cancelCoworkTask: () => ipcRenderer.send('cancel-cowork-task'),
  onCoworkStatus: (callback) => ipcRenderer.on('cowork.status', (_event, data) => callback(data)),
  onCoworkResult: (callback) => ipcRenderer.on('cowork.result', (_event, data) => callback(data))
  ,quickRun: (payload) => ipcRenderer.invoke('quick-run', payload)
  ,quickClose: () => ipcRenderer.send('quick-close')
  ,quickOpenFull: () => ipcRenderer.send('quick-open-full')
  ,listConnections: () => ipcRenderer.invoke('connections:list')
  ,saveConnection: (payload) => ipcRenderer.invoke('connections:save', payload)
  ,deleteConnection: (id) => ipcRenderer.invoke('connections:delete', id)
  ,setActiveConnection: (id) => ipcRenderer.invoke('connections:set-active', id)
  ,listProjects: () => ipcRenderer.invoke('projects:list')
  ,saveProject: (payload) => ipcRenderer.invoke('projects:save', payload)
  ,deleteProject: (id) => ipcRenderer.invoke('projects:delete', id)
  ,pickProjectFolder: () => ipcRenderer.invoke('projects:pick-folder')
  ,listDir: (payload) => ipcRenderer.invoke('fs:list-dir', payload)
  ,readFile: (payload) => ipcRenderer.invoke('fs:read-file', payload)
  ,writeFile: (payload) => ipcRenderer.invoke('fs:write-file', payload)
  ,listFiles: (payload) => ipcRenderer.invoke('fs:list-files', payload)
  ,searchProject: (payload) => ipcRenderer.invoke('fs:search-project', payload)
  ,replaceProject: (payload) => ipcRenderer.invoke('fs:replace-project', payload)
  ,gitStatus: (payload) => ipcRenderer.invoke('git:status', payload)
  ,gitDiff: (payload) => ipcRenderer.invoke('git:diff', payload)
  ,gitStage: (payload) => ipcRenderer.invoke('git:stage', payload)
  ,gitUnstage: (payload) => ipcRenderer.invoke('git:unstage', payload)
  ,gitCommit: (payload) => ipcRenderer.invoke('git:commit', payload)
  ,startLsp: (payload) => ipcRenderer.invoke('lsp:start', payload)
  ,stopLsps: () => ipcRenderer.invoke('lsp:stop-all')
  ,sendLsp: (payload) => ipcRenderer.send('lsp:send', payload)
  ,onLspMessage: (callback) => ipcRenderer.on('lsp:message', (_event, payload) => callback(payload))
  ,onLspExit: (callback) => ipcRenderer.on('lsp:exit', (_event, payload) => callback(payload))
  ,remoteHome: (connectionId) => ipcRenderer.invoke('fs:remote-home', connectionId)
  ,alexaLink: (link) => ipcRenderer.invoke('alexa:link', link)
  ,alexaReply: (payload) => ipcRenderer.send('alexa:reply', payload)
  ,onAlexaUtterance: (callback) => ipcRenderer.on('alexa.utterance', (_event, data) => callback(data))
  ,actualizaciones: {
    estado: () => ipcRenderer.invoke('actualizacion:estado'),
    buscar: () => ipcRenderer.invoke('actualizacion:buscar'),
    instalar: () => ipcRenderer.invoke('actualizacion:instalar'),
    alCambiar: (callback) => ipcRenderer.on('actualizacion:estado', (_event, estado) => callback(estado))
  }
});
