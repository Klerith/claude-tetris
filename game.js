'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const SKIN_COLORS = {
  retro:  [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#90caf9', '#ffb74d', '#9e9e9e'],
  neon:   [null, '#00ffff', '#ffff00', '#ff00ff', '#00ff88', '#ff3355', '#55aaff', '#ff8800', '#aaaaaa'],
  pastel: [null, '#a8e0f0', '#fde68a', '#d8b4fe', '#bbf7d0', '#fca5a5', '#bfdbfe', '#fed7aa', '#d1d5db'],
  pixel:  [null, '#3ecfcf', '#e8d44d', '#9b59b6', '#2ecc71', '#e74c3c', '#5dade2', '#e67e22', '#808080'],
};

let COLORS = [...SKIN_COLORS.retro];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N (tuerca)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

// ---- Highscores ----

function loadScores() {
  try {
    return JSON.parse(localStorage.getItem('tetris-highscores')) || [];
  } catch (_) {
    return [];
  }
}

function saveScores(list) {
  localStorage.setItem('tetris-highscores', JSON.stringify(list));
}

function isTopScore(score) {
  const list = loadScores();
  return list.length < 5 || score > list[list.length - 1].score;
}

function addScore(name, score, lines, combo) {
  const n = name.trim() || 'AAA';
  const list = loadScores();
  list.push({ name: n, score, lines, combo });
  list.sort((a, b) => b.score - a.score);
  if (list.length > 5) list.length = 5;
  saveScores(list);
  return list.findIndex(e => e.score === score && e.name === n);
}

function resetScores() {
  localStorage.removeItem('tetris-highscores');
  renderScores();
}

function renderScores(newIdx) {
  const list = loadScores();
  const listEl = document.getElementById('highscores-list');
  listEl.innerHTML = '';
  if (list.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Sin records';
    li.style.justifyContent = 'center';
    listEl.appendChild(li);
  } else {
    list.forEach((entry, i) => {
      const li = document.createElement('li');
      if (i === newIdx) li.classList.add('highscore--new');
      const nameSpan = document.createElement('span');
      nameSpan.className = 'hs-name';
      nameSpan.textContent = `${i + 1}. ${entry.name}`;
      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'hs-score';
      scoreSpan.textContent = entry.score.toLocaleString();
      li.appendChild(nameSpan);
      li.appendChild(scoreSpan);
      listEl.appendChild(li);
    });
  }
  let bestCombo = 0, bestLines = 0;
  for (const e of list) {
    if ((e.combo || 0) > bestCombo) bestCombo = e.combo;
    if ((e.lines || 0) > bestLines) bestLines = e.lines;
  }
  bestComboEl.textContent = bestCombo;
  bestLinesEl.textContent = bestLines;
}

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const saveForm = document.getElementById('save-score-form');
const playerNameEl = document.getElementById('player-name');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');
const pauseMenu = document.getElementById('pause-menu');
const gameoverMenu = document.getElementById('gameover-menu');
const resumeBtn = document.getElementById('resume-btn');
const restartPauseBtn = document.getElementById('restart-pause-btn');
const controlsToggleBtn = document.getElementById('controls-toggle-btn');
const pauseControls = document.getElementById('pause-controls');
const startLevelSelect = document.getElementById('start-level-select');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let combo, bestComboGame;

function getSavedStartLevel() {
  const v = parseInt(localStorage.getItem('tetris-startlevel'), 10);
  return (v >= 1 && v <= 10) ? v : 1;
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 8) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
  return cleared;
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  const cleared = clearLines();
  if (cleared > 0) {
    combo++;
    bestComboGame = Math.max(bestComboGame, combo);
  } else {
    combo = 0;
  }
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlockRetro(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawBlockNeon(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.shadowBlur = 12;
  context.shadowColor = color;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.shadowBlur = 0;
  context.globalAlpha = 1;
}

function drawBlockPastel(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  const r = 5, bx = x * size + 1, by = y * size + 1, bw = size - 2, bh = size - 2;
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(bx, by, bw, bh, r);
  } else {
    context.moveTo(bx + r, by);
    context.lineTo(bx + bw - r, by);
    context.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    context.lineTo(bx + bw, by + bh - r);
    context.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    context.lineTo(bx + r, by + bh);
    context.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    context.lineTo(bx, by + r);
    context.quadraticCurveTo(bx, by, bx + r, by);
    context.closePath();
  }
  context.fill();
  context.globalAlpha = 1;
}

