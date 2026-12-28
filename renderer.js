// Audio Synthesizer for Nexo Avatar interactions
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playTone(freq, type, duration, vol, delay = 0) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const start = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(start);
  osc.stop(start + duration);
}

// Small synthesized sound palette, one per mood/event — no audio assets.
const SOUND_PALETTE = {
  thinking: () => playTone(340, 'sine', 0.05, 0.016),
  working: () => { playTone(460, 'sine', 0.04, 0.015); playTone(580, 'sine', 0.045, 0.011, 0.05); },
  happy: () => { playTone(660, 'sine', 0.06, 0.028); playTone(880, 'sine', 0.09, 0.022, 0.06); playTone(1180, 'sine', 0.08, 0.013, 0.12); },
  error: () => { playTone(220, 'sawtooth', 0.12, 0.018); playTone(150, 'sawtooth', 0.18, 0.016, 0.09); },
  playful: () => { playTone(700, 'triangle', 0.05, 0.02); playTone(950, 'triangle', 0.06, 0.015, 0.05); },
  cowork: () => { playTone(520, 'triangle', 0.05, 0.018); playTone(760, 'triangle', 0.06, 0.014, 0.06); },
  coworkDone: () => { playTone(600, 'triangle', 0.06, 0.02); playTone(840, 'triangle', 0.08, 0.016, 0.07); },
  migrate: () => { playTone(420, 'sine', 0.06, 0.018); playTone(640, 'sine', 0.08, 0.016, 0.08); playTone(880, 'sine', 0.1, 0.012, 0.16); },
  open: () => { playTone(500, 'sine', 0.05, 0.016); playTone(750, 'sine', 0.06, 0.012, 0.05); },
  // Aviso de "terminé" de un agente en segundo plano: más presente que el resto.
  done: () => { playTone(784, 'triangle', 0.12, 0.05); playTone(988, 'triangle', 0.12, 0.045, 0.11); playTone(1319, 'sine', 0.28, 0.04, 0.22); },
};

function playSound(mood) { SOUND_PALETTE[mood]?.(); }

// Agent definitions (color + resting expression per the Nexo redesign)
const agents = {
  antigravity: { name: 'Antigravity', cmd: 'agy', args: ['--dangerously-skip-permissions'], color: '#86CFE3', expr: 'skeptical-left' },
  codex: { name: 'Codex', cmd: 'codex', args: ['--yolo'], color: '#B9A8F4', expr: 'playful-right' },
  claude: { name: 'Claude Code', cmd: 'claude', args: ['--dangerously-skip-permissions'], color: '#EC9A6E', expr: 'attentive-left' },
  terminal: { name: 'Nexo Terminal', cmd: 'bash', args: ['-l'], color: '#F2F1EC', expr: 'neutral' }
};

const FOLDER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a1.5 1.5 0 0 1 1.5-1.5h4.4a1.5 1.5 0 0 1 1.2.6l1 1.3a1.5 1.5 0 0 0 1.2.6H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H4.5A1.5 1.5 0 0 1 3 17.5V7Z"/></svg>';
const FILE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h7l4 4V19.5A1.5 1.5 0 0 1 16.5 21h-9A1.5 1.5 0 0 1 6 19.5v-14A1.5 1.5 0 0 1 7.5 4Z"/><path d="M14 3.5V8h4.2"/></svg>';

const MOOD_LABEL = { idle: 'listo', listening: 'listo', thinking: 'pensando', working: 'escribiendo', happy: 'listo', error: 'error' };
const POWER_OPTIONS = [
  { key: 'baja', mode: 'light', hint: 'rápido · menos tokens' },
  { key: 'media', mode: 'auto', hint: 'equilibrado' },
  { key: 'alta', mode: 'power', hint: 'razonamiento extendido' }
];

// ---------- DOM refs ----------
const appEl = document.getElementById('app');
const railHomeBtn = document.getElementById('rail-home');
const railHomeAvatarMount = document.getElementById('rail-home-avatar');
const railAgentsEl = document.getElementById('rail-agents');
const railPaletteBtn = document.getElementById('rail-palette');

const viewHome = document.getElementById('view-home');
const homePaletteBtn = document.getElementById('home-palette-btn');
const homeQuitBtn = document.getElementById('home-quit-btn');
const homeCenter = document.getElementById('home-center');
const homeAvatarMount = document.getElementById('home-avatar');
const homeKicker = document.getElementById('home-kicker');
const homeInput = document.getElementById('home-input');
const homeCards = document.getElementById('home-cards');
const homeProjects = document.getElementById('home-projects');
const homePathText = document.getElementById('home-path-text');
const btnProjectBack = document.getElementById('btn-project-back');
const homeStatusText = document.getElementById('home-status-text');
const homeConnectionBadge = document.getElementById('home-connection-badge');

const viewSession = document.getElementById('view-session');
const btnGoHome = document.getElementById('btn-go-home');
const sessionClock = document.getElementById('session-clock');
const sessionSidebar = document.getElementById('session-sidebar');
const btnCollapseSidebar = document.getElementById('btn-collapse-sidebar');
const btnExpandSidebar = document.getElementById('btn-expand-sidebar');
const identityBannerEl = document.getElementById('identity-banner');
const identityAvatars = document.getElementById('identity-avatars');
const identityName = document.getElementById('identity-name');
const identitySub = document.getElementById('identity-sub');
const btnNewChat = document.getElementById('btn-new-chat');
const convCount = document.getElementById('conv-count');
const convList = document.getElementById('conv-list');
const btnOpenControl = document.getElementById('btn-open-control');
const controlSummary = document.getElementById('control-summary');

const explorerPanel = document.getElementById('explorer-panel');
const explorerRootLabel = document.getElementById('explorer-root');
const explorerTree = document.getElementById('explorer-tree');

const browserOverlay = document.getElementById('browser-overlay');
const browserTitle = document.getElementById('browser-title');
const browserClose = document.getElementById('browser-close');
const browserPathEl = document.getElementById('browser-path');
const browserList = document.getElementById('browser-list');
const browserFooter = document.getElementById('browser-footer');
const browserNameInput = document.getElementById('browser-name');

const sessionPath = document.getElementById('session-path');
const sessionPaletteBtn = document.getElementById('session-palette-btn');
const btnAttach = document.getElementById('btn-attach');
const btnCloseSession = document.getElementById('btn-close-session');
const sessionQuitBtn = document.getElementById('session-quit-btn');

const bannerAvatarMount = document.getElementById('banner-avatar');
const bannerName = document.getElementById('banner-name');
const bannerVersion = document.getElementById('banner-version');
const bannerMeta = document.getElementById('banner-meta');

const terminalHost = document.getElementById('terminal-host');
const terminalContainer = document.getElementById('terminal-container');
const terminalAgentLabel = document.getElementById('terminal-agent-label');
const terminalPanelKind = document.getElementById('terminal-panel-kind');
const terminalTabsEl = document.getElementById('terminal-tabs');
const terminalNewTab = document.getElementById('terminal-new-tab');
const terminalCopy = document.getElementById('terminal-copy');
const terminalMinimize = document.getElementById('terminal-minimize');
const terminalPanelLabel = terminalContainer.querySelector('.workspace-panel-label');
const chatViewSwitch = document.getElementById('chat-view-switch');
const agentChat = document.getElementById('agent-chat');
const chatMessages = document.getElementById('chat-messages');
const chatTraveler = document.getElementById('chat-traveler');
const chatDropZone = document.getElementById('chat-drop-zone');
const chatActivity = document.getElementById('chat-activity');
const chatActivityTitle = document.getElementById('chat-activity-title');
const chatActivityOutput = document.getElementById('chat-activity-output');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');
const chatAttach = document.getElementById('chat-attach');
const chatAlexa = document.getElementById('chat-alexa');
const ALEXA_VOICE_NOTE = 'Mensaje dictado por voz desde un Amazon Echo. Tu respuesta final se leerá en voz alta: hazla breve y natural, sin markdown, tablas ni bloques de código (si hiciste cambios, resúmelos en una o dos frases).';
let alexaLinkedSession = null;
const alexaPendingBySession = new Map();
const chatAttachments = document.getElementById('chat-attachments');
const chatAttachStatus = document.getElementById('chat-attach-status');
const chatAgentStateEl = document.getElementById('chat-agent-state');
const chatAgentStateText = document.getElementById('chat-agent-state-text');
const chatAgentRetry = document.getElementById('chat-agent-retry');
const workspaceShell = document.getElementById('workspace-shell');
const editorPane = document.getElementById('editor-pane');
const editorTabsEl = document.getElementById('editor-tabs');
const editorReload = document.getElementById('editor-reload');
const editorSave = document.getElementById('editor-save');
const editorBreadcrumb = document.getElementById('editor-breadcrumb');
const editorLoading = document.getElementById('editor-loading');
const editorWorkspace = document.getElementById('editor-workspace');
const editorHost = document.getElementById('editor-host');
const editorMessage = document.getElementById('editor-message');
const editorPosition = document.getElementById('editor-position');
const editorLanguage = document.getElementById('editor-language');
const statusDot = document.getElementById('status-dot');
const statusLabelEl = document.getElementById('status-label');
const statusPower = document.getElementById('status-power');
const statusModel = document.getElementById('status-model');
const statusCowork = document.getElementById('status-cowork');
const statusLsp = document.getElementById('status-lsp');
const problemsPanel = document.getElementById('problems-panel');
const problemsList = document.getElementById('problems-list');
const problemsCount = document.getElementById('problems-count');
const problemsToggle = document.getElementById('problems-toggle');
const problemsClose = document.getElementById('problems-close');
const coworkNotice = document.getElementById('cowork-notice');
const coworkNoticeText = document.getElementById('cowork-notice-text');
const coworkNoticeClose = document.getElementById('cowork-notice-close');
const quickOpenOverlay = document.getElementById('quick-open-overlay');
const quickOpenInput = document.getElementById('quick-open-input');
const quickOpenResults = document.getElementById('quick-open-results');
const projectSearchOverlay = document.getElementById('project-search-overlay');
const projectSearchInput = document.getElementById('project-search-input');
const projectSearchClose = document.getElementById('project-search-close');
const projectSearchResults = document.getElementById('project-search-results');
const projectSearchSummary = document.getElementById('project-search-summary');
const projectReplaceToggle = document.getElementById('project-replace-toggle');
const projectReplaceRow = document.getElementById('project-replace-row');
const projectReplaceInput = document.getElementById('project-replace-input');
const projectReplacePreview = document.getElementById('project-replace-preview');
const projectReplaceApply = document.getElementById('project-replace-apply');
const gitOpen = document.getElementById('git-open');
const gitOverlay = document.getElementById('git-overlay');
const gitClose = document.getElementById('git-close');
const gitBranch = document.getElementById('git-branch');
const gitSummary = document.getElementById('git-summary');
const gitRefresh = document.getElementById('git-refresh');
const gitFilesEl = document.getElementById('git-files');
const gitDiffHeader = document.getElementById('git-diff-header');
const gitDiffEl = document.getElementById('git-diff');
const gitCommitForm = document.getElementById('git-commit-form');
const gitCommitMessage = document.getElementById('git-commit-message');
const gitCommitButton = document.getElementById('git-commit-button');

const paletteOverlay = document.getElementById('palette-overlay');
const palettePanel = document.getElementById('palette-panel');
const paletteAvatarMount = document.getElementById('palette-avatar');
const paletteTitle = document.getElementById('palette-title');
const paletteClose = document.getElementById('palette-close');
const powerHint = document.getElementById('power-hint');
const powerSegmented = document.getElementById('power-segmented');
const modelPills = document.getElementById('model-pills');
const coworkSwitch = document.getElementById('cowork-switch');
const coworkSectionTitle = document.getElementById('cowork-section-title');
const coworkModeSegmented = document.getElementById('cowork-mode-segmented');
const coworkModeHelp = document.getElementById('cowork-mode-help');
const coworkDelegateInput = document.getElementById('cowork-delegate-input');
const partnerGrid = document.getElementById('partner-grid');
const migrateHint = document.getElementById('migrate-hint');
const migrateList = document.getElementById('migrate-list');
const connectionHint = document.getElementById('connection-hint');
const connectionSegmented = document.getElementById('connection-segmented');
const connectionList = document.getElementById('connection-list');
const connectionForm = document.getElementById('connection-form');
const connectionNameInput = document.getElementById('connection-name-input');
const connectionCmdInput = document.getElementById('connection-cmd-input');
const connectionError = document.getElementById('connection-error');

// ---------- State ----------
const HOME_PROJECT = { id: '__home__', name: 'Sin proyecto', path: null };
let projects = [];
let currentProjectId = null;
let currentProjectPath = null;
let explorerRoot = null;
let explorerContextKey = null;
let openEditorFile = null;
let editorSavedContent = '';
let editorLoadToken = 0;
let editorTabs = [];
let activeEditorKey = null;
let quickOpenFiles = [];
let quickOpenSelection = 0;
let projectSearchMatches = [];
let projectSearchSelection = 0;
let projectSearchTimer = null;
let projectSearchRequest = 0;
let projectReplacePreviewing = false;
let gitFiles = [];
let selectedGitFile = null;
const diagnosticsBySource = new Map();
let problemsSeverity = 'all';
const codeEditor = window.NexoCodeEditor.create(editorHost, {
  onChange: (id) => updateEditorDirty(id),
  onCursor: (id, line, column) => { if (id === activeEditorKey) editorPosition.textContent = `Ln ${line}, Col ${column}`; },
  onSave: () => saveEditorFile(),
  onLspStatus: results => {
    const active = Object.values(results).filter(value => value === 'activo').length;
    statusLsp.textContent = active ? `LSP · ${active} activos` : 'LSP · no disponible';
    statusLsp.title = Object.entries(results).map(([server, value]) => `${server}: ${value}`).join('\n');
  },
  onDiagnostics: (server, params) => {
    diagnosticsBySource.set(`${server}::${params.uri}`, (params.diagnostics || []).map(diagnostic => ({ ...diagnostic, server, uri: params.uri })));
    renderProblems();
  }
});
let remoteBrowser = null;
let remoteBrowserOnChoose = null;
let remoteBrowserNameDirty = false;
let connections = [];
let activeConnectionId = null;
let currentAgentId = null;
let lastAgentId = 'claude';
let currentConversationId = null;
let currentConversationTitle = null;
let agentBusy = false;
let responseTimer = null;
let moodResetTimer = null;
let capabilitiesRequest = 0;
let availableModels = [];
let promptBuffer = '';
let activeModel = 'default';
let coworkAgentId = null;
let coworkWorking = false;
let pendingCoworkResult = null;
let coworkMode = localStorage.getItem('nexo.coworkMode') || 'divide';
let coworkDelegate = localStorage.getItem('nexo.coworkDelegate') || '';
let migrationInProgress = false;
let pendingMigration = null;
let pendingMigrationTimer = null;
let terminalTranscript = '';
let currentTerminalSessionId = null;
let agentView = localStorage.getItem('nexo.agentView') === 'terminal' ? 'terminal' : 'chat';
const chatBySession = new Map();
let chatSyncTimer = null;
let chatSyncGeneration = 0;
let chatPendingPrompt = '';
let chatLastTerminalActivity = 0;
let chatHistoryRequest = 0;
let chatAwaitingReply = false;
let activeAgentState = 'launching';
let activeAgentReady = false;
let chatDragDepth = 0;
const attachmentsBySession = new Map();
const chatStartedAt = new Map();
const uploadingAttachments = new Set();
const terminalTabsByContext = new Map();
const activeTerminalTabByContext = new Map();
let terminalTabSequence = 0;
let mainMood = 'idle';
let peerMood = 'idle';
let paletteOpenState = false;
const selectedModels = JSON.parse(localStorage.getItem('nexo.agentModels') || '{}');
const routingModes = JSON.parse(localStorage.getItem('nexo.routingModes') || '{}');
const lastConvCount = {};
const COWORK_MODES = {
  review: { label: 'Supervisar', title: 'SUPERVISIÓN', help: 'El segundo agente revisa el trabajo terminado y pide correcciones hasta aprobarlo.' },
  divide: { label: 'Repartir', title: 'REPARTO', help: 'Cada agente hace una parte con sus propios archivos y el principal las une.' },
  delegate: { label: 'Delegar', title: 'DELEGACIÓN', help: 'Tú decides qué parte hace el segundo agente mientras el principal hace el resto.' },
  parallel: { label: 'Comparar', title: 'COMPARACIÓN', help: 'El segundo agente propone otra solución y el principal toma lo mejor.' }
};
if (!COWORK_MODES[coworkMode]) coworkMode = 'divide';

// ---------- Avatar factory ----------
function mkAvatar(mount, props) {
  return window.NexoAvatar.create(mount, props);
}

// ---------- Nexo acompañante ----------
// Un solo Nexo blanco que vive encima de toda la app: sale del hero del
// inicio, salta en arco entre zonas (chat, editor, sidebar, barra de estado),
// se acopla al indicador de carga mientras el agente trabaja y celebra al
// terminar. Su posición se recalcula cada frame a partir de un ancla del DOM,
// así sigue al elemento aunque haga scroll o cambie el layout.
const companion = (() => {
  const SIZE = 46;
  const el = document.getElementById('nexo-companion');
  const inner = document.getElementById('nexo-companion-inner');
  const mount = document.getElementById('nexo-companion-mount');
  const bubble = document.getElementById('nexo-bubble');
  const ctrl = mkAvatar(mount, { size: SIZE, color: '#F2F1EC' });
  const ambience = window.NexoAvatar.attachAmbience(mount, ctrl, { idleCycle: true, hoverHappy: true, clickReact: true });
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IDLE_LINES = ['¿Te ayudo con algo?', 'Aquí sigo 👀', 'Todo en orden ✨', 'Pregúntame lo que sea', '¡Buen código!', 'Hidrátate 💧', 'Estoy atento'];
  const CLICK_LINES = ['¡Hola!', 'Jeje', '¡Eso hace cosquillas!', 'Soy Nexo 👋', '¿Trabajamos?'];
  const DONE_LINES = ['¡Listo!', '¡Terminado! ✨', 'Aquí está 🎉', 'Hecho'];

  let pos = null;
  let scale = 1;
  let anchor = null;
  let jump = null;
  let visible = false;
  let frame = null;
  let bubbleTimer = null;
  let visitTimer = null;
  let wanderTimer = null;
  let lastActivity = Date.now();
  let hovered = false;
  let busy = false;
  let lastTrail = 0;

  inner.addEventListener('mouseenter', () => { hovered = true; });
  inner.addEventListener('mouseleave', () => { hovered = false; });
  inner.addEventListener('click', () => {
    if (!busy && Math.random() < 0.6) say(CLICK_LINES[Math.floor(Math.random() * CLICK_LINES.length)], 1600);
  });

  function appRect() { return appEl.getBoundingClientRect(); }

  function isShown(target) {
    if (!target?.isConnected) return false;
    const rect = target.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && target.offsetParent !== null;
  }

  function insideScroller(target, rect) {
    const scroller = target.closest('.chat-messages, .conv-list, .content-scroll');
    if (!scroller) return true;
    const box = scroller.getBoundingClientRect();
    return rect.top >= box.top - 10 && rect.top <= box.bottom - 20;
  }

  function pointFor(spec) {
    if (spec.point) return { x: spec.point.x, y: spec.point.y, scale: spec.scale || 1 };
    const target = spec.el;
    if (!isShown(target)) return null;
    const rect = target.getBoundingClientRect();
    if (!spec.ignoreScroll && !insideScroller(target, rect)) return null;
    const app = appRect();
    const left = rect.left - app.left;
    const top = rect.top - app.top;
    const dx = spec.dx || 0;
    const dy = spec.dy || 0;
    let x;
    let y;
    switch (spec.place) {
      case 'dock': x = left + rect.width / 2 - SIZE / 2; y = top + rect.height / 2 - SIZE / 2; break;
      case 'top-left': x = left + 14 + dx; y = top - SIZE + 8 + dy; break;
      case 'left': x = left - SIZE - 6 + dx; y = top + dy; break;
      case 'right': x = left + rect.width + 8 + dx; y = top + dy; break;
      case 'inside-top-right': x = left + rect.width - SIZE - 14 + dx; y = top + 10 + dy; break;
      default: x = left + rect.width - SIZE - 22 + dx; y = top - SIZE + 8 + dy;
    }
    const maxX = app.width - SIZE - 4;
    const maxY = app.height - SIZE - 4;
    return { x: Math.max(76, Math.min(maxX, x)), y: Math.max(4, Math.min(maxY, y)), scale: spec.scale || 1 };
  }

  function homePerch() {
    if (!viewSession.classList.contains('active')) return null;
    if (chatModeActive() && !agentChat.hidden) {
      const run = chatSessionRun();
      const refs = run && messageRefs.get(run.message);
      if (refs?.thinking && isShown(refs.thinking.slot)) {
        const slotRect = refs.thinking.slot.getBoundingClientRect();
        if (insideScroller(refs.thinking.slot, slotRect)) return { el: refs.thinking.slot, place: 'dock', docked: true };
      }
      return { el: chatForm, place: 'top-right', dx: -150 };
    }
    const statusBar = document.querySelector('.status-bar');
    return { el: statusBar, place: 'top-right', dx: -40 };
  }

  function wanderSpots() {
    const spots = [];
    const lastAssistant = [...chatMessages.querySelectorAll('.chat-message.assistant')].pop();
    if (chatModeActive() && lastAssistant) spots.push({ el: lastAssistant, place: 'top-right', dx: 0, dy: 4 });
    const identity = document.getElementById('session-identity');
    if (!sessionSidebar.classList.contains('collapsed')) spots.push({ el: identity, place: 'top-right', dx: -6 });
    if (!explorerPanel.hidden) spots.push({ el: document.querySelector('.explorer-header'), place: 'inside-top-right', dx: -36, dy: 18 });
    if (!editorPane.hidden) spots.push({ el: document.querySelector('.editor-tabbar'), place: 'top-right', dx: -60, dy: 16 });
    spots.push({ el: document.querySelector('.session-header'), place: 'inside-top-right', dx: -420, dy: 4 });
    return spots.filter(spot => isShown(spot.el));
  }

  function setVisible(value) {
    visible = value;
    el.classList.toggle('visible', value);
    if (value && !frame) frame = requestAnimationFrame(tick);
  }

  function applyTransform() {
    el.style.transform = `translate(${pos.x}px, ${pos.y}px) scale(${scale})`;
    const app = appRect();
    el.classList.toggle('edge-right', pos.x > app.width - 150);
    el.classList.toggle('edge-left', pos.x < 140 && !el.classList.contains('edge-right'));
    el.classList.toggle('edge-top', pos.y < 70);
  }

  function dropTrail() {
    const dot = document.createElement('span');
    dot.className = 'nexo-trail';
    dot.style.left = `${pos.x + SIZE / 2}px`;
    dot.style.top = `${pos.y + SIZE * 0.7}px`;
    appEl.appendChild(dot);
    setTimeout(() => dot.remove(), 700);
  }

  function tick(now) {
    frame = null;
    if (!visible) return;
    const spec = anchor || homePerch();
    const target = spec && pointFor(spec);
    if (!target) {
      if (anchor && !anchor.keep) setAnchor(null);
      frame = requestAnimationFrame(tick);
      return;
    }
    if (!pos) { pos = { x: target.x, y: target.y }; scale = target.scale; }
    if (jump) {
      const t = Math.min(1, (now - jump.start) / jump.duration);
      const e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const distance = Math.hypot(target.x - jump.from.x, target.y - jump.from.y);
      const lift = Math.min(150, 36 + distance * 0.22);
      pos = {
        x: jump.from.x + (target.x - jump.from.x) * e,
        y: jump.from.y + (target.y - jump.from.y) * e - Math.sin(Math.PI * t) * lift
      };
      scale = jump.fromScale + (target.scale - jump.fromScale) * e;
      if (now - lastTrail > 45 && t < .92) { lastTrail = now; dropTrail(); }
      if (t >= 1) {
        jump = null;
        el.classList.remove('airborne');
        el.classList.add('landing');
        setTimeout(() => el.classList.remove('landing'), 450);
        const onLand = spec.onLand;
        if (spec.mood) ctrl.play(spec.mood);
        if (spec.say) say(spec.say, spec.sayFor);
        if (onLand) { spec.onLand = null; onLand(); }
      }
    } else {
      pos = { x: pos.x + (target.x - pos.x) * 0.3, y: pos.y + (target.y - pos.y) * 0.3 };
      scale += (target.scale - scale) * 0.3;
    }
    if (!visible || !pos) return;
    el.classList.toggle('docked', Boolean(spec.docked) && !jump);
    el.classList.toggle('idle', !jump && !spec.docked);
    applyTransform();
    frame = requestAnimationFrame(tick);
  }

  function setAnchor(spec) {
    anchor = spec;
    if (!visible || !pos) return;
    const target = spec ? pointFor(spec) : pointFor(homePerch() || {});
    if (!target) return;
    const distance = Math.hypot(target.x - pos.x, target.y - pos.y);
    if (distance < 24 || reduceMotion) {
      if (reduceMotion) { pos = { x: target.x, y: target.y }; scale = target.scale; }
      if (spec?.mood) ctrl.play(spec.mood);
      if (spec?.say) say(spec.say, spec.sayFor);
      return;
    }
    el.classList.toggle('flip', target.x < pos.x);
    el.classList.add('airborne');
    jump = { from: { ...pos }, fromScale: scale, start: performance.now(), duration: Math.min(950, 420 + distance * 0.55) };
    ctrl.play(spec?.jumpMood || 'excited');
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function say(text, ms = 2600) {
    if (!text || !visible) return;
    clearTimeout(bubbleTimer);
    bubble.textContent = text;
    bubble.classList.remove('show');
    void bubble.offsetWidth;
    bubble.classList.add('show');
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
  }

  function visit(target, { place = 'top-right', dx, dy, text, mood = 'curious', stay = 4200 } = {}) {
    if (!visible || busy || !isShown(target)) return;
    clearTimeout(visitTimer);
    setAnchor({ el: target, place, dx, dy, mood, say: text });
    visitTimer = setTimeout(() => { if (!busy) setAnchor(null); }, stay);
  }

  function scheduleWander() {
    clearTimeout(wanderTimer);
    wanderTimer = setTimeout(() => {
      scheduleWander();
      if (!visible || busy || hovered || document.hidden || paletteOpenState) return;
      if (Date.now() - lastActivity < 6000 || anchor) return;
      const spots = wanderSpots();
      if (!spots.length) return;
      const spot = spots[Math.floor(Math.random() * spots.length)];
      const line = Math.random() < 0.55 ? IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)] : '';
      visit(spot.el, { place: spot.place, dx: spot.dx, dy: spot.dy, text: line, mood: Math.random() < .5 ? 'curious' : 'playful', stay: 5200 + Math.random() * 3000 });
    }, 15000 + Math.random() * 12000);
  }
  scheduleWander();

  return {
    play(mood) { ctrl.play(mood); },
    say,
    visit,
    noteActivity() { lastActivity = Date.now(); },
    refresh() {
      const inSession = viewSession.classList.contains('active');
      if (!inSession) { if (!anchor?.keep) setVisible(false); return; }
      if (!visible) {
        setVisible(true);
        if (!pos) {
          const spot = pointFor(homePerch() || {});
          if (spot) { pos = { x: spot.x, y: spot.y - 60 }; scale = 1; }
        }
      }
      if (!anchor?.keep) setAnchor(anchor && !anchor.temporary ? anchor : null);
    },
    launchFromHero(agent) {
      if (!isShown(homeAvatarMount)) return;
      const hero = homeAvatarMount.getBoundingClientRect();
      const app = appRect();
      const heroScale = hero.width / SIZE;
      pos = { x: hero.left - app.left + hero.width / 2 - SIZE / 2, y: hero.top - app.top + hero.height / 2 - SIZE / 2 };
      scale = heroScale;
      jump = null;
      anchor = { point: { ...pos }, scale: heroScale, keep: true };
      homeAvatarMount.classList.add('handoff');
      setVisible(true);
      applyTransform();
      ctrl.play('happy');
      say(`¡Vamos con ${agent.name}!`, 1400);
      setTimeout(() => {
        anchor = null;
        homeAvatarMount.classList.remove('handoff');
        if (viewSession.classList.contains('active')) setAnchor(null);
        else setVisible(false);
      }, 640);
    },
    returnHome() {
      busy = false;
      ambience.setBusy(false);
      clearTimeout(visitTimer);
      if (!visible || !pos || reduceMotion) { setVisible(false); anchor = null; pos = null; return; }
      requestAnimationFrame(() => {
        if (!isShown(homeAvatarMount)) { setVisible(false); return; }
        const hero = homeAvatarMount.getBoundingClientRect();
        const app = appRect();
        homeAvatarMount.classList.add('handoff');
        setAnchor({
          point: { x: hero.left - app.left + hero.width / 2 - SIZE / 2, y: hero.top - app.top + hero.height / 2 - SIZE / 2 },
          scale: hero.width / SIZE, keep: true, mood: 'happy',
          onLand: () => {
            homeAvatarMount.classList.remove('handoff');
            homeAvatarCtrl.play('happy');
            anchor = null;
            pos = null;
            setVisible(false);
          }
        });
      });
    },
    onRunStart(run) {
      if (!chatRunsById.has(run.id)) return;
      busy = true;
      ambience.setBusy(true);
      clearTimeout(visitTimer);
      anchor = null;
      setAnchor(null);
      ctrl.play('thinking');
    },
    onRunEnd(run, ok, cancelled) {
      busy = false;
      ambience.setBusy(false);
      const refs = messageRefs.get(run.message);
      const card = refs?.card;
      const line = ok ? DONE_LINES[Math.floor(Math.random() * DONE_LINES.length)] : cancelled ? 'Detenido ✋' : 'Algo falló…';
      const mood = ok ? (Math.random() < .5 ? 'celebrate' : 'happy') : cancelled ? 'idle' : 'error';
      if (card && isShown(card)) {
        clearTimeout(visitTimer);
        setAnchor({ el: card, place: 'top-right', dx: 0, dy: 4, mood, say: line, temporary: true });
        visitTimer = setTimeout(() => setAnchor(null), 5200);
      } else {
        setAnchor(null);
        ctrl.play(mood);
        say(line);
      }
    }
  };
})();

