import { createAvatar } from '@bible-strong/avatar-web';
import definition from './nexo.avatar.json';

// Moods that should visibly override the agent's own color while active —
// our CSS forces a single --avatar-color onto the SVG with !important (the
// library bakes color into the JSON definition instead of exposing it as a
// per-frame prop), so a mood-driven tint has to happen here, not in the CSS.
const MOOD_TINT = { angry: '#ff6b6b', sad: '#7c93b8', error: '#ff6b6b' };

// Small emoji "props" the avatar briefly pulls out when entering a mood —
// not part of the avatar-core schema (which only knows head/eye poses), so
// this is a DOM overlay layered on top, independent of the library.
const PROP_FOR_MOOD = {
  working: '💻',
  searching: '🔍',
  playful: '🎲',
  celebrate: '🎉',
  excited: '✨',
  curious: '🧩',
  bored: '☕',
  proud: '🏆',
};

// Tiny synthesized interaction sounds. avatar.js is a separate bundle from
// renderer.js's own SOUND_PALETTE, so it keeps its own minimal tone helper.
let sharedAudioCtx = null;
function tone(freq, type, duration, vol, delay = 0) {
  if (!sharedAudioCtx) sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume();
  const start = sharedAudioCtx.currentTime + delay;
  const osc = sharedAudioCtx.createOscillator();
  const gain = sharedAudioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
  osc.connect(gain);
  gain.connect(sharedAudioCtx.destination);
  osc.start(start);
  osc.stop(start + duration);
}
const REACTION_SOUND = {
  playful: () => { tone(700, 'triangle', 0.05, 0.02); tone(950, 'triangle', 0.06, 0.015, 0.05); },
  laughing: () => { tone(760, 'triangle', 0.05, 0.02); tone(620, 'triangle', 0.05, 0.016, 0.06); tone(900, 'triangle', 0.06, 0.014, 0.12); },
  sad: () => { tone(420, 'sine', 0.1, 0.016); tone(320, 'sine', 0.14, 0.014, 0.1); },
  angry: () => { tone(220, 'sawtooth', 0.12, 0.018); tone(150, 'sawtooth', 0.18, 0.016, 0.09); },
  happy: () => { tone(660, 'sine', 0.06, 0.024); tone(880, 'sine', 0.08, 0.018, 0.06); },
};

// Low-level factory: wraps a single Bible Strong avatar instance with a color
// override, an optional glow halo, an optional sparkle field, and the extra
// "alive" layer this file adds on top of the library: props, a happy jump
// with parabola-arc eyes, and a glitch flourish for errors.
function create(mount, opts = {}) {
  let baseColor = opts.color || '#F2F1EC';
  let lastMood = null;
  mount.style.position = 'relative';
  if (opts.size) {
    mount.style.width = opts.size + 'px';
    mount.style.height = opts.size + 'px';
  }
  mount.style.flex = 'none';
  mount.style.setProperty('--avatar-color', baseColor);

  if (opts.sparkle) {
    const sparkle = document.createElement('div');
    sparkle.className = 'avatar-sparkle';
    const count = opts.sparkleCount || 14;
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      dot.style.left = (Math.random() * 100).toFixed(1) + '%';
      dot.style.top = (Math.random() * 100).toFixed(1) + '%';
      dot.style.animationDelay = (Math.random() * 4).toFixed(2) + 's';
      dot.style.animationDuration = (2.4 + Math.random() * 2.6).toFixed(2) + 's';
      sparkle.appendChild(dot);
    }
    mount.appendChild(sparkle);
  }

  const body = document.createElement('div');
  body.className = 'avatar-body';
  body.style.position = 'relative';
  body.style.zIndex = '1';
  body.style.width = '100%';
  body.style.height = '100%';
  mount.appendChild(body);

  const propEl = document.createElement('div');
  propEl.className = 'avatar-prop';
  mount.appendChild(propEl);

  const eyesOverlay = document.createElement('div');
  eyesOverlay.className = 'avatar-happy-eyes';
  eyesOverlay.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">'
    + '<path d="M 25,54 Q 36,38 47,54"/><path d="M 53,54 Q 64,38 75,54"/></svg>';
  mount.appendChild(eyesOverlay);

  const controller = createAvatar(body, {
    definition,
    defaultAnimation: opts.animation || 'idle',
    size: '100%',
    ariaLabel: opts.ariaLabel || 'Nexo',
  });
  // Give each avatar its characteristic starting pose; the running
  // animation (idle, by default) then takes over from there.
  if (opts.expression) controller.setExpression(opts.expression);

  // Sphere-style shading (light upper-left, shadow lower-right) for a
  // sense of 3D volume instead of a flat color fill. Appended inside
  // `body`, on top of the library's own SVG, so it rides along with
  // whatever shape the current pose/animation draws — and because the
  // blend mode only has an effect where there's already an opaque pixel
  // beneath it, it never shows up outside the avatar's own silhouette
  // even though this div itself is just a plain rectangle.
  const shade = document.createElement('div');
  shade.className = 'avatar-shade';
  body.appendChild(shade);

  let propTimer;
  function showProp(emoji) {
    if (!emoji) return;
    propEl.textContent = emoji;
    propEl.classList.remove('show');
    void propEl.offsetWidth;
    propEl.classList.add('show');
    clearTimeout(propTimer);
    propTimer = setTimeout(() => propEl.classList.remove('show'), 1700);
  }

  let eyesTimer;
  function happyFlourish() {
    mount.classList.remove('avatar-jump');
    void mount.offsetWidth;
    mount.classList.add('avatar-jump');
    // Hide the library's real eyes while the arc overlay is up — otherwise
    // both pairs render at once.
    body.classList.add('hide-real-eyes');
    eyesOverlay.classList.add('show');
    clearTimeout(eyesTimer);
    eyesTimer = setTimeout(() => {
      eyesOverlay.classList.remove('show');
      body.classList.remove('hide-real-eyes');
    }, 420);
    tone(880, 'sine', 0.07, 0.022);
    tone(1180, 'sine', 0.09, 0.015, 0.07);
  }

  let glitchTimer;
  function glitch() {
    body.classList.remove('glitching');
    void body.offsetWidth;
    body.classList.add('glitching');
    clearTimeout(glitchTimer);
    glitchTimer = setTimeout(() => body.classList.remove('glitching'), 520);
  }

  let wobbleTimer;
  function wobble() {
    mount.classList.remove('avatar-wobble');
    void mount.offsetWidth;
    mount.classList.add('avatar-wobble');
    clearTimeout(wobbleTimer);
    wobbleTimer = setTimeout(() => mount.classList.remove('avatar-wobble'), 900);
    tone(300, 'sine', 0.15, 0.02);
    tone(250, 'sine', 0.2, 0.016, 0.12);
  }

  return {
    // "error" isn't a real animation in the definition — it plays a mild
    // confused pose instead and lets the glitch overlay carry the "something
    // broke" read, rather than an angry face. "dizzy" reuses the same
    // confused pose but with a staggering wobble + spinning-stars prop
    // instead, for "got shaken around" rather than "something broke".
    play: mood => {
      mount.style.setProperty('--avatar-color', MOOD_TINT[mood] || baseColor);
      const changed = mood !== lastMood;
      lastMood = mood;
      if (mood === 'error') {
        if (changed) glitch();
        return controller.play('confused');
      }
      if (mood === 'dizzy') {
        wobble();
        showProp('💫');
        return controller.play('confused');
      }
      if (changed) {
        if (mood === 'happy') happyFlourish();
        showProp(PROP_FOR_MOOD[mood]);
      }
      return controller.play(mood);
    },
    setExpression: expr => controller.setExpression(expr),
    setColor: color => {
      baseColor = color;
      mount.style.setProperty('--avatar-color', baseColor);
    },
    glitch,
    getState: () => controller.getState(),
    destroy: () => { controller.destroy(); mount.innerHTML = ''; },
  };
}

