// ================= НАСТРОЙКИ =================
const DB = 'https://secret-santa-game-d39fc-default-rtdb.firebaseio.com'; // без слэша на конце
// Число участниц берётся из ссылки: ...?room=family&n=7 (по умолчанию 6, можно от 3 до 20)
const N = parseInt(new URLSearchParams(location.search).get('n'), 10);
const MAX = N >= 3 && N <= 20 ? N : 6;
const SLOTS = Array.from({ length: MAX }, (_, i) => 'p' + (i + 1));
document.querySelectorAll('.max-count').forEach(el => el.textContent = MAX);
// Комната берётся из ссылки: ...index.html?room=new2026 (по умолчанию "girls")
const ROOM = (new URLSearchParams(location.search).get('room') || 'girls')
    .toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'girls';
const roomUrl = p => `${DB}/santa/${ROOM}${p ? '/' + p : ''}.json`;

// ================= КРИПТОГРАФИЯ (старт) =================
// Идея: у каждой подруги при регистрации создаётся пара ключей RSA.
// Приватный ключ шифруется её кодом (PBKDF2 + AES-GCM) и лежит в базе в зашифрованном виде.
// При жеребьёвке в базу кладётся только шифротекст "кому дарит", который открывается лишь её кодом.
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(b => s += String.fromCharCode(b)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function deriveKey(pin, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
}

async function createIdentity(pin) {
    const kp = await crypto.subtle.generateKey(
        { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
        true, ['encrypt', 'decrypt']
    );
    const pub = b64(await crypto.subtle.exportKey('spki', kp.publicKey));
    const priv = await crypto.subtle.exportKey('pkcs8', kp.privateKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pin, salt);
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, priv);
    return { pub, wrapped: b64(wrapped), iv: b64(iv), salt: b64(salt) };
}

async function encryptFor(pubB64, text) {
    const pub = await crypto.subtle.importKey('spki', unb64(pubB64), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
    return b64(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pub, enc.encode(text)));
}

// Бросает ошибку, если код неверный
async function decryptMine(player, pin, cipherB64) {
    const key = await deriveKey(pin, unb64(player.salt));
    const priv = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(player.iv) }, key, unb64(player.wrapped));
    const privKey = await crypto.subtle.importKey('pkcs8', priv, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
    return dec.decode(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privKey, unb64(cipherB64)));
}

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// Один большой круг: каждая дарит следующей, сама себе никогда не выпадет
async function makeDraw(players) { // players: { p1: {pub...}, ... }
    const order = shuffle(Object.keys(players));
    const results = {};
    for (let i = 0; i < order.length; i++) {
        results[order[i]] = await encryptFor(players[order[i]].pub, order[(i + 1) % order.length]);
    }
    return results;
}
// ================= КРИПТОГРАФИЯ (конец) =================

// ================= СНЕГ И КОНФЕТТИ =================
const canvas = document.getElementById('snow-canvas');
const ctx = canvas.getContext('2d');
let width, height, snowflakes, confetti = [];

function initSnow() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    snowflakes = Array.from({ length: Math.floor(width / 9) }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        r: Math.random() * 3.2 + 1, speedY: Math.random() * 1.3 + 0.5,
        speedX: Math.random() * 0.6 - 0.3, opacity: Math.random() * 0.65 + 0.25
    }));
}

function launchConfetti() {
    const colors = ['#f43f5e', '#10b981', '#f59e0b', '#38bdf8', '#a855f7'];
    for (let i = 0; i < 85; i++) {
        confetti.push({
            x: width / 2, y: height / 2,
            vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.7) * 14,
            size: Math.random() * 7 + 4, color: colors[Math.floor(Math.random() * colors.length)], life: 110
        });
    }
}