function others(agentId) { return Object.keys(agents).filter(id => id !== agentId); }
function coworkCandidates(agentId) { return Object.keys(agents).filter(id => id !== agentId && id !== 'terminal'); }
function coworkActive() { return Boolean(coworkAgentId) && coworkAgentId !== currentAgentId; }
function paletteAgent() { return currentAgentId || lastAgentId; }

function preferredModel(agentId) {
  const value = selectedModels[agentId] || 'default';
  return /^[\w.+:() -]+$/.test(value) ? value : 'default';
}

function isComplexTask(text) {
  const normalized = text.toLowerCase();
  const technical = /\b(c[oó]digo|program|implement|debug|error|bug|refactor|arquitect|api|base de datos|sql|test|prueba|deploy|servidor|git|archivo|funci[oó]n|clase|script|terminal|docker|linux|javascript|typescript|python|php|css|html)\b/i;
  const deepWork = /\b(analiza|investiga|diseña|planifica|compara|audita|optimiza|seguridad|migraci[oó]n|importante|complej)\b/i;
  return technical.test(normalized) || deepWork.test(normalized) || normalized.length > 220 || normalized.split(/\s+/).length > 38;
}

function buildCoworkAssignment(mode, task) {
  const lower = task.toLowerCase();
  if (mode === 'review') return {
    label: 'revisión de riesgos y calidad',
    task: `Revisa esta tarea sin repetir su implementación. Detecta riesgos, omisiones y pruebas faltantes:\n${task}`
  };
  if (mode === 'delegate') {
    const delegated = coworkDelegate.trim();
    if (!delegated) return null;
    return { label: delegated, task: `Objetivo general, solo como contexto:\n${task}\n\nTu única subtarea:\n${delegated}` };
  }
  if (mode === 'parallel') return {
    label: 'alternativa independiente',
    task: `Objetivo general:\n${task}\n\nExplora exclusivamente una solución alternativa. No repitas el enfoque obvio: entrega decisiones, archivos y riesgos para compararla con la solución principal.`
  };

  if (!isComplexTask(task)) return {
    skip: true,
    label: 'tarea pequeña: Nexo evita activar un segundo agente para ahorrar tokens'
  };

  let specialty = 'mapea dependencias afectadas y diseña las pruebas mínimas de aceptación';
  if (/\b(test|prueba|coverage|cobertura)\b/.test(lower)) specialty = 'analiza casos límite, fixtures y fallos que las pruebas deben detectar';
  else if (/\b(ui|interfaz|css|html|frontend|responsive|accesibilidad)\b/.test(lower)) specialty = 'audita estados de interfaz, accesibilidad y comportamiento responsive';
  else if (/\b(api|backend|base de datos|sql|migraci[oó]n)\b/.test(lower)) specialty = 'analiza contratos, compatibilidad de datos y pruebas de integración';
  else if (/\b(error|bug|falla|no funciona|debug)\b/.test(lower)) specialty = 'aísla la causa probable y define una reproducción y pruebas de regresión';
  else if (/\b(seguridad|auth|permiso|token|credencial)\b/.test(lower)) specialty = 'audita amenazas, límites de confianza y pruebas de seguridad';
  return {
    label: specialty,
    task: `Objetivo general:\n${task}\n\nTu subtarea exclusiva, mientras el agente principal implementa:\n${specialty}. No implementes la solución principal ni repitas trabajo; devuelve solo hallazgos accionables.`
  };
}

function pickModel(agentId, tier, models = availableModels) {
  const ids = models.map(model => model.id);
  const firstMatch = patterns => ids.find(id => patterns.some(pattern => pattern.test(id)));

  if (agentId === 'codex') {
    return tier === 'power'
      ? firstMatch([/^gpt-6\.1-sol$/, /astra/i, /gpt-6/i]) || ids[0] || 'default'
      : firstMatch([/^gpt-5\.6-sol$/, /mini/i, /nano/i]) || ids.at(-1) || 'default';
  }
  if (agentId === 'antigravity') {
    return tier === 'power'
      ? firstMatch([/gemini-4.*-high$/i, /gemini-.*pro-high/i, /opus-.*high/i]) || 'default'
      : firstMatch([/gemini-.*flash-low$/i, /flash-medium/i, /sonnet-.*low/i]) || 'default';
  }
  if (agentId === 'claude') {
    return tier === 'power'
      ? firstMatch([/^opus$/, /opus/i]) || ids[0] || 'default'
      : firstMatch([/^sonnet$/, /sonnet/i, /fable/i]) || ids.at(-1) || 'default';
  }
  return 'default';
}

function smartModelForAgent(agentId, tier) {
  if (agentId === currentAgentId) return pickModel(agentId, tier);
  const defaults = {
    codex: { light: 'gpt-5.6-sol', power: 'gpt-6.1-sol' },
    antigravity: { light: 'gemini-3.8-flash-low', power: 'gemini-4-argon-high' },
    claude: { light: 'sonnet', power: 'opus' }
  };
  return defaults[agentId]?.[tier] || 'default';
}

function selectedTier(text = '') {
  const mode = routingModes[currentAgentId] || 'auto';
  if (mode === 'power' || mode === 'light') return mode;
  if (mode === 'manual') return null;
  return isComplexTask(text) ? 'power' : 'light';
}

function routeForPrompt(text) {
  const tier = selectedTier(text);
  if (!tier) return preferredModel(currentAgentId);
  return pickModel(currentAgentId, tier);
}

function stripTerminalCodes(data) {
  return data
    .replace(/\x1B\][^\x07]*(?:\x07|\x1B\\)/g, '')
    .replace(/\x1B(?:[@-_][0-?]*[ -\/]*[@-~]|\[[0-?]*[ -\/]*[@-~])/g, '')
    .replace(/[\x00-\x08\x0B-\x1F\x7F]/g, ' ');
}

function findAgentByInput(text) {
  const v = text.trim().toLowerCase();
  if (!v) return null;
  return Object.keys(agents).find(id => id === v || agents[id].cmd.toLowerCase() === v || agents[id].name.toLowerCase() === v) || null;
}

function groupLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return 'HOY';
  if (sameDay(d, yesterday)) return 'AYER';
  return 'ANTERIOR';
}

// ---------- Terminal setup ----------
const term = new Terminal({
  allowTransparency: false,
  theme: {
    background: '#09090A',
    foreground: '#C9C8C3',
    cursor: '#F2F1EC',
    cursorAccent: '#09090A',
    selectionBackground: 'rgba(255,255,255,0.14)',
    selectionForeground: '#F2F1EC',
    black: '#09090A',
    red: '#FF7A7A',
    green: '#8FE3B0',
    yellow: '#F2F1EC',
    blue: '#86CFE3',
    magenta: '#B9A8F4',
    cyan: '#8A8A85',
    white: '#C9C8C3',
    brightBlack: '#55554F',
    brightRed: '#FF9A9A',
    brightGreen: '#A9F0C6',
    brightYellow: '#F2F1EC',
    brightBlue: '#AEE3F0',
    brightMagenta: '#D3C7F8',
    brightCyan: '#A9A8A3',
    brightWhite: '#F2F1EC'
  },
  fontFamily: "'JetBrainsMono Nerd Font', 'JetBrains Mono', monospace",
  fontSize: 12,
  fontWeight: 'normal',
  fontWeightBold: 'bold',
  lineHeight: 1,
  letterSpacing: 0,
  cursorStyle: 'block',
  cursorBlink: false,
  scrollback: 10000
});

const fitAddon = new FitAddon.FitAddon();
term.loadAddon(fitAddon);
term.open(terminalHost);
fitAddon.fit();

// ---------- Chat (modo headless) + ciclo de vida de la PTY ----------
// El chat ya no teclea dentro del TUI del agente: cada mensaje lanza el CLI
// en modo headless (claude -p / codex exec / agy -p) con JSON en streaming y
// reanuda la misma conversación. La PTY solo se arranca al abrir "Terminal",
// reanudando la conversación que el chat haya creado.
const chatScrollBottom = document.getElementById('chat-scroll-bottom');
const chatAgentChip = document.getElementById('chat-agent-chip');
const chatModelChip = document.getElementById('chat-model-chip');
const chatRunsBySession = new Map();
const chatRunsById = new Map();
const chatVersionBySession = new Map();
const conversationBySession = new Map();
const ptyKeyBySession = new Map();
const terminalPromptSessions = new Set();

// ---------- Agentes en paralelo ----------
// Cada sesión recuerda dónde vive (conexión + proyecto) para poder volver a
// ella desde el rail aunque ahora estés en otro agente, otra carpeta u otro
// servidor. Un agente sigue trabajando aunque abras otro: aquí solo se
// observa su actividad (chat en curso o TUI pintando) para avisar al terminar.
const sessionContexts = new Map();
const ptyBusySessions = new Set();
const doneSessions = new Map();

function sessionBusy(sessionId) { return ptyBusySessions.has(sessionId) || chatRunsBySession.has(sessionId); }

function sessionInView(sessionId) {
  return sessionId === currentTerminalSessionId && viewSession.classList.contains('active');
}

function sessionWhere(context) {
  const connection = connections.find(c => c.id === context?.connectionId);
  const project = context?.projectId && context.projectId !== HOME_PROJECT.id ? projects.find(p => p.id === context.projectId) : null;
  return [connection ? connection.name : 'local', project?.name || (context?.projectPath ? context.projectPath.split('/').pop() : '')].filter(Boolean).join(' · ');
}

function backgroundSessions(agentId) {
  return [...sessionContexts].filter(([sessionId, context]) => context.agentId === agentId && !sessionInView(sessionId));
}

function refreshAgentActivity() {
  Object.keys(agents).forEach(id => {
    const entry = railControllers[id];
    if (!entry || id === 'terminal') return;
    const sessions = backgroundSessions(id);
    const working = sessions.filter(([sessionId]) => sessionBusy(sessionId));
    const finished = sessions.filter(([sessionId]) => doneSessions.has(sessionId) && !sessionBusy(sessionId));
    const state = working.length ? 'working' : finished.length ? 'done' : '';
    entry.btn.classList.toggle('is-working', state === 'working');
    entry.btn.classList.toggle('is-done', state === 'done');
    const failed = state === 'done' && finished.every(([sessionId]) => doneSessions.get(sessionId) === false);
    entry.btn.classList.toggle('is-failed', failed);
    entry.status.textContent = state === 'working' ? (working.length > 1 ? `trabajando ×${working.length}` : 'trabajando') : state === 'done' ? (failed ? 'error' : '¡terminé!') : '';
    const where = (working[0] || finished[0])?.[1];
    entry.btn.title = state ? `${agents[id].name} · ${state === 'working' ? 'trabajando' : failed ? 'terminó con error' : 'terminó'} (${sessionWhere(where)})` : agents[id].name;
    if (state !== entry.activity) {
      entry.activity = state;
      entry.ambience.setBusy(Boolean(state));
      entry.avatar.play(state === 'working' ? 'working' : state === 'done' ? (failed ? 'error' : 'happy') : 'idle');
    }
  });
  renderRailSelection();
}

let agentDoneBubbleTimer = null;
function showAgentDoneBubble(agentId, sessionId, ok) {
  const entry = railControllers[agentId];
  if (!entry) return;
  document.querySelector('.agent-done-bubble')?.remove();
  clearTimeout(agentDoneBubbleTimer);
  entry.btn.classList.remove('jump');
  void entry.btn.offsetWidth;
  entry.btn.classList.add('jump');
  const anchor = entry.btn.style.display === 'none' ? railHomeBtn : entry.btn;
  const rect = anchor.getBoundingClientRect();
  const bubble = document.createElement('button');
  bubble.type = 'button';
  bubble.className = `agent-done-bubble${ok ? '' : ' failed'}`;
  bubble.style.setProperty('--agent-color', agents[agentId].color);
  bubble.style.top = `${rect.top + rect.height / 2}px`;
  bubble.style.left = `${rect.right + 12}px`;
  const title = document.createElement('strong');
  title.textContent = ok ? '¡Terminé!' : 'Terminé con un error';
  const meta = document.createElement('small');
  meta.textContent = `${agents[agentId].name} · ${sessionWhere(sessionContexts.get(sessionId))}`;
  const hint = document.createElement('span');
  hint.textContent = 'Ver resultado →';
  bubble.append(title, meta, hint);
  bubble.addEventListener('click', () => { bubble.remove(); resumeAgentSession(sessionId); });
  document.body.appendChild(bubble);
  agentDoneBubbleTimer = setTimeout(() => {
    bubble.classList.add('leaving');
    setTimeout(() => bubble.remove(), 260);
  }, 7000);
}

function notifyAgentDone(sessionId, ok = true) {
  const context = sessionContexts.get(sessionId);
  if (!context || context.agentId === 'terminal') return;
  const unfocused = document.hidden || !document.hasFocus();
  if (sessionInView(sessionId) && !unfocused) return;
  if (!sessionInView(sessionId)) doneSessions.set(sessionId, ok);
  playSound(ok ? 'done' : 'error');
  showAgentDoneBubble(context.agentId, sessionId, ok);
  if (unfocused && 'Notification' in window) {
    try {
      const notice = new Notification(ok ? `${agents[context.agentId].name}: ¡terminé!` : `${agents[context.agentId].name} terminó con un error`, { body: sessionWhere(context), silent: true });
      notice.onclick = () => { window.focus(); resumeAgentSession(sessionId); };
    } catch {}
  }
}

window.electronAPI.onAgentActivity(({ sessionId, busy, done }) => {
  if (busy) ptyBusySessions.add(sessionId);
  else ptyBusySessions.delete(sessionId);
  if (busy) doneSessions.delete(sessionId);
  if (done) notifyAgentDone(sessionId, true);
  refreshAgentActivity();
});

// Vuelve a una sesión con su conexión y su proyecto, sin tocar las demás.
async function resumeAgentSession(sessionId) {
  const context = sessionContexts.get(sessionId);
  if (!context) return;
  if ((context.connectionId || null) !== (activeConnectionId || null)) {
    const result = await window.electronAPI.setActiveConnection(context.connectionId || null);
    connections = result?.connections || connections;
    activeConnectionId = result?.activeId ?? null;
    updateConnectionBadge();
  }
  currentProjectId = context.projectId;
  currentProjectPath = context.projectPath;
  buildHomeProjects();
  applyHomeLevel();
  const saved = conversationBySession.get(sessionId);
  openAgent(context.agentId, null, { conversation: saved ? { id: saved.id, title: saved.title } : null, sessionKey: sessionId });
}

function openAgentFromRail(agentId) {
  const sessions = backgroundSessions(agentId);
  const target = sessions.find(([sessionId]) => doneSessions.has(sessionId) && !sessionBusy(sessionId))
    || sessions.find(([sessionId]) => sessionBusy(sessionId));
  if (target) resumeAgentSession(target[0]);
  else openAgent(agentId);
}
const messageRefs = new WeakMap();
const typewriter = new WeakMap();
let typewriterFrame = null;
let thinkingTimer = null;
let chatStickToBottom = true;

const TOOL_LABELS = {
  shell: ['Ejecutando', 'Ejecutó'], read: ['Leyendo', 'Leyó'], edit: ['Editando', 'Editó'],
  search: ['Buscando', 'Buscó'], web: ['Consultando', 'Consultó'], plan: ['Planificando', 'Planificó'], other: ['Usando', 'Usó']
};
const TOOL_ICONS = {
  shell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 4 4-4 4M12 17h7"/></svg>',
  read: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h7l4 4V20.5H6V3.5Z"/><path d="M9.5 12h5M9.5 16h5"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/></svg>',
  web: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5Z"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 7 2 2 3-3M4 15l2 2 3-3M12 8h8M12 16h8"/></svg>',
  other: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-.5-.5-2.5 2.5-2.5Z"/></svg>'
};
const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg>';
const ICON_CHEVRON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>';
const ICON_EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5v10.5"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/></svg>';
const ICON_RETRY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/></svg>';

const THINKING_PHRASES = {
  start: ['Leyendo tu mensaje', 'Despertando al agente', 'Preparando el contexto', 'Abriendo el proyecto'],
  thinking: ['Pensando', 'Conectando ideas', 'Analizando el problema', 'Buscando el mejor enfoque', 'Ordenando las piezas', 'Evaluando opciones', 'Casi lo tengo'],
  shell: ['Ejecutando comandos', 'Revisando la salida', 'Probando en la terminal'],
  read: ['Leyendo archivos', 'Estudiando el código', 'Revisando el contexto'],
  edit: ['Escribiendo código', 'Aplicando cambios', 'Puliendo los detalles'],
  search: ['Buscando en el proyecto', 'Rastreando referencias', 'Explorando carpetas'],
  web: ['Consultando la web', 'Leyendo documentación'],
  plan: ['Planificando los pasos', 'Organizando las tareas'],
  other: ['Usando herramientas', 'Trabajando en ello'],
  writing: ['Redactando la respuesta', 'Dando formato', 'Escribiendo']
};
const PHASE_MOOD = { start: 'listening', thinking: 'thinking', shell: 'working', read: 'searching', edit: 'working', search: 'searching', web: 'searching', plan: 'thinking', other: 'working', writing: 'working' };

const CHAT_SUGGESTIONS = [
  { kind: 'read', text: 'Explícame cómo está organizado este proyecto' },
  { kind: 'search', text: 'Busca errores o malas prácticas en el código' },
  { kind: 'edit', text: 'Escribe pruebas para la parte más crítica' },
  { kind: 'shell', text: 'Resume los cambios pendientes en git' }
];

function chatCapable(agentId = currentAgentId) { return Boolean(agentId) && agentId !== 'terminal'; }
function chatModeActive() { return agentView === 'chat' && chatCapable(); }
function chatSessionRun(sessionId = currentTerminalSessionId) { return chatRunsBySession.get(sessionId) || null; }

function agentLaunchArgs(agentId, conversationId) {
  const agent = agents[agentId];
  let cmdArgs = agent.args ? [...agent.args] : [];
  const selectedModel = preferredModel(agentId);
  if (selectedModel !== 'default' && agentId !== 'terminal') cmdArgs = ['--model', selectedModel, ...cmdArgs];
  if (conversationId) {
    if (agentId === 'antigravity') cmdArgs.push('--conversation', conversationId);
    if (agentId === 'codex') cmdArgs.push('resume', conversationId);
    if (agentId === 'claude') cmdArgs.push('--resume', conversationId);
  }
  return cmdArgs;
}

function ensurePty(forceRestart = false) {
  if (!currentAgentId || !currentTerminalSessionId) return;
  const sessionId = currentTerminalSessionId;
  const conversationId = currentAgentId === 'terminal' ? '' : (currentConversationId || '');
  const key = `${conversationId}|${chatVersionBySession.get(sessionId) || 0}`;
  const previous = ptyKeyBySession.get(sessionId);
  const restart = forceRestart ? 'force' : (previous !== undefined && previous !== key && !ptyBusySessions.has(sessionId));
  if (forceRestart || !ptyBusySessions.has(sessionId)) ptyKeyBySession.set(sessionId, key);
  term.reset();
  const connectionId = sessionContexts.get(sessionId)?.connectionId ?? activeConnectionId ?? null;
  window.electronAPI.startAgent(agents[currentAgentId].cmd, agentLaunchArgs(currentAgentId, conversationId), currentProjectPath, sessionId, restart, connectionId);
  requestAnimationFrame(() => {
    fitAddon.fit();
    window.electronAPI.resizeTerminal(term.cols, term.rows, sessionId);
  });
}

function setAgentView(view) {
  const previous = agentView;
  agentView = view;
  localStorage.setItem('nexo.agentView', view);
  const showChat = view === 'chat' && chatCapable();
  terminalContainer.classList.toggle('chat-mode', showChat);
  agentChat.hidden = !showChat;
  terminalCopy.hidden = showChat;
  chatViewSwitch.hidden = !chatCapable();
  chatViewSwitch.querySelectorAll('button').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  if (!showChat) {
    if (currentAgentId) ensurePty();
    requestAnimationFrame(() => { fitAddon.fit(); term.focus(); });
  } else {
    if (previous === 'terminal' && terminalPromptSessions.has(currentTerminalSessionId)) refreshChatFromHistory();
    requestAnimationFrame(() => { chatInput.focus(); scrollChatToBottom(false); });
  }
  companion.refresh();
}

chatViewSwitch.addEventListener('click', event => {
  const view = event.target.closest('button')?.dataset.view;
  if (view && view !== agentView) setAgentView(view);
});

async function refreshChatFromHistory() {
  const sessionId = currentTerminalSessionId;
  const agentId = currentAgentId;
  let conversation = null;
  try { conversation = await findCurrentConversation(); } catch {}
  if (conversation && sessionId === currentTerminalSessionId && agentId === currentAgentId) {
    conversationBySession.set(sessionId, { id: conversation.id, title: conversation.title });
    await loadChatHistory(agentId, conversation, sessionId);
  }
}

function chatSessionMessages(sessionId = currentTerminalSessionId) {
  if (!chatBySession.has(sessionId)) chatBySession.set(sessionId, []);
  return chatBySession.get(sessionId);
}

function chatSessionAttachments(sessionId = currentTerminalSessionId) {
  if (!attachmentsBySession.has(sessionId)) attachmentsBySession.set(sessionId, []);
  return attachmentsBySession.get(sessionId);
}

function setChatAttachStatus(message, error = false) {
  chatAttachStatus.textContent = message || '';
  chatAttachStatus.hidden = !message;
  chatAttachStatus.classList.toggle('error', error);
}

function updateChatComposer() {
  const run = chatSessionRun() || (coworkFlow?.sessionId === currentTerminalSessionId ? coworkFlow : null);
  chatForm.classList.toggle('busy', Boolean(run));
  chatSend.disabled = !run && uploadingAttachments.has(currentTerminalSessionId);
  chatSend.title = run ? 'Detener la respuesta' : 'Enviar (↵)';
  chatSend.querySelector('.chat-send-label').textContent = run ? 'Detener' : 'Enviar';
  updateAlexaButton();
  if (!currentAgentId) return;
  const agent = agents[currentAgentId];
  chatAgentChip.innerHTML = '';
  const dot = document.createElement('i');
  chatAgentChip.append(dot, document.createTextNode(agent.name));
  const powerKey = { light: 'baja', auto: 'auto', power: 'alta', manual: 'manual' }[routingModes[currentAgentId] || 'auto'] || 'auto';
  chatModelChip.textContent = `${powerKey} · ${activeModel === 'default' ? 'predeterminado' : activeModel}`;
  chatInput.placeholder = run ? `${run === coworkFlow ? agents[run.guestId].name : agent.name} está trabajando… puedes ir escribiendo` : `Escribe a ${agent.name}…`;
}

function updateChatAgentState(state, ready) {
  activeAgentState = state || 'launching';
  activeAgentReady = activeAgentState === 'running' && Boolean(ready);
  chatAgentStateEl.hidden = true;
  updateChatComposer();
}

async function findCurrentConversation() {
  if (currentConversationId) return { id: currentConversationId, title: currentConversationTitle };
  const sessionId = currentTerminalSessionId;
  const agentId = currentAgentId;
  const firstPrompt = chatSessionMessages().find(message => message.role === 'user')?.text || '';
  if (!firstPrompt || !agentId || agentId === 'terminal') return null;
  const result = await window.electronAPI.listConversations(agentId);
  if (sessionId !== currentTerminalSessionId || agentId !== currentAgentId) return null;
  const normalize = value => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const prompt = normalize(firstPrompt);
  const startedAt = chatStartedAt.get(sessionId) || 0;
  const match = (result.conversations || []).find(item => {
    const title = normalize(item.title);
    const updatedAt = new Date(item.date).getTime();
    return title.length >= 3 && updatedAt >= startedAt - 60000
      && (prompt.startsWith(title.slice(0, 40)) || title.startsWith(prompt.slice(0, 40)));
  });
  if (!match) return null;
  currentConversationId = match.id;
  currentConversationTitle = match.title;
  updateSessionPath();
  return match;
}

chatAgentRetry.addEventListener('click', () => {
  if (!currentAgentId || currentAgentId === 'terminal') return;
  ensurePty(true);
});

function renderChatAttachments() {
  chatAttachments.replaceChildren();
  const files = chatSessionAttachments();
  chatAttachments.hidden = !files.length;
  for (const file of files) {
    const chip = document.createElement('div');
    chip.className = 'chat-attachment';
    chip.title = file.path;
    const icon = document.createElement('span'); icon.className = 'chat-attachment-icon'; icon.textContent = '⌁';
    const name = document.createElement('span'); name.className = 'chat-attachment-name'; name.textContent = file.name;
    const location = document.createElement('span'); location.className = 'chat-attachment-location'; location.textContent = file.remote ? 'SFTP' : 'LOCAL';
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×'; remove.title = `Quitar ${file.name}`;
    remove.addEventListener('click', () => {
      const index = files.indexOf(file);
      if (index >= 0) files.splice(index, 1);
      renderChatAttachments();
    });
    chip.append(icon, name, location, remove);
    chatAttachments.appendChild(chip);
  }
}

async function stageChatFiles(filePaths) {
  const files = [...new Set((filePaths || []).filter(Boolean))].slice(0, 20);
  if (!files.length || !currentTerminalSessionId) return;
  const sessionId = currentTerminalSessionId;
  const connectionId = activeConnectionId;
  if (uploadingAttachments.has(sessionId)) { setChatAttachStatus('Espera a que termine la subida actual.'); return; }
  uploadingAttachments.add(sessionId);
  setChatAttachStatus(connectionId ? `Subiendo ${files.length} archivo(s) por SFTP…` : `Añadiendo ${files.length} archivo(s)…`);
  updateChatComposer();
  try {
    const paths = connectionId
      ? await window.electronAPI.uploadFilesToConnection(files, connectionId)
      : { paths: files };
    if (paths.error || !paths.paths?.length) throw new Error(paths.error || 'No se pudieron adjuntar los archivos.');
    const staged = chatSessionAttachments(sessionId);
    paths.paths.forEach((filePath, index) => {
      if (staged.some(item => item.path === filePath)) return;
      staged.push({ path: filePath, name: files[index].split(/[\\/]/).pop(), remote: Boolean(connectionId) });
    });
    if (currentTerminalSessionId === sessionId) {
      renderChatAttachments();
      setChatAttachStatus(connectionId ? 'Archivos listos en el servidor. Se enviarán con tu mensaje.' : 'Archivos listos. Se enviarán con tu mensaje.');
      chatInput.focus();
      companion.say(`${paths.paths.length} archivo(s) listos 📎`);
    }
  } catch (error) {
    if (currentTerminalSessionId === sessionId) setChatAttachStatus(error.message, true);
  } finally {
    uploadingAttachments.delete(sessionId);
    if (currentTerminalSessionId === sessionId) updateChatComposer();
  }
}

async function chooseChatFiles() {
  const paths = await window.electronAPI.selectFile();
  await stageChatFiles(paths);
}

