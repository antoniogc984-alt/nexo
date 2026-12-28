const prompt = document.getElementById('prompt');
const send = document.getElementById('send');
const result = document.getElementById('result');
let agentId = 'claude';
let mode = 'consult';
let busy = false;
const agentColors = {
  claude: '#fab387',
  codex: '#cba6f7',
  antigravity: '#89b4fa',
  terminal: '#ffffff'
};

document.querySelectorAll('[data-agent]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-agent]').forEach(item => item.classList.remove('active'));
  button.classList.add('active');
  agentId = button.dataset.agent;
  document.getElementById('active-agent-label').textContent = agentId;
  document.documentElement.style.setProperty('--quick-agent-color', agentColors[agentId] || '#f5f7fa');
  window.nexoAvatarMood?.('playful');
}));

document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-mode]').forEach(item => item.classList.remove('active'));
  button.classList.add('active');
  mode = button.dataset.mode;
}));

async function run() {
  const task = prompt.value.trim();
  if (!task || busy) return;
  busy = true;
  send.disabled = true;
  result.className = 'result working';
  result.innerHTML = '<div class="working-line"><span></span><span></span><span></span> Nexo está trabajando…</div>';
  window.nexoAvatarSetBusy?.(true);
  window.nexoAvatarMood?.('thinking');
  const response = await window.electronAPI.quickRun({ agentId, mode, task });
  busy = false;
  send.disabled = false;
  window.nexoAvatarSetBusy?.(false);
  window.nexoAvatarMood?.(response.ok ? 'happy' : 'sad');
  result.className = `result ${response.ok ? 'success' : 'error'}`;
  result.textContent = response.message || (response.ok ? 'Listo.' : 'No se pudo completar.');
}

send.addEventListener('click', run);
prompt.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey || !event.shiftKey)) {
    event.preventDefault();
    run();
  }
  if (event.key === 'Escape') window.electronAPI.quickClose();
});
document.getElementById('close').addEventListener('click', () => window.electronAPI.quickClose());
document.getElementById('open-full').addEventListener('click', () => window.electronAPI.quickOpenFull());
window.addEventListener('DOMContentLoaded', () => prompt.focus());
