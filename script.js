// Ссылка на твою Firebase Realtime Database (без слэша на конце)
const DATABASE_URL = 'https://secret-santa-game-d39fc-default-rtdb.firebaseio.com';
const ROOM_PATH = `${DATABASE_URL}/secret_santa_girls_6.json`;
const MAX_PLAYERS = 6;

// ================= 1. АНИМАЦИЯ СНЕГА И КОНФЕТТИ =================
const canvas = document.getElementById('snow-canvas');
const ctx = canvas.getContext('2d');
let width, height, snowflakes, confetti = [];

function initSnow() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    snowflakes = Array.from({ length: Math.floor(width / 9) }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 3.2 + 1,
        speedY: Math.random() * 1.3 + 0.5,
        speedX: Math.random() * 0.6 - 0.3,
        opacity: Math.random() * 0.65 + 0.25
    }));
}

function launchConfetti() {
    const colors = ['#f43f5e', '#10b981', '#f59e0b', '#38bdf8', '#a855f7'];
    for (let i = 0; i < 85; i++) {
        confetti.push({
            x: width / 2,
            y: height / 2,
            vx: (Math.random() - 0.5) * 14,
            vy: (Math.random() - 0.7) * 14,
            size: Math.random() * 7 + 4,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 110
        });
    }
}

