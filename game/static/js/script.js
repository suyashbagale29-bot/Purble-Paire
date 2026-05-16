/* ================================================================
   PURBLE PAIRS — Game Logic
   Memory matching with sounds, confetti & localStorage persistence
   ================================================================ */

// ——— DOM REFERENCES ———
const boardEl       = document.getElementById('game-board');
const movesEl       = document.getElementById('moves-count');
const timerEl       = document.getElementById('timer-display');
const bestEl        = document.getElementById('best-display');
const restartBtn    = document.getElementById('restart-btn');
const diffBtns      = document.querySelectorAll('.diff-btn');
const winModal      = document.getElementById('win-modal');
const modalStats    = document.getElementById('modal-stats');
const modalBest     = document.getElementById('modal-best');
const modalPlayBtn  = document.getElementById('modal-play-again');
const bgParticles   = document.getElementById('bg-particles');
const confettiCanvas = document.getElementById('confetti-canvas');
const confettiCtx    = confettiCanvas.getContext('2d');

// ——— EMOJI POOL (32 symbols — enough for 8×8 = 32 pairs) ———
const EMOJI_POOL = [
  '🍎','🍊','🍋','🍇','🍓','🍒','🍑','🥝',
  '🌸','🌺','🌻','🦋','🐱','🐶','🐼','🦊',
  '🐸','🦄','🐙','🐝','🎸','🎮','🎯','🎨',
  '🚀','💎','🔮','⚡','🌙','🍄','🎵','🏆'
];

// ——— GAME STATE ———
let gridSize   = 4;
let cards      = [];
let flipped    = [];
let moves      = 0;
let matchCount = 0;
let totalPairs = 0;
let timerID    = null;
let seconds    = 0;
let gameActive = false;
let lockBoard  = false;


/* ================================================================
   AUDIO — Web Audio API (no external files needed)
   ================================================================ */
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playTone(freq, type, dur, vol) {
  try {
    ensureAudio();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, audioCtx.currentTime);
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}

// Sound effect helpers
function sfxFlip()    { playTone(600, 'sine', 0.12, 0.15); }
function sfxMatch()   { playTone(880, 'triangle', 0.25, 0.20); setTimeout(() => playTone(1100, 'triangle', 0.3, 0.16), 120); }
function sfxMismatch(){ playTone(220, 'sawtooth', 0.18, 0.08); }
function sfxVictory() {
  [523, 659, 784, 1047].forEach((n, i) => setTimeout(() => playTone(n, 'sine', 0.35, 0.18), i * 140));
}


/* ================================================================
   FLOATING BACKGROUND PARTICLES
   ================================================================ */
function createBackgroundParticles() {
  bgParticles.innerHTML = '';
  const colors = ['rgba(168,85,247,.35)','rgba(34,211,238,.25)','rgba(244,114,182,.20)','rgba(251,191,36,.15)'];
  for (let i = 0; i < 8; i++) {
    const d = document.createElement('div');
    d.classList.add('bg-circle');
    const s = 180 + Math.random() * 260;
    d.style.width = s + 'px'; d.style.height = s + 'px';
    d.style.left = Math.random() * 100 + '%';
    d.style.top  = Math.random() * 100 + '%';
    d.style.background = colors[i % colors.length];
    d.style.setProperty('--dur',  (10 + Math.random() * 14) + 's');
    d.style.setProperty('--delay', (Math.random() * -12) + 's');
    d.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
    d.style.setProperty('--dy', (Math.random() * 120 - 60) + 'px');
    d.style.setProperty('--peak-opacity', (0.35 + Math.random() * 0.25).toFixed(2));
    bgParticles.appendChild(d);
  }
}


/* ================================================================
   UTILITY HELPERS
   ================================================================ */