chatAttach.addEventListener('click', chooseChatFiles);
window.electronAPI.onFilesDropped(stageChatFiles);
function hideChatDropZone() {
  chatDragDepth = 0;
  chatDropZone.hidden = true;
  agentChat.classList.remove('drag-over');
}
agentChat.addEventListener('dragenter', event => {
  if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
  event.preventDefault();
  chatDragDepth++;
  chatDropZone.hidden = false;
  agentChat.classList.add('drag-over');
});
agentChat.addEventListener('dragover', event => {
  if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
agentChat.addEventListener('dragleave', () => {
  chatDragDepth = Math.max(0, chatDragDepth - 1);
  if (!chatDragDepth) hideChatDropZone();
});
agentChat.addEventListener('drop', event => { event.preventDefault(); hideChatDropZone(); });

// ---------- Render de mensajes ----------
function prepareChatMarkdown(value) {
  const lines = String(value).split('\n');
  const output = [];
  let fenced = false;
  let boxTable = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (boxTable) { output.push('```'); boxTable = false; }
      fenced = !fenced;
      output.push(line);
      continue;
    }
    const tableLine = !fenced && /^\s*[┌┬┐├┼┤│└┴┘─]/u.test(line);
    if (tableLine && !boxTable) { output.push('```text'); boxTable = true; }
    if (!tableLine && boxTable) { output.push('```'); boxTable = false; }
    output.push(line);
  }
  if (boxTable || fenced) output.push('```');
  return output.join('\n');
}

function renderMarkdownInto(el, text) {
  if (window.marked?.parse && window.DOMPurify?.sanitize) {
    const html = window.marked.parse(prepareChatMarkdown(text), { gfm: true, breaks: false });
    el.innerHTML = window.DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['img', 'video', 'audio', 'iframe', 'style', 'form', 'input', 'button'],
      FORBID_ATTR: ['style']
    });
  } else {
    el.textContent = text;
  }
  el.querySelectorAll('pre').forEach(pre => {
    const wrapper = document.createElement('div');
    wrapper.className = 'code-block';
    const head = document.createElement('div');
    head.className = 'code-head';
    const language = (pre.querySelector('code')?.className.match(/language-([\w+-]+)/) || [])[1] || 'código';
    const label = document.createElement('span'); label.textContent = language;
    const copy = document.createElement('button');
    copy.type = 'button'; copy.className = 'code-copy'; copy.textContent = 'Copiar';
    copy.addEventListener('click', () => copyText(pre.innerText, copy, 'Copiar'));
    head.append(label, copy);
    pre.replaceWith(wrapper);
    wrapper.append(head, pre);
  });
}

async function copyText(text, button, idleLabel) {
  try {
    await navigator.clipboard.writeText(text);
    button.classList.add('copied');
    const labelNode = button.querySelector('span') || button;
    const previous = labelNode.textContent;
    labelNode.textContent = 'Copiado';
    setTimeout(() => { button.classList.remove('copied'); labelNode.textContent = idleLabel || previous; }, 1300);
  } catch {}
}

function messageText(message) {
  if (message.role !== 'assistant' || !message.segments) return message.text || '';
  return message.segments.filter(seg => seg.type === 'text').map(seg => seg.text).join('\n\n').trim() || message.text || '';
}

function formatClock(at) {
  return at ? new Date(at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '';
}

function formatDuration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

function messageAgent(message) {
  return agents[message.agentId] || agents[currentAgentId] || agents.claude;
}

function chatActionButton(icon, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chat-action';
  button.innerHTML = icon;
  const span = document.createElement('span'); span.textContent = label;
  button.appendChild(span);
  button.addEventListener('click', () => onClick(button));
  return button;
}

function createChatCard(message) {
  const card = document.createElement('article');
  card.className = `chat-message ${message.role}`;
  const head = document.createElement('div');
  head.className = 'chat-msg-head';
  const name = document.createElement('span'); name.className = 'chat-msg-name';
  const time = document.createElement('span'); time.className = 'chat-msg-time'; time.textContent = formatClock(message.at || message.startedAt);

  if (message.role === 'user') {
    name.textContent = 'TÚ';
    head.append(time, name);
    const bubble = document.createElement('div');
    bubble.className = 'chat-user-bubble';
    const body = document.createElement('div');
    body.className = 'chat-message-body';
    renderMarkdownInto(body, message.text);
    bubble.appendChild(body);
    if (message.files?.length) {
      const files = document.createElement('div'); files.className = 'chat-msg-files';
      message.files.forEach(file => {
        const chip = document.createElement('span'); chip.className = 'chat-msg-file'; chip.textContent = `⌁ ${file.name}`; chip.title = file.path;
        files.appendChild(chip);
      });
      bubble.appendChild(files);
    }
    const actions = document.createElement('div'); actions.className = 'chat-msg-actions';
    actions.appendChild(chatActionButton(ICON_COPY, 'Copiar', button => copyText(message.text, button, 'Copiar')));
    card.append(head, bubble, actions);
    return card;
  }

  const agent = messageAgent(message);
  card.style.setProperty('--msg-color', agent.color);
  const avatar = document.createElement('span'); avatar.className = 'chat-msg-avatar'; avatar.appendChild(document.createElement('i'));
  name.textContent = agent.name.toUpperCase();
  head.append(avatar, name);
  if (message.cowork) {
    card.classList.add('cowork');
    const badge = document.createElement('span'); badge.className = 'chat-msg-badge';
    badge.textContent = coworkBadge(message);
    head.appendChild(badge);
  }
  head.appendChild(time);
  const body = document.createElement('div');
  body.className = 'chat-assistant-body';
  const segments = document.createElement('div');
  segments.className = 'chat-segments';
  body.appendChild(segments);
  card.append(head, body);
  messageRefs.set(message, { card, body, segments, thinking: null, footer: null, segmentCount: -1 });
  paintAssistant(message, true);
  return card;
}

function toolLabel(seg) {
  const pair = TOOL_LABELS[seg.kind] || TOOL_LABELS.other;
  if (seg.kind === 'other' && seg.name) return seg.status === 'running' ? `Usando ${seg.name}` : seg.name;
  return seg.status === 'running' ? pair[0] : pair[1];
}

function buildToolNode(seg) {
  const node = document.createElement('div');
  node.className = `chat-tool ${seg.status}${seg.open ? ' open' : ''}`;
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'chat-tool-row';
  const icon = document.createElement('span'); icon.className = 'chat-tool-icon'; icon.innerHTML = TOOL_ICONS[seg.kind] || TOOL_ICONS.other;
  const label = document.createElement('span'); label.className = 'chat-tool-label'; label.textContent = toolLabel(seg);
  const detail = document.createElement('span'); detail.className = 'chat-tool-detail'; detail.textContent = seg.detail || seg.name || ''; detail.title = seg.detail || '';
  const status = document.createElement('span'); status.className = 'chat-tool-status';
  status.innerHTML = seg.status === 'done' ? ICON_CHECK : seg.status === 'error' ? ICON_X : '';
  row.append(icon, label, detail, status);
  if (seg.output) {
    const chevron = document.createElement('span'); chevron.className = 'chat-tool-chevron'; chevron.innerHTML = ICON_CHEVRON;
    row.appendChild(chevron);
    const output = document.createElement('pre'); output.className = 'chat-tool-output'; output.textContent = seg.output;
    row.addEventListener('click', () => { seg.open = !seg.open; node.classList.toggle('open', seg.open); });
    node.append(row, output);
  } else {
    row.disabled = true;
    row.style.cursor = 'default';
    node.appendChild(row);
  }
  return node;
}

function buildToolGroup(message, tools) {
  const group = document.createElement('div');
  group.className = 'chat-tools';
  const limit = 5;
  const collapsed = tools.length > limit && !message.toolsExpanded;
  if (collapsed) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'chat-tools-more';
    more.textContent = `+ ${tools.length - limit + 1} acciones anteriores`;
    more.addEventListener('click', () => { message.toolsExpanded = true; paintAssistant(message, true); });
    group.appendChild(more);
  }
  (collapsed ? tools.slice(-(limit - 1)) : tools).forEach(seg => group.appendChild(buildToolNode(seg)));
  return group;
}

function paintTextSegment(el, seg, final) {
  const state = typewriter.get(seg) || { shown: final ? seg.text.length : 0, painted: -1, lastPaint: 0 };
  if (final) state.shown = seg.text.length;
  typewriter.set(seg, state);
  if (state.painted !== state.shown) {
    renderMarkdownInto(el, seg.text.slice(0, state.shown));
    state.painted = state.shown;
  }
  el.classList.toggle('streaming', !final && state.shown >= 0);
}

function paintAssistant(message, structural = false) {
  const refs = messageRefs.get(message);
  if (!refs) return;
  const running = message.status === 'running';
  if (structural || refs.segmentCount !== message.segments?.length) {
    refs.segments.replaceChildren();
    refs.textEls = [];
    const segments = message.segments || [{ type: 'text', text: message.text || '' }];
    let toolBuffer = [];
    const flushTools = () => {
      if (!toolBuffer.length) return;
      refs.segments.appendChild(buildToolGroup(message, toolBuffer));
      toolBuffer = [];
    };
    segments.forEach((seg, index) => {
      if (seg.type === 'tool') { toolBuffer.push(seg); return; }
      flushTools();
      // Elemento nuevo: lo pintado en la tarjeta anterior (p. ej. antes de
      // cambiar de agente) no cuenta para este.
      const painted = typewriter.get(seg);
      if (painted) painted.painted = -1;
      const textEl = document.createElement('div');
      textEl.className = 'chat-message-body chat-text';
      refs.segments.appendChild(textEl);
      refs.textEls.push({ el: textEl, seg, last: index === segments.length - 1 });
    });
    flushTools();
    refs.segmentCount = message.segments?.length ?? -1;
  }
  (refs.textEls || []).forEach(({ el, seg, last }) => {
    paintTextSegment(el, seg, !running);
    el.classList.toggle('streaming', running && last);
  });

  if (running && !refs.thinking) {
    refs.thinking = buildThinkingIndicator();
    if (message.cowork) {
      refs.thinking.el.classList.add('cowork-thinking');
      refs.thinking.phrase.textContent = message.coworkMode === 'review' ? 'Supervisando' : 'Trabajando en paralelo';
      refs.thinking.phrase.classList.add('in');
      refs.thinking.detail.textContent = message.coworkLabel || '';
    }
    refs.body.appendChild(refs.thinking.el);
  } else if (!running && refs.thinking) {
    refs.thinking.el.remove();
    refs.thinking = null;
  }
  if (refs.thinking) refs.body.appendChild(refs.thinking.el);

  refs.errorEl?.remove();
  refs.errorEl = null;
  if (message.status === 'error' || message.status === 'cancelled') {
    const error = document.createElement('div');
    error.className = `chat-error${message.status === 'cancelled' ? ' cancelled' : ''}`;
    const text = document.createElement('span'); text.textContent = message.error || 'El agente no pudo responder.';
    error.appendChild(text);
    if (message.status === 'error' && !message.cowork) {
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Reintentar';
      retry.addEventListener('click', () => retryMessage(message));
      error.appendChild(retry);
    }
    refs.body.appendChild(error);
    refs.errorEl = error;
  }

  if (!running && !refs.footer) {
    const actions = document.createElement('div'); actions.className = 'chat-msg-actions';
    actions.appendChild(chatActionButton(ICON_COPY, 'Copiar', button => copyText(messageText(message), button, 'Copiar')));
    if (message.startedAt && message.endedAt) {
      const duration = document.createElement('span'); duration.className = 'chat-msg-duration';
      duration.textContent = `respondió en ${formatDuration(message.endedAt - message.startedAt)}`;
      actions.appendChild(duration);
    }
    refs.body.appendChild(actions);
    refs.footer = actions;
    attachRemoteDownloads(message, refs);
  }
  if (running) scheduleTypewriter();
}

// ---------- Descargas SFTP desde el chat ----------
// Si el agente trabaja por SSH y menciona archivos (un Excel, un PDF…), se
// muestran como chips para bajarlos por SFTP a la carpeta de la conexión.
function messageFileCandidates(message) {
  const texts = [messageText(message)];
  (message.segments || []).forEach(seg => {
    if (seg.type !== 'tool' || seg.kind !== 'edit') return;
    [seg.detail, seg.output].filter(Boolean).forEach(value =>
      String(value).split(/\n|, /).forEach(line => texts.push(`\`${line.replace(/^[+~−-]\s+/, '').trim()}\``)));
  });
  return window.downloadablePaths ? window.downloadablePaths(texts.join('\n')) : [];
}

let remoteDownloadQueue = Promise.resolve();
function attachRemoteDownloads(message, refs) {
  const connectionId = activeConnectionId;
  if (!connectionId || message.status === 'running') return;
  const cwd = currentProjectPath;
  const render = files => {
    if (!files?.length) return;
    refs.downloads?.remove();
    refs.downloads = buildDownloadChips(files, connectionId);
    refs.body.insertBefore(refs.downloads, refs.footer);
  };
  if (message.remoteDownloads?.connectionId === connectionId) { render(message.remoteDownloads.files); return; }
  const candidates = messageFileCandidates(message);
  if (!candidates.length) return;
  remoteDownloadQueue = remoteDownloadQueue.then(async () => {
    const result = await window.electronAPI.checkRemoteDownloads({ connectionId, remotePaths: candidates, cwd });
    message.remoteDownloads = { connectionId, files: result?.files || [] };
    if (activeConnectionId === connectionId) render(message.remoteDownloads.files);
  }).catch(() => {});
}

function shortDir(dir) {
  return String(dir || '').replace(/^\/home\/[^/]+/, '~');
}

function buildDownloadChips(files, connectionId) {
  const box = document.createElement('div');
  box.className = 'chat-downloads';
  const head = document.createElement('div'); head.className = 'chat-downloads-head';
  const title = document.createElement('span'); title.textContent = 'ARCHIVOS EN EL SERVIDOR';
  const dirButton = document.createElement('button'); dirButton.type = 'button'; dirButton.className = 'chat-downloads-dir';
  const paintDir = dir => {
    dirButton.textContent = dir ? `→ ${shortDir(dir)}` : 'elegir carpeta';
    dirButton.title = dir ? `Se guardan en ${dir}. Clic para cambiar.` : 'Elige dónde guardar las descargas de esta conexión';
  };
  window.electronAPI.getDownloadDir(connectionId).then(result => paintDir(result?.dir));
  dirButton.addEventListener('click', async () => {
    const result = await window.electronAPI.pickDownloadDir(connectionId);
    if (result?.dir) { paintDir(result.dir); syncDownloadDirLabels(connectionId, result.dir); }
  });
  head.append(title, dirButton);
  box.appendChild(head);

  const list = document.createElement('div'); list.className = 'chat-downloads-list';
  files.forEach(file => list.appendChild(buildDownloadChip(file, connectionId, paintDir)));
  box.appendChild(list);
  box.dataset.connectionId = connectionId;
  box.paintDir = paintDir;
  return box;
}

function syncDownloadDirLabels(connectionId, dir) {
  document.querySelectorAll('.chat-downloads').forEach(box => {
    if (box.dataset.connectionId === connectionId) box.paintDir?.(dir);
  });
}

function buildDownloadChip(file, connectionId, paintDir) {
  const name = file.path.split('/').pop();
  const chip = document.createElement('div'); chip.className = 'chat-download';
  const main = document.createElement('button'); main.type = 'button'; main.className = 'chat-download-main';
  main.title = `${file.path}\nClic: descargar a tu PC`;
  const icon = document.createElement('span'); icon.className = 'chat-download-icon'; icon.innerHTML = ICON_DOWNLOAD;
  const label = document.createElement('span'); label.className = 'chat-download-name'; label.textContent = name;
  const state = document.createElement('span'); state.className = 'chat-download-state'; state.textContent = 'DESCARGAR';
  main.append(icon, label, state);
  chip.appendChild(main);

  if (window.previewKind?.(name)) {
    const preview = document.createElement('button'); preview.type = 'button'; preview.className = 'chat-download-preview';
    preview.innerHTML = ICON_EYE; preview.title = 'Vista previa';
    preview.addEventListener('click', () => openFilePreview(file, connectionId, () => main.click()));
    chip.appendChild(preview);
  }

  let localPath = null;
  const reveal = document.createElement('button'); reveal.type = 'button'; reveal.className = 'chat-download-reveal';
  reveal.textContent = 'carpeta'; reveal.title = 'Mostrar en la carpeta'; reveal.hidden = true;
  reveal.addEventListener('click', () => localPath && window.electronAPI.openDownload(localPath, true));
  chip.appendChild(reveal);

  main.addEventListener('click', async event => {
    if (chip.classList.contains('busy')) return;
    if (localPath && !event.shiftKey) { window.electronAPI.openDownload(localPath); return; }
    chip.classList.add('busy'); chip.classList.remove('error');
    state.textContent = 'BAJANDO…';
    const result = await window.electronAPI.downloadFromConnection({
      connectionId, remotePaths: [file.path], chooseDir: event.shiftKey
    });
    chip.classList.remove('busy');
    if (result?.cancelled) { state.textContent = localPath ? 'ABRIR' : 'DESCARGAR'; return; }
    if (result?.error || !result?.files?.length) {
      chip.classList.add('error');
      state.textContent = 'ERROR';
      main.title = result?.error || 'No se pudo descargar.';
      return;
    }
    localPath = result.files[0];
    if (result.dir) { paintDir(result.dir); syncDownloadDirLabels(connectionId, result.dir); }
    chip.classList.add('done');
    state.textContent = 'ABRIR';
    main.title = `Guardado en ${localPath}\nClic: abrir · Shift+clic: descargar en otra carpeta`;
    reveal.hidden = false;
    companion.say(`${localPath.split('/').pop()} descargado ⤓`);
  });
  return chip;
}

// ---------- Vista previa de archivos del servidor ----------
let filePreview = null;
let filePreviewToken = 0;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function ensureFilePreview() {
  if (filePreview) return filePreview;
  const overlay = document.createElement('div'); overlay.className = 'file-preview-overlay';
  overlay.innerHTML = `
    <div class="file-preview-panel" role="dialog" aria-modal="true">
      <header class="file-preview-header">
        <span class="file-preview-kind"></span>
        <div class="file-preview-title"><strong></strong><span></span></div>
        <button type="button" class="file-preview-download">${ICON_DOWNLOAD}<span>Descargar</span></button>
        <button type="button" class="file-preview-close" title="Cerrar (Esc)">✕</button>
      </header>
      <div class="file-preview-body"></div>
    </div>`;
  document.body.appendChild(overlay);
  const refs = {
    overlay,
    kind: overlay.querySelector('.file-preview-kind'),
    name: overlay.querySelector('.file-preview-title strong'),
    meta: overlay.querySelector('.file-preview-title span'),
    download: overlay.querySelector('.file-preview-download'),
    body: overlay.querySelector('.file-preview-body'),
    onDownload: null
  };
  overlay.addEventListener('mousedown', event => { if (event.target === overlay) closeFilePreview(); });
  overlay.querySelector('.file-preview-close').addEventListener('click', closeFilePreview);
  refs.download.addEventListener('click', () => { const run = refs.onDownload; closeFilePreview(); run?.(); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && overlay.classList.contains('active')) { event.preventDefault(); event.stopPropagation(); closeFilePreview(); }
  }, true);
  filePreview = refs;
  return refs;
}

function closeFilePreview() {
  if (!filePreview) return;
  filePreviewToken++;
  filePreview.overlay.classList.remove('active');
  filePreview.body.replaceChildren();
}

const PREVIEW_LABELS = { image: 'IMAGEN', pdf: 'PDF', sheet: 'HOJA DE CÁLCULO', document: 'DOCUMENTO', table: 'TABLA', markdown: 'MARKDOWN', html: 'HTML', text: 'TEXTO', audio: 'AUDIO', video: 'VÍDEO', archive: 'COMPRIMIDO' };

async function openFilePreview(file, connectionId, onDownload) {
  const refs = ensureFilePreview();
  const token = ++filePreviewToken;
  const name = file.path.split('/').pop();
  const kind = window.previewKind(name);
  refs.onDownload = onDownload;
  refs.kind.textContent = PREVIEW_LABELS[kind] || 'ARCHIVO';
  refs.name.textContent = name;
  refs.meta.textContent = shortDir(file.path);
  refs.meta.title = file.path;
  const loading = document.createElement('div'); loading.className = 'file-preview-loading';
  loading.innerHTML = `<span class="file-preview-spinner"></span><span>${['sheet', 'document'].includes(kind) ? 'Trayendo y convirtiendo el archivo…' : 'Trayendo el archivo del servidor…'}</span>`;
  refs.body.replaceChildren(loading);
  refs.overlay.classList.add('active');

  const result = await window.electronAPI.previewRemoteFile({ connectionId, remotePath: file.path });
  if (token !== filePreviewToken) return;
  if (result?.size != null) refs.meta.textContent = `${shortDir(file.path)} · ${formatBytes(result.size)}`;
  refs.body.replaceChildren(result?.error ? previewMessage(result.error) : renderFilePreview(result));
}

function previewMessage(text) {
  const box = document.createElement('div'); box.className = 'file-preview-message';
  box.textContent = text;
  return box;
}

function previewNote(text) {
  const note = document.createElement('div'); note.className = 'file-preview-note';
  note.textContent = text;
  return note;
}

function renderFilePreview(result) {
  const wrap = document.createElement('div'); wrap.className = `file-preview-content kind-${result.kind}`;
  if (result.converted) wrap.appendChild(previewNote('Vista convertida con LibreOffice; el formato puede variar un poco respecto al original.'));
  if (result.truncated) wrap.appendChild(previewNote(`Se muestran solo los primeros ${formatBytes(result.text.length)}.`));
  if (result.kind === 'image') {
    const img = document.createElement('img'); img.src = result.url; img.alt = result.name;
    wrap.appendChild(img);
  } else if (result.kind === 'pdf') {
    const frame = document.createElement('iframe'); frame.src = result.url; frame.title = result.name;
    wrap.appendChild(frame);
  } else if (result.kind === 'html') {
    // Sin permisos: el HTML se ve pero no puede ejecutar scripts.
    const frame = document.createElement('iframe'); frame.setAttribute('sandbox', ''); frame.src = result.url; frame.title = result.name;
    wrap.appendChild(frame);
  } else if (result.kind === 'audio' || result.kind === 'video') {
    const media = document.createElement(result.kind); media.src = result.url; media.controls = true;
    wrap.appendChild(media);
  } else if (result.kind === 'table') {
    const rows = window.parseDelimited(result.text, /\.tsv$/i.test(result.name) ? '\t' : ',');
    const scroller = document.createElement('div'); scroller.className = 'file-preview-table';
    const table = document.createElement('table');
    rows.forEach((row, index) => {
      const tr = document.createElement('tr');
      const num = document.createElement(index ? 'td' : 'th'); num.className = 'row-num'; num.textContent = index ? index : '';
      tr.appendChild(num);
      row.forEach(value => { const cell = document.createElement(index ? 'td' : 'th'); cell.textContent = value; tr.appendChild(cell); });
      table.appendChild(tr);
    });
    scroller.appendChild(table);
    wrap.appendChild(scroller);
    if (rows.length >= 500) wrap.appendChild(previewNote('Se muestran las primeras 500 filas.'));
  } else if (result.kind === 'markdown') {
    const article = document.createElement('div'); article.className = 'file-preview-markdown chat-text';
    renderMarkdownInto(article, result.text);
    wrap.appendChild(article);
  } else if (result.kind === 'archive') {
    const list = document.createElement('div'); list.className = 'file-preview-archive';
    result.entries.forEach(entry => {
      const row = document.createElement('div'); row.textContent = entry;
      if (entry.endsWith('/')) row.className = 'dir';
      list.appendChild(row);
    });
    wrap.appendChild(previewNote(`${result.total} elemento(s) dentro del archivo${result.total > result.entries.length ? `; se muestran los primeros ${result.entries.length}` : ''}.`));
    wrap.appendChild(list);
  } else {
    let text = result.text;
    if (/\.json$/i.test(result.name) && !result.truncated) { try { text = JSON.stringify(JSON.parse(text), null, 2); } catch {} }
    const pre = document.createElement('pre'); pre.className = 'file-preview-text'; pre.textContent = text;
    wrap.appendChild(pre);
  }
  return wrap;
}

function scheduleTypewriter() {
  if (typewriterFrame) return;
  typewriterFrame = requestAnimationFrame(stepTypewriter);
}

function stepTypewriter(now) {
  typewriterFrame = null;
  let pending = false;
  for (const message of chatSessionMessages()) {
    if (message.role !== 'assistant' || message.status !== 'running') continue;
    const refs = messageRefs.get(message);
    if (!refs?.textEls) continue;
    for (const { el, seg } of refs.textEls) {
      const state = typewriter.get(seg) || { shown: 0, painted: -1, lastPaint: 0 };
      typewriter.set(seg, state);
      const remaining = seg.text.length - state.shown;
      if (remaining <= 0) continue;
      pending = true;
      state.shown += Math.max(2, Math.ceil(remaining / 14));
      if (now - state.lastPaint > 45) {
        state.lastPaint = now;
        renderMarkdownInto(el, seg.text.slice(0, state.shown));
        state.painted = state.shown;
        keepChatPinned();
      }
    }
  }
  if (pending) scheduleTypewriter();
}

function buildThinkingIndicator() {
  const el = document.createElement('div');
  el.className = 'chat-thinking';
  el.innerHTML = '<div class="thinking-slot"></div><div class="thinking-copy"><div class="thinking-line"><span class="thinking-phrase"></span><span class="thinking-dots"><i></i><i></i><i></i></span></div><div class="thinking-meta"><span class="thinking-time">0 s</span><span class="thinking-detail"></span></div></div>';
  return { el, slot: el.querySelector('.thinking-slot'), phrase: el.querySelector('.thinking-phrase'), time: el.querySelector('.thinking-time'), detail: el.querySelector('.thinking-detail') };
}

function nextPhrase(run) {
  const pool = THINKING_PHRASES[run.phase] || THINKING_PHRASES.thinking;
  if (run.phrasePhase !== run.phase) { run.phrasePhase = run.phase; run.phraseIndex = 0; }
  else run.phraseIndex = (run.phraseIndex + 1) % pool.length;
  return pool[run.phraseIndex];
}

function refreshThinking(run, rotate = false) {
  const refs = messageRefs.get(run.message);
  const thinking = refs?.thinking;
  if (!thinking) return;
  thinking.time.textContent = formatDuration(Date.now() - run.message.startedAt);
  thinking.detail.textContent = run.detail || '';
  if (rotate || !thinking.phrase.textContent || run.phaseChanged) {
    run.phaseChanged = false;
    const text = nextPhrase(run);
    if (!thinking.phrase.textContent) {
      thinking.phrase.textContent = text;
      thinking.phrase.classList.add('in');
    } else {
      thinking.phrase.classList.remove('in');
      thinking.phrase.classList.add('out');
      setTimeout(() => {
        thinking.phrase.textContent = text;
        thinking.phrase.classList.remove('out');
        void thinking.phrase.offsetWidth;
        thinking.phrase.classList.add('in');
      }, 260);
    }
  }
}

function ensureThinkingTimer() {
  if (thinkingTimer) return;
  let tick = 0;
  thinkingTimer = setInterval(() => {
    tick += 1;
    const run = chatSessionRun();
    if (!chatRunsById.size && !coworkPending) { clearInterval(thinkingTimer); thinkingTimer = null; return; }
    if (run) refreshThinking(run, tick % 3 === 0);
    for (const guest of chatRunsById.values()) if (guest.guest && guest.sessionId === currentTerminalSessionId) refreshThinking(guest, tick % 3 === 0);
    const coworkThinking = coworkPending && messageRefs.get(coworkPending.message)?.thinking;
    if (coworkThinking) coworkThinking.time.textContent = formatDuration(Date.now() - coworkPending.message.startedAt);
  }, 1000);
}

function setRunPhase(run, phase, detail) {
  if (detail !== undefined) run.detail = detail;
  if (run.phase === phase) return;
  run.phase = phase;
  run.phaseChanged = true;
  if (run.guest) { refreshThinking(run); return; }
  if (run.sessionId === currentTerminalSessionId) {
    const mood = PHASE_MOOD[phase] || 'thinking';
    setMainState(phase === 'writing' ? 'working' : 'thinking', true);
    companion.play(mood);
    refreshThinking(run);
  }
}

