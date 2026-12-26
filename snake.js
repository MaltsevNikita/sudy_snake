'use strict';

/* ── Константы ─────────────────────────────────────────────── */
const WIDTH = 600;
const HEIGHT = 600;
const CELL = 20;
const COLS = WIDTH / CELL; // 30
const ROWS = HEIGHT / CELL; // 30

const BASE_FPS = 5;
const MAX_FPS = 20;
const SCORE_PER_LEVEL = 5;

const PUZZLE_INTERVAL = 20000; // мс игрового времени до примера
const CORRECT_FACTOR = 0.95; // правильный ответ замедляет
const WRONG_FACTOR = 1.12; // ошибка ускоряет
const MIN_TIME_SCALE = 0.55;
const MAX_TIME_SCALE = 1.8;

const START_LENGTH = 3;
const BEST_KEY = 'sudy_snake_best';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

const UP = { x: 0, y: -1 };
const DOWN = { x: 0, y: 1 };
const LEFT = { x: -1, y: 0 };
const RIGHT = { x: 1, y: 0 };

/* ── Состояние ─────────────────────────────────────────────── */
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let state = 'ready'; // ready | playing | paused | puzzle | over | win
let resumeState = 'playing';

let snake = [];
let dir = { ...RIGHT };
let dirQueue = [];
let food = null;
let score = 0;
let best = loadBest();
let timeScale = 1;

let puzzleElapsed = 0;
let puzzle = null;
let userInput = '';

let acc = 0;
let lastFrame = 0;

/* ── Хранилище рекорда ─────────────────────────────────────── */
function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* приватный режим / file:// — просто не сохраняем */
  }
}

/* ── Игровая логика ────────────────────────────────────────── */
function getLevel() {
  return Math.floor(score / SCORE_PER_LEVEL);
}

function getSpeed() {
  const base = Math.min(MAX_FPS, BASE_FPS + getLevel());
  return Math.max(1, Math.round(base * timeScale));
}

function spawnFood() {
  const free = [];
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      if (!snake.some((seg) => seg.x === x && seg.y === y)) free.push({ x, y });
    }
  }
  if (free.length === 0) {
    food = null;
    return false;
  }
  food = free[Math.floor(Math.random() * free.length)];
  return true;
}

function resetGame() {
  const cx = Math.floor(COLS / 2);
  const cy = Math.floor(ROWS / 2);

  snake = [];
  for (let i = 0; i < START_LENGTH; i++) snake.push({ x: cx - i, y: cy });

  dir = { ...RIGHT };
  dirQueue = [];
  score = 0;
  timeScale = 1;
  puzzleElapsed = 0;
  puzzle = null;
  userInput = '';
  acc = 0;

  spawnFood();
}

function startGame() {
  resetGame();
  state = 'playing';
  lastFrame = performance.now();
}

function endGame() {
  state = 'over';
  if (score > best) {
    best = score;
    saveBest(best);
  }
}

function winGame() {
  state = 'win';
  if (score > best) {
    best = score;
    saveBest(best);
  }
}

function queueDirection(next) {
  const last = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
  if (next.x === last.x && next.y === last.y) return; // уже туда
  if (next.x === -last.x && next.y === -last.y) return; // разворот запрещён
  if (dirQueue.length < 2) dirQueue.push(next);
}

function step() {
  if (dirQueue.length) dir = dirQueue.shift();

  const head = snake[0];
  const nx = (head.x + dir.x + COLS) % COLS;
  const ny = (head.y + dir.y + ROWS) % ROWS;
  const eating = food !== null && nx === food.x && ny === food.y;

  // хвост уйдёт на этом шаге, если не едим — в него врезаться можно
  const bodyLimit = eating ? snake.length : snake.length - 1;
  for (let i = 0; i < bodyLimit; i++) {
    if (snake[i].x === nx && snake[i].y === ny) {
      endGame();
      return;
    }
  }

  snake.unshift({ x: nx, y: ny });

  if (!eating) {
    snake.pop();
    return;
  }

  score++;
  if (score > best) {
    best = score;
    saveBest(best);
  }
  if (!spawnFood()) winGame();
}