function animateCanvas() {
    ctx.clearRect(0, 0, width, height);

    // Снежинки
    snowflakes.forEach(flake => {
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${flake.opacity})`;
        ctx.fill();
        flake.y += flake.speedY;
        flake.x += flake.speedX;
        if (flake.y > height) flake.y = -5;
        if (flake.x > width) flake.x = 0;
        if (flake.x < 0) flake.x = width;
    });

    // Конфетти при открытии подарка / победе в слове
    confetti.forEach(c => {
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x, c.y, c.size, c.size * 0.6);
        c.x += c.vx;
        c.y += c.vy;
        c.vy += 0.35;
        c.life--;
    });
    confetti = confetti.filter(c => c.life > 0);

    requestAnimationFrame(animateCanvas);
}

window.addEventListener('resize', initSnow);
initSnow();
animateCanvas();

// ================= 2. ТАЙНЫЙ САНТА НА 6 ПОДРУГ =================
const registerSection = document.getElementById('register-section');
const nameInput = document.getElementById('name-input');
const wishInput = document.getElementById('wish-input');
const pinInput = document.getElementById('pin-input');
const joinBtn = document.getElementById('join-btn');

const countSpan = document.getElementById('count');
const lobbyStatus = document.getElementById('lobby-status');
const progressFill = document.getElementById('progress-fill');
const playersGrid = document.getElementById('players-grid');
const drawBtn = document.getElementById('draw-btn');
const resetRoomBtn = document.getElementById('reset-room-btn');
const reRegisterBtn = document.getElementById('re-register-btn');

const secretModal = document.getElementById('secret-modal');
const secretTitle = document.getElementById('secret-title');
const pinCheckBlock = document.getElementById('pin-check-block');
const verifyPinInput = document.getElementById('verify-pin-input');
const unlockBtn = document.getElementById('unlock-btn');
const revealedTarget = document.getElementById('revealed-target');
const targetName = document.getElementById('target-name');
const targetWish = document.getElementById('target-wish');
const closeSecretBtn = document.getElementById('close-secret-btn');

let roomState = { participants: [], pairs: [] };
let myLocalName = localStorage.getItem('santa6_my_name') || '';
let activePlayerForModal = null;

async function fetchRoom() {
    try {
        const res = await fetch(ROOM_PATH);
        const data = await res.json();
        roomState = {
            participants: data?.participants ? Object.values(data.participants) : [],
            pairs: data?.pairs ? Object.values(data.pairs) : []
        };
        renderLobby();
    } catch (e) {
        console.error('Ошибка загрузки комнаты:', e);
    }
}

async function saveRoom(nextState) {
    await fetch(ROOM_PATH, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextState)
    });
    await fetchRoom();
}

function renderLobby() {
    const { participants, pairs } = roomState;
    const count = participants.length;

    countSpan.textContent = count;
    progressFill.style.width = `${Math.min(100, (count / MAX_PLAYERS) * 100)}%`;

    // Скрываем форму регистрации, если участница уже зарегистрирована или уже набралось 6 человек
    const isAlreadyInList = myLocalName && participants.some(p => p.name === myLocalName);
    if (isAlreadyInList || count >= MAX_PLAYERS) {
        registerSection.classList.add('hidden');
    } else {
        registerSection.classList.remove('hidden');
    }

    if (count < MAX_PLAYERS) {
        lobbyStatus.textContent = `Ждём ещё ${MAX_PLAYERS - count} подруг(у) из 6...`;
        lobbyStatus.style.color = '#f59e0b';
    } else if (pairs.length === 0) {
        lobbyStatus.textContent = 'Все 6 подруг в сборе! Можно запускать жеребьёвку 🎉';
        lobbyStatus.style.color = '#34d399';
    } else {
        lobbyStatus.textContent = 'Жеребьёвка проведена! Нажми на своё имя и введи свой PIN 🎁';
        lobbyStatus.style.color = '#34d399';
    }

    // Отрисовка карточек участниц
    playersGrid.innerHTML = '';
    participants.forEach(p => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'player-chip' + (p.name === myLocalName ? ' is-me' : '');
        chip.innerHTML = `
            <strong>${escapeHtml(p.name)} ${p.name === myLocalName ? '⭐' : ''}</strong>
            <span>${pairs.length > 0 ? 'Нажми, чтобы узнать пару 🔐' : 'В комнате ✓'}</span>
        `;
        chip.addEventListener('click', () => openSecretModal(p));
        playersGrid.appendChild(chip);
    });

    // Кнопка жеребьёвки открывается ТОЛЬКО когда зарегистрированы все 6 подруг
    drawBtn.disabled = count !== MAX_PLAYERS || pairs.length > 0;
    if (count < MAX_PLAYERS) {
        drawBtn.textContent = `🔒 Жеребьёвка откроется при 6 участницах (${count}/6)`;
    } else if (pairs.length === 0) {
        drawBtn.textContent = '🎁 Провести тайную жеребьёвку для 6 подруг!';
    } else {
        drawBtn.textContent = '✅ Жеребьёвка завершена — нажми на своё имя выше';
    }
}

// Регистрация подруги
joinBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    const wish = wishInput.value.trim();
    const pin = pinInput.value.trim();

    if (!name) {
        alert('Введи своё имя!');
        return;
    }
    if (!/^\d{4}$/.test(pin)) {
        alert('Придумай PIN-код ровно из 4 цифр (например, 2026)!');
        return;
    }
    if (roomState.participants.length >= MAX_PLAYERS) {
        alert('Все 6 мест уже заняты!');
        return;
    }
    if (roomState.participants.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        alert('Подруга с таким именем уже зарегистрирована!');
        return;
    }

    const updated = [
        ...roomState.participants,
        {
            name,
            wish: wish || 'Приятный сюрприз на твой вкус 🎁',
            pin
        }
    ];

    myLocalName = name;
    localStorage.setItem('santa6_my_name', name);

    nameInput.value = '';
    wishInput.value = '';
    pinInput.value = '';

    await saveRoom({ participants: updated, pairs: [] });
});

// Жеребьёвка (строго для 6 человек, без самосовпадений)
drawBtn.addEventListener('click', async () => {
    if (roomState.participants.length !== MAX_PLAYERS) return;

    const shuffled = [...roomState.participants];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const pairs = shuffled.map((giver, idx) => {
        const receiver = shuffled[(idx + 1) % shuffled.length];
        return {
            giver: giver.name,
            receiver: receiver.name,
            wish: receiver.wish
        };
    });

    await saveRoom({ participants: roomState.participants, pairs });
    launchConfetti();
});

// Открытие личной карточки по PIN-коду
function openSecretModal(player) {
    if (roomState.pairs.length === 0) {
        alert(`Жеребьёвка ещё не проведена! Ждём всех ${MAX_PLAYERS} подруг.`);
        return;
    }
    activePlayerForModal = player;
    secretTitle.textContent = `Карточка: ${player.name}`;
    verifyPinInput.value = '';
    pinCheckBlock.classList.remove('hidden');
    revealedTarget.classList.add('hidden');
    secretModal.classList.remove('hidden');
    verifyPinInput.focus();
}

unlockBtn.addEventListener('click', () => {
    if (!activePlayerForModal) return;
    const enteredPin = verifyPinInput.value.trim();

    if (enteredPin !== activePlayerForModal.pin) {
        alert('Неверный PIN-код! Это не твоя карточка или код введён с ошибкой.');
        verifyPinInput.value = '';
        return;
    }

    const myPair = roomState.pairs.find(item => item.giver === activePlayerForModal.name);
    if (!myPair) return;

    pinCheckBlock.classList.add('hidden');
    targetName.textContent = myPair.receiver;
    targetWish.textContent = `Пожелание: ${myPair.wish}`;
    revealedTarget.classList.remove('hidden');
    launchConfetti();
});

closeSecretBtn.addEventListener('click', () => {
    secretModal.classList.add('hidden');
    activePlayerForModal = null;
});

reRegisterBtn.addEventListener('click', () => {
    if (roomState.participants.length >= MAX_PLAYERS) {
        alert('Уже зарегистрированы все 6 подруг!');
        return;
    }
    myLocalName = '';
    localStorage.removeItem('santa6_my_name');
    registerSection.classList.remove('hidden');
});

resetRoomBtn.addEventListener('click', async () => {
    if (!confirm('Точно очистить список всех 6 подруг и начать заново?')) return;
    myLocalName = '';
    localStorage.removeItem('santa6_my_name');
    secretModal.classList.add('hidden');
    await saveRoom({ participants: [], pairs: [] });
});

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

fetchRoom();
setInterval(fetchRoom, 1500);

// ================= 3. МИНИ-ИГРА «УГАДАЙ СЛОВО» (ВОРДЛИ) =================
const WINTER_WORDS = [
    'САНТА', 'СВЕЧА', 'ВЬЮГА', 'ХОЛОД', 'МЕЧТА',
    'СНЕЖК', 'ОЛЕНЬ', 'ШУБКА', 'ШАПКА', 'КАТОК',
    'СОСНА', 'ШИШКА', 'ЧУДОМ', 'ПИСЬМ', 'САЛЮТ',
    'ГОСТИ', 'ПЕСНЯ', 'ТАНЕЦ', 'СМЕХИ', 'ТЕПЛО'
].filter(w => w.length === 5);

const WORDS_POOL = [
    'САНТА', 'СВЕЧА', 'ВЬЮГА', 'ХОЛОД', 'МЕЧТА',
    'ОЛЕНЬ', 'ШУБКА', 'ШАПКА', 'КАТОК', 'СОСНА',
    'ШИШКА', 'САЛЮТ', 'ГОСТИ', 'ПЕСНЯ', 'ТАНЕЦ',
    'ТЕПЛО', 'ЗИМАМ', 'МОРОЗ', 'ПОСОХ', 'ВЕНКИ'
].map(w => w === 'ЗИМАМ' ? 'ИНЕЙК' : w).filter(w => w.length === 5);

const CLEAN_WORDS = [
    'САНТА', 'СВЕЧА', 'ВЬЮГА', 'ХОЛОД', 'МЕЧТА',
    'ОЛЕНЬ', 'ШУБКА', 'ШАПКА', 'КАТОК', 'СОСНА',
    'ШИШКА', 'САЛЮТ', 'ГОСТИ', 'ПЕСНЯ', 'ТАНЕЦ',
    'ТЕПЛО', 'МОРОЗ', 'ПОСОХ', 'ВЕНКИ', 'СНЕГА'
];

const KB_ROWS = [
    ['Й', 'Ц', 'У', 'К', 'Е', 'Н', 'Г', 'Ш', 'Щ', 'З', 'Х'],
    ['Ф', 'Ы', 'В', 'А', 'П', 'Р', 'О', 'Л', 'Д', 'Ж', 'Э'],
    ['ENTER', 'Я', 'Ч', 'С', 'М', 'И', 'Т', 'Ь', 'Б', 'Ю', '⌫']
];

const wordleBoard = document.getElementById('wordle-board');
const wordleKeyboard = document.getElementById('wordle-keyboard');
const wordleMessage = document.getElementById('wordle-message');
const newWordBtn = document.getElementById('new-word-btn');

let secretWord = '';
let currentRow = 0;
let currentCol = 0;
let grid = [];
let gameOver = false;
let keyStates = {};

function initWordle() {
    secretWord = CLEAN_WORDS[Math.floor(Math.random() * CLEAN_WORDS.length)];
    currentRow = 0;
    currentCol = 0;
    gameOver = false;
    keyStates = {};
    grid = Array.from({ length: 6 }, () => Array(5).fill(''));
    wordleMessage.textContent = '';

    // Построение сетки 6x5
    wordleBoard.innerHTML = '';
    for (let r = 0; r < 6; r++) {
        const rowEl = document.createElement('div');
        rowEl.className = 'wordle-row';
        rowEl.id = `w-row-${r}`;
        for (let c = 0; c < 5; c++) {
            const tile = document.createElement('div');
            tile.className = 'wordle-tile';
            tile.id = `w-tile-${r}-${c}`;
            rowEl.appendChild(tile);
        }
        wordleBoard.appendChild(rowEl);
    }

    renderKeyboard();
}

function renderKeyboard() {
    wordleKeyboard.innerHTML = '';
    KB_ROWS.forEach(row => {
        const rowDiv = document.createElement('div');
        rowDiv.className = 'kb-row';
        row.forEach(key => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'kb-key' + (key.length > 1 ? ' wide' : '');
            if (keyStates[key]) btn.classList.add(keyStates[key]);
            btn.textContent = key;
            btn.addEventListener('click', () => handleWordleKey(key));
            rowDiv.appendChild(btn);
        });
        wordleKeyboard.appendChild(rowDiv);
    });
}

function handleWordleKey(key) {
    if (gameOver) return;

    if (key === '⌫' || key === 'BACKSPACE') {
        if (currentCol > 0) {
            currentCol--;
            grid[currentRow][currentCol] = '';
            const tile = document.getElementById(`w-tile-${currentRow}-${currentCol}`);
            tile.textContent = '';
            tile.classList.remove('filled');
        }
        return;
    }

    if (key === 'ENTER') {
        if (currentCol < 5) {
            wordleMessage.textContent = 'Нужно ввести слово из 5 букв!';
            const rowEl = document.getElementById(`w-row-${currentRow}`);
            rowEl.classList.remove('shake');
            void rowEl.offsetWidth;
            rowEl.classList.add('shake');
            return;
        }
        submitGuess();
        return;
    }

    if (/^[А-ЯЁ]$/.test(key) && currentCol < 5) {
        const letter = key === 'Ё' ? 'Е' : key;
        grid[currentRow][currentCol] = letter;
        const tile = document.getElementById(`w-tile-${currentRow}-${currentCol}`);
        tile.textContent = letter;
        tile.classList.add('filled');
        currentCol++;
        wordleMessage.textContent = '';
    }
}

function submitGuess() {
    const guess = grid[currentRow].join('');
    const secretArr = secretWord.split('');
    const result = Array(5).fill('absent');
    const used = Array(5).fill(false);

    // 1. Сначала точные совпадения (зелёные)
    for (let i = 0; i < 5; i++) {
        if (guess[i] === secretArr[i]) {
            result[i] = 'correct';
            used[i] = true;
        }
    }

    // 2. Затем буквы не на своём месте (жёлтые)
    for (let i = 0; i < 5; i++) {
        if (result[i] === 'correct') continue;
        const foundIdx = secretArr.findIndex((ch, idx) => !used[idx] && ch === guess[i]);
        if (foundIdx !== -1) {
            result[i] = 'present';
            used[foundIdx] = true;
        }
    }

    // Анимация переворота плиток
    for (let i = 0; i < 5; i++) {
        const tile = document.getElementById(`w-tile-${currentRow}-${i}`);
        const state = result[i];
        const letter = guess[i];

        setTimeout(() => {
            tile.classList.add('flip', state);
            // Обновляем приоритет цвета на клавиатуре
            if (state === 'correct') {
                keyStates[letter] = 'correct';
            } else if (state === 'present' && keyStates[letter] !== 'correct') {
                keyStates[letter] = 'present';
            } else if (!keyStates[letter]) {
                keyStates[letter] = 'absent';
            }
            if (i === 4) renderKeyboard();
        }, i * 110);
    }

    if (guess === secretWord) {
        gameOver = true;
        setTimeout(() => {
            wordleMessage.textContent = `🎉 Браво! Ты угадала слово «${secretWord}»!`;
            launchConfetti();
        }, 600);
        return;
    }

    currentRow++;
    currentCol = 0;

    if (currentRow === 6) {
        gameOver = true;
        setTimeout(() => {
            wordleMessage.textContent = `Попытки закончились! Было загадано слово: ${secretWord}`;
        }, 600);
    }
}

// Поддержка физической клавиатуры компьютера (если не вводится текст в input)
document.addEventListener('keydown', e => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    const key = e.key.toUpperCase();
    if (key === 'BACKSPACE' || key === 'ENTER' || /^[А-ЯЁ]$/.test(key)) {
        handleWordleKey(key);
    }
});

newWordBtn.addEventListener('click', initWordle);
initWordle();