function renderChatEmpty() {
  const agent = agents[currentAgentId] || agents.claude;
  const empty = document.createElement('div');
  empty.className = 'chat-empty';
  const badge = document.createElement('span'); badge.className = 'chat-empty-badge';
  badge.append(document.createElement('i'), document.createTextNode(`CHAT · ${agent.name.toUpperCase()}`));
  const title = document.createElement('h2'); title.className = 'chat-empty-title';
  title.append('¿En qué trabajamos con ');
  const em = document.createElement('em'); em.textContent = agent.name;
  title.append(em, '?');
  const copy = document.createElement('p'); copy.className = 'chat-empty-copy';
  copy.textContent = 'Escribe abajo o elige una idea. Verás en vivo lo que el agente lee, ejecuta y escribe. Arrastra archivos para darle contexto.';
  const grid = document.createElement('div'); grid.className = 'chat-suggestions';
  CHAT_SUGGESTIONS.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-suggestion';
    button.style.setProperty('--i', index);
    const icon = document.createElement('span'); icon.className = 'chat-suggestion-icon'; icon.innerHTML = TOOL_ICONS[item.kind];
    const text = document.createElement('span'); text.textContent = item.text;
    button.append(icon, text);
    button.addEventListener('click', () => sendChat(item.text));
    grid.appendChild(button);
  });
  empty.append(badge, title, copy, grid);
  chatMessages.appendChild(empty);
}

function renderChatMessages() {
  chatMessages.replaceChildren();
  const messages = chatSessionMessages();
  if (currentAgentId === 'antigravity' && currentConversationId && messages.length && !messages.some(message => message.role === 'assistant')) {
    const note = document.createElement('div');
    note.className = 'chat-history-note';
    note.textContent = 'Antigravity solo guarda tus prompts en el historial. Las respuestas nuevas aparecerán aquí completas.';
    chatMessages.appendChild(note);
  }
  if (!messages.length) {
    if (currentConversationId) {
      const note = document.createElement('div');
      note.className = 'chat-history-note';
      note.textContent = 'Esta conversación no tiene mensajes legibles guardados. Puedes continuarla escribiendo abajo.';
      chatMessages.appendChild(note);
    }
    renderChatEmpty();
  } else {
    for (const message of messages) chatMessages.appendChild(createChatCard(message));
  }
  updateChatComposer();
  chatStickToBottom = true;
  scrollChatToBottom(false);
  const run = chatSessionRun();
  if (run) { refreshThinking(run); ensureThinkingTimer(); }
  requestAnimationFrame(() => companion.refresh());
}

function appendChatCard(message) {
  chatMessages.querySelector('.chat-empty')?.remove();
  const card = createChatCard(message);
  card.classList.add('chat-message-enter');
  chatMessages.appendChild(card);
  return card;
}

function addChatMessage(role, value) {
  const text = String(value || '').trim();
  if (!text) return;
  const message = { role, text, at: Date.now(), agentId: role === 'assistant' ? currentAgentId : undefined };
  chatSessionMessages().push(message);
  if (!agentChat.hidden) {
    appendChatCard(message);
    scrollChatToBottom();
  }
}

function nearBottom() {
  return chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight < 140;
}

function scrollChatToBottom(smooth = true) {
  chatMessages.scrollTo({ top: chatMessages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  chatScrollBottom.hidden = true;
}

function keepChatPinned() {
  if (agentChat.hidden) return;
  if (chatStickToBottom) chatMessages.scrollTop = chatMessages.scrollHeight;
  else chatScrollBottom.hidden = false;
}

chatMessages.addEventListener('scroll', () => {
  chatStickToBottom = nearBottom();
  if (chatStickToBottom) chatScrollBottom.hidden = true;
});
chatScrollBottom.addEventListener('click', () => { chatStickToBottom = true; scrollChatToBottom(); });

chatMessages.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  event.preventDefault();
  window.electronAPI.openChatLink(link.href);
});

async function loadChatHistory(agentId, conversation, sessionId) {
  const request = ++chatHistoryRequest;
  if (!conversation) { renderChatMessages(); return; }
  if (sessionId === currentTerminalSessionId && !chatSessionMessages(sessionId).length) {
    chatMessages.replaceChildren();
    const loading = document.createElement('div');
    loading.className = 'chat-history-note';
    loading.textContent = 'Cargando la conversación…';
    chatMessages.appendChild(loading);
  }
  const result = await window.electronAPI.getConversationMessages(agentId, conversation.id);
  if (request !== chatHistoryRequest || sessionId !== currentTerminalSessionId) return;
  if (chatRunsBySession.has(sessionId)) return;
  if (result.messages?.length) {
    const pending = chatSessionMessages(sessionId);
    const merged = result.messages.map(item => ({ ...item, agentId: item.role === 'assistant' ? agentId : undefined }));
    for (const item of pending.filter(message => message.role === 'user')) {
      if (!merged.some(saved => saved.role === item.role && saved.text === item.text)) merged.push(item);
    }
    const sameMessage = (left, right) => left?.role === right?.role && messageText(left) === messageText(right);
    if (pending.length === merged.length && pending.every((item, index) => sameMessage(item, merged[index]))) { renderChatMessages(); return; }
    if (merged.length === pending.length + 1 && pending.every((item, index) => sameMessage(item, merged[index]))
      && merged.at(-1).role === 'assistant') {
      addChatMessage('assistant', merged.at(-1).text);
      return;
    }
    chatBySession.set(sessionId, merged);
  }
  renderChatMessages();
}

function stopChatSync() {
  clearTimeout(chatSyncTimer);
  chatSyncTimer = null;
  chatSyncGeneration++;
  chatAwaitingReply = false;
  chatPendingPrompt = '';
}

// Solo para prompts escritos directamente en la Terminal (TUI): el chat lee
// el historial guardado por el CLI para reflejar la respuesta.
function scheduleChatSync(delay = 1500) {
  clearTimeout(chatSyncTimer);
  const generation = chatSyncGeneration;
  const sessionId = currentTerminalSessionId;
  const agentId = currentAgentId;
  if (!chatAwaitingReply || !['claude', 'codex'].includes(agentId)) return;
  chatSyncTimer = setTimeout(async () => {
    if (generation !== chatSyncGeneration || sessionId !== currentTerminalSessionId) return;
    try {
      const conversation = await findCurrentConversation();
      if (conversation && generation === chatSyncGeneration && sessionId === currentTerminalSessionId) {
        await loadChatHistory(agentId, conversation, sessionId);
        const messages = chatSessionMessages();
        const promptIndex = messages.findLastIndex(item => item.role === 'user' && item.text === chatPendingPrompt);
        const hasAnswer = promptIndex >= 0 && messages.slice(promptIndex + 1).some(item => item.role === 'assistant');
        if (hasAnswer && Date.now() - chatLastTerminalActivity > 6000) {
          chatActivity.hidden = true;
          stopChatSync();
          return;
        }
      }
    } catch { /* El historial puede aparecer después del primer sondeo. */ }
    if (generation === chatSyncGeneration && sessionId === currentTerminalSessionId) scheduleChatSync(3000);
  }, delay);
}

// ---------- Envío y streaming ----------
function chatTitleFrom(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > 60 ? `${clean.slice(0, 59)}…` : clean;
}

async function sendChat(text, { display, files, cowork = true, step = false, firstTurn = false, routeText, onDone } = {}) {
  const prompt = String(text || '').trim();
  if (!prompt || !chatCapable() || !currentTerminalSessionId) return false;
  const sessionId = currentTerminalSessionId;
  const agentId = currentAgentId;
  if (chatRunsBySession.has(sessionId)) return false;
  if (!step && coworkFlow?.sessionId === sessionId) return false;
  if (cowork && !step && coworkActive() && startCoworkFlow(prompt, { display, files })) return true;

  const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const model = routeForPrompt(routeText || prompt);
  if (model !== 'default') activeModel = model;
  const conversation = conversationBySession.get(sessionId);
  const conversationId = conversation?.id || currentConversationId || null;
  const userMessage = { role: 'user', text: display || prompt, prompt: firstTurn ? routeText : prompt, step: step && !firstTurn, files, at: Date.now() };
  const assistant = { role: 'assistant', agentId, segments: [], status: 'running', startedAt: Date.now(), runId };
  const run = { id: runId, sessionId, agentId, message: assistant, phase: 'start', detail: '', title: chatTitleFrom(display || prompt), pendingBreak: false, onDone };
  run.alexaRequestId = alexaPendingBySession.get(sessionId);
  alexaPendingBySession.delete(sessionId);
  chatSessionMessages(sessionId).push(userMessage, assistant);
  chatRunsBySession.set(sessionId, run);
  chatRunsById.set(runId, run);
  doneSessions.delete(sessionId);
  refreshAgentActivity();
  if (!chatStartedAt.has(sessionId)) chatStartedAt.set(sessionId, Date.now());

  if (sessionId === currentTerminalSessionId && !agentChat.hidden) {
    chatStickToBottom = true;
    appendChatCard(userMessage);
    setTimeout(() => {
      if (sessionId !== currentTerminalSessionId || agentChat.hidden || messageRefs.get(assistant)) return;
      appendChatCard(assistant);
      scrollChatToBottom();
      refreshThinking(run);
      companion.onRunStart(run);
    }, 160);
    scrollChatToBottom();
  }
  updateChatComposer();
  ensureThinkingTimer();
  clearTimeout(responseTimer);
  clearTimeout(moodResetTimer);
  setMainState('thinking', true);
  markLiveConversation();

  let result;
  try {
    result = await window.electronAPI.runChat({
      runId, agentId, prompt, conversationId, model, title: run.title,
      cwd: currentProjectPath, connectionId: activeConnectionId
    });
  } catch (error) {
    result = { accepted: false, reason: error.message };
  }
  if (!result?.accepted) finishChatRun(run, { ok: false, error: result?.reason || 'No se pudo iniciar el agente.' });
  return true;
}

function finishChatRun(run, { ok, error, cancelled, text }) {
  if (!chatRunsById.has(run.id)) return;
  if (run.guest) { finishGuestRun(run, { ok, error, cancelled, text }); return; }
  chatRunsById.delete(run.id);
  chatRunsBySession.delete(run.sessionId);
  const message = run.message;
  message.status = ok ? 'done' : cancelled ? 'cancelled' : 'error';
  message.error = ok ? '' : error;
  message.endedAt = Date.now();
  if (ok && !message.segments.some(seg => seg.type === 'text' && seg.text.trim()) && text) message.segments.push({ type: 'text', text });
  message.segments.forEach(seg => { if (seg.type === 'tool' && seg.status === 'running') seg.status = ok ? 'done' : 'error'; });
  message.text = messageText(message);
  if (run.alexaRequestId) {
    window.electronAPI.alexaReply({ requestId: run.alexaRequestId, ok, text: ok ? message.text : cancelled ? 'Detuviste la respuesta.' : error });
  }
  chatVersionBySession.set(run.sessionId, (chatVersionBySession.get(run.sessionId) || 0) + 1);
  if (!cancelled) notifyAgentDone(run.sessionId, Boolean(ok));
  refreshAgentActivity();

  const isCurrent = run.sessionId === currentTerminalSessionId;
  if (isCurrent) {
    paintAssistant(message, true);
    updateChatComposer();
    keepChatPinned();
    companion.onRunEnd(run, ok, cancelled);
    setMainState(ok ? 'happy' : cancelled ? 'idle' : 'error', false);
    scheduleIdle(ok ? 3500 : 5000);
    markLiveConversation();
    if (ok && run.agentId === currentAgentId) renderConversations(currentAgentId);
  }
  run.onDone?.({ ok: Boolean(ok), cancelled: Boolean(cancelled), error, text: message.text });
  if (ok && pendingCoworkResult && isCurrent) {
    const review = pendingCoworkResult;
    pendingCoworkResult = null;
    const coworkName = agents[coworkAgentId]?.name || 'el agente invitado';
    setTimeout(() => sendPromptSafely(
      `Nexo recibió este aporte cowork de ${coworkName} en modo ${COWORK_MODES[coworkMode].label}. Integra únicamente lo útil en la tarea actual:\n\n${review}`,
      currentTerminalSessionId,
      `Integra el aporte de ${coworkName}`
    ), 400);
  }
}

window.electronAPI.onChatEvent(event => {
  const run = chatRunsById.get(event.runId);
  if (!run) return;
  const message = run.message;
  let structural = false;
  if (event.type === 'session') {
    if (run.guest) return;
    conversationBySession.set(run.sessionId, { id: event.id, title: run.title });
    if (run.sessionId === currentTerminalSessionId) {
      currentConversationId = event.id;
      currentConversationTitle = currentConversationTitle || run.title;
      updateSessionPath();
    }
    return;
  }
  if (event.type === 'thinking') {
    setRunPhase(run, run.phase === 'writing' ? 'writing' : 'thinking', event.text || undefined);
  } else if (event.type === 'text') {
    if (event.newBlock) run.pendingBreak = true;
    if (event.delta) {
      let seg = message.segments.at(-1);
      if (!seg || seg.type !== 'text') {
        seg = { type: 'text', text: '' };
        message.segments.push(seg);
        structural = true;
      } else if (run.pendingBreak && seg.text.trim()) {
        seg.text += '\n\n';
      }
      run.pendingBreak = false;
      seg.text += event.delta;
      setRunPhase(run, 'writing', '');
    }
  } else if (event.type === 'tool') {
    let seg = message.segments.find(item => item.type === 'tool' && item.id === event.id);
    if (!seg) {
      seg = { type: 'tool', id: event.id, name: event.name || 'herramienta', kind: event.kind || 'other', detail: event.detail || '', status: event.status || 'running', output: event.output || '' };
      message.segments.push(seg);
      if (run.sessionId === currentTerminalSessionId) playSound('working');
    } else {
      if (event.name) seg.name = event.name;
      if (event.kind) seg.kind = event.kind;
      if (event.detail) seg.detail = event.detail;
      if (event.status) seg.status = event.status;
      if (event.output !== undefined) seg.output = event.output;
    }
    structural = true;
    if (seg.status === 'running') setRunPhase(run, seg.kind, seg.detail);
    else setRunPhase(run, 'thinking', '');
  } else if (event.type === 'done') {
    finishChatRun(run, event);
    return;
  }
  if (run.sessionId === currentTerminalSessionId && messageRefs.get(message)) {
    paintAssistant(message, structural);
    refreshThinking(run);
    keepChatPinned();
  }
});

// ---------- Alexa ----------
// El botón Alexa conecta la conversación abierta con el Echo: lo que digas al
// Echo entra aquí como mensaje y la respuesta final se lee en voz alta.

function updateAlexaButton() {
  const linked = Boolean(alexaLinkedSession) && alexaLinkedSession === currentTerminalSessionId;
  chatAlexa.hidden = !chatCapable();
  chatAlexa.classList.toggle('active', linked);
  chatAlexa.setAttribute('aria-pressed', String(linked));
  chatAlexa.title = linked ? 'Conectada a Alexa: lo que digas al Echo entra aquí. Clic para desconectar.' : 'Seguir esta conversación por voz con Alexa';
}

chatAlexa.addEventListener('click', async () => {
  if (alexaLinkedSession && alexaLinkedSession === currentTerminalSessionId) {
    alexaLinkedSession = null;
    updateAlexaButton();
    setChatAttachStatus('');
    await window.electronAPI.alexaLink(null);
    return;
  }
  if (!chatCapable() || !currentTerminalSessionId) return;
  const sessionId = currentTerminalSessionId;
  const firstPrompt = chatSessionMessages(sessionId).find(message => message.role === 'user')?.text;
  const title = chatTitleFrom(currentConversationTitle || conversationBySession.get(sessionId)?.title || firstPrompt || 'una conversación nueva');
  chatAlexa.disabled = true;
  setChatAttachStatus('Conectando con Alexa…');
  let result;
  try { result = await window.electronAPI.alexaLink({ sessionId, title }); }
  catch (error) { result = { ok: false, message: error.message }; }
  chatAlexa.disabled = false;
  alexaLinkedSession = result?.ok ? sessionId : null;
  updateAlexaButton();
  setChatAttachStatus(result?.ok ? 'Conectada a Alexa: tu Echo te está escuchando.' : `Alexa: ${result?.message || 'no se pudo conectar.'}`, !result?.ok);
  if (result?.ok) setTimeout(() => { if (chatAttachStatus.textContent.startsWith('Conectada a Alexa')) setChatAttachStatus(''); }, 6000);
});

window.electronAPI.onAlexaUtterance(async ({ requestId, text }) => {
  const reply = (ok, message) => window.electronAPI.alexaReply({ requestId, ok, text: message });
  const sessionId = alexaLinkedSession;
  if (!sessionId) return reply(false, 'No hay ninguna conversación conectada a Alexa.');
  if (sessionId !== currentTerminalSessionId) return reply(false, 'La conversación conectada no está abierta en Nexo. Ábrela para seguirla por voz.');
  if (chatRunsBySession.has(sessionId)) return reply(false, 'Sigo trabajando en lo anterior. Pregúntame de nuevo cuando termine.');
  alexaPendingBySession.set(sessionId, requestId);
  const started = await sendChat(`${ALEXA_VOICE_NOTE}\n\n${text}`, { display: `🎙 ${text}`, cowork: false });
  if (!started) {
    alexaPendingBySession.delete(sessionId);
    reply(false, 'No pude enviar tu mensaje a la conversación.');
  }
});

// Si la ventana se recarga, el enlace anterior ya no tiene a quién entregar respuestas.
window.electronAPI.alexaLink(null);

function retryMessage(message) {
  const messages = chatSessionMessages();
  const index = messages.indexOf(message);
  const previous = messages.slice(0, index).reverse().find(item => item.role === 'user');
  if (!previous) return;
  messages.splice(index, 1);
  messages.splice(messages.indexOf(previous), 1);
  renderChatMessages();
  sendChat(previous.prompt || previous.text, { display: previous.text, files: previous.files, cowork: !previous.step });
}

function markLiveConversation() {
  convList.querySelectorAll('.conv-item').forEach(item => item.classList.toggle('live', item.classList.contains('active') && Boolean(chatSessionRun())));
}

function autosizeChatInput() {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(220, chatInput.scrollHeight)}px`;
}

chatForm.addEventListener('submit', async event => {
  event.preventDefault();
  const run = chatSessionRun();
  if (run || coworkFlow?.sessionId === currentTerminalSessionId) {
    stopCoworkFlow('Detuviste el cowork.');
    if (run) { window.electronAPI.cancelChat(run.id); chatSend.disabled = true; }
    return;
  }
  if (uploadingAttachments.has(currentTerminalSessionId)) return;
  const staged = chatSessionAttachments();
  const entered = chatInput.value.trim();
  const paths = staged.length ? `Archivos adjuntos (rutas accesibles):\n${staged.map(file => `- ${JSON.stringify(file.path)}`).join('\n')}` : '';
  const prompt = [entered, paths].filter(Boolean).join('\n\n');
  if (!prompt) return;
  const files = staged.map(file => ({ ...file }));
  const sent = await sendChat(prompt, { display: entered || 'Archivos adjuntos', files });
  if (!sent) return;
  terminalTranscript = (terminalTranscript + `\nUSUARIO: ${prompt}\n`).slice(-120000);
  chatInput.value = '';
  autosizeChatInput();
  staged.length = 0;
  renderChatAttachments();
  setChatAttachStatus('');
});
chatInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!chatSessionRun() && coworkFlow?.sessionId !== currentTerminalSessionId) chatForm.requestSubmit();
  }
});
chatInput.addEventListener('input', () => { autosizeChatInput(); companion.noteActivity(); });

let terminalCopyFeedbackTimer = null;

function updateTerminalCopyButton() {
  const hasSelection = term.hasSelection();
  terminalCopy.disabled = !hasSelection;
  terminalCopy.title = hasSelection
    ? 'Copiar texto seleccionado'
    : 'Selecciona texto de la terminal para copiarlo';
}

async function copyTerminalSelection() {
  const selection = term.getSelection();
  if (!selection) {
    updateTerminalCopyButton();
    return;
  }

  try {
    await navigator.clipboard.writeText(selection);
    clearTimeout(terminalCopyFeedbackTimer);
    terminalCopy.textContent = 'Copiado ✓';
    terminalCopy.classList.add('copied');
    terminalCopyFeedbackTimer = setTimeout(() => {
      terminalCopy.textContent = 'Copiar';
      terminalCopy.classList.remove('copied');
      updateTerminalCopyButton();
    }, 1400);
  } catch {
    terminalCopy.textContent = 'Error';
    setTimeout(() => { terminalCopy.textContent = 'Copiar'; }, 1400);
  }
}

term.onSelectionChange(updateTerminalCopyButton);
terminalCopy.addEventListener('click', copyTerminalSelection);

// Renderer acelerado por GPU: notablemente más fluido con la salida rápida
// de los agentes que el renderer DOM por defecto. Si WebGL no está
// disponible (GPU/drivers), xterm.js sigue funcionando con el renderer base.
try {
  const webglAddon = new WebglAddon.WebglAddon();
  webglAddon.onContextLoss(() => webglAddon.dispose());
  term.loadAddon(webglAddon);
} catch {}

// xterm.js no copia al portapapeles por sí solo: Ctrl+C normalmente es la
// señal de interrupción (SIGINT) de la terminal. Si hay texto seleccionado,
// lo copiamos en vez de mandar la interrupción; Ctrl+Shift+C siempre copia.
term.attachCustomKeyEventHandler(event => {
  if (event.type !== 'keydown') return true;
  const ctrlOrMeta = event.ctrlKey || event.metaKey;
  if (ctrlOrMeta && event.key.toLowerCase() === 'c' && (event.shiftKey || term.hasSelection())) {
    copyTerminalSelection();
    return false;
  }
  return true;
});

// Reajusta la terminal ante CUALQUIER cambio de tamaño de su contenedor —
// resize de ventana, colapsar/expandir el sidebar, animaciones de entrada —
// en vez de cazar cada disparador por separado (la terminal se veía cortada
// después de colapsar el sidebar porque ese cambio de ancho nunca llamaba
// a fitAddon.fit()).
const terminalResizeObserver = new ResizeObserver(() => {
  if (terminalContainer.classList.contains('minimized')) return;
  fitAddon.fit();
  window.electronAPI.resizeTerminal(term.cols, term.rows);
});
terminalResizeObserver.observe(terminalHost);

function dispatchCoworkTask(task) {
  if (!coworkAgentId || coworkWorking) return;
  const cowork = agents[coworkAgentId];
  const coworkModel = smartModelForAgent(coworkAgentId, coworkMode === 'parallel' ? 'power' : 'light');
  const requestedAgentId = coworkAgentId;
  const assignment = buildCoworkAssignment(coworkMode, task);
  if (!assignment) {
    showCoworkNotice('Escribe la subtarea que quieres delegar antes de enviar el prompt.');
    setPeerState('error');
  } else if (assignment.skip) {
    showCoworkNotice(`Cowork en pausa: ${assignment.label}. Usa una tarea más compleja o el modo Revisar/Paralelo.`, 'info');
    setPeerState('idle');
  } else {
    coworkWorking = true;
    const card = chatModeActive() ? startCoworkCard(requestedAgentId, assignment.label) : null;
    window.electronAPI.runCoworkTask({
      agentId: coworkAgentId, agentName: cowork.name,
      primaryName: agents[currentAgentId].name, model: coworkModel,
      task: assignment.task, mode: coworkMode,
      cwd: currentProjectPath, connectionId: activeConnectionId
    }).then(result => {
      if (result?.accepted) return;
      coworkWorking = false;
      finishCoworkCard(false, `Cowork no pudo iniciar: ${result?.reason || 'error desconocido'}`);
      if (coworkAgentId !== requestedAgentId) return;
      if (!card) showCoworkNotice(`Cowork no pudo iniciar: ${result?.reason || 'error desconocido'}`);
      setPeerState('error');
    });
    if (!card) showCoworkNotice(`${cowork.name} solo aconseja en la vista Terminal: ${assignment.label}. Para repartir o supervisar de verdad, usa la vista Chat.`, 'info');
  }
}

let coworkPending = null;

// ---------- Cowork en el chat: los agentes trabajan por turnos coordinados ----------
let coworkFlow = null; // { sessionId, principalId, guestId, mode, task, guestRun, cancelled }

class CoworkStop extends Error {}

function coworkBadge(message) {
  const verdict = { approved: ' · APROBADO', changes: ' · PIDE CAMBIOS', blocked: ' · NO PUDO REVISAR', unclear: ' · SIN VEREDICTO' }[message.coworkVerdict] || '';
  return `COWORK · ${(COWORK_MODES[message.coworkMode]?.label || 'apoyo').toUpperCase()}${verdict}`;
}

// Devuelve true si el cowork se encarga del mensaje
function startCoworkFlow(task, { display, files } = {}) {
  const mode = coworkMode;
  const subtask = coworkDelegate.trim();
  if (mode === 'delegate' && !subtask) {
    showCoworkNotice('Escribe en el centro de control la subtarea que quieres delegar. Esta vez responde solo el agente principal.');
    return false;
  }
  if (!CoworkFlow.worthCowork(task)) {
    showCoworkNotice('Mensaje sencillo: responde solo el agente principal para no gastar de más.', 'info');
    return false;
  }
  const flow = { sessionId: currentTerminalSessionId, principalId: currentAgentId, guestId: coworkAgentId, mode, task, subtask, display, files, cwd: currentProjectPath, connectionId: activeConnectionId, guestRun: null, cancelled: false };
  coworkFlow = flow;
  coworkNotice.hidden = true;
  const steps = { review: superviseFlow, divide: divideFlow, delegate: delegateFlow, parallel: compareFlow }[mode];
  steps(flow).then(
    ({ text, ok = true }) => { endCoworkFlow(flow); if (flow.sessionId === currentTerminalSessionId) { setPeerState(ok ? 'happy' : 'error'); showCoworkNotice(text, ok ? 'info' : 'error'); } },
    error => { endCoworkFlow(flow); if (flow.sessionId === currentTerminalSessionId) { setPeerState(flow.cancelled ? 'idle' : 'error'); showCoworkNotice(flow.cancelled || error.message, flow.cancelled ? 'info' : 'error'); } }
  );
  return true;
}

function endCoworkFlow(flow) {
  if (flow.guestRun) window.electronAPI.cancelChat(flow.guestRun.id);
  if (coworkFlow === flow) coworkFlow = null;
  updateChatComposer();
}

function stopCoworkFlow(reason) {
  const flow = coworkFlow;
  if (!flow) return;
  flow.cancelled = reason;
  if (flow.guestRun) window.electronAPI.cancelChat(flow.guestRun.id);
  else if (!chatRunsBySession.has(flow.sessionId)) endCoworkFlow(flow);
}

function checkCowork(flow) { if (flow.cancelled) throw new CoworkStop(flow.cancelled); }

function coworkStep(flow, text) {
  checkCowork(flow);
  showCoworkNotice(text, 'info');
}

const coworkNames = flow => ({ principal: agents[flow.principalId].name, guest: agents[flow.guestId].name });
const coworkSnapshot = flow => window.electronAPI.coworkSnapshot({ cwd: flow.cwd, connectionId: flow.connectionId }).catch(() => null);

// Turno del agente principal, dentro de su misma conversación
async function principalTurn(flow, prompt, options = {}) {
  checkCowork(flow);
  const result = await new Promise(resolve => {
    sendChat(prompt, { ...options, cowork: false, step: true, routeText: flow.task, onDone: resolve })
      .then(started => { if (!started) resolve({ ok: false, error: 'el agente principal estaba ocupado' }); });
  });
  if (result.cancelled) flow.cancelled ||= 'Detuviste el cowork.';
  checkCowork(flow);
  if (!result.ok) throw new CoworkStop(`Cowork detenido: ${coworkNames(flow).principal} no pudo terminar. ${String(result.error || '').slice(0, 300)}`);
  return result;
}

// Turno del agente invitado: se ve en vivo en su propia tarjeta
async function guestTurn(flow, prompt, { label, readOnly = false } = {}) {
  checkCowork(flow);
  // Solo modelos que la cuenta del invitado tiene de verdad
  const models = (await window.electronAPI.getAgentCapabilities(flow.guestId).catch(() => null))?.models || [];
  checkCowork(flow);
  const model = models.length ? pickModel(flow.guestId, selectedTier(flow.task) === 'power' ? 'power' : 'light', models) : 'default';
  let result = await guestRun(flow, prompt, { label, readOnly, model });
  checkCowork(flow);
  // Si aun así el servicio lo rechaza, continúa con el predeterminado del agente
  if (!result.ok && model !== 'default' && /\bmodel\b/i.test(result.error || '')) {
    const again = result.worked && !readOnly ? `${prompt}\n\nNota de Nexo: tu intento anterior se cortó. Puede haber trabajo tuyo a medias en tus archivos: revísalo y continúa desde ahí.` : prompt;
    result = await guestRun(flow, again, { label, readOnly, model: 'default' });
    checkCowork(flow);
  }
  if (!result.text?.trim() && result.ok) result = { ...result, ok: false, error: 'terminó sin responder' };
  return result;
}

function guestRun(flow, prompt, { label, readOnly, model }) {
  return new Promise(resolve => {
    const id = `cowork-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const message = { role: 'assistant', agentId: flow.guestId, cowork: true, coworkLabel: label, coworkMode: flow.mode, segments: [], status: 'running', startedAt: Date.now(), runId: id };
    const run = { id, guest: true, sessionId: flow.sessionId, agentId: flow.guestId, message, phase: 'start', detail: label, title: label, pendingBreak: false, onDone: resolve, flow };
    flow.guestRun = run;
    chatRunsById.set(id, run);
    chatSessionMessages(flow.sessionId).push(message);
    if (flow.sessionId === currentTerminalSessionId && !agentChat.hidden) { appendChatCard(message); keepChatPinned(); }
    ensureThinkingTimer();
    setPeerState('thinking');
    updateChatComposer();
    window.electronAPI.runChat({ runId: id, agentId: flow.guestId, prompt, model, title: label, cwd: flow.cwd, connectionId: flow.connectionId, readOnly, guest: true })
      .catch(error => ({ accepted: false, reason: error.message }))
      .then(result => { if (!result?.accepted) finishChatRun(run, { ok: false, error: result?.reason || 'No se pudo iniciar el agente.' }); });
  });
}