/* ── Пример с клавиатурой ──────────────────────────────────── */
function createPuzzle() {
  const a = Math.floor(Math.random() * 20) + 1;
  const b = Math.floor(Math.random() * 20) + 1;

  if (Math.random() < 0.5) return { question: `${a} + ${b} = ?`, answer: a + b };
  const max = Math.max(a, b);
  const min = Math.min(a, b);
  return { question: `${max} − ${min} = ?`, answer: max - min };
}

function openPuzzle() {
  puzzle = createPuzzle();
  userInput = '';
  state = 'puzzle';
  acc = 0;
}

function closePuzzle(isCorrect) {
  if (isCorrect) {
    timeScale = Math.max(MIN_TIME_SCALE, timeScale * CORRECT_FACTOR);
  } else {
    timeScale = Math.min(MAX_TIME_SCALE, timeScale * WRONG_FACTOR);
  }
  puzzle = null;
  userInput = '';
  puzzleElapsed = 0;
  acc = 0;
  state = 'playing';
  lastFrame = performance.now();
}

function submitAnswer() {
  if (!puzzle) return;
  if (userInput === '' || !/^-?\d+$/.test(userInput)) {
    closePuzzle(false); // пустой ответ = пропуск со штрафом
    return;
  }
  closePuzzle(parseInt(userInput, 10) === puzzle.answer);
}

function togglePause() {
  if (state === 'playing') {
    resumeState = 'playing';
    state = 'paused';
  } else if (state === 'puzzle') {
    resumeState = 'puzzle';
    state = 'paused';
  } else if (state === 'paused') {
    state = resumeState;
    acc = 0;
    lastFrame = performance.now();
  }
}

function autoPause() {
  if (state === 'playing' || state === 'puzzle') togglePause();
}

/* ── Ввод ──────────────────────────────────────────────────── */
document.addEventListener('keydown', (event) => {
  const code = event.code;
  const key = event.key;

  if (
    code === 'Space' ||
    code === 'Escape' ||
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight' ||
    code === 'Backspace'
  ) {
    event.preventDefault();
  }

  if (code === 'Escape') {
    togglePause();
    return;
  }

  if (key === 'r' || key === 'R' || key === 'к' || key === 'К') {
    startGame();
    return;
  }

  if (state === 'ready') {
    if (code === 'Space' || code === 'Enter') startGame();
    return;
  }

  if (state === 'over' || state === 'win') {
    if (code === 'Space' || code === 'Enter') startGame();
    return;
  }

  if (state === 'paused') {
    if (code === 'Space' || code === 'Enter') togglePause();
    return;
  }

  if (state === 'puzzle') {
    if (code === 'Enter') {
      submitAnswer();
      return;
    }
    if (code === 'Backspace') {
      userInput = userInput.slice(0, -1);
      return;
    }
    if (/^[0-9]$/.test(key) && userInput.length < 4) {
      userInput += key;
      return;
    }
    if (key === '-' && userInput === '') {
      userInput = '-';
    }
    return;
  }

  // state === 'playing'
  if (code === 'Space') {
    togglePause();
    return;
  }
  if (code === 'ArrowUp' || code === 'KeyW') queueDirection(UP);
  else if (code === 'ArrowDown' || code === 'KeyS') queueDirection(DOWN);
  else if (code === 'ArrowLeft' || code === 'KeyA') queueDirection(LEFT);
  else if (code === 'ArrowRight' || code === 'KeyD') queueDirection(RIGHT);
});

/* ── Клавиатура на экране (для тача и мыши) ────────────────── */
const KEYPAD = {
  cols: 3,
  keyW: 76,
  keyH: 44,
  gap: 10,
  rows: [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['⌫', '0', 'OK'],
  ],
};

KEYPAD.width = KEYPAD.cols * KEYPAD.keyW + (KEYPAD.cols - 1) * KEYPAD.gap;
KEYPAD.height = KEYPAD.rows.length * KEYPAD.keyH + (KEYPAD.rows.length - 1) * KEYPAD.gap;
KEYPAD.x = (WIDTH - KEYPAD.width) / 2;
KEYPAD.y = 352;