function animateCanvas() {
    ctx.clearRect(0, 0, width, height);
    snowflakes.forEach(f => {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.opacity})`;
        ctx.fill();
        f.y += f.speedY; f.x += f.speedX;
        if (f.y > height) f.y = -5;
        if (f.x > width) f.x = 0;
        if (f.x < 0) f.x = width;
    });
    confetti.forEach(c => {
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x, c.y, c.size, c.size * 0.6);
        c.x += c.vx; c.y += c.vy; c.vy += 0.35; c.life--;
    });
    confetti = confetti.filter(c => c.life > 0);
    requestAnimationFrame(animateCanvas);
}

window.addEventListener('resize', () => {
    if (window.innerWidth !== width) initSnow();
    else height = canvas.height = window.innerHeight;
});
initSnow();
animateCanvas();

// ================= ТАЙНЫЙ САНТА =================
const $ = id => document.getElementById(id);
const registerSection = $('register-section'), nameInput = $('name-input'), wishInput = $('wish-input'),
    pinInput = $('pin-input'), pin2Input = $('pin2-input'), joinBtn = $('join-btn'), countSpan = $('count'),
    lobbyStatus = $('lobby-status'), progressFill = $('progress-fill'), playersGrid = $('players-grid'),
    drawBtn = $('draw-btn'), newRoomBtn = $('new-room-btn'), reRegisterBtn = $('re-register-btn'),
    secretModal = $('secret-modal'), secretTitle = $('secret-title'), pinCheckBlock = $('pin-check-block'),
    verifyPinInput = $('verify-pin-input'), unlockBtn = $('unlock-btn'), revealedTarget = $('revealed-target'),
    targetName = $('target-name'), targetWish = $('target-wish'), closeSecretBtn = $('close-secret-btn'),
    shareInput = $('share-input'), copyBtn = $('copy-btn');

const LS_KEY = `santa_me_${ROOM}`;
let room = { players: {}, draw: null };
let mySlot = localStorage.getItem(LS_KEY) || '';
let showRegister = false;
let activePlayer = null;
let lastSig = null;
let loadError = '';
let drawing = false;

shareInput.value = location.href;

const playerList = () => Object.entries(room.players)
    .map(([slot, p]) => ({ slot, ...p })).sort((a, b) => a.slot.localeCompare(b.slot, undefined, { numeric: true }));

async function fetchRoom(force) {
    try {
        const res = await fetch(roomUrl(''), { cache: 'no-store' });
        if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
        const data = (await res.json()) || {};
        const recovered = !!loadError;
        loadError = '';
        const sig = JSON.stringify(data);
        if (sig === lastSig && !force && !recovered) return;
        lastSig = sig;
        room = { players: data.players || {}, draw: data.draw || null };
    } catch (e) {
        console.error(e);
        loadError = e.status === 401 || e.status === 403
            ? 'База закрыта правилами Firebase. Опубликуй файл database.rules.json (см. инструкцию).'
            : e.status === 404
                ? 'База не найдена. Проверь, что адрес DB в script.js совпадает с адресом в Firebase.'
                : 'Нет связи с базой. Проверь интернет и адрес DB в script.js.';
    }
    render();
}

function render() {
    const list = playerList();
    const count = list.length;
    const drawn = !!room.draw;
    const iAmIn = mySlot && room.players[mySlot];

    countSpan.textContent = count;
    progressFill.style.width = `${Math.min(100, (count / MAX) * 100)}%`;

    registerSection.classList.toggle('hidden', drawn || count >= MAX || (iAmIn && !showRegister));
    reRegisterBtn.classList.toggle('hidden', drawn || count >= MAX || showRegister);

    if (loadError) {
        lobbyStatus.textContent = loadError;
        lobbyStatus.style.color = '#f43f5e';
    } else if (count < MAX) {
        lobbyStatus.textContent = `Ждём ещё ${MAX - count} из ${MAX}...`;
        lobbyStatus.style.color = '#f59e0b';
    } else if (!drawn) {
        lobbyStatus.textContent = `Все подруги в сборе (${MAX})! Можно запускать жеребьёвку 🎉`;
        lobbyStatus.style.color = '#34d399';
    } else {
        lobbyStatus.textContent = 'Жеребьёвка проведена! Нажми на своё имя и введи свой код 🎁';
        lobbyStatus.style.color = '#34d399';
    }

    playersGrid.innerHTML = '';
    list.forEach(p => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'player-chip' + (p.slot === mySlot ? ' is-me' : '');
        chip.innerHTML = `<strong>${escapeHtml(p.name)} ${p.slot === mySlot ? '⭐' : ''}</strong>
            <span>${drawn ? 'Нажми, чтобы узнать пару 🔐' : 'В комнате ✓'}</span>`;
        chip.addEventListener('click', () => openSecretModal(p));
        playersGrid.appendChild(chip);
    });

    if (drawing) return;
    drawBtn.disabled = count !== MAX || drawn || !!loadError;
    drawBtn.textContent = count < MAX
        ? `🔒 Жеребьёвка откроется при ${MAX} участницах (${count}/${MAX})`
        : !drawn ? `🎁 Провести тайную жеребьёвку для ${MAX} подруг!`
        : '✅ Жеребьёвка завершена — нажми на своё имя выше';
}

function setBusy(btn, text) {
    btn.dataset.old = btn.dataset.old || btn.textContent;
    btn.disabled = true;
    btn.textContent = text;
}
function clearBusy(btn) {
    btn.textContent = btn.dataset.old || btn.textContent;
    delete btn.dataset.old;
    btn.disabled = false;
}

joinBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    const wish = wishInput.value.trim();
    const pin = pinInput.value;

    if (!window.crypto || !crypto.subtle) return alert('Открой сайт по https-ссылке (например, GitHub Pages): иначе шифрование не работает.');
    if (!name) return alert('Введи своё имя!');
    if (pin.length < 6) return alert('Секретный код должен быть минимум из 6 символов.');
    if (pin !== pin2Input.value) return alert('Коды не совпадают. Введи один и тот же код два раза.');

    setBusy(joinBtn, 'Создаю ключи... ⏳');
    try {
        await fetchRoom(true);
        if (loadError) return alert(loadError);
        if (room.draw) return alert('Жеребьёвка уже проведена, регистрация закрыта.');
        if (playerList().some(p => p.name.toLowerCase() === name.toLowerCase())) return alert('Подруга с таким именем уже есть!');

        const rec = { name, wish: wish || 'Приятный сюрприз на твой вкус 🎁', ...(await createIdentity(pin)) };
        let slot = null;
        for (const s of SLOTS) {
            if (room.players[s]) continue;
            const res = await fetch(roomUrl('players/' + s), { method: 'PUT', body: JSON.stringify(rec) });
            if (res.ok) { slot = s; break; }
        }
        if (!slot) return alert('Не получилось занять место: комната заполнена или правила Firebase не опубликованы.');

        mySlot = slot;
        localStorage.setItem(LS_KEY, slot);
        showRegister = false;
        nameInput.value = wishInput.value = pinInput.value = pin2Input.value = '';
        await fetchRoom(true);
    } catch (e) {
        console.error(e);
        alert('Ошибка регистрации. Попробуй ещё раз.');
    } finally {
        clearBusy(joinBtn);
    }
});

drawBtn.addEventListener('click', async () => {
    if (!window.crypto || !crypto.subtle) return alert('Открой сайт по https-ссылке: иначе шифрование не работает.');
    if (!confirm('Провести жеребьёвку? После этого изменить участниц будет нельзя.')) return;

    drawing = true;
    drawBtn.disabled = true;
    drawBtn.textContent = 'Тянем жребий... ⏳';
    try {
        await fetchRoom(true);
        if (loadError) return alert(loadError);
        if (room.draw) return alert('Жеребьёвку уже провёл кто-то другой. Нажми на своё имя.');
        if (playerList().length !== MAX) return alert(`Нужно ровно ${MAX} участниц.`);
        const results = await makeDraw(room.players);
        const res = await fetch(roomUrl('draw'), { method: 'PUT', body: JSON.stringify({ results, at: Date.now() }) });
        if (res.ok) launchConfetti();
        else alert('Жеребьёвка не сохранилась. Возможно, её уже провёл кто-то другой.');
    } catch (e) {
        console.error(e);
        alert('Ошибка жеребьёвки. Попробуй ещё раз.');
    } finally {
        drawing = false;
        await fetchRoom(true);
    }
});

function openSecretModal(player) {
    if (!room.draw) return alert(`Жеребьёвка ещё не проведена! Ждём всех ${MAX} подруг.`);
    activePlayer = player;
    secretTitle.textContent = `Карточка: ${player.name}`;
    verifyPinInput.value = '';
    pinCheckBlock.classList.remove('hidden');
    revealedTarget.classList.add('hidden');
    secretModal.classList.remove('hidden');
    verifyPinInput.focus();
}

unlockBtn.addEventListener('click', async () => {
    const player = activePlayer;
    if (!player) return;
    const pin = verifyPinInput.value;
    const cipher = room.draw && room.draw.results && room.draw.results[player.slot];
    if (!cipher) return alert('Результат не найден. Обнови страницу.');

    setBusy(unlockBtn, '...');
    try {
        const receiverSlot = await decryptMine(player, pin, cipher);
        const target = room.players[receiverSlot];
        if (!target) throw new Error('no target');
        if (activePlayer !== player) return; // окно закрыли или открыли другую карточку
        pinCheckBlock.classList.add('hidden');
        targetName.textContent = target.name;
        targetWish.textContent = `Пожелание: ${target.wish}`;
        revealedTarget.classList.remove('hidden');
        launchConfetti();
    } catch (e) {
        alert('Неверный код! Это не твоя карточка или код введён с ошибкой.');
        verifyPinInput.value = '';
    } finally {
        clearBusy(unlockBtn);
    }
});

closeSecretBtn.addEventListener('click', () => {
    secretModal.classList.add('hidden');
    revealedTarget.classList.add('hidden');
    targetName.textContent = targetWish.textContent = verifyPinInput.value = '';
    activePlayer = null;
});

// Enter в полях ввода
[nameInput, wishInput, pinInput, pin2Input].forEach(el => el.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !joinBtn.disabled) joinBtn.click();
}));
verifyPinInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !unlockBtn.disabled) unlockBtn.click();
});

reRegisterBtn.addEventListener('click', () => { showRegister = true; render(); });

newRoomBtn.addEventListener('click', () => {
    const answer = prompt('Новая игра откроется в новой комнате (старая останется как есть). Сколько будет участниц? (от 3 до 20)', MAX);
    if (answer === null) return;
    const n = Number(answer.trim());
    if (!Number.isInteger(n) || n < 3 || n > 20) return alert('Введи число от 3 до 20.');
    const id = 'g' + Math.random().toString(36).slice(2, 8);
    location.search = `?room=${id}&n=${n}`;
});

if (navigator.share) copyBtn.textContent = 'Поделиться';
copyBtn.addEventListener('click', async () => {
    if (navigator.share) {
        try { await navigator.share({ title: 'Тайный Санта 🎄', url: shareInput.value }); return; }
        catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(shareInput.value); copyBtn.textContent = 'Скопировано ✓'; }
    catch (e) { shareInput.select(); }
    setTimeout(() => copyBtn.textContent = navigator.share ? 'Поделиться' : 'Копировать', 1800);
});

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

fetchRoom(true);
setInterval(fetchRoom, 3000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) fetchRoom(); });

// ================= МИНИ-ИГРА «УГАДАЙ СЛОВО» =================
const WORDS = [
    'САНТА', 'МОРОЗ', 'ШАРИК', 'САНКИ', 'СВЕЧА', 'ГОСТИ', 'ПИРОГ', 'ВЕЧЕР', 'САЛАТ', 'КАТОК',
    'ВЬЮГА', 'ПУРГА', 'ХОЛОД', 'ТЕПЛО', 'УЮТНО', 'ПЛЕДЫ', 'МЕЧТА', 'ОЛЕНЬ', 'ЭЛЬФЫ', 'ЛЕНТА',
    'ДЕКОР', 'ТАНЦЫ', 'ПЕСНЯ', 'ФИЛЬМ', 'ТОРТЫ', 'ШАРФЫ', 'КАМИН', 'ОГОНЬ', 'БЕЛЫЙ', 'БЛЮДО'
];
const KB_ROWS = [
    ['Й', 'Ц', 'У', 'К', 'Е', 'Н', 'Г', 'Ш', 'Щ', 'З', 'Х'],
    ['Ф', 'Ы', 'В', 'А', 'П', 'Р', 'О', 'Л', 'Д', 'Ж', 'Э'],
    ['ENTER', 'Я', 'Ч', 'С', 'М', 'И', 'Т', 'Ь', 'Б', 'Ю', '⌫']
];

const wordleBoard = $('wordle-board'), wordleKeyboard = $('wordle-keyboard'),
    wordleMessage = $('wordle-message'), newWordBtn = $('new-word-btn');
let secretWord = '', currentRow = 0, currentCol = 0, grid = [], gameOver = false, keyStates = {};

function initWordle() {
    let next;
    do { next = WORDS[Math.floor(Math.random() * WORDS.length)]; } while (next === secretWord && WORDS.length > 1);
    secretWord = next;
    currentRow = 0; currentCol = 0; gameOver = false; keyStates = {};
    grid = Array.from({ length: 6 }, () => Array(5).fill(''));
    wordleMessage.textContent = 'Загадано новогоднее слово. Удачи! 🎲';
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
            btn.addEventListener('mousedown', e => e.preventDefault()); // кнопка не забирает фокус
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
            const tile = $(`w-tile-${currentRow}-${currentCol}`);
            tile.textContent = '';
            tile.classList.remove('filled');
        }
        return;
    }
    if (key === 'ENTER') {
        if (currentCol < 5) {
            wordleMessage.textContent = 'Нужно ввести 5 букв!';
            const rowEl = $(`w-row-${currentRow}`);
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
        const tile = $(`w-tile-${currentRow}-${currentCol}`);
        tile.textContent = letter;
        tile.classList.add('filled');
        currentCol++;
        wordleMessage.textContent = '';
    }
}

function submitGuess() {
    const rowIdx = currentRow;
    const guess = grid[rowIdx].join('');
    const secretArr = secretWord.split('');
    const result = Array(5).fill('absent');
    const used = Array(5).fill(false);

    for (let i = 0; i < 5; i++) {
        if (guess[i] === secretArr[i]) { result[i] = 'correct'; used[i] = true; }
    }
    for (let i = 0; i < 5; i++) {
        if (result[i] === 'correct') continue;
        const idx = secretArr.findIndex((ch, k) => !used[k] && ch === guess[i]);
        if (idx !== -1) { result[i] = 'present'; used[idx] = true; }
    }

    // цвета клавиатуры считаем сразу, рисуем после анимации
    for (let i = 0; i < 5; i++) {
        const l = guess[i];
        if (result[i] === 'correct') keyStates[l] = 'correct';
        else if (result[i] === 'present' && keyStates[l] !== 'correct') keyStates[l] = 'present';
        else if (!keyStates[l]) keyStates[l] = 'absent';
    }
    for (let i = 0; i < 5; i++) {
        setTimeout(() => {
            $(`w-tile-${rowIdx}-${i}`).classList.add('flip', result[i]);
            if (i === 4) renderKeyboard();
        }, i * 110);
    }

    if (guess === secretWord) {
        gameOver = true;
        setTimeout(() => {
            wordleMessage.textContent = `🎉 Угадала! Загаданное слово: «${secretWord}»!`;
            launchConfetti();
        }, 600);
        return;
    }
    currentRow++;
    currentCol = 0;
    if (currentRow === 6) {
        gameOver = true;
        setTimeout(() => {
            wordleMessage.textContent = `Попытки кончились! Слово было: ${secretWord}. Жми «Новое слово»`;
        }, 600);
    }
}

document.addEventListener('keydown', e => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || (tag === 'BUTTON' && e.key === 'Enter') || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toUpperCase();
    if (key === 'BACKSPACE' || key === 'ENTER' || /^[А-ЯЁ]$/.test(key)) {
        e.preventDefault();
        handleWordleKey(key);
    }
});

newWordBtn.addEventListener('click', initWordle);
initWordle();