function finishGuestRun(run, { ok, error, cancelled, text }) {
  chatRunsById.delete(run.id);
  if (run.flow.guestRun === run) run.flow.guestRun = null;
  const message = run.message;
  if (ok && !message.segments.some(seg => seg.type === 'text' && seg.text.trim()) && text) message.segments.push({ type: 'text', text });
  message.segments.forEach(seg => { if (seg.type === 'tool' && seg.status === 'running') seg.status = ok ? 'done' : 'error'; });
  message.status = ok ? 'done' : cancelled ? 'cancelled' : 'error';
  message.error = ok ? '' : cancelled ? (run.flow.cancelled || 'Cowork detenido.') : error;
  message.endedAt = Date.now();
  message.text = messageText(message);
  // El veredicto es lo último que dice, no lo que comenta mientras trabaja
  if (ok && run.flow.mode === 'review') message.coworkVerdict = CoworkFlow.parseVerdict(message.text);
  if (run.sessionId === currentTerminalSessionId && messageRefs.get(message)) {
    paintAssistant(message, true);
    const badge = messageRefs.get(message).card.querySelector('.chat-msg-badge');
    if (badge) badge.textContent = coworkBadge(message);
    setPeerState(ok ? 'happy' : 'error');
    keepChatPinned();
  }
  run.onDone({ ok: Boolean(ok), cancelled: Boolean(cancelled), error, text: message.text, segments: message.segments, worked: message.segments.length > 0 });
}

async function superviseFlow(flow) {
  const names = coworkNames(flow);
  const before = await coworkSnapshot(flow);
  let work = await principalTurn(flow, flow.task, { display: flow.display, files: flow.files, firstTurn: true });
  let previous = '';
  for (let round = 1; ; round++) {
    const changes = CoworkFlow.diffSnapshots(before, await coworkSnapshot(flow));
    coworkStep(flow, round === 1 ? `${names.guest} está supervisando el resultado.` : `${names.guest} comprueba las correcciones.`);
    const review = await guestTurn(flow, CoworkFlow.reviewPrompt({ task: flow.task, ...names, answer: work.text, changes, previous, round }), { label: round === 1 ? 'supervisa el trabajo terminado' : 'comprueba las correcciones', readOnly: true });
    if (!review.ok) return { ok: false, text: `${names.guest} no pudo supervisar: ${String(review.error || '').slice(0, 300)}. El trabajo queda sin revisar.` };
    const verdict = CoworkFlow.parseVerdict(review.text);
    const fixes = round - 1;
    if (verdict === 'approved') return { text: `${names.guest} aprobó el resultado${fixes ? ` después de ${fixes} ${fixes === 1 ? 'corrección' : 'correcciones'}` : ''}.` };
    if (verdict !== 'changes') return { ok: false, text: verdict === 'blocked' ? `${names.guest} no pudo ver los archivos. El trabajo queda sin revisar.` : `${names.guest} no dio un veredicto claro. Lee su revisión antes de dar el trabajo por bueno.` };
    if (fixes >= CoworkFlow.MAX_CORRECTIONS) return { ok: false, text: `Tras ${fixes} correcciones, ${names.guest} sigue pidiendo cambios. Lee su última revisión y decide.` };
    coworkStep(flow, `${names.guest} pidió cambios. ${names.principal} los está corrigiendo.`);
    previous = review.text;
    work = await principalTurn(flow, CoworkFlow.fixPrompt({ guest: names.guest, review: review.text }), { display: `Corrige lo que pide ${names.guest}` });
  }
}

async function divideFlow(flow) {
  const names = coworkNames(flow);
  const before = await coworkSnapshot(flow);
  coworkStep(flow, `Paso 1 de 3: ${names.principal} prepara el reparto.`);
  const planned = await principalTurn(flow, CoworkFlow.planPrompt({ task: flow.task, ...names }), { display: flow.display || flow.task, files: flow.files, firstTurn: true });
  const plan = CoworkFlow.parsePlan(planned.text);
  if (!plan.split) {
    coworkStep(flow, `Sin reparto: ${plan.reason}. ${names.principal} hace la tarea completa.`);
    await principalTurn(flow, `No se reparte. Haz tú la tarea completa ahora y compruébala:\n\n${flow.task.slice(0, 14000)}`, { display: 'Haz la tarea completa' });
    return { text: `${names.principal} hizo la tarea sin repartirla: ${plan.reason}.` };
  }
  coworkStep(flow, `Paso 2 de 3: ${names.principal} y ${names.guest} trabajan a la vez, cada uno en sus archivos.`);
  const shared = { task: flow.task, contract: plan.contract };
  return joinWork(flow, before, plan.principal.files,
    { prompt: CoworkFlow.partPrompt({ ...shared, me: names.principal, other: names.guest, mine: plan.principal, theirs: plan.guest }), display: `Tu parte: ${plan.principal.task}` },
    { prompt: CoworkFlow.partPrompt({ ...shared, me: names.guest, other: names.principal, mine: plan.guest, theirs: plan.principal, isGuest: true }), label: plan.guest.task });
}

async function delegateFlow(flow) {
  const names = coworkNames(flow);
  const before = await coworkSnapshot(flow);
  const prompts = CoworkFlow.delegatePrompts({ task: flow.task, subtask: flow.subtask, ...names });
  coworkStep(flow, `${names.guest} hace la subtarea delegada mientras ${names.principal} hace el resto.`);
  return joinWork(flow, before, [], { prompt: prompts.principal, display: flow.display || flow.task, files: flow.files, firstTurn: true }, { prompt: prompts.guest, label: flow.subtask });
}

// Los dos trabajan a la vez; después el principal une y comprueba
async function joinWork(flow, before, principalFiles, mine, theirs) {
  const names = coworkNames(flow);
  const guest = guestTurn(flow, theirs.prompt, { label: theirs.label }).catch(error => ({ ok: false, error: error.message }));
  await principalTurn(flow, mine.prompt, { display: mine.display, files: mine.files, firstTurn: mine.firstTurn });
  if (flow.guestRun) coworkStep(flow, `${names.principal} terminó su parte. Falta la de ${names.guest}.`);
  updateChatComposer();
  const result = await guest;
  const changes = CoworkFlow.diffSnapshots(before, await coworkSnapshot(flow));
  coworkStep(flow, `${flow.mode === 'divide' ? 'Paso 3 de 3: ' : ''}${names.principal} une las dos partes y las comprueba.`);
  await principalTurn(flow, CoworkFlow.integratePrompt({ guest: names.guest, result, changes, trespassed: CoworkFlow.trespassedFiles(result.segments, principalFiles) }), { display: result.ok ? `Une tu parte con la de ${names.guest}` : `Termina la parte de ${names.guest}` });
  return result.ok ? { text: `${names.principal} y ${names.guest} hicieron su parte y el resultado está unido.` } : { ok: false, text: `${names.guest} no pudo terminar su parte y la completó ${names.principal}.` };
}

async function compareFlow(flow) {
  const names = coworkNames(flow);
  coworkStep(flow, `${names.guest} prepara otra solución mientras ${names.principal} trabaja.`);
  const guest = guestTurn(flow, CoworkFlow.alternativePrompt({ task: flow.task, ...names }), { label: 'prepara otra solución', readOnly: true }).catch(error => ({ ok: false, error: error.message }));
  await principalTurn(flow, flow.task, { display: flow.display, files: flow.files, firstTurn: true });
  updateChatComposer();
  const result = await guest;
  if (!result.ok) return { ok: false, text: `${names.guest} no pudo preparar su alternativa: ${String(result.error || '').slice(0, 300)}` };
  coworkStep(flow, `${names.principal} compara las dos soluciones.`);
  await principalTurn(flow, CoworkFlow.comparePrompt({ guest: names.guest, text: result.text }), { display: `Compara con la alternativa de ${names.guest}` });
  return { text: `${names.principal} comparó su solución con la de ${names.guest}.` };
}

function startCoworkCard(agentId, label) {
  const sessionId = currentTerminalSessionId;
  const message = {
    role: 'assistant', agentId, cowork: true, coworkLabel: label, coworkMode,
    segments: [], status: 'running', startedAt: Date.now()
  };
  chatSessionMessages(sessionId).push(message);
  coworkPending = { message, sessionId };
  if (!agentChat.hidden) { appendChatCard(message); keepChatPinned(); }
  ensureThinkingTimer();
  return message;
}

function finishCoworkCard(ok, text) {
  const pending = coworkPending;
  if (!pending) return null;
  coworkPending = null;
  const message = pending.message;
  message.status = ok ? 'done' : 'error';
  message.endedAt = Date.now();
  if (ok) message.segments = [{ type: 'text', text }];
  else message.error = text;
  message.text = ok ? text : '';
  if (pending.sessionId === currentTerminalSessionId && messageRefs.get(message)) {
    paintAssistant(message, true);
    keepChatPinned();
  }
  return pending;
}