function keypadRects() {
  const rects = [];
  KEYPAD.rows.forEach((row, rowIndex) => {
    row.forEach((label, colIndex) => {
      rects.push({
        label,
        x: KEYPAD.x + colIndex * (KEYPAD.keyW + KEYPAD.gap),
        y: KEYPAD.y + rowIndex * (KEYPAD.keyH + KEYPAD.gap),
        w: KEYPAD.keyW,
        h: KEYPAD.keyH,
      });
    });
  });
  return rects;
}

const KEYPAD_RECTS = keypadRects();

function pressKeypad(label) {
  if (label === 'OK') {
    submitAnswer();
    return;
  }
  if (label === '⌫') {
    userInput = userInput.slice(0, -1);
    return;
  }
  if (userInput.length < 4) userInput += label;
}

/* ── Указатель: тап, свайп, кнопки ─────────────────────────── */
const pointer = { active: false, x: 0, y: 0, time: 0 };

function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) * WIDTH) / rect.width,
    y: ((event.clientY - rect.top) * HEIGHT) / rect.height,
  };
}

function hitKeypad(point) {
  if (state !== 'puzzle') return null;
  for (const key of KEYPAD_RECTS) {
    if (
      point.x >= key.x &&
      point.x <= key.x + key.w &&
      point.y >= key.y &&
      point.y <= key.y + key.h
    ) {
      return key.label;
    }
  }
  return null;
}

canvas.addEventListener('pointerdown', (event) => {
  try {
    canvas.setPointerCapture?.(event.pointerId);
  } catch {
    /* синтетические события могут не иметь реального pointerId */
  }
  const point = toLogical(event);
  pointer.active = true;
  pointer.x = point.x;
  pointer.y = point.y;
  pointer.time = performance.now();

  const key = hitKeypad(point);
  if (key) {
    pressKeypad(key);
    pointer.active = false;
    return;
  }

  if (state === 'ready' || state === 'over' || state === 'win') startGame();
  else if (state === 'paused') togglePause();
});

canvas.addEventListener('pointerup', (event) => {
  if (!pointer.active) return;
  pointer.active = false;

  const point = toLogical(event);
  const dx = point.x - pointer.x;
  const dy = point.y - pointer.y;
  const distance = Math.hypot(dx, dy);

  if (state !== 'playing' || distance < 18) return;

  if (Math.abs(dx) > Math.abs(dy)) queueDirection(dx > 0 ? RIGHT : LEFT);
  else queueDirection(dy > 0 ? DOWN : UP);
});

canvas.addEventListener('pointercancel', () => {
  pointer.active = false;
});

/* ── Автопауза ─────────────────────────────────────────────── */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause();
});
window.addEventListener('blur', autoPause);