// ---------- Shared ambient behavior (hover/click/idle cycling) ----------
// Mirrors the hand-rolled orchestration the previous avatar.js provided on
// top of the library, now driven by the full native animation vocabulary.
const IDLE_POOL = ['idle', 'idle', 'idle', 'curious', 'happy', 'playful', 'proud', 'surprised', 'shy', 'excited', 'laughing', 'bored'];

function attachAmbience(mount, controller, { idleCycle = false, hoverHappy = false, clickReact = false } = {}) {
  let busy = false;
  let idleTimer = null;
  let destroyed = false;

  function scheduleIdle() {
    if (!idleCycle || destroyed) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (destroyed) return;
      // offsetParent is null while display:none (e.g. the active agent's
      // rail icon, hidden while you're in its session) — skip so a hidden
      // avatar can't fire a phantom happy jump/sound.
      if (!busy && !document.hidden && mount.offsetParent !== null) {
        controller.play(IDLE_POOL[Math.floor(Math.random() * IDLE_POOL.length)]);
      }
      scheduleIdle();
    }, 7000 + Math.random() * 7000);
  }
  scheduleIdle();

  if (hoverHappy) {
    mount.addEventListener('mouseenter', () => { if (!busy) { controller.play('happy'); REACTION_SOUND.happy(); } });
    mount.addEventListener('mouseleave', () => { if (!busy) controller.play('idle'); });
  }

  if (clickReact) {
    // Shake only the avatar body, not mount — mount also holds the glow
    // halo and sparkle field, which should stay put while the face shakes.
    const shakeEl = mount.querySelector('.avatar-body') || mount;
    let reaction = { count: 0, at: 0 };
    mount.addEventListener('click', () => {
      if (busy) return;
      const now = Date.now();
      const count = now - reaction.at < 850 ? reaction.count + 1 : 1;
      reaction = { count, at: now };
      const mood = count >= 6 ? 'angry' : count >= 3 ? 'sad' : count === 2 ? 'laughing' : 'playful';
      controller.play(mood);
      REACTION_SOUND[mood]?.();
      shakeEl.classList.remove('avatar-reaction');
      void shakeEl.offsetWidth;
      shakeEl.classList.add('avatar-reaction');
      clearTimeout(reaction.timer);
      reaction.timer = setTimeout(() => { if (!busy) controller.play('idle'); }, 1800);
    });
  }

  const onVisibility = () => {
    if (!document.hidden && !busy) controller.play('idle');
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    // Only gates the idle-cycle/hover/click decoration; real mood transitions
    // are driven explicitly by the caller via controller.play(mood).
    setBusy(value) { busy = Boolean(value); },
    // Stops the idle-cycle timer chain and the document-level listener.
    // Needed wherever a mount gets torn down and rebuilt repeatedly (e.g.
    // palette lists) — without this, every rebuild leaves its old timer
    // chain running forever in the background, checking a detached mount.
    destroy() {
      destroyed = true;
      clearTimeout(idleTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

window.NexoAvatar = { create, attachAmbience, IDLE_POOL };
