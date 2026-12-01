// Ссылка на саму Realtime Database (без слэша на конце)
const DATABASE_URL = 'https://secret-santa-game-d39fc-default-rtdb.firebaseio.com';
const ROOM_PATH = `${DATABASE_URL}/secret_santa_room.json`;

// ================= АНИМАЦИЯ СНЕГА =================
const canvas = document.getElementById('snow-canvas');
const ctx = canvas.getContext('2d');
let width, height, snowflakes;

function initSnow() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    snowflakes = Array.from({ length: Math.floor(width / 10) }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 3 + 1,
        speedY: Math.random() * 1.2 + 0.5,
        speedX: Math.random() * 0.6 - 0.3,
        opacity: Math.random() * 0.6 + 0.3
    }));
}

function drawSnow() {
    ctx.clearRect(0, 0, width, height);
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
    requestAnimationFrame(drawSnow);
}

window.addEventListener('resize', initSnow);
initSnow();
drawSnow();

// ================= ОБЩАЯ КОМНАТА (FIREBASE) =================
const nameInput = document.getElementById('name-input');
const wishInput = document.getElementById('wish-input');
const joinBtn = document.getElementById('join-btn');
const resetBtn = document.getElementById('reset-btn');
const drawBtn = document.getElementById('draw-btn');
const participantsList = document.getElementById('participants-list');
const countSpan = document.getElementById('count');
const boardSection = document.getElementById('board-section');
const pairsBoard = document.getElementById('pairs-board');

let currentState = { participants: [], pairs: [] };

async function fetchRoomState() {
    try {
        const res = await fetch(ROOM_PATH);
        const data = await res.json();
        currentState = {
            participants: data?.participants ? Object.values(data.participants) : [],
            pairs: data?.pairs ? Object.values(data.pairs) : []
        };
        renderAll();
    } catch (err) {
        console.error('Ошибка синхронизации:', err);
    }
}

async function saveRoomState(nextState) {
    await fetch(ROOM_PATH, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextState)
    });
    await fetchRoomState();
}

function renderAll() {
    const { participants, pairs } = currentState;
    countSpan.textContent = participants.length;
    participantsList.innerHTML = '';

    participants.forEach(p => {
        const li = document.createElement('li');
        li.className = 'list-item';
        li.innerHTML = `
            <strong>${escapeHtml(p.name)}</strong>
            <span>Пожелание: ${escapeHtml(p.wish)}</span>
        `;
        participantsList.appendChild(li);
    });

    drawBtn.disabled = participants.length < 3 || pairs.length > 0;
    drawBtn.textContent = participants.length < 3
        ? `🎁 Провести жеребьевку (нужно ещё ${3 - participants.length})`
        : pairs.length > 0
            ? '✅ Жеребьевка уже проведена'
            : '🎁 Провести жеребьевку для всех';

    if (pairs.length > 0) {
        boardSection.classList.remove('hidden');
        pairsBoard.innerHTML = '';
        pairs.forEach(item => {
            const li = document.createElement('li');
            li.className = 'pair-item';
            li.innerHTML = `
                <strong>${escapeHtml(item.giver)} → ${escapeHtml(item.receiver)}</strong>
                <span>Пожелание получателя: ${escapeHtml(item.wish)}</span>
            `;
            pairsBoard.appendChild(li);
        });
    } else {
        boardSection.classList.add('hidden');
    }
}

joinBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    const wish = wishInput.value.trim();
    if (!name) return;

    if (currentState.participants.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        alert('Такое имя уже есть в списке!');
        return;
    }

    const updatedParticipants = [
        ...currentState.participants,
        { name, wish: wish || 'Сюрприз на твой вкус 🎁' }
    ];

    nameInput.value = '';
    wishInput.value = '';
    await saveRoomState({ participants: updatedParticipants, pairs: [] });
});

drawBtn.addEventListener('click', async () => {
    const shuffled = [...currentState.participants];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const pairs = shuffled.map((giver, index) => {
        const receiver = shuffled[(index + 1) % shuffled.length];
        return {
            giver: giver.name,
            receiver: receiver.name,
            wish: receiver.wish
        };
    });

    await saveRoomState({ participants: currentState.participants, pairs });
});

resetBtn.addEventListener('click', async () => {
    if (!confirm('Очистить комнату и начать заново?')) return;
    await saveRoomState({ participants: [], pairs: [] });
});

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

fetchRoomState();
setInterval(fetchRoomState, 1500);