/* ── Отрисовка ─────────────────────────────────────────────── */
function roundRect(x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBoard() {
  ctx.fillStyle = '#080b10';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.strokeStyle = 'rgba(120, 200, 140, 0.075)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = CELL; x < WIDTH; x += CELL) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, HEIGHT);
  }
  for (let y = CELL; y < HEIGHT; y += CELL) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(WIDTH, y + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(120, 255, 140, 0.12)';
  ctx.strokeRect(0.5, 0.5, WIDTH - 1, HEIGHT - 1);
}

function drawFood(now) {
  if (!food) return;

  const cx = food.x * CELL + CELL / 2;
  const cy = food.y * CELL + CELL / 2;
  const pulse = 1 + Math.sin(now / 220) * 0.07;
  const radius = CELL * 0.36 * pulse;

  ctx.save();
  ctx.shadowColor = 'rgba(255, 80, 80, 0.65)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.beginPath();
  ctx.arc(cx - radius * 0.3, cy - radius * 0.35, radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawSnake() {
  const total = snake.length;

  for (let i = total - 1; i >= 0; i--) {
    const seg = snake[i];
    const t = total > 1 ? i / (total - 1) : 0;
    const x = seg.x * CELL + 1.5;
    const y = seg.y * CELL + 1.5;
    const size = CELL - 3;

    if (i === 0) {
      ctx.save();
      ctx.shadowColor = 'rgba(130, 255, 140, 0.55)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#9dff8a';
      roundRect(x, y, size, size, 7);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = `hsl(${138 + t * 18} ${72 - t * 22}% ${52 - t * 18}%)`;
      roundRect(x, y, size, size, 6);
      ctx.fill();
    }
  }

  // глаза
  const head = snake[0];
  if (!head) return;

  const hx = head.x * CELL + CELL / 2;
  const hy = head.y * CELL + CELL / 2;
  const forward = 3.5;
  const side = 4;
  const eyes = [
    { x: hx + dir.x * forward - dir.y * side, y: hy + dir.y * forward + dir.x * side },
    { x: hx + dir.x * forward + dir.y * side, y: hy + dir.y * forward - dir.x * side },
  ];

  ctx.fillStyle = '#0b1a10';
  for (const eye of eyes) {
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHud() {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#e8f4ea';
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText(`Счёт: ${score}`, 16, 12);

  ctx.fillStyle = 'rgba(200, 220, 210, 0.55)';
  ctx.font = `14px ${FONT}`;
  ctx.fillText(`Рекорд: ${best}`, 16, 40);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cfe6d4';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(`Уровень ${getLevel() + 1}`, WIDTH - 16, 14);
  ctx.fillStyle = 'rgba(200, 220, 210, 0.55)';
  ctx.font = `14px ${FONT}`;
  ctx.fillText(`Скорость ${getSpeed()}`, WIDTH - 16, 40);

  // прогресс до примера
  const barWidth = 160;
  const barX = (WIDTH - barWidth) / 2;
  const barY = 18;
  const progress = Math.max(0, Math.min(1, 1 - puzzleElapsed / PUZZLE_INTERVAL));

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  roundRect(barX, barY, barWidth, 6, 3);
  ctx.fill();

  if (progress > 0) {
    ctx.fillStyle = progress > 0.3 ? '#6ee787' : '#ffcc66';
    roundRect(barX, barY, barWidth * progress, 6, 3);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(200, 220, 210, 0.45)';
  ctx.font = `12px ${FONT}`;
  const seconds = Math.ceil(Math.max(0, PUZZLE_INTERVAL - puzzleElapsed) / 1000);
  ctx.fillText(state === 'puzzle' ? 'пример' : `пример через ${seconds}с`, WIDTH / 2, 30);

  ctx.textAlign = 'left';
}

function drawOverlay(alpha = 0.55) {
  ctx.fillStyle = `rgba(6, 10, 14, ${alpha})`;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawCard(x, y, w, h, radius = 20) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 28;
  ctx.fillStyle = '#0a0f14';
  roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(139, 255, 154, 0.2)';
  ctx.lineWidth = 1.5;
  roundRect(x, y, w, h, radius);
  ctx.stroke();
}

function drawCentered(lines) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const line of lines) {
    ctx.fillStyle = line.color || '#e8f4ea';
    ctx.font = line.font;
    ctx.fillText(line.text, WIDTH / 2, line.y);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

const TITLE_FONT = `bold 46px ${FONT}`;
const BIG_FONT = `bold 40px ${FONT}`;
const TEXT_FONT = `16px ${FONT}`;
const SMALL_FONT = `14px ${FONT}`;
const HINT_FONT = `bold 17px ${FONT}`;
const ACCENT = '#8bff9a';
const MUTED = 'rgba(210, 226, 218, 0.62)';

function drawReady() {
  drawOverlay(0.6);
  drawCard(70, 125, 460, 300, 22);
  drawCentered([
    { text: 'ЗМЕЙКА', y: 190, font: `bold 52px ${FONT}`, color: ACCENT },
    { text: 'Собирай яблоки и решай примеры', y: 252, font: TEXT_FONT, color: MUTED },
    { text: 'Стрелки / WASD · свайпы по полю', y: 282, font: SMALL_FONT, color: MUTED },
    {
      text: 'Правильный ответ замедляет, ошибка — ускоряет',
      y: 308,
      font: SMALL_FONT,
      color: MUTED,
    },
    { text: 'ПРОБЕЛ или тап — начать', y: 376, font: HINT_FONT, color: '#e8f4ea' },
  ]);
}

function drawPaused() {
  drawOverlay(0.6);
  drawCard(110, 205, 380, 180, 20);
  drawCentered([
    { text: 'ПАУЗА', y: 252, font: BIG_FONT, color: '#ffffff' },
    { text: 'ПРОБЕЛ / тап — продолжить', y: 306, font: HINT_FONT, color: ACCENT },
    { text: 'R — начать заново', y: 336, font: SMALL_FONT, color: MUTED },
  ]);
}

function drawGameOver() {
  const isWin = state === 'win';
  drawOverlay(0.6);
  drawCard(80, 160, 440, 270, 22);
  drawCentered([
    { text: isWin ? 'ПОБЕДА!' : 'ИГРА ОКОНЧЕНА', y: 214, font: BIG_FONT, color: isWin ? ACCENT : '#ff8080' },
    { text: `Счёт: ${score}`, y: 268, font: `bold 22px ${FONT}`, color: '#ffffff' },
    { text: `Рекорд: ${best}`, y: 298, font: TEXT_FONT, color: MUTED },
    { text: 'ПРОБЕЛ / тап — сыграть снова', y: 352, font: HINT_FONT, color: ACCENT },
    { text: 'R — заново', y: 380, font: SMALL_FONT, color: MUTED },
  ]);
}

function drawPuzzle() {
  drawOverlay(0.93);
  drawCard(52, 100, 496, 250, 22);

  if (!puzzle) return;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = ACCENT;
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(puzzle.question, WIDTH / 2, 170);

  // поле ответа
  const boxW = 200;
  const boxH = 64;
  const boxX = (WIDTH - boxW) / 2;
  const boxY = 218;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  roundRect(boxX, boxY, boxW, boxH, 14);
  ctx.fill();
  ctx.strokeStyle = userInput ? 'rgba(139, 255, 154, 0.55)' : 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = userInput ? '#ffffff' : 'rgba(255, 255, 255, 0.35)';
  ctx.font = `bold 32px ${FONT}`;
  ctx.fillText(userInput || '—', WIDTH / 2, boxY + boxH / 2 + 1);

  ctx.fillStyle = MUTED;
  ctx.font = SMALL_FONT;
  ctx.fillText('Введите ответ и нажмите Enter (пусто — пропустить)', WIDTH / 2, 306);

  // кнопки
  for (const key of KEYPAD_RECTS) {
    const isOk = key.label === 'OK';
    ctx.fillStyle = isOk ? 'rgba(110, 231, 135, 0.16)' : 'rgba(255, 255, 255, 0.06)';
    roundRect(key.x, key.y, key.w, key.h, 10);
    ctx.fill();
    ctx.strokeStyle = isOk ? 'rgba(139, 255, 154, 0.45)' : 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = isOk ? ACCENT : '#e8f4ea';
    ctx.font = isOk ? `bold 18px ${FONT}` : `20px ${FONT}`;
    ctx.fillText(key.label, key.x + key.w / 2, key.y + key.h / 2 + 1);
  }

  // таймер и скорость снизу
  ctx.fillStyle = MUTED;
  ctx.font = `12px ${FONT}`;
  ctx.fillText(
    `Множитель скорости: ×${timeScale.toFixed(2)}`,
    WIDTH / 2,
    KEYPAD.y + KEYPAD.height + 18,
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

function render(now) {
  drawBoard();
  if (state !== 'ready') {
    drawFood(now);
    drawSnake();
  }
  drawHud();

  if (state === 'ready') drawReady();
  else if (state === 'paused') drawPaused();
  else if (state === 'puzzle') drawPuzzle();
  else if (state === 'over' || state === 'win') drawGameOver();
}

/* ── Размер и цикл ─────────────────────────────────────────── */
function resize() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(rect.width * dpr);
  const height = Math.round(rect.height * dpr);

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
}

function frame(now) {
  if (!lastFrame) lastFrame = now;
  const dt = Math.min(now - lastFrame, 200);
  lastFrame = now;

  if (state === 'playing') {
    puzzleElapsed += dt;

    if (puzzleElapsed >= PUZZLE_INTERVAL) {
      openPuzzle();
    } else {
      acc += dt;
      let guard = 0;
      while (state === 'playing' && guard++ < 5) {
        const interval = 1000 / getSpeed();
        if (acc < interval) break;
        acc -= interval;
        step();
      }
    }
  } else {
    acc = 0;
  }

  render(now);
  requestAnimationFrame(frame);
}

/* ── Старт ─────────────────────────────────────────────────── */
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(resize).observe(canvas);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

resetGame();
resize();
lastFrame = performance.now();
requestAnimationFrame(frame);