function handleTerminalInput(data) {
  const isBracketedPaste = data.includes('\x1b[200~');
  const isSubmit = !isBracketedPaste && /[\r\n]/.test(data);
  const task = promptBuffer.trim();

  if (isSubmit && currentAgentId && currentAgentId !== 'terminal' && task && !task.startsWith('/')) {
    stopChatSync();
    terminalPromptSessions.add(currentTerminalSessionId);
    addChatMessage('user', task);
    chatAwaitingReply = true;
    chatPendingPrompt = task;
    chatLastTerminalActivity = Date.now();
    scheduleChatSync();
    terminalTranscript = (terminalTranscript + `\nUSUARIO: ${task}\n`).slice(-120000);
    const routedModel = routeForPrompt(task);
    if (routedModel !== 'default' && routedModel !== activeModel) {
      window.electronAPI.sendKeystroke('\x15', currentTerminalSessionId);
      window.electronAPI.sendKeystroke(`/model ${routedModel}\r`, currentTerminalSessionId);
      activeModel = routedModel;
      const sessionId = currentTerminalSessionId;
      setTimeout(() => window.electronAPI.sendKeystroke(`${task}\r`, sessionId), 650);
    } else {
      window.electronAPI.sendKeystroke(data, currentTerminalSessionId);
    }

    dispatchCoworkTask(task);

    clearTimeout(responseTimer);
    clearTimeout(moodResetTimer);
    setMainState('thinking', true);
  } else {
    window.electronAPI.sendKeystroke(data, currentTerminalSessionId);
  }

  if (isSubmit) promptBuffer = '';
  else if (data === '\x7f') promptBuffer = promptBuffer.slice(0, -1);
  else {
    // xterm envuelve el texto pegado en bracketed-paste. Antes se descartaba
    // por comenzar con ESC y cowork nunca veía la mayoría de prompts pegados.
    const pasted = data.replace(/\x1b\[200~/g, '').replace(/\x1b\[201~/g, '');
    if ((pasted !== data || !data.startsWith('\x1b')) && !/[\x00-\x08\x0B-\x1F]/.test(pasted)) promptBuffer += pasted;
  }
}
term.onData(handleTerminalInput);

function sendPromptSafely(message, sessionId = currentTerminalSessionId, display) {
  if (chatModeActive() && sessionId === currentTerminalSessionId) {
    sendChat(message, { display, cowork: false });
    return;
  }
  window.electronAPI.sendKeystroke(`\x1b[200~${String(message).replace(/\r?\n/g, '\n')}\x1b[201~\r`, sessionId);
}

function showCoworkNotice(message, kind = 'error') {
  coworkNoticeText.textContent = message;
  coworkNotice.dataset.kind = kind;
  coworkNotice.hidden = false;
  // En el chat va encima del cuadro de escritura, sin tapar sus botones
  const box = coworkNotice.offsetParent?.getBoundingClientRect();
  coworkNotice.style.bottom = box && chatModeActive() && !agentChat.hidden ? `${Math.round(box.bottom - chatForm.getBoundingClientRect().top + 10)}px` : '';
}

window.electronAPI.onTerminalActivated(({ sessionId, snapshot, agentState, ready }) => {
  if (sessionId !== currentTerminalSessionId) return;
  updateChatAgentState(agentState, ready);
  term.reset();
  if (snapshot) term.write(snapshot);
  requestAnimationFrame(() => { fitAddon.fit(); window.electronAPI.resizeTerminal(term.cols, term.rows, currentTerminalSessionId); });
});

function deliverMigration(sessionId, delay = 0) {
  const migration = pendingMigration;
  if (!migration || migration.sessionId !== sessionId || migration.deliveryScheduled) return;
  migration.deliveryScheduled = true;
  clearTimeout(pendingMigrationTimer);
  pendingMigrationTimer = setTimeout(() => {
    if (pendingMigration !== migration) return;
    pendingMigration = null;
    pendingMigrationTimer = null;
    if (currentAgentId !== migration.targetId || currentTerminalSessionId !== sessionId) {
      migrationInProgress = false;
      return;
    }
    sendPromptSafely(migration.prompt, sessionId);
    migrationInProgress = false;
    setMainState('thinking', true);
  }, delay);
}

window.electronAPI.onTerminalReady(({ sessionId }) => {
  if (sessionId === currentTerminalSessionId && currentAgentId !== 'terminal') updateChatAgentState('running', true);
  deliverMigration(sessionId, 500);
});
window.electronAPI.onAgentStatus(({ sessionId, state, ready }) => {
  if (sessionId !== currentTerminalSessionId) return;
  updateChatAgentState(state, ready);
  if (state === 'stopped') {
    if (chatAwaitingReply) scheduleChatSync(250);
    chatActivity.hidden = true;
  }
});

window.electronAPI.onTerminalData(payload => {
  const { sessionId, data } = typeof payload === 'string' ? { sessionId: currentTerminalSessionId, data: payload } : payload;
  if (sessionId !== currentTerminalSessionId) return;
  term.write(data);
  if (!currentAgentId || currentAgentId === 'terminal') return;

  clearTimeout(responseTimer);
  const cleanOutput = stripTerminalCodes(data);
  terminalTranscript = (terminalTranscript + cleanOutput).slice(-120000);
  if (chatAwaitingReply) {
    chatLastTerminalActivity = Date.now();
    chatActivity.hidden = false;
    chatActivityTitle.textContent = /(?:write|edit|patch|apply_patch|creating|modifying)/i.test(cleanOutput)
      ? 'Construyendo código' : 'Agente trabajando';
    chatActivityOutput.textContent = 'La respuesta aparecerá aquí con su formato original. Puedes ver la actividad en Terminal.';
  }
  // Narrow on purpose: this scans the agent's own conversational output too
  // (not just real shell errors), and ordinary prose says "error"/"falló"/
  // "no se pudo" constantly — especially a session talking ABOUT errors.
  // Only match an actual shell error line (interpreter name + "line/línea N:"
  // prefix), plus the couple of multi-word phrases unlikely in plain prose.
  const hasError = /(?:^|\n)[^\n]*\b(?:bash|sh|zsh):\s*(?:l[ií]nea|line)\s*\d+:[^\n]*(?:no encontrad[oa]|not found|permission denied|permiso denegado)/i.test(cleanOutput)
    || /\bpermission denied\b/i.test(cleanOutput)
    || /\bpermiso denegado\b/i.test(cleanOutput);

  if (hasError) {
    setMainState('error', false);
    scheduleIdle(5000);
    return;
  }

  if (agentBusy) {
    // Actively streaming output reads as a distinct, more energetic state
    // than the initial "waiting for the first token" thinking pose.
    if (mainMood !== 'working') setMainState('working', true);
    responseTimer = setTimeout(() => {
      setMainState('happy', false);
      if (pendingCoworkResult) {
        const review = pendingCoworkResult;
        pendingCoworkResult = null;
        const coworkName = agents[coworkAgentId]?.name || 'el agente invitado';
        const message = `Nexo recibió este aporte cowork de ${coworkName} en modo ${COWORK_MODES[coworkMode].label}. Integra únicamente lo útil en la tarea actual:\n\n${review}`;
        setTimeout(() => sendPromptSafely(message), 250);
        setMainState('thinking', true);
      }
      scheduleIdle();
    }, 1800);
  }
});

window.electronAPI.onTerminalExit(({ sessionId, exitCode }) => {
  if (sessionId && sessionId !== currentTerminalSessionId) return;
  updateChatAgentState('stopped', false);
  if (pendingMigration?.sessionId === sessionId) {
    clearTimeout(pendingMigrationTimer);
    pendingMigration = null;
    migrationInProgress = false;
    showCoworkNotice(`${agents[currentAgentId]?.name || 'El agente destino'} terminó antes de recibir el contexto migrado.`);
  }
  if (!currentAgentId) return;
  clearTimeout(responseTimer);
  if (exitCode === 0) {
    setMainState('happy', false);
    scheduleIdle();
  } else {
    setMainState('error', false);
    scheduleIdle(5000);
  }
});

function scheduleIdle(delay = 3500) {
  clearTimeout(moodResetTimer);
  moodResetTimer = setTimeout(() => {
    if (!agentBusy) setMainState('idle', false);
  }, delay);
}

// ---------- State machine -> avatars/UI ----------
function setMainState(mood, busy = agentBusy) {
  agentBusy = busy;
  const changed = mood !== mainMood;
  mainMood = mood;
  if (changed) playSound(mood);
  homeAmbience?.setBusy(busy);
  identityAmbience?.setBusy(busy);
  identityPeerAmbience?.setBusy(busy);
  bannerAmbience?.setBusy(busy);
  syncUI();
}

function setPeerState(mood) {
  const changed = mood !== peerMood;
  peerMood = mood;
  if (changed) {
    if (mood === 'thinking') playSound('cowork');
    else if (mood === 'happy') playSound('coworkDone');
    else if (mood === 'error') playSound('error');
  }
  syncUI();
}

function syncUI() {
  renderRailSelection();
  if (currentAgentId) {
    refreshIdentityState();
    bannerAvatarCtrl.play(mainMood);
    updateBannerTexts();
    updateStatusBar();
    updateControlSummary();
  }
  if (paletteOpenState) renderPalette();
}

function renderRailSelection() {
  const inSession = viewSession.classList.contains('active');
  Object.keys(agents).forEach(id => {
    const entry = railControllers[id];
    const isActive = inSession && currentAgentId === id;
    const isPeer = inSession && coworkActive() && coworkAgentId === id;
    // The agent you're actually working with already has a big avatar in
    // the sidebar identity — keeping its rail icon too is redundant, so it
    // steps out until you switch agents or go home.
    const hasBackground = Boolean(entry.activity);
    entry.btn.style.display = isActive && !hasBackground ? 'none' : '';
    entry.btn.style.borderColor = isPeer ? `color-mix(in oklch, ${agents[id].color} 40%, transparent)` : 'transparent';
    if (isPeer && !entry.activity) entry.avatar.play(peerMood);
  });
  railHomeBtn.classList.toggle('active', !inSession);
}

function updateStatusBar() {
  const label = coworkActive() ? `${agents[currentAgentId].name} + ${agents[coworkAgentId].name}` : (MOOD_LABEL[mainMood] || 'listo');
  statusDot.className = 'status-dot' + (mainMood === 'error' ? ' error' : (mainMood === 'thinking' || mainMood === 'working') ? ' busy' : ' ready');
  statusLabelEl.textContent = label;
  const powerKey = { light: 'baja', auto: 'media', power: 'alta', manual: 'manual' }[routingModes[currentAgentId] || 'auto'] || 'media';
  statusPower.textContent = `potencia ${powerKey}`;
  statusModel.textContent = activeModel === 'default' ? 'predeterminado' : activeModel;
  statusCowork.textContent = coworkActive() ? `cowork +${agents[coworkAgentId].cmd} · ${COWORK_MODES[coworkMode].label.toLowerCase()}` : 'solo';
  updateChatComposer();
}

function updateControlSummary() {
  if (!currentAgentId) return;
  const powerKey = { light: 'baja', auto: 'media', power: 'alta', manual: 'manual' }[routingModes[currentAgentId] || 'auto'] || 'media';
  const modelText = activeModel === 'default' ? 'predeterminado' : activeModel;
  controlSummary.textContent = `${powerKey} · ${modelText}${coworkActive() ? ' · +' + agents[coworkAgentId].cmd : ''}`;
}

function updateBannerAgent() {
  const agent = agents[currentAgentId];
  bannerAvatarCtrl.setColor(agent.color);
  bannerAvatarCtrl.play(mainMood);
  bannerName.textContent = agent.name;
  bannerVersion.textContent = `$ ${agent.cmd}`;
  updateBannerTexts();
}

function updateBannerTexts() {
  if (!currentAgentId) return;
  const label = MOOD_LABEL[mainMood] || 'listo';
  const activeConnection = connections.find(c => c.id === activeConnectionId);
  const target = activeConnection ? activeConnection.name : 'sesión local';
  bannerMeta.textContent = currentAgentId === 'terminal'
    ? `${target} · ${label}`
    : `${target} · ${activeModel === 'default' ? 'predeterminado' : activeModel} · ${label}`;
}

function updateSessionPath() {
  const agent = agents[currentAgentId];
  sessionPath.innerHTML = '';
  const arrow = document.createElement('span'); arrow.className = 'accent-text'; arrow.textContent = '›_';
  const nodes = [arrow];
  if (currentProjectId && currentProjectId !== HOME_PROJECT.id) {
    const project = projects.find(p => p.id === currentProjectId);
    if (project) {
      const projectSpan = document.createElement('span'); projectSpan.className = 'path-project'; projectSpan.textContent = project.name;
      const projectSep = document.createElement('span'); projectSep.textContent = '/';
      nodes.push(projectSpan, projectSep);
    }
  }
  const cmd = document.createElement('span'); cmd.className = 'path-cmd'; cmd.textContent = agent.cmd;
  const sep = document.createElement('span'); sep.textContent = '/';
  const slug = document.createElement('span'); slug.className = 'path-slug';
  slug.textContent = currentConversationTitle
    ? currentConversationTitle.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/g, '-').replace(/^-|-$/g, '')
    : '—';
  nodes.push(cmd, sep, slug);
  sessionPath.append(...nodes);
}

function setAccent(color) { appEl.style.setProperty('--accent', color); }

// ---------- Identity (sidebar solo/cowork avatars) ----------
const identityControllers = { main: null, peer: null };
let identityAmbience = null;
let identityPeerAmbience = null;
let identitySoloMount = null; // only set in solo mode — what the collapse/expand jump animates
let flowDotEl = null;

function rebuildIdentity() {
  identityControllers.main?.destroy();
  identityControllers.peer?.destroy();
  identityAmbience?.destroy();
  identityPeerAmbience?.destroy();
  identityAvatars.innerHTML = '';
  identityAmbience = null;
  identityPeerAmbience = null;
  identitySoloMount = null;
  flowDotEl = null;
  if (!currentAgentId) return;
  const agent = agents[currentAgentId];
  const peerId = coworkActive() ? coworkAgentId : null;

  if (peerId) {
    const leftMount = document.createElement('div');
    const link = document.createElement('div'); link.className = 'identity-link';
    flowDotEl = document.createElement('span'); flowDotEl.className = 'flow-dot';
    link.appendChild(flowDotEl);
    const rightMount = document.createElement('div');
    identityAvatars.append(leftMount, link, rightMount);
    identityControllers.main = mkAvatar(leftMount, { size: 42, color: agent.color, expression: agent.expr });
    identityControllers.peer = mkAvatar(rightMount, { size: 42, color: agents[peerId].color, expression: agents[peerId].expr });
    identityAmbience = window.NexoAvatar.attachAmbience(leftMount, identityControllers.main, { idleCycle: true, hoverHappy: true, clickReact: true });
    identityPeerAmbience = window.NexoAvatar.attachAmbience(rightMount, identityControllers.peer, { idleCycle: true, hoverHappy: true, clickReact: true });
  } else {
    const mount = document.createElement('div');
    identityAvatars.appendChild(mount);
    identityControllers.main = mkAvatar(mount, { size: 52, color: agent.color, expression: agent.expr });
    identityControllers.peer = null;
    identityAmbience = window.NexoAvatar.attachAmbience(mount, identityControllers.main, { idleCycle: true, hoverHappy: true, clickReact: true });
    identitySoloMount = mount;
  }

  identityName.innerHTML = '';
  const nameSpan = document.createElement('span'); nameSpan.style.color = agent.color; nameSpan.textContent = agent.name.toUpperCase();
  identityName.appendChild(nameSpan);
  if (peerId) {
    const plus = document.createElement('span'); plus.style.color = '#55554F'; plus.textContent = '+';
    const peerSpan = document.createElement('span'); peerSpan.style.color = agents[peerId].color; peerSpan.textContent = agents[peerId].name.toUpperCase();
    identityName.append(plus, peerSpan);
  }
  refreshIdentityState();
}

function refreshIdentityState() {
  if (!currentAgentId) return;
  identityControllers.main?.play(mainMood);
  identityControllers.peer?.play(peerMood);
  const peerId = coworkActive() ? coworkAgentId : null;
  identitySub.textContent = peerId
    ? `cowork · ${agents[peerId].cmd} · ${COWORK_MODES[coworkMode].label.toLowerCase()}`
    : `${activeModel === 'default' ? 'predeterminado' : activeModel} · ${MOOD_LABEL[mainMood] || 'listo'}`;
  if (flowDotEl && peerId) {
    const flowColor = peerMood !== 'idle' ? agents[peerId].color : agents[currentAgentId].color;
    flowDotEl.style.background = flowColor;
    flowDotEl.style.boxShadow = `0 0 10px ${flowColor}`;
  }
}

function setCoworkAgent(id) {
  if (coworkFlow && coworkFlow.guestId !== id) stopCoworkFlow('Cowork cancelado al cambiar de agente invitado.');
  coworkAgentId = id || null;
  coworkWorking = false;
  pendingCoworkResult = null;
  peerMood = 'idle';
  rebuildIdentity();
  syncUI();
}

window.electronAPI.onCoworkStatus(({ state, agentId }) => {
  if (agentId && agentId !== coworkAgentId) return;
  coworkWorking = state === 'working';
  if (coworkAgentId && coworkWorking) setPeerState('thinking');
});

window.electronAPI.onCoworkResult(({ ok, message, agentId }) => {
  const review = String(message || '').slice(-6000);
  const pending = finishCoworkCard(ok, ok ? review : String(message || 'no pudo completar la subtarea').slice(-1500));
  if (agentId && agentId !== coworkAgentId) return;
  coworkWorking = false;
  if (!coworkAgentId) return;
  if (!ok) {
    setPeerState('error');
    if (!pending) showCoworkNotice(`${agents[coworkAgentId].name}: ${String(message || 'no pudo completar la subtarea').slice(-500)}`);
    return;
  }
  coworkNotice.hidden = true;
  setPeerState('happy');
  if (pending && pending.sessionId !== currentTerminalSessionId) return;
  if (chatModeActive() && chatSessionRun()) {
    pendingCoworkResult = review;
  } else if (!agentBusy || chatModeActive()) {
    const prompt = `Nexo recibió este aporte cowork de ${agents[coworkAgentId].name} en modo ${COWORK_MODES[coworkMode].label}. Integra únicamente lo útil en la tarea actual:\n\n${review}`;
    sendPromptSafely(prompt, currentTerminalSessionId, `Integra el aporte de ${agents[coworkAgentId].name}`);
    setMainState('thinking', true);
  } else {
    pendingCoworkResult = review;
  }
});

// ---------- Conversations ----------
function buildConvItem(agentId, item) {
  const btn = document.createElement('button');
  btn.className = 'conv-item' + (item.id === currentConversationId ? ' active' : '');
  btn.innerHTML = '<span class="conv-dot"></span><span class="conv-texts"><span class="conv-title"></span><span class="conv-meta"></span></span>';
  btn.querySelector('.conv-title').textContent = item.title;
  btn.querySelector('.conv-meta').textContent = new Date(item.date).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  btn.addEventListener('click', () => startAgent(agentId, item));
  return btn;
}

async function renderConversations(agentId) {
  convList.innerHTML = '<div class="history-state">Cargando conversaciones...</div>';
  const result = await window.electronAPI.listConversations(agentId);
  if (currentAgentId !== agentId) return;

  const conversations = result.conversations || [];
  lastConvCount[agentId] = conversations.length;
  updateRailDot(agentId);
  convList.innerHTML = '';

  if (result.error) {
    convList.innerHTML = '<div class="history-state history-error">No se pudo cargar el historial.</div>';
    convCount.textContent = '0';
    return;
  }
  convCount.textContent = String(conversations.length);
  if (!conversations.length) {
    convList.innerHTML = '<div class="history-state">Todavía no hay conversaciones.</div>';
    return;
  }

  const groups = { HOY: [], AYER: [], ANTERIOR: [] };
  conversations.forEach(item => groups[groupLabel(item.date)].push(item));
  ['HOY', 'AYER', 'ANTERIOR'].forEach(label => {
    if (!groups[label].length) return;
    const h = document.createElement('div'); h.className = 'conv-group-label'; h.textContent = label;
    convList.appendChild(h);
    groups[label].forEach(item => convList.appendChild(buildConvItem(agentId, item)));
  });
}

async function prefetchConversationCounts() {
  await Promise.all(Object.keys(agents).map(async id => {
    try {
      const result = await window.electronAPI.listConversations(id);
      lastConvCount[id] = (result.conversations || []).length;
    } catch {
      lastConvCount[id] = 0;
    }
    updateRailDot(id);
  }));
}

async function loadAgentCapabilities(agentId) {
  const requestId = ++capabilitiesRequest;
  const result = await window.electronAPI.getAgentCapabilities(agentId);
  if (requestId !== capabilitiesRequest || currentAgentId !== agentId) return;
  availableModels = result.models || [];
  if (paletteOpenState) renderPalette();
}

function terminalContextKey() {
  return `${activeConnectionId || 'local'}::${currentProjectPath || 'home'}`;
}

function terminalTabsForContext() {
  const key = terminalContextKey();
  if (!terminalTabsByContext.has(key)) {
    const tab = { id: `shell-${++terminalTabSequence}`, name: 'Shell 1' };
    terminalTabsByContext.set(key, [tab]);
    activeTerminalTabByContext.set(key, tab.id);
  }
  return terminalTabsByContext.get(key);
}

function activeTerminalTab() {
  const tabs = terminalTabsForContext();
  const key = terminalContextKey();
  return tabs.find(tab => tab.id === activeTerminalTabByContext.get(key)) || tabs[0];
}

function terminalSessionId(tabId) {
  return `${terminalContextKey()}::terminal::${tabId}`;
}

function renderTerminalTabs() {
  const isTerminal = currentAgentId === 'terminal';
  terminalTabsEl.hidden = !isTerminal;
  terminalNewTab.hidden = !isTerminal;
  terminalAgentLabel.hidden = isTerminal;
  terminalTabsEl.innerHTML = '';
  if (!isTerminal) return;
  const activeId = activeTerminalTab().id;
  terminalTabsForContext().forEach(tab => {
    const button = document.createElement('button'); button.type = 'button'; button.className = `terminal-tab${tab.id === activeId ? ' active' : ''}`;
    const name = document.createElement('span'); name.className = 'terminal-tab-name'; name.textContent = tab.name;
    const close = document.createElement('span'); close.className = 'terminal-tab-close'; close.textContent = '×'; close.title = 'Cerrar terminal';
    close.addEventListener('click', event => { event.stopPropagation(); closeTerminalTab(tab.id); });
    button.append(name, close);
    button.addEventListener('click', () => activateTerminalTab(tab.id));
    terminalTabsEl.appendChild(button);
  });
}

function activateTerminalTab(tabId) {
  activeTerminalTabByContext.set(terminalContextKey(), tabId);
  startAgent('terminal', null, false, tabId);
  term.focus();
}

function createTerminalTab() {
  const tabs = terminalTabsForContext();
  const tab = { id: `shell-${++terminalTabSequence}`, name: `Shell ${tabs.length + 1}` };
  tabs.push(tab);
  activateTerminalTab(tab.id);
}

function closeTerminalTab(tabId) {
  const key = terminalContextKey();
  const tabs = terminalTabsForContext();
  const index = tabs.findIndex(tab => tab.id === tabId);
  if (index < 0) return;
  window.electronAPI.stopTerminalSession(terminalSessionId(tabId));
  tabs.splice(index, 1);
  if (!tabs.length) {
    const replacement = { id: `shell-${++terminalTabSequence}`, name: 'Shell 1' };
    tabs.push(replacement);
  }
  const next = tabs[Math.min(index, tabs.length - 1)];
  activeTerminalTabByContext.set(key, next.id);
  startAgent('terminal', null, false, next.id);
}

// ---------- Start an agent / PTY ----------
function startAgent(agentId, conversation = null, restart = false, terminalTabId = null, preserveChat = false, sessionOverride = null) {
  const previousMessages = preserveChat && currentTerminalSessionId ? [...chatSessionMessages()] : null;
  const previousAttachments = preserveChat && currentTerminalSessionId ? [...chatSessionAttachments()] : null;
  stopChatSync();
  chatActivity.hidden = true;
  stopCoworkFlow('Cowork cancelado al cambiar de sesión. Lo que estuviera haciendo el invitado puede quedar a medias.');
  window.electronAPI.cancelCoworkTask();
  finishCoworkCard(false, 'Cowork cancelado al cambiar de sesión.');
  setCoworkAgent(null);
  const switchingAgent = currentAgentId !== agentId;
  currentAgentId = agentId;
  lastAgentId = agentId;
  promptBuffer = '';
  terminalTranscript = '';
  availableModels = [];
  mainMood = agentId === 'terminal' ? 'idle' : 'listening';
  agentBusy = false;

  const agent = agents[agentId];
  terminalAgentLabel.textContent = agent.name;
  terminalPanelKind.textContent = agentId === 'terminal' ? 'TERMINAL' : 'AGENTE';
  terminalMinimize.title = agentId === 'terminal' ? 'Minimizar terminal' : 'Minimizar chat';
  terminalMinimize.setAttribute('aria-label', terminalMinimize.title);
  const shellTab = agentId === 'terminal' ? (terminalTabId || activeTerminalTab().id) : null;
  if (shellTab) activeTerminalTabByContext.set(terminalContextKey(), shellTab);

  const contextPrefix = `${activeConnectionId || 'local'}::${currentProjectPath || 'home'}::${agentId}::`;
  let sessionKey = `${contextPrefix}${conversation?.id || 'active'}`;
  if (conversation) {
    for (const [key, saved] of conversationBySession) {
      if (key.startsWith(contextPrefix) && saved.id === conversation.id) sessionKey = key;
    }
  }
  currentTerminalSessionId = shellTab ? terminalSessionId(shellTab) : (sessionOverride || sessionKey);
  if (!sessionContexts.has(currentTerminalSessionId)) {
    sessionContexts.set(currentTerminalSessionId, {
      agentId, connectionId: activeConnectionId || null, projectId: currentProjectId, projectPath: currentProjectPath
    });
  }
  doneSessions.delete(currentTerminalSessionId);
  if (restart && !preserveChat && !chatRunsBySession.has(currentTerminalSessionId)) {
    chatBySession.delete(currentTerminalSessionId);
    conversationBySession.delete(currentTerminalSessionId);
    terminalPromptSessions.delete(currentTerminalSessionId);
    if (ptyKeyBySession.has(currentTerminalSessionId)) window.electronAPI.stopTerminalSession(currentTerminalSessionId);
    ptyKeyBySession.delete(currentTerminalSessionId);
  }
  const savedConversation = conversationBySession.get(currentTerminalSessionId);
  currentConversationId = conversation?.id || savedConversation?.id || null;
  currentConversationTitle = conversation?.title || savedConversation?.title || null;
  if (restart || !chatStartedAt.has(currentTerminalSessionId)) chatStartedAt.set(currentTerminalSessionId, Date.now());
  if (previousMessages) chatBySession.set(currentTerminalSessionId, previousMessages);
  if (previousAttachments) attachmentsBySession.set(currentTerminalSessionId, previousAttachments);
  activeModel = preferredModel(agentId);
  setAccent(agent.color);
  renderTerminalTabs();
  term.reset();
  renderChatAttachments();
  setChatAttachStatus('');
  updateChatAgentState(agentId === 'terminal' ? 'terminal' : 'launching', false);
  if (chatSessionMessages().length || !conversation) renderChatMessages();
  else loadChatHistory(agentId, conversation, currentTerminalSessionId);
  setAgentView(agentView);
  if (switchingAgent && viewSession.classList.contains('active')) {
    companion.say(agentId === 'terminal' ? 'Terminal lista ⌨️' : `Hablemos con ${agent.name}`);
  }

  updateBannerAgent();
  updateSessionPath();
  rebuildIdentity();
  renderConversations(agentId);
  loadAgentCapabilities(agentId);
  refreshExplorer();
  refreshAgentActivity();
  syncUI();
}

// ---------- View transitions ----------
function goHome() {
  persistEditorTabs();
  if (currentAgentId) {
    // Los agentes que siguen trabajando no se detienen al volver al inicio.
    window.electronAPI.stopIdleTerminals([]);
    stopCoworkFlow('Cowork cancelado al volver al inicio. Lo que estuviera haciendo el invitado puede quedar a medias.');
    window.electronAPI.cancelCoworkTask();
    finishCoworkCard(false, 'Cowork cancelado.');
  }
  coworkAgentId = null; coworkWorking = false; pendingCoworkResult = null;
  currentAgentId = null; currentConversationId = null; currentConversationTitle = null;
  clearTimeout(responseTimer); clearTimeout(moodResetTimer);
  mainMood = 'idle'; peerMood = 'idle';
  term.reset();
  for (const sessionId of [...ptyKeyBySession.keys()]) if (!ptyBusySessions.has(sessionId)) ptyKeyBySession.delete(sessionId);
  viewSession.classList.remove('active');
  viewHome.classList.add('active');
  refreshAgentActivity();
  setAccent('#F2F1EC');
  homeAvatarCtrl.setColor('#F2F1EC');
  closePalette();
  renderRailSelection();
  applyHomeLevel();
  companion.returnHome();
}

function enterSession(id, options = {}) {
  viewHome.classList.remove('active');
  viewSession.classList.add('active');
  viewSession.classList.add('entering');
  setTimeout(() => viewSession.classList.remove('entering'), 600);
  playSound('open');
  startAgent(id, options.conversation || null, false, null, false, options.sessionKey || null);
}

function openAgent(id, after, options = {}) {
  // Cambiar de agente dentro de una sesión no reconstruye el workspace.
  // El editor y, próximamente, todas sus pestañas pertenecen al proyecto;
  // únicamente sustituimos el proceso y la conversación del agente.
  if (viewSession.classList.contains('active')) {
    startAgent(id, options.conversation || null, false, null, false, options.sessionKey || null);
    if (openEditorFile) {
      editorMessage.textContent = codeEditor.getValue() !== editorSavedContent
        ? `Cambios sin guardar · contexto compartido con ${agents[id].name}`
        : `Contexto compartido con ${agents[id].name}`;
    }
    if (after) setTimeout(after, 1200);
    return;
  }
  const go = () => { enterSession(id, options); if (after) setTimeout(after, 1200); };
  if (!viewHome.classList.contains('active')) { go(); return; }
  homeCenter.classList.add('leaving');
  setAccent(agents[id].color);
  companion.launchFromHero(agents[id]);
  setTimeout(() => { homeCenter.classList.remove('leaving'); go(); }, 520);
}

function setHomeHover(id) {
  if (homeCenter.classList.contains('leaving')) return;
  homeKicker.textContent = id ? `${agents[id].name.toUpperCase()} · $ ${agents[id].cmd}` : 'CENTRO DE AGENTES';
  setAccent(id ? agents[id].color : '#F2F1EC');
  homeAvatarCtrl.play(id ? 'curious' : 'idle');
}

// ---------- Rail / Home builders ----------
const railControllers = {};
const homeCardPills = {};
function updateRailDot(agentId) {
  const entry = railControllers[agentId];
  if (entry) entry.dot.classList.toggle('has-conversations', Boolean(lastConvCount[agentId]));
  const pill = homeCardPills[agentId];
  if (pill) {
    const count = lastConvCount[agentId] || 0;
    pill.lastChild.textContent = agentId === 'terminal' ? 'shell' : count ? `${count} chats` : 'listo';
  }
}

function buildRail() {
  Object.keys(agents).forEach(id => {
    const agent = agents[id];
    const btn = document.createElement('button');
    btn.className = 'rail-agent';
    btn.title = agent.name;
    const mount = document.createElement('div');
    btn.appendChild(mount);
    const dot = document.createElement('span'); dot.className = 'rail-dot';
    btn.appendChild(dot);
    const ring = document.createElement('span'); ring.className = 'rail-work-ring';
    const status = document.createElement('span'); status.className = 'rail-status';
    btn.style.setProperty('--agent-color', agent.color);
    btn.append(ring, status);
    btn.addEventListener('click', () => openAgentFromRail(id));
    railAgentsEl.appendChild(btn);
    const avatar = mkAvatar(mount, { size: 34, color: agent.color, expression: agent.expr });
    const ambience = window.NexoAvatar.attachAmbience(mount, avatar, { idleCycle: true, hoverHappy: true, clickReact: true });
    railControllers[id] = { btn, dot, avatar, ambience, status, activity: '' };
  });
}

const ARROW_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const HOME_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1v-7.5Z"/></svg>';
const PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const SERVER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="4.5" width="16" height="6.5" rx="1.8"/><rect x="4" y="13" width="16" height="6.5" rx="1.8"/><path d="M8 7.75h.01M8 16.25h.01"/></svg>';
const LAPTOP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="14" height="10" rx="1.6"/><path d="M3 19h18"/></svg>';
const AGENT_DESC = {
  antigravity: 'Agente de Google para explorar, planear y construir, con navegador integrado.',
  codex: 'Agente de OpenAI enfocado en código: lee, edita y ejecuta dentro de tu proyecto.',
  claude: 'Claude Code de Anthropic: razonamiento profundo y edición precisa de código.',
  terminal: 'Una terminal bash de Nexo con pestañas, local o por SSH.'
};

function cardFoot(label, extra) {
  const foot = document.createElement('div');
  foot.className = 'card-foot';
  const text = document.createElement('span'); text.textContent = label;
  const arrow = document.createElement('span'); arrow.innerHTML = ARROW_SVG;
  foot.append(text, extra || arrow);
  return foot;
}

function buildHomeCards() {
  Object.keys(agents).forEach((id, index) => {
    const agent = agents[id];
    const btn = document.createElement('button');
    btn.className = 'home-card agent-card';
    btn.style.setProperty('--card-color', agent.color);
    btn.style.setProperty('--i', index);
    const top = document.createElement('div'); top.className = 'card-top';
    const mount = document.createElement('div');
    const avatarWrap = document.createElement('div'); avatarWrap.className = 'card-avatar'; avatarWrap.appendChild(mount);
    const pill = document.createElement('span'); pill.className = 'card-pill';
    pill.append(document.createElement('i'), document.createTextNode(id === 'terminal' ? 'shell' : 'listo'));
    homeCardPills[id] = pill;
    top.append(avatarWrap, pill);
    const name = document.createElement('h3'); name.className = 'card-name'; name.textContent = agent.name;
    const desc = document.createElement('p'); desc.className = 'card-desc'; desc.textContent = AGENT_DESC[id] || '';
    btn.append(top, name, desc, cardFoot(id === 'terminal' ? `$ ${agent.cmd} · abrir` : `$ ${agent.cmd} · abrir chat`));
    btn.addEventListener('click', () => openAgent(id));
    btn.addEventListener('mouseenter', () => setHomeHover(id));
    btn.addEventListener('mouseleave', () => setHomeHover(null));
    homeCards.appendChild(btn);
    const cardAvatar = mkAvatar(mount, { size: 52, color: agent.color, expression: agent.expr });
    window.NexoAvatar.attachAmbience(mount, cardAvatar, { idleCycle: true, hoverHappy: true, clickReact: false });
    updateRailDot(id);
  });
}

// ---------- Projects (carpetas) ----------
const homeSectionKicker = document.getElementById('home-section-kicker');
const homeSectionTitle = document.getElementById('home-section-title');
const homeSectionSub = document.getElementById('home-section-sub');
const homeSideConnections = document.getElementById('home-side-connections');
const homeSideProjects = document.getElementById('home-side-projects');
const homeSideCount = document.getElementById('home-side-count');
const homeSideControl = document.getElementById('home-side-control');

function applyHomeLevel() {
  const inProject = Boolean(currentProjectId);
  homeCenter.classList.toggle('level-agents', inProject);
  homeCenter.classList.toggle('level-projects', !inProject);
  btnProjectBack.style.display = inProject ? '' : 'none';
  homePathText.textContent = inProject ? `/ ${currentProjectPath || '~'}` : '';
  const connection = connections.find(c => c.id === activeConnectionId);
  if (inProject) {
    const project = currentProjectId === HOME_PROJECT.id ? HOME_PROJECT : projects.find(p => p.id === currentProjectId);
    homeSectionKicker.textContent = 'PASO 2 · AGENTE';
    homeSectionTitle.textContent = `¿Quién trabaja en ${project?.name || 'este proyecto'}?`;
    homeSectionSub.textContent = currentProjectPath || 'sin carpeta';
  } else {
    homeSectionKicker.textContent = 'PASO 1 · PROYECTO';
    homeSectionTitle.textContent = '¿Dónde trabajamos hoy?';
    homeSectionSub.textContent = `${projectsForContext().length} proyectos · ${connection ? connection.name : 'local'}`;
  }
  buildHomeSidebar();
}

function sideLink({ icon, title, subtitle, active, onClick, index = 0 }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `side-link${active ? ' active' : ''}`;
  btn.style.animationDelay = `${index * 40}ms`;
  const iconEl = document.createElement('span'); iconEl.className = 'side-link-icon'; iconEl.innerHTML = icon;
  const texts = document.createElement('span'); texts.className = 'side-link-text';
  const strong = document.createElement('strong'); strong.textContent = title;
  texts.appendChild(strong);
  if (subtitle) { const small = document.createElement('small'); small.textContent = subtitle; texts.appendChild(small); }
  btn.append(iconEl, texts);
  btn.addEventListener('click', onClick);
  return btn;
}

function buildHomeSidebar() {
  homeSideConnections.replaceChildren();
  [{ id: null, name: 'Local', raw: 'esta computadora' }, ...connections].forEach((connection, index) => {
    homeSideConnections.appendChild(sideLink({
      icon: connection.id ? SERVER_SVG : LAPTOP_SVG,
      title: connection.name,
      subtitle: connection.id ? connection.raw : 'esta computadora',
      active: (connection.id || null) === (activeConnectionId || null),
      onClick: () => applyConnection(connection.id),
      index
    }));
  });
  homeSideProjects.replaceChildren();
  const list = [HOME_PROJECT, ...projectsForContext()];
  homeSideCount.textContent = String(list.length - 1);
  list.forEach((project, index) => {
    homeSideProjects.appendChild(sideLink({
      icon: project.id === HOME_PROJECT.id ? HOME_SVG : FOLDER_SVG,
      title: project.name,
      subtitle: project.path || '~',
      active: currentProjectId === project.id,
      onClick: () => { if (currentProjectId === project.id) backToProjects(); else enterProject(project); },
      index
    }));
  });
}
homeSideControl.addEventListener('click', () => openPalette());

function enterProject(project) {
  currentProjectId = project.id;
  currentProjectPath = project.path;
  applyHomeLevel();
}

function backToProjects() {
  currentProjectId = null;
  currentProjectPath = null;
  applyHomeLevel();
}

function currentProjectEntry() {
  if (!currentProjectId || currentProjectId === HOME_PROJECT.id) return null;
  return projects.find(p => p.id === currentProjectId) || null;
}

// ---------- Explorer (árbol de archivos local/remoto) ----------
async function loadNodeChildren(node) {
  node.loading = true;
  renderExplorer();
  const result = await window.electronAPI.listDir({ path: node.path, connectionId: node.connectionId });
  node.loading = false;
  node.children = (result?.entries || []).map(entry => ({
    name: entry.name,
    path: `${node.path.replace(/\/$/, '')}/${entry.name}`,
    connectionId: node.connectionId,
    isDirectory: entry.isDirectory,
    expanded: false,
    children: null,
    loading: false,
    loadError: null
  }));
  node.loadError = result?.error || null;
  renderExplorer();
}

async function toggleExplorerNode(node) {
  node.expanded = !node.expanded;
  if (node.expanded && node.children === null && !node.loading) {
    await loadNodeChildren(node);
    return;
  }
  renderExplorer();
}

const LANGUAGE_NAMES = {
  js: 'JavaScript', jsx: 'JavaScript JSX', mjs: 'JavaScript', cjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript JSX',
  html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'SCSS', json: 'JSON', md: 'Markdown', py: 'Python',
  sh: 'Shell', bash: 'Shell', yml: 'YAML', yaml: 'YAML', xml: 'XML', sql: 'SQL', php: 'PHP',
  go: 'Go', rs: 'Rust', java: 'Java', c: 'C', h: 'C', cpp: 'C++', vue: 'Vue', svelte: 'Svelte'
};

const FILE_KIND_BY_EXT = {
  js: 'script', jsx: 'script', mjs: 'script', cjs: 'script', ts: 'typed', tsx: 'typed',
  html: 'markup', htm: 'markup', vue: 'markup', svelte: 'markup', css: 'style', scss: 'style', less: 'style',
  json: 'data', yml: 'data', yaml: 'data', xml: 'data', csv: 'data', sql: 'data',
  md: 'docs', mdx: 'docs', txt: 'docs', pdf: 'docs', py: 'python', sh: 'shell', bash: 'shell', zsh: 'shell',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', webp: 'image', ico: 'image',
  lock: 'lock', env: 'config', toml: 'config', ini: 'config', conf: 'config', go: 'code', rs: 'code', java: 'code',
  c: 'code', h: 'code', cpp: 'code', cs: 'code', php: 'code', rb: 'code'
};

const FILE_KIND_LABEL = {
  script: 'JS', typed: 'TS', markup: '<>', style: '#', data: '{}', docs: '¶', python: 'PY', shell: '$_',
  image: '▧', lock: '⌾', config: '⚙', code: '</>', file: '·'
};

function fileKind(node) {
  if (node.isDirectory) {
    if (/^(src|app|lib|components?|pages?)$/i.test(node.name)) return 'folder-source';
    if (/^(assets?|public|static|images?|icons?)$/i.test(node.name)) return 'folder-asset';
    if (/^(docs?|reports?|backups?)$/i.test(node.name)) return 'folder-docs';
    if (/^(node_modules|vendor|dist|build|coverage)$/i.test(node.name)) return 'folder-muted';
    return 'folder';
  }
  const lower = node.name.toLowerCase();
  if (lower === 'dockerfile' || lower === 'makefile' || lower.startsWith('.env')) return 'config';
  const ext = lower.includes('.') ? lower.split('.').pop() : '';
  return FILE_KIND_BY_EXT[ext] || 'file';
}

function editorLanguageFor(name) {
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  return LANGUAGE_NAMES[ext] || (['Dockerfile', 'Makefile'].includes(name) ? name : 'Texto');
}

function editorKey(node) { return `${node.connectionId || 'local'}::${node.path}`; }
function activeEditorTab() { return editorTabs.find(tab => tab.key === activeEditorKey) || null; }
function tabIsDirty(tab) { return Boolean(tab) && codeEditor.getValue(tab.key) !== tab.savedContent; }

function persistEditorTabs() {
  if (!explorerContextKey) return;
  localStorage.setItem(`nexo.tabs.${explorerContextKey}`, JSON.stringify({
    active: activeEditorKey,
    paths: editorTabs.map(tab => tab.node.path)
  }));
}

function renderEditorTabs() {
  editorTabsEl.innerHTML = '';
  editorTabs.forEach(tab => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'editor-tab' + (tab.key === activeEditorKey ? ' active' : '');
    button.title = tab.node.path;
    const kind = fileKind(tab.node);
    const icon = document.createElement('span'); icon.className = `editor-file-icon kind-${kind}`; icon.textContent = FILE_KIND_LABEL[kind] || '·';
    const name = document.createElement('span'); name.className = 'editor-tab-name'; name.textContent = tab.node.name;
    const dirty = document.createElement('span'); dirty.className = 'editor-dirty' + (tabIsDirty(tab) ? ' visible' : '');
    const close = document.createElement('span'); close.className = 'editor-tab-close'; close.textContent = '×'; close.title = 'Cerrar';
    close.addEventListener('click', event => { event.stopPropagation(); closeEditorTab(tab.key); });
    button.append(icon, name, dirty, close);
    button.addEventListener('click', () => activateEditorTab(tab.key));
    editorTabsEl.appendChild(button);
  });
}

function updateEditorDirty(id = activeEditorKey) {
  const tab = editorTabs.find(item => item.key === id);
  if (!tab) return;
  renderEditorTabs();
  if (id === activeEditorKey) {
    const dirty = tabIsDirty(tab);
    editorSave.disabled = !dirty;
    editorMessage.textContent = dirty ? 'Cambios sin guardar' : 'Guardado';
  }
}

function activateEditorTab(key) {
  const tab = editorTabs.find(item => item.key === key);
  if (!tab) return;
  activeEditorKey = key;
  openEditorFile = tab.node;
  editorSavedContent = tab.savedContent;
  editorBreadcrumb.textContent = tab.node.path;
  editorLanguage.textContent = tab.language;
  codeEditor.openDocument(tab.key, tab.initialContent, tab.language);
  editorPane.hidden = false;
  workspaceShell.classList.add('has-editor');
  editorLoading.hidden = true;
  editorWorkspace.hidden = false;
  document.querySelectorAll('.explorer-row').forEach(row => row.classList.toggle('active', row.dataset.path === tab.node.path));
  renderEditorTabs();
  updateEditorDirty();
  persistEditorTabs();
  requestAnimationFrame(() => companion.visit(document.querySelector('.editor-tab.active') || editorTabsEl, { place: 'top-right', dx: 10, dy: 22, text: `Abriendo ${tab.node.name}`, stay: 3600 }));
}

async function openFileInEditor(node, force = false) {
  const key = editorKey(node);
  if (!force && editorTabs.some(tab => tab.key === key)) { activateEditorTab(key); return true; }
  const token = ++editorLoadToken;
  editorPane.hidden = false;
  workspaceShell.classList.add('has-editor');
  editorWorkspace.hidden = true;
  editorLoading.hidden = false;
  editorLoading.textContent = 'Abriendo archivo…';
  editorLoading.classList.remove('error');
  const result = await window.electronAPI.readFile({ path: node.path, connectionId: node.connectionId });
  if (token !== editorLoadToken) return;
  if (result?.error) {
    editorLoading.textContent = result.error;
    editorLoading.classList.add('error');
    return false;
  }
  const language = editorLanguageFor(node.name);
  const existing = editorTabs.find(tab => tab.key === key);
  if (existing) {
    codeEditor.openDocument(key, existing.initialContent, existing.language);
    codeEditor.setValue(result.content ?? '');
    existing.initialContent = result.content ?? '';
    existing.savedContent = result.content ?? '';
  } else {
    editorTabs.push({ key, node, language, initialContent: result.content ?? '', savedContent: result.content ?? '' });
  }
  activateEditorTab(key);
  return true;
}

async function saveEditorFile() {
  const tab = activeEditorTab();
  if (!tab || !tabIsDirty(tab)) return;
  editorSave.disabled = true;
  editorMessage.textContent = 'Guardando…';
  const content = codeEditor.getValue(tab.key);
  const result = await window.electronAPI.writeFile({ path: tab.node.path, connectionId: tab.node.connectionId, content });
  if (result?.error) { editorMessage.textContent = `Error: ${result.error}`; editorSave.disabled = false; return; }
  tab.savedContent = content;
  editorSavedContent = content;
  updateEditorDirty(tab.key);
}

function diagnosticSeverity(value) {
  return ({ 1: 'error', 2: 'warning', 3: 'info', 4: 'hint' })[value] || 'error';
}