function drawBlockPixel(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.fillStyle = 'rgba(255,255,255,0.3)';
  const px = Math.floor((size - 2) / 3);
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      if ((dr + dc) % 2 === 0) {
        context.fillRect(x * size + 2 + dc * px, y * size + 2 + dr * px, 2, 2);
      }
    }
  }
  context.globalAlpha = 1;
}

const DRAW_BLOCK_FNS = { retro: drawBlockRetro, neon: drawBlockNeon, pastel: drawBlockPastel, pixel: drawBlockPixel };

let drawBlock = drawBlockRetro;

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--grid-line').trim();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  pauseMenu.classList.add('hidden');
  gameoverMenu.classList.remove('hidden');
  if (isTopScore(score)) {
    saveForm.style.display = 'flex';
    playerNameEl.value = '';
    playerNameEl.focus();
  } else {
    saveForm.style.display = 'none';
  }
  overlay.classList.remove('hidden');
  overlay.classList.add('overlay--gameover');
  overlay.classList.remove('overlay--pause');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    overlay.classList.remove('overlay--pause');
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    gameoverMenu.classList.add('hidden');
    pauseMenu.classList.remove('hidden');
    overlay.classList.remove('hidden');
    overlay.classList.add('overlay--pause');
    overlay.classList.remove('overlay--gameover');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  if (gameOver) return;
  draw();
  animId = requestAnimationFrame(loop);
}

function applySkin(name) {
  COLORS = [...SKIN_COLORS[name]];
  drawBlock = DRAW_BLOCK_FNS[name];
  document.body.classList.remove('skin-retro', 'skin-neon', 'skin-pastel', 'skin-pixel');
  document.body.classList.add('skin-' + name);
  localStorage.setItem('tetris-skin', name);
  if (current) draw();
  if (next) drawNext();
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = getSavedStartLevel();
  paused = false;
  gameOver = false;
  combo = 0;
  bestComboGame = 0;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  saveForm.style.display = 'none';
  overlay.classList.remove('overlay--pause', 'overlay--gameover');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP' || (e.code === 'Escape' && !gameOver)) { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

document.getElementById('save-score-btn').addEventListener('click', () => {
  const idx = addScore(playerNameEl.value, score, lines, bestComboGame);
  renderScores(idx);
  saveForm.style.display = 'none';
});

document.getElementById('reset-scores-btn').addEventListener('click', resetScores);

resumeBtn.addEventListener('click', () => {
  if (paused) togglePause();
});

restartPauseBtn.addEventListener('click', init);

controlsToggleBtn.addEventListener('click', () => {
  pauseControls.classList.toggle('hidden');
});

startLevelSelect.value = getSavedStartLevel();
startLevelSelect.addEventListener('change', () => {
  localStorage.setItem('tetris-startlevel', startLevelSelect.value);
});

const themeToggle = document.getElementById('theme-toggle');
const toggleIcon = themeToggle.querySelector('.toggle-icon');
const toggleLabel = themeToggle.querySelector('.toggle-label');

function applyTheme(isLight) {
  if (isLight) {
    document.body.classList.add('light-mode');
    toggleIcon.textContent = '☀';
    toggleLabel.textContent = 'DARK';
  } else {
    document.body.classList.remove('light-mode');
    toggleIcon.textContent = '☾';
    toggleLabel.textContent = 'LIGHT';
  }
}

const savedTheme = localStorage.getItem('tetris-theme');
applyTheme(savedTheme === 'light');

themeToggle.addEventListener('click', () => {
  const isLight = !document.body.classList.contains('light-mode');
  applyTheme(isLight);
  localStorage.setItem('tetris-theme', isLight ? 'light' : 'dark');
});

init();

const skinSelect = document.getElementById('skin-select');
const savedSkin = localStorage.getItem('tetris-skin') || 'retro';
applySkin(savedSkin);
skinSelect.value = savedSkin;
skinSelect.addEventListener('change', () => applySkin(skinSelect.value));

renderScores();
