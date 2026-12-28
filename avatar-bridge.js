// Bridges quick.html (which only knows the legacy global API:
// window.nexoAvatarMood / window.nexoAvatarSetBusy) onto the Bible Strong
// avatar engine in avatar.bundle.js. The library's animation vocabulary
// already covers every mood those windows use natively, so no translation
// table is needed.
(function () {
  const mountEl = document.getElementById('quick-avatar');
  if (!mountEl) return;

  const isQuick = mountEl.id === 'quick-avatar';
  const controller = window.NexoAvatar.create(mountEl, {
    color: isQuick ? '#fab387' : '#F2F1EC',
  });
  const ambience = window.NexoAvatar.attachAmbience(mountEl, controller, { clickReact: true });

  if (isQuick) {
    let lastColor = '';
    setInterval(() => {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--quick-agent-color').trim();
      if (value && value !== lastColor) {
        lastColor = value;
        controller.setColor(value);
      }
    }, 250);
  }

  window.nexoAvatarMood = mood => controller.play(mood);
  window.nexoAvatarSetBusy = value => ambience.setBusy(value);
})();