function diagnosticPath(uri) {
  try {
    const parsed = new URL(uri);
    return decodeURIComponent(parsed.pathname);
  } catch { return String(uri || '').replace(/^file:\/\//, ''); }
}

function allDiagnostics() {
  return [...diagnosticsBySource.values()].flat().sort((a, b) => {
    const severity = (a.severity || 1) - (b.severity || 1);
    if (severity) return severity;
    return diagnosticPath(a.uri).localeCompare(diagnosticPath(b.uri)) || a.range.start.line - b.range.start.line;
  });
}

function renderProblems() {
  const diagnostics = allDiagnostics();
  const errors = diagnostics.filter(item => diagnosticSeverity(item.severity) === 'error').length;
  const warnings = diagnostics.filter(item => diagnosticSeverity(item.severity) === 'warning').length;
  problemsCount.textContent = diagnostics.length;
  problemsToggle.textContent = diagnostics.length ? `✕ ${errors}  △ ${warnings}` : '✓ 0 problemas';
  problemsToggle.classList.toggle('has-errors', errors > 0);
  problemsToggle.classList.toggle('has-warnings', !errors && warnings > 0);
  const visible = diagnostics.filter(item => problemsSeverity === 'all' || diagnosticSeverity(item.severity) === problemsSeverity);
  problemsList.innerHTML = '';
  if (!visible.length) {
    const empty = document.createElement('div'); empty.className = 'problems-empty';
    empty.textContent = diagnostics.length ? 'No hay problemas con este filtro.' : 'No se encontraron problemas.';
    problemsList.appendChild(empty);
    return;
  }
  visible.forEach(item => {
    const severity = diagnosticSeverity(item.severity);
    const filePath = diagnosticPath(item.uri);
    const row = document.createElement('button'); row.type = 'button'; row.className = 'problem-row';
    const icon = document.createElement('span'); icon.className = `problem-icon ${severity}`; icon.textContent = severity === 'error' ? '●' : severity === 'warning' ? '▲' : '◆';
    const message = document.createElement('span'); message.className = 'problem-message'; message.textContent = item.message;
    const source = document.createElement('span'); source.className = 'problem-source'; source.textContent = item.source || item.server;
    message.appendChild(source);
    const location = document.createElement('span'); location.className = 'problem-location';
    location.textContent = `${filePath.split('/').pop()}:${item.range.start.line + 1}:${item.range.start.character + 1}`;
    row.append(icon, message, location);
    row.title = filePath;
    row.addEventListener('click', async () => {
      const opened = await openFileInEditor({ name: filePath.split('/').pop(), path: filePath, connectionId: explorerRoot?.connectionId || null, isDirectory: false });
      if (opened) codeEditor.goTo(item.range.start.line + 1, item.range.start.character + 1, Math.max(1, item.range.end.character - item.range.start.character));
    });
    problemsList.appendChild(row);
  });
}

function closeEditorTab(key, force = false) {
  const index = editorTabs.findIndex(tab => tab.key === key);
  if (index < 0) return false;
  const tab = editorTabs[index];
  if (!force && tabIsDirty(tab) && !window.confirm(`Hay cambios sin guardar en ${tab.node.name}. ¿Cerrar?`)) return false;
  editorTabs.splice(index, 1);
  codeEditor.closeDocument(key);
  if (activeEditorKey === key) {
    const next = editorTabs[Math.min(index, editorTabs.length - 1)];
    activeEditorKey = null;
    if (next) activateEditorTab(next.key);
  }
  if (!editorTabs.length) closeEditor(true);
  else renderEditorTabs();
  persistEditorTabs();
  return true;
}

function closeEditor(force = false) {
  if (!force && editorTabs.some(tabIsDirty) && !window.confirm('Hay pestañas con cambios sin guardar. ¿Cerrar todas?')) return;
  ++editorLoadToken;
  editorTabs.forEach(tab => codeEditor.closeDocument(tab.key));
  editorTabs = [];
  activeEditorKey = null;
  openEditorFile = null;
  editorSavedContent = '';
  editorPane.hidden = true;
  workspaceShell.classList.remove('has-editor');
  terminalContainer.classList.remove('minimized');
  terminalMinimize.textContent = '—';
  terminalMinimize.title = 'Minimizar chat';
  terminalMinimize.setAttribute('aria-label', 'Minimizar chat');
  terminalContainer.removeAttribute('style');
  document.querySelectorAll('.explorer-row.active').forEach(row => row.classList.remove('active'));
  requestAnimationFrame(() => { fitAddon.fit(); window.electronAPI.resizeTerminal(term.cols, term.rows); term.focus(); });
}

function quickOpenMatches(query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return quickOpenFiles.map(path => {
    const lower = path.toLowerCase();
    const name = lower.split('/').pop();
    if (!terms.every(term => lower.includes(term))) return null;
    let score = terms.reduce((total, term) => total + (name.startsWith(term) ? 30 : name.includes(term) ? 15 : 3), 0);
    score -= path.length / 100;
    return { path, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, 80);
}

function renderQuickOpen() {
  const matches = quickOpenMatches(quickOpenInput.value);
  quickOpenSelection = Math.max(0, Math.min(quickOpenSelection, matches.length - 1));
  quickOpenResults.innerHTML = '';
  if (!matches.length) {
    const empty = document.createElement('div'); empty.className = 'quick-open-empty'; empty.textContent = quickOpenFiles.length ? 'Sin coincidencias' : 'No hay archivos indexados';
    quickOpenResults.appendChild(empty);
    return;
  }
  matches.forEach((match, index) => {
    const row = document.createElement('button'); row.type = 'button'; row.className = 'quick-open-row' + (index === quickOpenSelection ? ' active' : '');
    const name = document.createElement('span'); name.className = 'quick-open-name'; name.textContent = match.path.split('/').pop();
    const path = document.createElement('span'); path.className = 'quick-open-path'; path.textContent = match.path.includes('/') ? match.path.slice(0, match.path.lastIndexOf('/')) : '.';
    row.append(name, path);
    row.addEventListener('mouseenter', () => {
      quickOpenSelection = index;
      [...quickOpenResults.children].forEach((child, childIndex) => child.classList.toggle('active', childIndex === index));
    });
    row.addEventListener('pointerdown', event => { event.preventDefault(); chooseQuickOpen(match.path); });
    quickOpenResults.appendChild(row);
  });
  quickOpenResults.children[quickOpenSelection]?.scrollIntoView({ block: 'nearest' });
}

function chooseQuickOpen(relativePath) {
  if (!relativePath || !explorerRoot) return;
  const node = {
    name: relativePath.split('/').pop(),
    path: `${explorerRoot.path.replace(/\/$/, '')}/${relativePath}`,
    connectionId: explorerRoot.connectionId,
    isDirectory: false
  };
  quickOpenOverlay.classList.remove('active');
  openFileInEditor(node);
}

async function openQuickOpen() {
  if (!explorerRoot || !viewSession.classList.contains('active')) return;
  quickOpenOverlay.classList.add('active');
  quickOpenInput.value = '';
  quickOpenSelection = 0;
  quickOpenResults.innerHTML = '<div class="quick-open-empty">Indexando archivos…</div>';
  quickOpenInput.focus();
  const root = explorerRoot;
  const result = await window.electronAPI.listFiles({ path: root.path, connectionId: root.connectionId });
  if (root !== explorerRoot || !quickOpenOverlay.classList.contains('active')) return;
  quickOpenFiles = result?.files || [];
  if (result?.error) {
    quickOpenResults.innerHTML = '';
    const error = document.createElement('div'); error.className = 'quick-open-empty error'; error.textContent = result.error;
    quickOpenResults.appendChild(error);
  } else renderQuickOpen();
}

async function restoreEditorTabs() {
  if (!explorerRoot || editorTabs.length) return;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(`nexo.tabs.${explorerContextKey}`) || 'null'); } catch { return; }
  if (!saved?.paths?.length) return;
  const paths = saved.paths.slice(0, 12);
  for (const filePath of paths) {
    if (typeof filePath !== 'string' || !filePath.startsWith(explorerRoot.path.replace(/\/$/, '') + '/')) continue;
    await openFileInEditor({
      name: filePath.split('/').pop(), path: filePath,
      connectionId: explorerRoot.connectionId, isDirectory: false
    });
  }
  if (saved.active && editorTabs.some(tab => tab.key === saved.active)) activateEditorTab(saved.active);
}

function renderSearchLine(container, match) {
  const query = projectSearchInput.value;
  const source = match.text || '';
  const index = source.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) { container.textContent = source; return; }
  container.append(document.createTextNode(source.slice(0, index)));
  const mark = document.createElement('mark');
  mark.textContent = projectReplacePreviewing ? projectReplaceInput.value : source.slice(index, index + query.length);
  if (projectReplacePreviewing) mark.className = 'replacement';
  container.append(mark, document.createTextNode(source.slice(index + query.length)));
}

function renderProjectSearch() {
  projectSearchResults.innerHTML = '';
  projectSearchSummary.textContent = `${projectSearchMatches.length} coincidencia${projectSearchMatches.length === 1 ? '' : 's'}${projectSearchMatches.length >= 500 ? ' · límite alcanzado' : ''}`;
  projectSearchMatches.forEach((match, index) => {
    const row = document.createElement('button'); row.type = 'button';
    row.className = 'project-search-row' + (index === projectSearchSelection ? ' active' : '');
    const location = document.createElement('span'); location.className = 'project-search-location'; location.textContent = `${match.path}:${match.line}:${match.column}`;
    const line = document.createElement('span'); line.className = 'project-search-line'; renderSearchLine(line, match);
    row.append(location, line);
    row.addEventListener('mouseenter', () => {
      projectSearchSelection = index;
      [...projectSearchResults.children].forEach((child, childIndex) => child.classList.toggle('active', childIndex === index));
    });
    row.addEventListener('pointerdown', event => { event.preventDefault(); openProjectSearchMatch(match); });
    projectSearchResults.appendChild(row);
  });
  projectSearchResults.children[projectSearchSelection]?.scrollIntoView({ block: 'nearest' });
}

async function runProjectSearch() {
  const query = projectSearchInput.value.trim();
  projectReplacePreviewing = false;
  if (query.length < 2 || !explorerRoot) {
    projectSearchMatches = [];
    projectSearchResults.innerHTML = '';
    projectSearchSummary.textContent = 'Escribe al menos 2 caracteres';
    return;
  }
  const request = ++projectSearchRequest;
  projectSearchSummary.textContent = 'Buscando…';
  const root = explorerRoot;
  const result = await window.electronAPI.searchProject({ path: root.path, connectionId: root.connectionId, query });
  if (request !== projectSearchRequest || root !== explorerRoot) return;
  projectSearchMatches = result?.matches || [];
  projectSearchSelection = 0;
  if (result?.error) {
    projectSearchResults.innerHTML = '';
    const error = document.createElement('div'); error.className = 'quick-open-empty error'; error.textContent = result.error;
    projectSearchResults.appendChild(error);
    projectSearchSummary.textContent = 'Error de búsqueda';
  } else renderProjectSearch();
}

function openProjectSearch() {
  if (!explorerRoot || !viewSession.classList.contains('active')) return;
  projectSearchOverlay.classList.add('active');
  projectSearchInput.focus();
  if (projectSearchInput.value.trim().length >= 2) runProjectSearch();
}

async function openProjectSearchMatch(match) {
  if (!match || !explorerRoot) return;
  const node = {
    name: match.path.split('/').pop(),
    path: `${explorerRoot.path.replace(/\/$/, '')}/${match.path.replace(/^\.\//, '')}`,
    connectionId: explorerRoot.connectionId, isDirectory: false
  };
  const opened = await openFileInEditor(node);
  if (!opened) {
    projectSearchOverlay.classList.add('active');
    projectSearchSummary.textContent = `No se pudo abrir ${match.path}`;
    return;
  }
  projectSearchOverlay.classList.remove('active');
  requestAnimationFrame(() => {
    codeEditor.goTo(match.line, match.column, projectSearchInput.value.length);
    editorMessage.textContent = `Resultado · ${match.path}:${match.line}:${match.column}`;
  });
}

function gitPayload(extra = {}) {
  return { path: explorerRoot?.path, connectionId: explorerRoot?.connectionId, ...extra };
}

function renderGitFiles() {
  gitFilesEl.innerHTML = '';
  if (!gitFiles.length) {
    const empty = document.createElement('div'); empty.className = 'git-empty'; empty.textContent = 'Árbol de trabajo limpio';
    gitFilesEl.appendChild(empty); return;
  }
  gitFiles.forEach(file => {
    const row = document.createElement('div'); row.className = 'git-file-row' + (selectedGitFile?.path === file.path ? ' active' : '');
    const status = document.createElement('span'); status.className = `git-file-status status-${file.untracked ? 'new' : file.staged ? 'staged' : 'modified'}`;
    status.textContent = file.untracked ? 'U' : file.staged && file.working ? '±' : file.staged ? file.x : file.y;
    const name = document.createElement('button'); name.type = 'button'; name.className = 'git-file-name'; name.textContent = file.path; name.title = file.path;
    name.addEventListener('click', () => loadGitDiff(file));
    const actions = document.createElement('span'); actions.className = 'git-file-actions';
    if (file.working || file.untracked) {
      const stage = document.createElement('button'); stage.type = 'button'; stage.textContent = '+'; stage.title = 'Stage';
      stage.addEventListener('click', () => changeGitStage(file, true)); actions.appendChild(stage);
    }
    if (file.staged) {
      const unstage = document.createElement('button'); unstage.type = 'button'; unstage.textContent = '−'; unstage.title = 'Unstage';
      unstage.addEventListener('click', () => changeGitStage(file, false)); actions.appendChild(unstage);
    }
    row.append(status, name, actions); gitFilesEl.appendChild(row);
  });
}

function renderGitDiff(diff) {
  gitDiffEl.innerHTML = '';
  String(diff || '').split('\n').forEach(line => {
    const span = document.createElement('span');
    span.className = line.startsWith('+++') || line.startsWith('---') ? 'diff-file' : line.startsWith('+') ? 'diff-add' : line.startsWith('-') ? 'diff-del' : line.startsWith('@@') ? 'diff-hunk' : '';
    span.textContent = line + '\n'; gitDiffEl.appendChild(span);
  });
}

async function loadGitStatus() {
  if (!explorerRoot) return;
  gitSummary.textContent = 'Consultando Git…';
  const result = await window.electronAPI.gitStatus(gitPayload());
  if (result?.error) {
    gitFiles = []; gitBranch.textContent = ''; gitSummary.textContent = 'Git no disponible';
    gitDiffHeader.textContent = result.error; gitDiffEl.textContent = ''; renderGitFiles(); return;
  }
  gitFiles = result.files || [];
  gitBranch.textContent = `⑂ ${result.branch}`;
  const staged = gitFiles.filter(file => file.staged).length;
  gitSummary.textContent = `${gitFiles.length} cambios · ${staged} staged`;
  renderGitFiles();
}

async function loadGitDiff(file) {
  selectedGitFile = file; renderGitFiles();
  gitDiffHeader.textContent = `${file.staged && !file.working ? 'STAGED' : 'CAMBIOS'} · ${file.path}`;
  gitDiffEl.textContent = 'Cargando diff…';
  const result = await window.electronAPI.gitDiff(gitPayload({ file: file.path, staged: file.staged && !file.working, untracked: file.untracked }));
  if (result?.error) { gitDiffEl.textContent = result.error; return; }
  renderGitDiff(result.diff || 'Sin diferencias visibles');
}

async function changeGitStage(file, stage) {
  const operation = stage ? window.electronAPI.gitStage : window.electronAPI.gitUnstage;
  const result = await operation(gitPayload({ files: [file.path] }));
  if (result?.error) { gitDiffHeader.textContent = `Error: ${result.error}`; return; }
  selectedGitFile = null; gitDiffEl.textContent = ''; gitDiffHeader.textContent = 'Selecciona un archivo para revisar sus cambios';
  await loadGitStatus();
}

function openGitPanel() {
  if (!explorerRoot || !viewSession.classList.contains('active')) return;
  gitOverlay.classList.add('active');
  loadGitStatus();
}

async function refreshExplorer() {
  const project = currentProjectEntry();
  if (!project) {
    explorerRoot = null;
    explorerContextKey = null;
    renderExplorer();
    return;
  }

  const key = `${project.connectionId || 'local'}::${project.path}`;
  if (explorerRoot && explorerContextKey === key) { renderExplorer(); return; }
  if (openEditorFile) closeEditor(true);

  explorerContextKey = key;
  explorerRoot = {
    name: project.name,
    path: project.path,
    connectionId: project.connectionId || null,
    isDirectory: true,
    expanded: true,
    children: null,
    loading: false,
    loadError: null
  };
  await loadNodeChildren(explorerRoot);
  diagnosticsBySource.clear();
  renderProblems();
  statusLsp.textContent = 'LSP · iniciando';
  await codeEditor.configureLanguageServers(explorerRoot.path, explorerRoot.connectionId);
  await restoreEditorTabs();
}

function flattenExplorerRows(node, depth, acc) {
  acc.push({ type: 'node', node, depth });
  if (!node.isDirectory || !node.expanded) return;
  if (node.children && node.children.length) {
    node.children.forEach(child => flattenExplorerRows(child, depth + 1, acc));
  } else if (node.children) {
    acc.push({ type: 'note', depth: depth + 1, text: node.loadError || 'vacío', isError: Boolean(node.loadError) });
  }
}

function buildExplorerRow(node, depth) {
  const row = document.createElement('div');
  const kind = fileKind(node);
  row.className = `explorer-row kind-${kind}` + (node.isDirectory ? ' is-dir' : '');
  row.style.paddingLeft = `${6 + depth * 14}px`;
  row.dataset.path = node.path;
  if (openEditorFile?.path === node.path) row.classList.add('active');

  const caret = document.createElement('span'); caret.className = 'explorer-caret';
  caret.textContent = node.isDirectory ? (node.loading ? '…' : (node.expanded ? '▾' : '▸')) : '';
  const icon = document.createElement('span'); icon.className = 'explorer-icon';
  icon.innerHTML = node.isDirectory ? FOLDER_SVG : `<span class="file-kind-badge">${FILE_KIND_LABEL[kind]}</span>`;
  const label = document.createElement('span'); label.className = 'explorer-label'; label.textContent = node.name;
  row.append(caret, icon, label);
  if (node.connectionId && !node.isDirectory) {
    const download = document.createElement('button');
    download.type = 'button'; download.className = 'explorer-download';
    download.innerHTML = ICON_DOWNLOAD; download.title = 'Descargar a tu PC (Shift+clic: elegir carpeta)';
    let localPath = null;
    download.addEventListener('click', async event => {
      event.stopPropagation();
      if (download.classList.contains('busy')) return;
      if (localPath && !event.shiftKey) { window.electronAPI.openDownload(localPath, true); return; }
      download.classList.add('busy'); download.classList.remove('error');
      const result = await window.electronAPI.downloadFromConnection({
        connectionId: node.connectionId, remotePaths: [node.path], chooseDir: event.shiftKey
      });
      download.classList.remove('busy');
      if (result?.cancelled) return;
      if (result?.error || !result?.files?.length) { download.title = result?.error || 'No se pudo descargar.'; download.classList.add('error'); return; }
      localPath = result.files[0];
      download.classList.add('done');
      download.title = `Guardado en ${localPath}\nClic: mostrar en carpeta · Shift+clic: descargar en otra carpeta`;
      if (result.dir) syncDownloadDirLabels(node.connectionId, result.dir);
      companion.say(`${node.name} descargado ⤓`);
    });
    row.appendChild(download);
  }

  row.title = node.path;
  row.addEventListener('click', () => node.isDirectory ? toggleExplorerNode(node) : openFileInEditor(node));
  return row;
}

function buildExplorerNote(text, isError, depth) {
  const el = document.createElement('div');
  el.className = 'explorer-note' + (isError ? ' error' : '');
  el.style.paddingLeft = `${6 + depth * 14}px`;
  el.textContent = text;
  return el;
}

function renderExplorer() {
  explorerPanel.hidden = !explorerRoot;
  explorerTree.innerHTML = '';
  if (!explorerRoot) return;
  explorerRootLabel.textContent = explorerRoot.name;

  const rows = [];
  flattenExplorerRows(explorerRoot, 0, rows);
  rows.forEach(entry => {
    explorerTree.appendChild(
      entry.type === 'node' ? buildExplorerRow(entry.node, entry.depth) : buildExplorerNote(entry.text, entry.isError, entry.depth)
    );
  });
}

// ---------- Remote folder browser (elegir carpeta al crear un proyecto) ----------
function openRemoteBrowser(connectionId, connectionName, startPath, onChoose) {
  remoteBrowser = { connectionId, path: startPath, entries: [], loading: true, error: null };
  remoteBrowserOnChoose = onChoose;
  remoteBrowserNameDirty = false;
  browserTitle.textContent = `Elegir carpeta · ${connectionName}`;
  browserOverlay.classList.add('open');
  renderRemoteBrowser();
  loadRemoteBrowserDir();
}

function closeRemoteBrowser() {
  browserOverlay.classList.remove('open');
  remoteBrowser = null;
  remoteBrowserOnChoose = null;
}

function navigateRemoteBrowser(dirPath) {
  if (!remoteBrowser) return;
  remoteBrowser.path = dirPath;
  loadRemoteBrowserDir();
}

async function loadRemoteBrowserDir() {
  const browser = remoteBrowser;
  if (!browser) return;
  browser.loading = true;
  browser.error = null;
  renderRemoteBrowser();
  const result = await window.electronAPI.listDir({ path: browser.path, connectionId: browser.connectionId });
  if (remoteBrowser !== browser) return; // se cerró o navegó a otra carpeta mientras cargaba
  browser.loading = false;
  browser.error = result?.error || null;
  browser.entries = (result?.entries || []).filter(entry => entry.isDirectory);
  renderRemoteBrowser();
}

function renderRemoteBrowser() {
  if (!remoteBrowser) return;

  if (!remoteBrowserNameDirty) {
    const parts = remoteBrowser.path.split('/').filter(Boolean);
    browserNameInput.value = parts[parts.length - 1] || remoteBrowser.path;
  }

  browserPathEl.innerHTML = '';
  const rootCrumb = document.createElement('button');
  rootCrumb.type = 'button'; rootCrumb.className = 'browser-crumb'; rootCrumb.textContent = '/';
  rootCrumb.addEventListener('click', () => navigateRemoteBrowser('/'));
  browserPathEl.appendChild(rootCrumb);

  let acc = '';
  remoteBrowser.path.split('/').filter(Boolean).forEach(part => {
    acc += `/${part}`;
    const target = acc;
    const sep = document.createElement('span'); sep.className = 'dim'; sep.textContent = '/';
    const crumb = document.createElement('button');
    crumb.type = 'button'; crumb.className = 'browser-crumb'; crumb.textContent = part;
    crumb.addEventListener('click', () => navigateRemoteBrowser(target));
    browserPathEl.append(sep, crumb);
  });

  browserList.innerHTML = '';
  if (remoteBrowser.loading) {
    browserList.appendChild(buildExplorerNote('cargando…', false, 0));
    return;
  }
  if (remoteBrowser.error) {
    browserList.appendChild(buildExplorerNote(remoteBrowser.error, true, 0));
    return;
  }
  if (!remoteBrowser.entries.length) {
    browserList.appendChild(buildExplorerNote('sin subcarpetas aquí', false, 0));
    return;
  }
  remoteBrowser.entries.forEach(entry => {
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'browser-row';
    const icon = document.createElement('span'); icon.className = 'explorer-icon'; icon.innerHTML = FOLDER_SVG;
    const label = document.createElement('span'); label.textContent = entry.name;
    row.append(icon, label);
    row.addEventListener('click', () => navigateRemoteBrowser(`${remoteBrowser.path.replace(/\/$/, '')}/${entry.name}`));
    browserList.appendChild(row);
  });
}

browserNameInput.addEventListener('input', () => { remoteBrowserNameDirty = true; });
browserClose.addEventListener('click', closeRemoteBrowser);
browserOverlay.addEventListener('click', (e) => { if (e.target === browserOverlay) closeRemoteBrowser(); });
browserFooter.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!remoteBrowser) return;
  const path = remoteBrowser.path;
  const name = browserNameInput.value.trim() || path.split('/').filter(Boolean).pop() || path;
  const onChoose = remoteBrowserOnChoose;
  closeRemoteBrowser();
  onChoose?.(path, name);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && remoteBrowser) closeRemoteBrowser();
});

async function loadProjects() {
  try {
    const result = await window.electronAPI.listProjects();
    projects = result?.projects || [];
  } catch {
    projects = [];
  }
  buildHomeProjects();
}

function projectsForContext() {
  return projects.filter(p => (p.connectionId || null) === (activeConnectionId || null));
}

function buildHomeProjects() {
  homeProjects.innerHTML = '';

  [HOME_PROJECT, ...projectsForContext()].forEach((project, index) => {
    const btn = document.createElement('button');
    btn.className = 'home-card project-card';
    btn.style.setProperty('--i', index);
    const top = document.createElement('div'); top.className = 'card-top';
    const icon = document.createElement('span'); icon.className = 'card-icon';
    icon.innerHTML = project.id === HOME_PROJECT.id ? HOME_SVG : FOLDER_SVG;
    top.appendChild(icon);
    const name = document.createElement('h3'); name.className = 'card-name'; name.textContent = project.name;
    const pathEl = document.createElement('p'); pathEl.className = 'card-desc mono'; pathEl.textContent = project.path || 'tu carpeta personal (~)'; pathEl.title = project.path || '';
    btn.append(top, name, pathEl, cardFoot(project.id === HOME_PROJECT.id ? 'trabajar sin carpeta' : 'abrir proyecto'));
    btn.addEventListener('click', () => enterProject(project));

    if (project.id !== HOME_PROJECT.id) {
      const remove = document.createElement('span');
      remove.className = 'project-card-remove';
      remove.title = 'Quitar proyecto';
      remove.textContent = '×';
      remove.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.electronAPI.deleteProject(project.id);
        if (currentProjectId === project.id) backToProjects();
        loadProjects();
      });
      btn.appendChild(remove);
    }

    homeProjects.appendChild(btn);
  });

  const addBtn = document.createElement('button');
  addBtn.className = 'home-card project-card-new';
  addBtn.style.setProperty('--i', projectsForContext().length + 1);
  const addIcon = document.createElement('span'); addIcon.className = 'card-icon'; addIcon.innerHTML = PLUS_SVG;
  const addTitle = document.createElement('strong'); addTitle.textContent = 'Nuevo proyecto';
  const addSub = document.createElement('small'); addSub.textContent = activeConnectionId ? 'elige una carpeta del servidor' : 'elige una carpeta local';
  addBtn.append(addIcon, addTitle, addSub);
  addBtn.addEventListener('click', () => {
    if (activeConnectionId) { addRemoteProject(); return; }
    addLocalProject();
  });
  homeProjects.appendChild(addBtn);
  applyHomeLevel();
}

async function addLocalProject() {
  const folderPath = await window.electronAPI.pickProjectFolder();
  if (!folderPath) return;
  const name = folderPath.split('/').filter(Boolean).pop() || folderPath;
  const result = await window.electronAPI.saveProject({ name, path: folderPath, connectionId: null });
  if (result?.error) return;
  await loadProjects();
}

async function addRemoteProject() {
  const connectionId = activeConnectionId;
  const connection = connections.find(c => c.id === connectionId);
  const homeResult = await window.electronAPI.remoteHome(connectionId);
  openRemoteBrowser(connectionId, connection?.name || 'servidor', homeResult?.path || '/', async (chosenPath, name) => {
    const result = await window.electronAPI.saveProject({ name, path: chosenPath, connectionId });
    if (result?.error) return;
    await loadProjects();
  });
}

btnProjectBack.addEventListener('click', backToProjects);

const homeAvatarCtrl = mkAvatar(homeAvatarMount, { size: 196, color: '#F2F1EC', sparkle: true, sparkleCount: 20 });
const homeAmbience = window.NexoAvatar.attachAmbience(homeAvatarMount, homeAvatarCtrl, { idleCycle: true, hoverHappy: true, clickReact: true });
const railHomeAvatarCtrl = mkAvatar(railHomeAvatarMount, { size: 36, color: '#F2F1EC' });
window.NexoAvatar.attachAmbience(railHomeAvatarMount, railHomeAvatarCtrl, { idleCycle: true, hoverHappy: true, clickReact: true });
const bannerAvatarCtrl = mkAvatar(bannerAvatarMount, { size: 42, color: '#F2F1EC' });
// Same ambience as the sidebar identity avatar — when the sidebar is
// collapsed, this one stands in for it and should feel identical.
const bannerAmbience = window.NexoAvatar.attachAmbience(bannerAvatarMount, bannerAvatarCtrl, { idleCycle: true, hoverHappy: true, clickReact: true });
const paletteAvatarCtrl = mkAvatar(paletteAvatarMount, { size: 26, color: '#F2F1EC' });
window.NexoAvatar.attachAmbience(paletteAvatarMount, paletteAvatarCtrl, { idleCycle: true, hoverHappy: true, clickReact: true });

// ---------- Command palette ----------
let partnerAvatarCtrls = [];
let migrateAvatarCtrls = [];