// Fisher–Yates shuffle
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Format seconds → MM:SS
function formatTime(s) {
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// localStorage helpers
function bestKey() { return 'purble_best_' + gridSize; }

function loadBest() {
  const raw = localStorage.getItem(bestKey());
  if (raw) {
    const d = JSON.parse(raw);
    bestEl.textContent = d.moves + ' / ' + formatTime(d.time);
    return d;
  }
  bestEl.textContent = '—';
  return null;
}

function saveBest(m, t) {
  const prev = localStorage.getItem(bestKey());
  let isNew = true;
  if (prev) {
    const old = JSON.parse(prev);
    if (old.moves < m || (old.moves === m && old.time <= t)) isNew = false;
  }
  if (isNew) localStorage.setItem(bestKey(), JSON.stringify({ moves: m, time: t }));
  return isNew;
}


/* ================================================================
   TIMER
   ================================================================ */
function startTimer() {
  if (timerID) return;
  timerID = setInterval(() => { seconds++; timerEl.textContent = formatTime(seconds); }, 1000);
}
function stopTimer()  { clearInterval(timerID); timerID = null; }
function resetTimer() { stopTimer(); seconds = 0; timerEl.textContent = '00:00'; }


/* ================================================================
   BOARD GENERATION
   ================================================================ */
function buildBoard() {
  resetTimer();
  lockBoard = false; gameActive = false;
  moves = 0; matchCount = 0; flipped = [];
  movesEl.textContent = '0';

  totalPairs = (gridSize * gridSize) / 2;
  const emojis = shuffle([...EMOJI_POOL]).slice(0, totalPairs);
  const deck   = shuffle([...emojis, ...emojis]);

  document.documentElement.style.setProperty('--board-cols', gridSize);
  updateCardSize();

  cards = deck.map((emoji, i) => ({ id: i, emoji, matched: false }));
  boardEl.innerHTML = '';

  cards.forEach((c, idx) => {
    const card = document.createElement('div');
    card.className = 'card deal-in';
    card.dataset.id = c.id;
    card.style.setProperty('--deal-delay', (idx * 35) + 'ms');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', 'Memory card');
    card.tabIndex = 0;
    card.innerHTML =
      '<div class="card-face card-front">' + c.emoji + '</div>' +
      '<div class="card-face card-back"><div class="card-back-design"></div></div>';
    // Remove deal-in class after entrance animation so flip transform works
    card.addEventListener('animationend', () => {
      card.classList.remove('deal-in');
      card.style.opacity = '1';
    }, { once: true });
    card.addEventListener('click', () => handleCardClick(card, c));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') handleCardClick(card, c); });
    boardEl.appendChild(card);
  });
  loadBest();
}

// Dynamically adjust card size for viewport & grid
function updateCardSize() {
  const vw = window.innerWidth;
  let size, gap;
  if (gridSize === 4)      { size = vw < 480 ? 68 : vw < 700 ? 80 : 110; }
  else if (gridSize === 6) { size = vw < 480 ? 48 : vw < 700 ? 60 : 82;  }
  else                     { size = vw < 480 ? 36 : vw < 700 ? 46 : 64;  }
  gap = vw < 480 ? 6 : vw < 700 ? 8 : (gridSize <= 4 ? 14 : 10);
  document.documentElement.style.setProperty('--card-size', size + 'px');
  document.documentElement.style.setProperty('--board-gap', gap + 'px');
}


/* ================================================================
   CARD INTERACTION
   ================================================================ */
function handleCardClick(el, data) {
  if (lockBoard || data.matched || el.classList.contains('flipped') || flipped.length >= 2) return;
  if (!gameActive) { gameActive = true; startTimer(); }
  sfxFlip();
  el.classList.add('flipped');
  flipped.push({ el, data });
  if (flipped.length === 2) { moves++; movesEl.textContent = moves; checkMatch(); }
}

function checkMatch() {
  const [a, b] = flipped;
  if (a.data.emoji === b.data.emoji) {
    // Match!
    sfxMatch();
    a.data.matched = b.data.matched = true;
    a.el.classList.add('matched', 'match-pop');
    b.el.classList.add('matched', 'match-pop');
    flipped = [];
    matchCount++;
    if (matchCount === totalPairs) setTimeout(onWin, 500);
  } else {
    // Mismatch — shake then flip back
    lockBoard = true;
    sfxMismatch();
    setTimeout(() => { a.el.classList.add('shake'); b.el.classList.add('shake'); }, 300);
    setTimeout(() => {
      a.el.classList.remove('flipped', 'shake');
      b.el.classList.remove('flipped', 'shake');
      flipped = []; lockBoard = false;
    }, 900);
  }
}


/* ================================================================
   WIN FLOW
   ================================================================ */
function onWin() {
  stopTimer(); sfxVictory();
  const isNewBest = saveBest(moves, seconds);
  const best = JSON.parse(localStorage.getItem(bestKey()));
  modalStats.textContent = moves + ' moves  ·  ' + formatTime(seconds);
  modalBest.textContent = isNewBest ? '🏆 New Best Score!' : 'Best: ' + best.moves + ' moves / ' + formatTime(best.time);
  loadBest();
  winModal.classList.add('visible');
  launchConfetti();
}

function closeModal() { winModal.classList.remove('visible'); buildBoard(); }


/* ================================================================
   CONFETTI 🎊
   ================================================================ */
let confettiPieces = [], confettiRAF = null;

function resizeConfettiCanvas() {
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height = window.innerHeight;
}

function launchConfetti() {
  resizeConfettiCanvas();
  confettiPieces = [];
  const colors = ['#a855f7','#22d3ee','#f472b6','#fbbf24','#34d399','#818cf8','#fb923c'];
  for (let i = 0; i < 200; i++) {
    confettiPieces.push({
      x: Math.random() * confettiCanvas.width,
      y: Math.random() * confettiCanvas.height - confettiCanvas.height,
      w: 4 + Math.random() * 8, h: 6 + Math.random() * 10,
      r: Math.random() * 360, dr: (Math.random() - .5) * 8,
      vx: (Math.random() - .5) * 4, vy: 2 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)], alpha: 1
    });
  }
  if (confettiRAF) cancelAnimationFrame(confettiRAF);
  animateConfetti();
}

function animateConfetti() {
  confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  let alive = false;
  confettiPieces.forEach(p => {
    if (p.alpha <= 0) return;
    alive = true;
    p.x += p.vx; p.y += p.vy; p.vy += 0.06; p.r += p.dr;
    if (p.y > confettiCanvas.height + 20) p.alpha -= 0.02;
    confettiCtx.save();
    confettiCtx.translate(p.x, p.y);
    confettiCtx.rotate(p.r * Math.PI / 180);
    confettiCtx.globalAlpha = Math.max(0, p.alpha);
    confettiCtx.fillStyle = p.color;
    confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    confettiCtx.restore();
  });
  if (alive) confettiRAF = requestAnimationFrame(animateConfetti);
  else { confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height); confettiRAF = null; }
}


/* ================================================================
   EVENT LISTENERS
   ================================================================ */
diffBtns.forEach(btn => btn.addEventListener('click', () => {
  diffBtns.forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  gridSize = parseInt(btn.dataset.size, 10);
  buildBoard();
}));

restartBtn.addEventListener('click', buildBoard);
modalPlayBtn.addEventListener('click', closeModal);
window.addEventListener('resize', () => { updateCardSize(); resizeConfettiCanvas(); });


/* ================================================================
   INIT
   ================================================================ */
createBackgroundParticles();
buildBoard();