// ---------- Connections (SSH) ----------
function updateConnectionBadge() {
  const active = connections.find(c => c.id === activeConnectionId);
  homeConnectionBadge.textContent = active ? active.name : 'local';
}

async function loadConnections() {
  try {
    const result = await window.electronAPI.listConnections();
    connections = result?.connections || [];
    activeConnectionId = result?.activeId ?? null;
  } catch {
    connections = [];
    activeConnectionId = null;
  }
  updateConnectionBadge();
}

async function applyConnection(id) {
  const result = await window.electronAPI.setActiveConnection(id);
  connections = result?.connections || connections;
  activeConnectionId = result?.activeId ?? null;
  updateConnectionBadge();

  // El proyecto activo (si es una carpeta) solo tiene sentido dentro del
  // contexto (local o esa misma conexión) en el que se creó.
  if (currentProjectId && currentProjectId !== HOME_PROJECT.id) {
    const project = projects.find(p => p.id === currentProjectId);
    if (!project || (project.connectionId || null) !== (activeConnectionId || null)) backToProjects();
  }
  buildHomeProjects();

  if (currentAgentId) startAgent(currentAgentId);
  else { prefetchConversationCounts(); renderPalette(); }
}

async function removeConnection(id) {
  const result = await window.electronAPI.deleteConnection(id);
  connections = result?.connections || connections.filter(c => c.id !== id);
  activeConnectionId = result?.activeId ?? activeConnectionId;
  updateConnectionBadge();
  if (currentAgentId) updateBannerTexts();
  renderPalette();
}

function renderConnectionSection() {
  const active = connections.find(c => c.id === activeConnectionId);
  connectionHint.textContent = active ? active.name : 'local';

  connectionSegmented.innerHTML = '';
  connectionSegmented.style.gridTemplateColumns = `repeat(${connections.length + 1}, minmax(0, 1fr))`;
  [{ id: null, name: 'Local' }, ...connections].forEach(opt => {
    const btn = document.createElement('button');
    btn.textContent = opt.name;
    btn.className = opt.id === activeConnectionId ? 'active' : '';
    btn.addEventListener('click', () => applyConnection(opt.id));
    connectionSegmented.appendChild(btn);
  });

  connectionList.innerHTML = '';
  connections.forEach(c => {
    const row = document.createElement('div');
    row.className = 'migrate-item connection-item';
    const cmd = document.createElement('span'); cmd.className = 'migrate-cmd'; cmd.textContent = c.raw;
    const name = document.createElement('span'); name.className = 'migrate-name'; name.textContent = c.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'connection-remove';
    remove.title = 'Eliminar conexión';
    remove.textContent = '×';
    remove.addEventListener('click', () => removeConnection(c.id));
    row.append(cmd, name, remove);
    connectionList.appendChild(row);
  });
}

connectionForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = connectionNameInput.value.trim();
  const raw = connectionCmdInput.value.trim();
  connectionError.textContent = '';
  connectionError.classList.remove('active');
  if (!name || !raw) {
    connectionError.textContent = 'Escribe un nombre y el comando ssh.';
    connectionError.classList.add('active');
    return;
  }
  const result = await window.electronAPI.saveConnection({ name, raw });
  if (!result || result.error) {
    connectionError.textContent = result?.error || 'No se pudo guardar la conexión.';
    connectionError.classList.add('active');
    return;
  }
  connections = result.connections || connections;
  activeConnectionId = result.activeId ?? activeConnectionId;
  updateConnectionBadge();
  connectionNameInput.value = '';
  connectionCmdInput.value = '';
  renderPalette();
});

function renderPalette() {
  const agentId = paletteAgent();
  const agent = agents[agentId];
  paletteAvatarCtrl.setColor(agent.color);
  paletteTitle.textContent = `control · ${agent.name.toLowerCase()}`;

  // CONNECTION
  renderConnectionSection();

  // POWER
  const mode = routingModes[agentId] || 'auto';
  const current = POWER_OPTIONS.find(p => p.mode === mode) || POWER_OPTIONS[1];
  powerHint.textContent = current.hint;
  powerSegmented.innerHTML = '';
  POWER_OPTIONS.forEach(p => {
    const btn = document.createElement('button');
    btn.textContent = p.key;
    btn.className = p.mode === mode ? 'active' : '';
    btn.disabled = agentId === 'terminal';
    btn.addEventListener('click', () => {
      routingModes[agentId] = p.mode;
      localStorage.setItem('nexo.routingModes', JSON.stringify(routingModes));
      renderPalette();
      updateStatusBar();
      updateControlSummary();
    });
    powerSegmented.appendChild(btn);
  });

  // MODEL
  modelPills.innerHTML = '';
  const preferred = preferredModel(agentId);
  const pillModels = [{ id: 'default', name: 'Predeterminado' }, ...availableModels.filter(m => m.id !== 'default')];
  pillModels.forEach(m => {
    const btn = document.createElement('button');
    btn.className = 'pill' + (m.id === preferred ? ' active' : '');
    btn.textContent = m.name;
    btn.disabled = agentId === 'terminal';
    btn.addEventListener('click', () => selectModel(agentId, m.id));
    modelPills.appendChild(btn);
  });

  // COWORK
  const coworkOn = coworkActive();
  coworkSectionTitle.textContent = `COWORK · ${COWORK_MODES[coworkMode].title}`;
  coworkModeHelp.textContent = COWORK_MODES[coworkMode].help;
  coworkDelegateInput.hidden = coworkMode !== 'delegate';
  coworkDelegateInput.value = coworkDelegate;
  coworkModeSegmented.innerHTML = '';
  Object.entries(COWORK_MODES).forEach(([id, option]) => {
    const modeButton = document.createElement('button');
    modeButton.type = 'button';
    modeButton.className = id === coworkMode ? 'active' : '';
    modeButton.textContent = option.label;
    modeButton.addEventListener('click', () => {
      coworkMode = id;
      localStorage.setItem('nexo.coworkMode', id);
      renderPalette();
      updateStatusBar();
    });
    coworkModeSegmented.appendChild(modeButton);
  });
  coworkSwitch.classList.toggle('on', coworkOn);
  coworkSwitch.onclick = () => toggleCowork(agentId);
  partnerGrid.innerHTML = '';
  partnerAvatarCtrls.forEach(c => { c.controller.destroy(); c.ambience.destroy(); });
  partnerAvatarCtrls = [];
  coworkCandidates(agentId).forEach(id => {
    const btn = document.createElement('button');
    btn.className = 'partner';
    btn.style.borderColor = coworkOn && id === coworkAgentId ? agents[id].color : 'rgba(255,255,255,0.08)';
    btn.style.opacity = coworkOn && id !== coworkAgentId ? '0.55' : '1';
    const mount = document.createElement('div');
    btn.appendChild(mount);
    const label = document.createElement('span'); label.textContent = agents[id].name;
    btn.appendChild(label);
    btn.addEventListener('click', () => { setCoworkAgent(id); renderPalette(); });
    partnerGrid.appendChild(btn);
    const controller = mkAvatar(mount, { size: 24, color: agents[id].color, expression: agents[id].expr });
    const ambience = window.NexoAvatar.attachAmbience(mount, controller, { idleCycle: true, hoverHappy: true, clickReact: true });
    partnerAvatarCtrls.push({ controller, ambience });
  });

  // MIGRATE
  migrateHint.textContent = currentConversationTitle
    ? `"${currentConversationTitle.slice(0, 26)}${currentConversationTitle.length > 26 ? '…' : ''}"`
    : '';
  migrateList.innerHTML = '';
  migrateAvatarCtrls.forEach(c => { c.controller.destroy(); c.ambience.destroy(); });
  migrateAvatarCtrls = [];
  others(agentId).filter(id => id !== 'terminal').forEach(id => {
    const btn = document.createElement('button');
    btn.className = 'migrate-item';
    const mount = document.createElement('div');
    btn.appendChild(mount);
    const cmd = document.createElement('span'); cmd.className = 'migrate-cmd'; cmd.textContent = `→ ${agents[id].cmd}`;
    const name = document.createElement('span'); name.className = 'migrate-name'; name.textContent = agents[id].name;
    btn.append(cmd, name);
    btn.disabled = !currentAgentId;
    btn.addEventListener('click', () => migrateTo(id));
    migrateList.appendChild(btn);
    const controller = mkAvatar(mount, { size: 22, color: agents[id].color, expression: agents[id].expr });
    const ambience = window.NexoAvatar.attachAmbience(mount, controller, { idleCycle: true, hoverHappy: true, clickReact: true });
    migrateAvatarCtrls.push({ controller, ambience });
  });
}

function selectModel(agentId, modelId) {
  selectedModels[agentId] = modelId;
  localStorage.setItem('nexo.agentModels', JSON.stringify(selectedModels));
  if (agentId === currentAgentId) {
    activeModel = modelId;
    routingModes[agentId] = 'manual';
    localStorage.setItem('nexo.routingModes', JSON.stringify(routingModes));
    if (modelId !== 'default') {
      window.electronAPI.sendKeystroke('\x15', currentTerminalSessionId);
      window.electronAPI.sendKeystroke(`/model ${modelId}\r`, currentTerminalSessionId);
      term.focus();
    }
  }
  renderPalette();
  updateStatusBar();
  updateControlSummary();
}

function toggleCowork(agentId) {
  if (coworkActive()) {
    window.electronAPI.cancelCoworkTask();
    finishCoworkCard(false, 'Cowork desactivado.');
    setCoworkAgent(null);
  } else {
    const candidates = coworkCandidates(agentId);
    setCoworkAgent(coworkAgentId && candidates.includes(coworkAgentId) ? coworkAgentId : candidates[0]);
  }
  renderPalette();
}

function migrationPrompt(sourceId, targetId, transcript) {
  return [
    `Esta conversación fue migrada por Nexo desde ${agents[sourceId].name} hacia ${agents[targetId].name}.`,
    'Continúa el trabajo desde el punto exacto donde quedó. Conserva decisiones, requisitos, rutas de archivos y pendientes.',
    'No repitas trabajo que el agente anterior ya terminó. Si el registro termina con un error de créditos o cuota, ignóralo y retoma la tarea anterior.',
    'Pregunta solamente si falta un dato imprescindible.',
    '',
    'REGISTRO DE LA CONVERSACIÓN ANTERIOR:',
    transcript || '(Nexo no encontró texto visible; pide al usuario el objetivo actual.)'
  ].join('\n');
}

function currentTerminalTranscript() {
  const buffer = term.buffer.active;
  const firstLine = Math.max(0, buffer.length - 260);
  const lines = [];
  for (let index = firstLine; index < buffer.length; index += 1) {
    const line = buffer.getLine(index)?.translateToString(true);
    if (line) lines.push(line);
  }
  const visible = lines.join('\n').trim();
  return `${terminalTranscript}\n${visible}`.trim().slice(-32000);
}

function migrateTo(targetId) {
  if (migrationInProgress || !currentAgentId || targetId === currentAgentId) return;
  migrationInProgress = true;
  const sourceId = currentAgentId;
  const chatLog = chatSessionMessages()
    .filter(message => messageText(message))
    .map(message => `${message.role === 'user' ? 'USUARIO' : (agents[message.agentId]?.name || agents[sourceId].name).toUpperCase()}${message.cowork ? ' (cowork)' : ''}: ${messageText(message)}`)
    .join('\n\n');
  const terminalLog = ptyKeyBySession.has(currentTerminalSessionId) || sourceId === 'terminal' ? currentTerminalTranscript() : '';
  const transcript = [chatLog, terminalLog && `SALIDA DE TERMINAL:\n${terminalLog}`].filter(Boolean).join('\n\n').slice(-32000);
  const prompt = migrationPrompt(sourceId, targetId, transcript);
  window.electronAPI.cancelCoworkTask();
  closePalette();
  playSound('migrate');
  if (chatCapable(targetId)) agentView = 'chat';
  startAgent(targetId, null, true);
  const targetSessionId = currentTerminalSessionId;
  if (chatCapable(targetId)) {
    migrationInProgress = false;
    companion.say(`Pasando la conversación a ${agents[targetId].name} 🔀`);
    sendChat(prompt, { display: `Continúa la conversación que venía de ${agents[sourceId].name}`, cowork: false });
    return;
  }
  pendingMigration = { targetId, sessionId: targetSessionId, prompt };
  clearTimeout(pendingMigrationTimer);
  // El evento terminal.ready es inmediato cuando está disponible. Este respaldo
  // cubre una ventana recargada con el proceso principal anterior y el arranque SSH.
  // La escritura sigue ligada a la sesión destino, aunque cambie la sesión activa.
  pendingMigrationTimer = setTimeout(
    () => deliverMigration(targetSessionId),
    activeConnectionId ? 9000 : 6000
  );
}

function openPalette() { paletteOpenState = true; paletteOverlay.classList.add('active'); renderPalette(); }
function closePalette() { paletteOpenState = false; paletteOverlay.classList.remove('active'); }

paletteOverlay.addEventListener('click', closePalette);
palettePanel.addEventListener('click', e => e.stopPropagation());
paletteClose.addEventListener('click', closePalette);
railPaletteBtn.addEventListener('click', openPalette);
homePaletteBtn.addEventListener('click', openPalette);
sessionPaletteBtn.addEventListener('click', openPalette);
btnOpenControl.addEventListener('click', openPalette);

// ---------- Sidebar collapse ----------
// Two separate avatar instances (sidebar identity + banner) stand in for
// each other: collapsing shrinks the sidebar one away and pops the banner
// one in small; expanding does the reverse — the illusion of one avatar
// jumping between the two spots, without reparenting DOM across layouts.
let sidebarCollapsed = false;

function setSidebarCollapsed(collapsed) {
  if (collapsed === sidebarCollapsed) return;
  sidebarCollapsed = collapsed;
  const fromMount = collapsed ? identitySoloMount : bannerAvatarMount;
  const toMount = collapsed ? bannerAvatarMount : identitySoloMount;
  const popClass = collapsed ? 'avatar-pop-small' : 'avatar-pop-big';

  // The width transition and the avatar jump run concurrently, not
  // sequentially — both start immediately so the sidebar visibly slides
  // while the avatar makes its hop.
  sessionSidebar.classList.toggle('collapsed', collapsed);
  identityBannerEl.classList.toggle('collapsed-mode', collapsed);

  const popIn = () => {
    if (!toMount) return;
    toMount.classList.remove('avatar-shrink-out', 'avatar-pop-small', 'avatar-pop-big');
    void toMount.offsetWidth;
    toMount.classList.add(popClass);
  };

  if (fromMount) {
    fromMount.classList.remove('avatar-shrink-out');
    void fromMount.offsetWidth;
    fromMount.classList.add('avatar-shrink-out');
    setTimeout(popIn, 200);
  } else {
    popIn();
  }

  // xterm doesn't observe its container, so re-fit every frame for the
  // length of the sidebar's width transition (320ms, see styles.css) —
  // a single fit at the end would leave the terminal frozen at its old
  // size through the whole slide, then snap.
  const fitUntil = performance.now() + 380;
  (function fitTick(now) {
    fitAddon.fit();
    window.electronAPI.resizeTerminal(term.cols, term.rows);
    if (now < fitUntil) requestAnimationFrame(fitTick);
  })(performance.now());
}

btnCollapseSidebar.addEventListener('click', () => setSidebarCollapsed(true));
btnExpandSidebar.addEventListener('click', () => setSidebarCollapsed(false));

editorSave.addEventListener('click', saveEditorFile);
editorReload.addEventListener('click', () => {
  if (!openEditorFile) return;
  if (codeEditor.getValue() !== editorSavedContent && !window.confirm('¿Descartar los cambios y recargar el archivo?')) return;
  openFileInEditor(openEditorFile, true);
});
coworkNoticeClose.addEventListener('click', () => { coworkNotice.hidden = true; });
coworkDelegateInput.addEventListener('input', () => {
  coworkDelegate = coworkDelegateInput.value;
  localStorage.setItem('nexo.coworkDelegate', coworkDelegate);
});
quickOpenInput.addEventListener('input', () => { quickOpenSelection = 0; renderQuickOpen(); });
quickOpenInput.addEventListener('keydown', event => {
  const matches = quickOpenMatches(quickOpenInput.value);
  if (event.key === 'ArrowDown') { event.preventDefault(); quickOpenSelection = Math.min(matches.length - 1, quickOpenSelection + 1); renderQuickOpen(); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); quickOpenSelection = Math.max(0, quickOpenSelection - 1); renderQuickOpen(); }
  else if (event.key === 'Enter') { event.preventDefault(); chooseQuickOpen(matches[quickOpenSelection]?.path); }
  else if (event.key === 'Escape') { event.preventDefault(); quickOpenOverlay.classList.remove('active'); }
});
quickOpenOverlay.addEventListener('click', event => { if (event.target === quickOpenOverlay) quickOpenOverlay.classList.remove('active'); });
projectSearchInput.addEventListener('input', () => {
  clearTimeout(projectSearchTimer);
  projectSearchTimer = setTimeout(runProjectSearch, 180);
});
projectSearchInput.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') { event.preventDefault(); projectSearchSelection = Math.min(projectSearchMatches.length - 1, projectSearchSelection + 1); renderProjectSearch(); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); projectSearchSelection = Math.max(0, projectSearchSelection - 1); renderProjectSearch(); }
  else if (event.key === 'Enter') { event.preventDefault(); openProjectSearchMatch(projectSearchMatches[projectSearchSelection]); }
  else if (event.key === 'Escape') { event.preventDefault(); projectSearchOverlay.classList.remove('active'); }
});
projectSearchClose.addEventListener('click', () => projectSearchOverlay.classList.remove('active'));
projectSearchOverlay.addEventListener('click', event => { if (event.target === projectSearchOverlay) projectSearchOverlay.classList.remove('active'); });
projectReplaceToggle.addEventListener('click', () => {
  projectReplaceRow.hidden = !projectReplaceRow.hidden;
  if (!projectReplaceRow.hidden) projectReplaceInput.focus();
});
projectReplacePreview.addEventListener('click', () => {
  projectReplacePreviewing = true;
  renderProjectSearch();
});
projectReplaceApply.addEventListener('click', async () => {
  const query = projectSearchInput.value;
  if (query.length < 2 || !projectSearchMatches.length || !explorerRoot) return;
  const affected = [...new Set(projectSearchMatches.map(match => match.path.replace(/^\.\//, '')))];
  const dirtyAffected = editorTabs.filter(tab => affected.some(relative => tab.node.path === `${explorerRoot.path.replace(/\/$/, '')}/${relative}`) && tabIsDirty(tab));
  if (dirtyAffected.length) {
    projectSearchSummary.textContent = `Guarda primero: ${dirtyAffected.map(tab => tab.node.name).join(', ')}`;
    return;
  }
  const replacement = projectReplaceInput.value;
  if (!window.confirm(`Se reemplazarán ${projectSearchMatches.length} coincidencias en ${affected.length} archivos. ¿Continuar?`)) return;
  projectReplaceApply.disabled = true;
  projectSearchSummary.textContent = 'Aplicando cambios…';
  const result = await window.electronAPI.replaceProject({
    path: explorerRoot.path, connectionId: explorerRoot.connectionId,
    query, replacement, files: affected
  });
  projectReplaceApply.disabled = false;
  if (result?.error) { projectSearchSummary.textContent = `Error: ${result.error}`; return; }
  const openAffected = editorTabs.filter(tab => affected.some(relative => tab.node.path === `${explorerRoot.path.replace(/\/$/, '')}/${relative}`));
  for (const tab of openAffected) await openFileInEditor(tab.node, true);
  await runProjectSearch();
  projectSearchSummary.textContent = `${result.occurrences} reemplazos en ${result.filesChanged} archivos`;
});
gitOpen.addEventListener('click', openGitPanel);
gitClose.addEventListener('click', () => gitOverlay.classList.remove('active'));
gitOverlay.addEventListener('click', event => { if (event.target === gitOverlay) gitOverlay.classList.remove('active'); });
gitRefresh.addEventListener('click', loadGitStatus);
gitCommitForm.addEventListener('submit', async event => {
  event.preventDefault();
  const message = gitCommitMessage.value.trim();
  if (!message) { gitSummary.textContent = 'Escribe un mensaje para el commit'; return; }
  gitCommitButton.disabled = true; gitCommitButton.textContent = 'Creando commit…';
  const result = await window.electronAPI.gitCommit(gitPayload({ message }));
  gitCommitButton.disabled = false; gitCommitButton.textContent = 'Commit staged';
  if (result?.error) { gitSummary.textContent = `Error: ${result.error}`; return; }
  gitCommitMessage.value = ''; gitDiffEl.textContent = ''; gitDiffHeader.textContent = result.output || 'Commit creado';
  await loadGitStatus();
});

problemsToggle.addEventListener('click', () => { problemsPanel.hidden = !problemsPanel.hidden; });
problemsClose.addEventListener('click', () => { problemsPanel.hidden = true; });
document.querySelectorAll('.problems-filter').forEach(button => button.addEventListener('click', () => {
  problemsSeverity = button.dataset.severity;
  document.querySelectorAll('.problems-filter').forEach(item => item.classList.toggle('active', item === button));
  renderProblems();
}));

terminalNewTab.addEventListener('click', event => { event.stopPropagation(); createTerminalTab(); });

terminalMinimize.addEventListener('click', e => {
  e.stopPropagation();
  if (!workspaceShell.classList.contains('has-editor')) return;
  const minimized = terminalContainer.classList.toggle('minimized');
  terminalMinimize.textContent = minimized ? '□' : '—';
  const surface = currentAgentId === 'terminal' ? 'terminal' : 'chat';
  terminalMinimize.title = minimized ? `Restaurar ${surface}` : `Minimizar ${surface}`;
  terminalMinimize.setAttribute('aria-label', terminalMinimize.title);
  requestAnimationFrame(() => {
    if (!minimized) {
      fitAddon.fit();
      window.electronAPI.resizeTerminal(term.cols, term.rows);
    }
  });
});

// Con un archivo abierto, el chat se convierte en una ventana flotante. Su
// cabecera sirve como asa y el borde inferior derecho permite redimensionar.
terminalPanelLabel.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.target.closest('button') || !workspaceShell.classList.contains('has-editor')) return;
  const shellRect = workspaceShell.getBoundingClientRect();
  const paneRect = terminalContainer.getBoundingClientRect();
  const startX = e.clientX;
  const startY = e.clientY;
  const originLeft = paneRect.left - shellRect.left;
  const originTop = paneRect.top - shellRect.top;
  terminalContainer.style.right = 'auto';
  terminalContainer.style.bottom = 'auto';
  terminalContainer.style.left = `${originLeft}px`;
  terminalContainer.style.top = `${originTop}px`;
  terminalContainer.classList.add('dragging');
  terminalPanelLabel.setPointerCapture(e.pointerId);

  const move = event => {
    const maxLeft = Math.max(0, workspaceShell.clientWidth - terminalContainer.offsetWidth);
    const maxTop = Math.max(0, workspaceShell.clientHeight - terminalContainer.offsetHeight);
    terminalContainer.style.left = `${Math.min(maxLeft, Math.max(0, originLeft + event.clientX - startX))}px`;
    terminalContainer.style.top = `${Math.min(maxTop, Math.max(0, originTop + event.clientY - startY))}px`;
  };
  const end = event => {
    terminalContainer.classList.remove('dragging');
    terminalPanelLabel.releasePointerCapture(event.pointerId);
    terminalPanelLabel.removeEventListener('pointermove', move);
    terminalPanelLabel.removeEventListener('pointerup', end);
    terminalPanelLabel.removeEventListener('pointercancel', end);
  };
  terminalPanelLabel.addEventListener('pointermove', move);
  terminalPanelLabel.addEventListener('pointerup', end);
  terminalPanelLabel.addEventListener('pointercancel', end);
});

// ---------- Navigation wiring ----------
railHomeBtn.addEventListener('click', goHome);
btnGoHome.addEventListener('click', goHome);
btnCloseSession.addEventListener('click', goHome);
function startNewChat() {
  if (!currentAgentId) return;
  if (chatSessionRun()) { companion.say('Espera a que termine o pulsa Detener'); return; }
  startAgent(currentAgentId, null, true);
  companion.say('Nueva conversación ✨');
  if (chatModeActive()) chatInput.focus(); else term.focus();
}
btnNewChat.addEventListener('click', startNewChat);

homeInput.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const text = homeInput.value;
  const matched = findAgentByInput(text);
  homeInput.value = '';
  if (matched) { openAgent(matched); return; }
  const trimmed = text.trim();
  if (!trimmed) return;
  openAgent('claude', () => {
    if (chatModeActive()) { sendChat(trimmed); return; }
    window.electronAPI.sendKeystroke(`${trimmed}\r`, currentTerminalSessionId);
    setMainState('thinking', true);
  });
});

window.addEventListener('keydown', e => {
  const meta = e.metaKey || e.ctrlKey;
  if (meta && e.key === '`' && viewSession.classList.contains('active')) {
    e.preventDefault();
    if (currentAgentId === 'terminal') term.focus();
    else openAgent('terminal', () => term.focus());
  } else if (meta && e.key.toLowerCase() === 's' && openEditorFile) {
    e.preventDefault();
    saveEditorFile();
  } else if (meta && e.shiftKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    openProjectSearch();
  } else if (meta && e.shiftKey && e.key.toLowerCase() === 'g') {
    e.preventDefault();
    openGitPanel();
  } else if (meta && e.shiftKey && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    if (!editorPane.hidden) problemsPanel.hidden = !problemsPanel.hidden;
  } else if (meta && e.key.toLowerCase() === 'p' && !e.shiftKey) {
    e.preventDefault();
    openQuickOpen();
  } else if (meta && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    paletteOpenState ? closePalette() : openPalette();
  } else if (meta && e.key.toLowerCase() === 'j' && viewSession.classList.contains('active')) {
    e.preventDefault();
    startNewChat();
  } else if (e.key === 'Escape' && paletteOpenState) {
    closePalette();
  }
});

// ---------- Attach file ----------
btnAttach.addEventListener('click', async () => {
  const filePaths = await window.electronAPI.selectFile();
  if (!filePaths || !filePaths.length) return;
  if (agentView === 'chat' && currentAgentId !== 'terminal') {
    await stageChatFiles(filePaths);
    return;
  }
  const selectedSessionId = currentTerminalSessionId;
  let attachedPaths = filePaths;

  if (activeConnectionId) {
    const original = btnAttach.textContent;
    btnAttach.disabled = true;
    btnAttach.textContent = 'Subiendo…';
    const upload = await window.electronAPI.uploadFilesToConnection(filePaths, activeConnectionId);
    btnAttach.disabled = false;
    btnAttach.textContent = original;
    if (currentTerminalSessionId !== selectedSessionId) return;
    if (upload.error || !upload.paths?.length) {
      term.writeln(`\r\n[Nexo] No se pudo subir el archivo al servidor: ${upload.error || 'error desconocido'}\r\n`);
      return;
    }
    attachedPaths = upload.paths;
    term.writeln(`\r\n[Nexo] ${attachedPaths.length} archivo(s) copiado(s) al servidor.\r\n`);
  }

  // Los TUIs de los agentes aceptan rutas pegadas en el prompt (Claude Code
  // las referencia con @ruta); no existe un comando /add.
  const filesString = attachedPaths.map(filePath => currentAgentId === 'claude' && !/\s/.test(filePath)
    ? `@${filePath}`
    : `'${filePath.replace(/'/g, `'\\''`)}'`).join(' ');
  window.electronAPI.sendKeystroke(`\x1b[200~${filesString} \x1b[201~`, currentTerminalSessionId);
  term.focus();
});

// ---------- Quit ----------
function wireQuitButton(btn) {
  let timer;
  btn.addEventListener('click', () => {
    if (!btn.classList.contains('confirming')) {
      btn.classList.add('confirming');
      btn.textContent = 'Confirmar';
      clearTimeout(timer);
      timer = setTimeout(() => { btn.classList.remove('confirming'); btn.textContent = 'Salir'; }, 3500);
      return;
    }
    clearTimeout(timer);
    btn.disabled = true;
    btn.textContent = 'Cerrando…';
    window.electronAPI.quitNexo();
  });
}
wireQuitButton(homeQuitBtn);
wireQuitButton(sessionQuitBtn);

// ---------- Clock ----------
setInterval(() => {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  sessionClock.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}, 1000);

// ---------- Boot ----------
buildRail();
buildHomeCards();
applyHomeLevel();
loadProjects();
homeStatusText.textContent = `${Object.keys(agents).length} agentes disponibles · nexo listo`;
prefetchConversationCounts();
loadConnections().then(() => { buildHomeProjects(); if (paletteOpenState) renderPalette(); });
renderRailSelection();
