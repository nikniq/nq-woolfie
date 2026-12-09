// Mini Castle Wolfenstein — the client for the Laravel game API.
// Levels (rooms of one castle) are fetched from /api/levels; finished runs
// are posted to /api/runs so the leaderboard can rank escapes.

const TILE = 32;
const SCALE = 2; // internal render scale: crisp sprites and text when the canvas is displayed large
const FLOOR = 0, WALL = 1, DOOR = 2, KEY = 3, EXIT = 4, TREASURE = 5, HIDE = 6, PORTAL = 7;
const SPIKES = 8, TRIPWIRE = 9, TRAPDOOR = 10, GAS = 11, CRUMBLE = 12, PIT = 13;
const PLANS = 14, GUN = 15, AMMO = 16, PRISONER = 17;
const GUN_AMMO = 6, AMMO_BOX = 4, BULLET_SPEED = 10, SHOT_NOISE = 320, KILL_POINTS = 50, RECORD_POINTS = 100;
const KO_TIME = 25, KO_POINTS = 30, KO_REACH = 52; // seconds a knocked-out guard sleeps, points for it, and how close you must be (covers diagonal neighbours)
const KO_REAR = Math.PI * 0.5, KO_GRACE = 0.35; // anywhere outside a guard's front half counts as behind; a takedown still lands this long after he turns
const ALARM_TIME = 20, ALARM_CHASE = 2.5;
const DIFFICULTY = {
    easy: { label: 'Easy', notice: 1.5, keepLoot: true, blurb: '5 lives, slow guards that never shoot, a guide arrow, and you keep your key and gold when caught', lives: 5, speed: 0.85, sight: 0.85, shoot: false, cooldown: 2.2, aim: 1.2, reinforcements: 1, alarmChase: 4 },
    normal: { label: 'Normal', notice: 0.6, keepLoot: false, blurb: '3 lives, guards shoot once alerted', lives: 3, speed: 1, sight: 1, shoot: true, cooldown: 1.6, aim: 0.8, reinforcements: 3, alarmChase: 2.5 },
    hard: { label: 'Hard', notice: 0.25, keepLoot: false, blurb: '2 lives, fast sharp-eyed guards, more reinforcements', lives: 2, speed: 1.15, sight: 1.15, shoot: true, cooldown: 1.1, aim: 0.5, reinforcements: 4, alarmChase: 1.8 },
};
const GUARD_TYPES = {
    guard: { speed: 1, sight: 1, hearing: 1, gun: true, cooldown: 1, aim: 1 },
    officer: { speed: 1.25, sight: 1.3, hearing: 1, gun: true, cooldown: 0.7, aim: 0.6 },
    dog: { speed: 1.7, sight: 0.7, hearing: 2.2, gun: false, cooldown: 1, aim: 1 },
};
const GUARD_RANGE = 210, ENEMY_BULLET_SPEED = 7, GUARD_SPREAD = 0.09;
const SAVE_KEY = 'woolfie.campaign';
const STONE_RANGE = 4, STONE_NOISE = 180, MAX_STONES = 5, INVESTIGATE_LOOK = 2.2;
const DISGUISE_SIGHT = { guard: 0.3, officer: 0.6, dog: 1 }; // sight multiplier while wearing a uniform
const LOCKDOWN = { speed: 1.15, sight: 1.2, sirenEvery: 4 }; // the castle after the plans are taken
const CARRY_SPEED = 0.6;
const LIGHT_RANGE = TILE * 5, LIGHT_HALF = 0.26, LIGHT_NOTICE = 0.6; // searchlight beam length, half-angle (rad), seconds to raise the alarm
// Short barks guards say out loud when their state changes.
const BARKS = {
    suspicious: ['Hm?', 'What was that?', 'Who is there?', 'Did you hear that?'],
    alert: ['Halt!', 'Intruder!', 'Stop right there!', 'You there!'],
    calm: ['Must have been rats.', 'Nothing here.', 'All quiet.', 'Just the wind.'],
    body: ['Man down!', 'Sound the alarm!'],
    dog: ['Grrr!', 'Woof!'],
};
const CHEST = 18, CRACKED = 19, FUSE = 20;
const PAPERS_TIME = 1.6, PAPERS_GRACE = 20, PAPERS_POINTS = 15; // seconds to show your papers to an officer, how long a passed check lasts, bonus for passing
const POWER_OUT = 12, POWER_SIGHT = 0.6; // seconds a pulled fuse keeps the room dark, and how far guards see in the dark
const CHEST_TIME = 2.5, CHEST_LOOT = ['grenade', 'vest', 'ammo', 'grenade', 'stones'];
const GRENADE_RANGE = 3, GRENADE_FUSE = 1.1, GRENADE_RADIUS = TILE * 1.6;
// One-time contextual hints, shown the first time each situation comes up.
const HINTS = {
    meter: 'The eye over a guard fills while it can see you. Get out of its light before the eye turns red.',
    start: 'Grab the key to open this room\'s door, then take the stairs down. Keep out of the guards\' light.',
    aim: 'A red line means a guard is aiming at you. Break line of sight now!',
    lockdown: 'Lockdown! Guards are faster and sharper. Head back to the gate in the first room.',
    suspicious: 'A guard heard something and is coming to look. Slip away or hide until it gives up.',
    body: 'E over a body takes the uniform; E again carries it. Drop bodies on crates so patrols never find them.',
    gun: 'F fires. Every shot raises the alarm and pulls guards in from neighbouring rooms.',
    stairs: 'The tile you arrived on leads back upstairs.',
    trap: 'Traps nearby: spikes rise on a rhythm, tripwires only trip if you sprint, gas scrambles your controls.',
    crates: 'Stand still on crates to hide from guards.',
    portal: 'Stone archways lead to other rooms of the castle. Press M for the castle map.',
    stone: 'Q throws a stone. Guards go to investigate where it lands.',
    safe: 'The plans are locked in a safe. An officer in this room carries the combination: press E just behind him to lift it, or search his body.',
    light: 'A searchlight sweeps ahead. Cross while the beam is turned away, shoot the lamp out, or walk through in a uniform.',
    fuse: 'A fuse box. Step on it to cut the power: searchlights and torches go dark and guards see less, but one comes to check.',
    knockout: 'Creep up behind a guard (walk, don\'t sprint). When a blue ring appears at his feet, press E to knock him out silently. He wakes in a while unless you hide him behind crates.',
    chest: 'Stand still on a supply chest to open it. It takes a moment, so make sure no patrol is due.',
    grenade: 'G throws a grenade: it kills anything near the blast and blows cracked walls open.',
    vest: 'The vest soaks up one bullet. After that you are on your own.',
    daily: 'Daily challenge: today\'s modifiers are on. Your result goes on today\'s board.',
};
// Deeper rooms add new rules, one at a time, so the castle keeps teaching you something.
const DEPTH = { creaks: 3, whistle: 7, tracking: 11 }; // room index where each mechanic starts
const CREAK_NOISE = 130, CREAK_SHARE = 0.08, PRINT_LIFE = 8, WHISTLE_REACH = TILE * 7;
Object.assign(HINTS, {
    creak: 'Loose floorboards (the pale planks) creak when you step on them. Guards nearby come to look. Step around them.',
    whistle: 'Officers carry whistles now. When one spots you, every guard in earshot comes running.',
    tracking: 'The dogs down here follow fresh footprints. Keep your trail away from their kennels, or wait for it to fade.',
});
const URGENT_HINTS = ['aim', 'lockdown'];
const SPIKE_PERIOD = 2.6, SPIKE_WARN = 1.7, SPIKE_UP = 2.0; // seconds within each cycle
const GAS_PERIOD = 4.5, GAS_ON = 1.6, GAS_RADIUS = TILE * 1.4, DIZZY_TIME = 3.5;
const TREASURE_POINTS = 100;
const BOBBING = new Set([KEY, TREASURE, GUN, AMMO]);
const LEVEL_BONUS = 250, GHOST_POINTS = 150; // ghost: cleared a room without a single guard ever spotting you
const MAX_LIVES = 3;
const VIEW_DIST = 160;          // px
const VIEW_FOV = Math.PI * 0.7; // ~126 degrees
const ALERT_MEMORY_MS = 3000;
const WALK_SPEED = 3.6, SPRINT_SPEED = 6.2;
const SPRINT_NOISE = 110;       // px: guards inside this radius hear you
const WAYPOINT_WAIT = 0.7;      // s guards pause at patrol corners

const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967296; };

export async function startGame() {
    const wrap = document.getElementById('gameWrap');
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    const castleCanvas = document.getElementById('castle');
    const cctx = castleCanvas.getContext('2d');
    castleCanvas.width = 260 * SCALE; castleCanvas.height = 190 * SCALE; cctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    castleCanvas.title = 'Open the castle map (M)'; castleCanvas.style.cursor = 'pointer';
    castleCanvas.addEventListener('click', () => { if (phase === 'playing') togglePause('map'); });
    const info = document.getElementById('info');
    const restartBtn = document.getElementById('restart');
    const levelSpan = document.getElementById('level');
    const timerEl = document.getElementById('timer');
    const bestEl = document.getElementById('best');
    const scoreEl = document.getElementById('score');
    const livesEl = document.getElementById('lives');
    const soundCheckbox = document.getElementById('sound');
    const nameInput = document.getElementById('playerName');

    const api = {
        levels: wrap.dataset.levelsUrl,
        runs: wrap.dataset.runsUrl,
        campaigns: wrap.dataset.campaignsUrl,
        save: wrap.dataset.saveUrl || null,
        user: wrap.dataset.userName || null,
        csrf: document.querySelector('meta[name="csrf-token"]')?.content ?? '',
    };

    let hasSave = false;
    let pushTimer = null;
    const serverHeaders = () => ({ 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': api.csrf });
    function pushSave(state) {
        if (!api.save) return;
        clearTimeout(pushTimer);
        pushTimer = setTimeout(() => { fetch(api.save, { method: 'PUT', headers: serverHeaders(), body: JSON.stringify({ state }) }).catch(() => {}); }, 600);
    }
    let levels = [];
    try {
        const res = await fetch(api.levels, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        levels = (await res.json()).data;
    } catch (err) {
        info.textContent = `Could not load levels: ${err.message}\nRun: php artisan migrate --seed`;
        return;
    }
    if (api.save) {
        try {
            const res = await fetch(api.save, { headers: { Accept: 'application/json' } });
            if (res.ok) {
                const remote = (await res.json()).data;
                let local = null; try { local = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch {}
                if (remote && (!local || (remote.savedAt ?? 0) > (local.savedAt ?? 0))) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(remote)); } catch {} }
                else if (!remote && local) { pushSave(local); }
            }
        } catch { /* offline: the local save still works */ }
    }
    if (wrap.dataset.dailyUrl) fetch(wrap.dataset.dailyUrl, { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).then((b) => { daily = b?.data ?? null; }).catch(() => {});
    if (!levels.length) { info.textContent = 'No levels in the database.\nRun: php artisan db:seed'; return; }
    const levelByNumber = new Map(levels.map((l, i) => [l.number, i]));
    try { hasSave = !!localStorage.getItem(SAVE_KEY); } catch {}

    if (api.user) nameInput.value = api.user; else { try { nameInput.value = localStorage.getItem('woolfie.name') ?? ''; } catch {} }
    nameInput.addEventListener('change', () => { try { localStorage.setItem('woolfie.name', nameInput.value); } catch {} });

    // ---- state ---------------------------------------------------------
    // phase: title | playing | paused | map | levelclear | dead | gameover | won
    let phase = 'title';
    let levelIndex = 0;
    let map = [], guards = [], portals = [];
    let keysPressed = {};
    let message = '';
    let runStart = 0, pausedAt = 0, runReported = false;
    let score = 0, levelScore = 0, lives = MAX_LIVES;
    let treasureTotal = 0, treasureFound = 0;
    let completed = new Set(), visited = new Set();
    let levelStates = new Map(); // levelIndex -> saved room state (map, treasure, guards) for portal travel
    let campaignId = null;
    let flash = 0, shake = 0, time = 0;
    let particles = [], popups = [], ripples = [];
    let creaks = new Set(), prints = []; // loose floorboards in this room; your recent footprints, which dogs can follow // ripples: noise you made, drawn as rings so you can see how far it carried
    let koGrace = null; // last guard that could be knocked out, so a takedown survives him turning at the last moment
    let aoGrad = null, dustTimer = 0, roomCardAt = -9, roomCardName = ''; // cached ambient-occlusion gradients
    let onPortal = false; // standing on a portal / stairs / gate tile you arrived on: no trigger until you step off
    let VW = 640, VH = 320; // logical view size (map pixels)
    let deathAt = 0, doorsOpenedAt = -1, motes = [];
    let enemyBullets = [], stones = [], grenades = [];
    let chestTimer = 0, chestAt = null;
    let powerOutUntil = 0, fuseArmed = true;
    let papersCheck = null; // an officer is inspecting your disguise: { g, until }
    const powerOut = () => powerOutUntil > time;
    let daily = null, dailyDate = null, mods = new Set();
    const mod = (k) => mods.has(k);
    let lockdown = false, lockdownSiren = 0, earned = [], resultPosted = false;
    let roomStars = new Map(), clearSummary = null;
    // Personal bests per room and difficulty, kept locally and merged with the server's when signed in.
    let localBests = {}; try { localBests = JSON.parse(localStorage.getItem('woolfie.best') || '{}'); } catch {}
    const bestKey = (i) => `${levels[i].number}:${difficulty}`;
    const myBest = (i) => { const server = levels[i].my_best?.[difficulty]; const local = localBests[bestKey(i)]; return Math.min(server ?? Infinity, local ?? Infinity); };
    const castleRecord = (i) => levels[i].records?.[difficulty] ?? null;
    function noteBest(i, ms) { const key = bestKey(i); if (!(localBests[key] <= ms)) { localBests[key] = ms; try { localStorage.setItem('woolfie.best', JSON.stringify(localBests)); } catch {} } }
    const say = (g, kind) => { const list = BARKS[g.type === 'dog' && kind !== 'calm' ? 'dog' : kind]; g.say = { text: list[Math.floor(Math.random() * list.length)], until: time + 1.8 }; };
    const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
    let hint = null, hintsSeen = new Set();
    try { if (new URLSearchParams(location.search).get('hints') === 'reset') localStorage.removeItem('woolfie.hints'); hintsSeen = new Set(JSON.parse(localStorage.getItem('woolfie.hints') || '[]')); } catch {}
    let stats = { alarms: 0, stones: 0, livesLost: 0, timeMs: 0, bodiesHidden: 0 };
    let difficulty = 'easy'; try { if (DIFFICULTY[localStorage.getItem('woolfie.difficulty')]) difficulty = localStorage.getItem('woolfie.difficulty'); } catch {}
    const diff = () => DIFFICULTY[difficulty];
    let assistPref = null; try { assistPref = localStorage.getItem('woolfie.assist'); } catch {}
    const assistOn = () => (assistPref === null ? difficulty === 'easy' : assistPref === '1');
    function toggleAssist() { assistPref = assistOn() ? '0' : '1'; try { localStorage.setItem('woolfie.assist', assistPref); } catch {} message = assistOn() ? 'Guide on: follow the arrow.' : 'Guide off.'; }
    let lights = [];
    let blades = [], bullets = [], bodies = [], reinforcements = [];
    let objectivesDone = new Map(); // levelIndex -> Set(objective ids)
    let levelSpotted = false, levelAlarmed = false, alarmUntil = -1, sirenNext = 0, kills = 0, muzzle = 0;
    let dizzy = 0, lastTile = null, trippedAt = -1;
    const spikePhase = (x, y) => ((time + hash(x, y) * SPIKE_PERIOD) % SPIKE_PERIOD);
    const spikeState = (x, y) => { const ph = spikePhase(x, y); return ph >= SPIKE_UP ? 'up' : ph >= SPIKE_WARN ? 'warn' : 'down'; };
    const gasActive = (x, y) => ((time + hash(y, x) * GAS_PERIOD) % GAS_PERIOD) > GAS_PERIOD - GAS_ON;
    let gpPrev = {};

    const player = { x: 1, y: 1, px: TILE, py: TILE, hasKey: false, alive: true, dir: 'down', frameIdx: 0, frameTimer: 0, hidden: false, sprinting: false, gun: false, ammo: 0, stones: 3, disguised: false, carrying: null, grenades: 0, vest: false, code: false };

    // ---- sprites -------------------------------------------------------
    function createSpriteSheet() {
        const c = document.createElement('canvas');
        c.width = TILE * 36; c.height = TILE * 5;
        const g = c.getContext('2d');
        const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
        const tile = (i, fn) => { g.save(); g.translate(i * TILE, 0); fn(); g.restore(); };

        // 0-3 floor variants: bevelled flagstones with mortar, grit and the odd crack
        for (let v = 0; v < 4; v++) tile(v, () => {
            px(0, 0, TILE, TILE, '#17171c'); // mortar
            const r = (a) => hash(v * 7 + a, v * 13 + a * 3);
            const stones = v % 2 ? [[1, 1, 14, 14], [17, 1, 14, 9], [17, 12, 14, 19], [1, 17, 14, 14]] : [[1, 1, 19, 13], [22, 1, 9, 13], [1, 16, 9, 15], [12, 16, 19, 15]];
            stones.forEach(([sx, sy, w, h], k) => {
                const shade = 40 + Math.floor(r(k + 1) * 9);
                px(sx, sy, w, h, `rgb(${shade},${shade},${shade + 7})`);
                px(sx, sy, w, 1, `rgb(${shade + 12},${shade + 12},${shade + 19})`); px(sx, sy, 1, h, `rgb(${shade + 7},${shade + 7},${shade + 14})`);
                px(sx, sy + h - 1, w, 1, `rgb(${shade - 12},${shade - 12},${shade - 6})`); px(sx + w - 1, sy, 1, h, `rgb(${shade - 9},${shade - 9},${shade - 3})`);
                for (let n = 0; n < 5; n++) { const gx = sx + 2 + Math.floor(r(k * 9 + n + 20) * (w - 4)), gy = sy + 2 + Math.floor(r(k * 5 + n + 40) * (h - 4)); px(gx, gy, 1, 1, r(n + k + 60) > 0.5 ? `rgb(${shade + 9},${shade + 9},${shade + 15})` : `rgb(${shade - 8},${shade - 8},${shade - 3})`); }
            });
            if (r(5) > 0.55) { g.strokeStyle = 'rgba(10,10,14,0.7)'; g.lineWidth = 1; g.beginPath(); const cx = 4 + Math.floor(r(6) * 20), cy = 4 + Math.floor(r(7) * 20); g.moveTo(cx + 0.5, cy + 0.5); g.lineTo(cx + 4.5, cy + 2.5); g.lineTo(cx + 6.5, cy + 6.5); g.stroke(); }
            if (r(8) > 0.75) { g.fillStyle = 'rgba(70,90,50,0.35)'; g.fillRect(Math.floor(r(9) * 26), Math.floor(r(10) * 26), 4, 2); } // moss in the mortar
        });
        // 4 wall top: one bevelled capstone per tile, lighter and cooler than the floor, so raised walls read at a glance
        tile(4, () => {
            px(0, 0, TILE, TILE, '#24242c');
            px(1, 1, 30, 30, '#4c4c5a');
            px(1, 1, 30, 2, '#6a6a7c'); px(1, 1, 2, 30, '#5e5e6e');
            px(1, 29, 30, 2, '#363642'); px(29, 1, 2, 30, '#3c3c48');
            px(4, 4, 24, 24, '#50505e');
            px(7, 9, 3, 1, '#44444f'); px(19, 20, 4, 1, '#44444f'); px(22, 7, 1, 1, '#5c5c6c'); px(9, 22, 1, 1, '#5c5c6c');
        });
        // 23 wall face: the lit front of a wall that borders floor below it (pseudo-3D)
        tile(23, () => {
            px(0, 0, TILE, TILE, '#3a3a42'); px(0, 0, TILE, 9, '#4a4a52'); px(0, 8, TILE, 1, '#1e1e24');
            for (let r = 0; r < 3; r++) { const off = (r % 2) * 8; for (let b = -1; b < 3; b++) { const bx = b * 16 + off + 1, by = 10 + r * 7; px(bx, by, 14, 6, '#6a5a50'); px(bx, by, 14, 1, '#8a7a6c'); px(bx, by + 5, 14, 1, '#4a3e36'); } }
            px(0, TILE - 2, TILE, 2, '#1e1e24');
        });
        // 24 rubble, 25 bones, 26 puddle, 27 blood stain (floor decals, drawn over floor)
        tile(24, () => { g.clearRect(0, 0, TILE, TILE); px(6, 20, 5, 4, '#4a4a52'); px(14, 23, 4, 3, '#55555f'); px(20, 18, 6, 5, '#44444c'); px(10, 14, 3, 3, '#5e5e68'); px(22, 25, 3, 2, '#3a3a42'); });
        tile(25, () => { g.clearRect(0, 0, TILE, TILE); px(8, 18, 12, 2, '#d8d0b8'); px(6, 16, 3, 6, '#d8d0b8'); px(19, 16, 3, 6, '#d8d0b8'); g.fillStyle = '#e8e0c8'; g.beginPath(); g.arc(24, 12, 4, 0, Math.PI * 2); g.fill(); px(22, 11, 1, 1, '#333'); px(25, 11, 1, 1, '#333'); });
        tile(26, () => { g.clearRect(0, 0, TILE, TILE); g.fillStyle = 'rgba(40,60,90,0.55)'; g.beginPath(); g.ellipse(16, 18, 11, 6, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(120,160,220,0.25)'; g.beginPath(); g.ellipse(13, 16, 4, 2, 0, 0, Math.PI * 2); g.fill(); });
        tile(27, () => { g.clearRect(0, 0, TILE, TILE); g.fillStyle = 'rgba(110,10,10,0.55)'; g.beginPath(); g.ellipse(15, 17, 8, 5, 0.4, 0, Math.PI * 2); g.fill(); px(22, 12, 2, 2, 'rgba(110,10,10,0.55)'); px(8, 24, 2, 2, 'rgba(110,10,10,0.55)'); });
        // 28 banner, 29 barred window, 30 chains (wall decor, drawn over wall faces)
        tile(28, () => { g.clearRect(0, 0, TILE, TILE); px(8, 9, 16, 1, '#7a5a30'); px(9, 10, 14, 18, '#8a1a1a'); px(9, 10, 14, 1, '#b03030'); g.fillStyle = '#e8c33a'; g.beginPath(); g.arc(16, 18, 4, 0, Math.PI * 2); g.fill(); px(15, 14, 2, 8, '#8a1a1a'); px(12, 17, 8, 2, '#8a1a1a'); g.fillStyle = '#8a1a1a'; g.beginPath(); g.moveTo(9, 28); g.lineTo(16, 25); g.lineTo(23, 28); g.lineTo(23, 30); g.lineTo(16, 27); g.lineTo(9, 30); g.closePath(); g.fill(); });
        tile(29, () => { g.clearRect(0, 0, TILE, TILE); px(9, 11, 14, 14, '#08080c'); px(9, 11, 14, 1, '#2a2a30'); for (let i = 0; i < 3; i++) px(11 + i * 4, 11, 2, 14, '#55555f'); px(9, 17, 14, 2, '#55555f'); px(12, 13, 2, 1, '#3a4a66'); });
        tile(30, () => { g.clearRect(0, 0, TILE, TILE); for (let i = 0; i < 6; i++) { px(7, 10 + i * 3, 2, 2, i % 2 ? '#6a6a76' : '#8a8a96'); px(23, 10 + i * 3, 2, 2, i % 2 ? '#8a8a96' : '#6a6a76'); } px(6, 9, 4, 2, '#55555f'); px(22, 9, 4, 2, '#55555f'); px(5, 27, 6, 3, '#55555f'); });
        // 31 open door frame
        tile(31, () => { g.clearRect(0, 0, TILE, TILE); px(0, 0, 4, TILE, '#4a3a2a'); px(28, 0, 4, TILE, '#4a3a2a'); px(0, 0, TILE, 3, '#4a3a2a'); px(1, 1, 2, TILE, '#6b4a24'); px(29, 1, 2, TILE, '#6b4a24'); });

        // 5 door: iron-banded wood
        tile(5, () => { px(0, 0, TILE, TILE, '#2b1d10'); px(3, 1, 26, 30, '#6b4a24'); for (let i = 0; i < 4; i++) px(3 + i * 7, 1, 1, 30, '#4b3217'); px(3, 7, 26, 3, '#3a3a40'); px(3, 22, 26, 3, '#3a3a40'); px(21, 14, 4, 4, '#e8c33a'); px(22, 15, 2, 2, '#1a1a1a'); });
        // 6 key
        tile(6, () => { g.clearRect(0, 0, TILE, TILE); g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(11, 14, 6, 0, Math.PI * 2); g.fill(); g.fillStyle = '#24242a'; g.beginPath(); g.arc(11, 14, 2.5, 0, Math.PI * 2); g.fill(); px(15, 13, 12, 3, '#ffd23a'); px(22, 16, 2, 4, '#ffd23a'); px(26, 16, 2, 3, '#ffd23a'); px(16, 13, 10, 1, '#fff3a8'); });
        // 7 exit: stone stairway going down with blue glow
        tile(7, () => { px(0, 0, TILE, TILE, '#101826'); for (let i = 0; i < 5; i++) { px(3 + i * 2, 4 + i * 5, 26 - i * 4, 5, i % 2 ? '#2d4f86' : '#3a64a8'); px(3 + i * 2, 4 + i * 5, 26 - i * 4, 1, '#6c9be0'); } px(0, 0, TILE, 2, '#4a4a52'); });
        // 8 treasure chest
        tile(8, () => { g.clearRect(0, 0, TILE, TILE); px(6, 12, 20, 14, '#7a4d1c'); px(6, 12, 20, 5, '#a8702a'); px(6, 17, 20, 1, '#3a2410'); px(14, 17, 4, 4, '#e8c33a'); px(8, 8, 16, 5, '#8c5a22'); px(9, 9, 14, 3, '#ffe066'); px(11, 6, 3, 3, '#fff3a8'); px(19, 5, 2, 2, '#fff3a8'); });
        // 9 hiding spot: stacked crates
        tile(9, () => { g.clearRect(0, 0, TILE, TILE); const crate = (x, y, s) => { px(x, y, s, s, '#6b4a24'); px(x + 1, y + 1, s - 2, s - 2, '#8a6230'); px(x + 1, y + 1, s - 2, 1, '#a87b3e'); px(x, y, 1, s, '#4b3217'); px(x + (s >> 1), y, 1, s, '#4b3217'); px(x, y + (s >> 1), s, 1, '#4b3217'); }; crate(2, 14, 16); crate(17, 16, 13); crate(8, 2, 14); });
        // 10 portal: stone archway into another room
        tile(10, () => { px(0, 0, TILE, TILE, '#1a1a1e'); g.fillStyle = '#5e5e68'; g.beginPath(); g.arc(16, 14, 14, Math.PI, 0); g.fill(); px(2, 14, 28, 18, '#5e5e68'); g.fillStyle = '#060608'; g.beginPath(); g.arc(16, 15, 10, Math.PI, 0); g.fill(); px(6, 15, 20, 17, '#060608'); px(13, 20, 6, 2, '#3a3a60'); px(6, 15, 20, 1, '#8a8a96'); });

        // 11 spikes retracted, 12 spikes warning, 13 spikes raised
        const spikeBase = () => { g.clearRect(0, 0, TILE, TILE); px(2, 2, 28, 28, '#1a1a1f'); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) px(5 + i * 7, 5 + j * 7, 3, 3, '#0d0d10'); };
        tile(11, spikeBase);
        tile(12, () => { spikeBase(); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) px(6 + i * 7, 5 + j * 7, 1, 3, '#b8b8c4'); });
        tile(13, () => { spikeBase(); g.fillStyle = '#d8d8e4'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const sx = 6 + i * 7, sy = 2 + j * 7; g.beginPath(); g.moveTo(sx - 2, sy + 7); g.lineTo(sx + 0.5, sy); g.lineTo(sx + 3, sy + 7); g.closePath(); g.fill(); } px(0, 0, TILE, TILE, 'rgba(255,255,255,0.05)'); });
        // 14 tripwire
        tile(14, () => { g.clearRect(0, 0, TILE, TILE); px(0, 12, 3, 8, '#6b6b75'); px(29, 12, 3, 8, '#6b6b75'); px(3, 15, 26, 1, 'rgba(220,220,240,0.55)'); });
        // 15 trapdoor
        tile(15, () => { g.clearRect(0, 0, TILE, TILE); px(3, 3, 26, 26, '#3a2a16'); px(4, 4, 24, 24, '#5a4020'); for (let i = 0; i < 4; i++) px(4, 5 + i * 6, 24, 1, '#3a2a16'); px(6, 6, 20, 1, '#7a5a30'); px(14, 14, 4, 4, '#2a2a2e'); px(15, 15, 2, 2, '#111'); });
        // 16 gas vent
        tile(16, () => { g.clearRect(0, 0, TILE, TILE); g.fillStyle = '#3c4a3c'; g.beginPath(); g.arc(16, 16, 11, 0, Math.PI * 2); g.fill(); g.fillStyle = '#1c261c'; g.beginPath(); g.arc(16, 16, 8, 0, Math.PI * 2); g.fill(); px(10, 15, 12, 2, '#3c4a3c'); px(15, 10, 2, 12, '#3c4a3c'); px(9, 9, 2, 2, '#5c6a5c'); px(21, 21, 2, 2, '#5c6a5c'); });
        // 17 crumbling floor, 18 pit
        tile(17, () => { px(0, 0, TILE, TILE, '#2a2a30'); g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.moveTo(4, 2); g.lineTo(14, 12); g.lineTo(10, 20); g.lineTo(18, 30); g.moveTo(14, 12); g.lineTo(26, 8); g.moveTo(10, 20); g.lineTo(2, 24); g.moveTo(18, 22); g.lineTo(28, 26); g.stroke(); px(1, 1, 14, 14, 'rgba(0,0,0,0.12)'); });
        tile(18, () => { px(0, 0, TILE, TILE, '#050507'); px(0, 0, TILE, 3, '#1d1d22'); px(0, 0, 3, TILE, '#1a1a1f'); px(0, 3, TILE, 5, 'rgba(60,60,70,0.25)'); });

        // 19 war plans (a folder with a red seal), 20 pistol, 21 ammo box, 22 prisoner cell
        tile(19, () => { g.clearRect(0, 0, TILE, TILE); px(7, 6, 18, 22, '#d8cfae'); px(7, 6, 18, 3, '#b8a97a'); px(10, 12, 12, 1, '#6a6a6a'); px(10, 15, 12, 1, '#6a6a6a'); px(10, 18, 8, 1, '#6a6a6a'); g.fillStyle = '#c33'; g.beginPath(); g.arc(20, 23, 3, 0, Math.PI * 2); g.fill(); });
        tile(20, () => { g.clearRect(0, 0, TILE, TILE); px(6, 12, 20, 5, '#2a2a30'); px(7, 13, 18, 1, '#55555f'); px(8, 16, 7, 10, '#3a2a16'); px(9, 17, 5, 8, '#5a4020'); px(14, 17, 4, 4, '#2a2a30'); px(24, 12, 3, 3, '#1a1a1e'); });
        tile(21, () => { g.clearRect(0, 0, TILE, TILE); px(7, 11, 18, 14, '#4a5a3a'); px(7, 11, 18, 3, '#6a7a4a'); px(9, 16, 14, 6, '#2a2a30'); for (let i = 0; i < 4; i++) px(10 + i * 3.5, 17, 2, 4, '#d8b860'); });
        tile(32, () => { g.clearRect(0, 0, TILE, TILE); px(5, 9, 22, 18, '#5a3a1a'); px(5, 9, 22, 7, '#7a5428'); px(5, 15, 22, 2, '#3a3a40'); px(5, 22, 22, 2, '#3a3a40'); px(14, 16, 4, 5, '#8a8a96'); px(15, 17, 2, 2, '#111'); px(7, 10, 18, 1, '#9a7448'); });
        tile(34, () => { g.clearRect(0, 0, TILE, TILE); px(8, 5, 16, 22, '#3a3f4a'); px(8, 5, 16, 2, '#5a6070'); px(10, 9, 12, 14, '#22252c'); px(12, 11, 3, 4, '#e8c33a'); px(17, 11, 3, 4, '#e8c33a'); px(12, 17, 3, 4, '#b03030'); px(17, 17, 3, 4, '#e8c33a'); px(15, 27, 2, 5, '#111'); });
        tile(33, () => { px(0, 0, TILE, TILE, '#4a4a3a'); for (let r = 0; r < 4; r++) { const off = (r % 2) * 8; for (let b = -1; b < 3; b++) { const bx = b * 16 + off + 1, by = r * 8 + 1; px(bx, by, 14, 6, '#5e5a48'); px(bx, by, 14, 1, '#74705c'); } } g.strokeStyle = '#111'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(6, 2); g.lineTo(14, 12); g.lineTo(11, 20); g.lineTo(18, 30); g.moveTo(14, 12); g.lineTo(24, 9); g.moveTo(11, 20); g.lineTo(3, 23); g.moveTo(18, 24); g.lineTo(27, 27); g.stroke(); g.lineWidth = 1; });
        tile(22, () => { px(0, 0, TILE, TILE, '#1a1a1e'); px(10, 9, 12, 14, '#5a4a3a'); px(12, 5, 8, 6, '#e8b990'); px(12, 4, 8, 2, '#3a2a16'); for (let i = 0; i < 5; i++) px(3 + i * 6, 2, 2, 28, '#7a7a86'); px(2, 2, 28, 2, '#8a8a96'); px(2, 28, 28, 2, '#8a8a96'); });

        // rows 1-2: player (4 dirs x 4 frames); row 3: guards (4 dirs x 2 frames)
        const dirs = ['down', 'left', 'up', 'right'];
        const figure = (x, y, dir, frame, cfg) => {
            px(x, y, TILE, TILE, 'rgba(0,0,0,0)');
            g.clearRect(x, y, TILE, TILE);
            const bob = frame % 2 === 0 ? 0 : 1;
            const step = frame % 4; const l = step === 1 ? 2 : step === 3 ? -2 : 0;
            // shadow
            g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x + 16, y + 29, 9, 3, 0, 0, Math.PI * 2); g.fill();
            // legs
            px(x + 10 + l, y + 22, 5, 7, cfg.trousers); px(x + 17 - l, y + 22, 5, 7, cfg.trousers);
            px(x + 10 + l, y + 27, 5, 2, '#111'); px(x + 17 - l, y + 27, 5, 2, '#111');
            // torso
            px(x + 9, y + 11 + bob, 14, 12, cfg.coat); px(x + 9, y + 11 + bob, 14, 1, cfg.coatLight);
            if (cfg.belt) px(x + 9, y + 18 + bob, 14, 2, '#222');
            // arms
            if (dir === 'left') px(x + 7, y + 12 + bob, 3, 9, cfg.coat); else if (dir === 'right') px(x + 22, y + 12 + bob, 3, 9, cfg.coat);
            else { px(x + 6, y + 12 + bob, 3, 9, cfg.coat); px(x + 23, y + 12 + bob, 3, 9, cfg.coat); }
            // rifle for guards
            if (cfg.rifle) { if (dir === 'left') px(x + 2, y + 13 + bob, 10, 2, '#2a2a2a'); else if (dir === 'right') px(x + 20, y + 13 + bob, 10, 2, '#2a2a2a'); else if (dir === 'up') px(x + 24, y + 4 + bob, 2, 14, '#2a2a2a'); else px(x + 24, y + 12 + bob, 2, 12, '#2a2a2a'); }
            // head
            px(x + 11, y + 3 + bob, 10, 9, cfg.skin);
            if (cfg.helmet) { px(x + 10, y + 1 + bob, 12, 5, cfg.helmet); px(x + 9, y + 5 + bob, 14, 2, cfg.helmet); px(x + 10, y + 1 + bob, 12, 1, cfg.helmetLight); }
            else { px(x + 11, y + 2 + bob, 10, 3, cfg.hair); px(x + 11, y + 4 + bob, 2, 3, cfg.hair); px(x + 19, y + 4 + bob, 2, 3, cfg.hair); }
            // eyes show facing
            g.fillStyle = '#111';
            if (dir === 'down') { g.fillRect(x + 13, y + 7 + bob, 2, 2); g.fillRect(x + 17, y + 7 + bob, 2, 2); }
            else if (dir === 'left') g.fillRect(x + 11, y + 7 + bob, 2, 2);
            else if (dir === 'right') g.fillRect(x + 19, y + 7 + bob, 2, 2);
        };
        const playerCfg = { coat: '#3f6bb5', coatLight: '#6a93d8', trousers: '#2c3e63', skin: '#f1c9a0', hair: '#4a2e14', belt: true };
        const guardCfg = { coat: '#5c6b4e', coatLight: '#7d8c6c', trousers: '#3e4a36', skin: '#e8b990', helmet: '#4d5050', helmetLight: '#7b8080', rifle: true, belt: true };
        dirs.forEach((d, di) => { for (let f = 0; f < 4; f++) figure((di % 2) * 4 * TILE + f * TILE, TILE + Math.floor(di / 2) * TILE, d, f, playerCfg); });
        const disguiseCfg = { coat: '#5c6b4e', coatLight: '#7d8c6c', trousers: '#3e4a36', skin: '#f1c9a0', helmet: '#4d5050', helmetLight: '#7b8080', belt: true };
        dirs.forEach((d, di) => { for (let f = 0; f < 4; f++) figure((8 + (di % 2) * 4 + f) * TILE, TILE + Math.floor(di / 2) * TILE, d, f, disguiseCfg); });
        dirs.forEach((d, di) => { for (let f = 0; f < 4; f++) figure((di * 4 + f) * TILE, TILE * 3, d, f, guardCfg); });
        const officerCfg = { coat: '#2e2e36', coatLight: '#4a4a56', trousers: '#1e1e26', skin: '#e8b990', helmet: '#1a1a1e', helmetLight: '#3a3a44', rifle: true, belt: true };
        dirs.forEach((d, di) => { for (let f = 0; f < 4; f++) figure((16 + di * 4 + f) * TILE, TILE * 3, d, f, officerCfg); });
        const dog = (x, y, dir, frame) => {
            g.clearRect(x, y, TILE, TILE);
            g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x + 16, y + 27, 10, 3, 0, 0, Math.PI * 2); g.fill();
            const l = [0, 2, 0, -2][frame % 4], hop = frame % 2 ? -1 : 0; y += hop;
            if (dir === 'left' || dir === 'right') {
                const flip = dir === 'left';
                g.save(); if (flip) { g.translate(x + TILE, y); g.scale(-1, 1); } else g.translate(x, y);
                px(6, 14, 20, 9, '#6b4a24'); px(24, 10, 7, 7, '#7a5530'); px(29, 13, 2, 2, '#111'); px(25, 8, 3, 3, '#4b3217'); px(2, 12, 4, 2, '#6b4a24');
                px(8 + l, 22, 3, 6, '#4b3217'); px(14 - l, 22, 3, 6, '#4b3217'); px(19 + l, 22, 3, 6, '#4b3217'); px(24 - l, 22, 3, 6, '#4b3217');
                g.restore();
            } else {
                px(x + 11, y + 8, 10, 16, '#6b4a24'); px(x + 10, dir === 'down' ? y + 4 : y + 20, 12, 7, '#7a5530');
                if (dir === 'down') { px(x + 12, y + 7, 2, 2, '#111'); px(x + 18, y + 7, 2, 2, '#111'); px(x + 10, y + 2, 3, 3, '#4b3217'); px(x + 19, y + 2, 3, 3, '#4b3217'); }
                px(x + 10 + l, y + 24, 3, 5, '#4b3217'); px(x + 19 - l, y + 24, 3, 5, '#4b3217');
            }
        };
        dirs.forEach((d, di) => { for (let f = 0; f < 4; f++) dog((di * 4 + f) * TILE, TILE * 4, d, f); });

        // Dark 1px outline round every figure so characters read clearly against the floor.
        const fig = g.getImageData(0, TILE, c.width, TILE * 4), src = new Uint8ClampedArray(fig.data), W = fig.width, H = fig.height;
        const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && src[(y * W + x) * 4 + 3] > 200;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 4;
            if (src[o + 3] > 200 || (x % TILE) === 0 || (x % TILE) === TILE - 1) continue;
            if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) { fig.data[o] = 12; fig.data[o + 1] = 10; fig.data[o + 2] = 16; fig.data[o + 3] = 235; }
        }
        g.putImageData(fig, 0, TILE);

        const img = new Image(); img.src = c.toDataURL();
        const pf = {}, gf = {}, of = {}, df = {}, xf = {};
        dirs.forEach((d, di) => {
            pf[d] = [0, 1, 2, 3].map((f) => ({ x: (di % 2) * 4 + f, y: 1 + Math.floor(di / 2) }));
            xf[d] = [0, 1, 2, 3].map((f) => ({ x: 8 + (di % 2) * 4 + f, y: 1 + Math.floor(di / 2) }));
            gf[d] = [0, 1, 2, 3].map((f) => ({ x: di * 4 + f, y: 3 }));
            of[d] = [0, 1, 2, 3].map((f) => ({ x: 16 + di * 4 + f, y: 3 }));
            df[d] = [0, 1, 2, 3].map((f) => ({ x: di * 4 + f, y: 4 }));
        });
        return { img, frames: { tiles: { [WALL]: 4, [DOOR]: 5, [KEY]: 6, [EXIT]: 7, [TREASURE]: 8, [HIDE]: 9, [PORTAL]: 10, [SPIKES]: 11, [TRIPWIRE]: 14, [TRAPDOOR]: 15, [GAS]: 16, [CRUMBLE]: 17, [PIT]: 18, [PLANS]: 19, [GUN]: 20, [AMMO]: 21, [PRISONER]: 22, [CHEST]: 32, [CRACKED]: 33, [FUSE]: 34 }, spikes: [11, 12, 13], wallFace: 23, decals: [24, 25, 26, 27], decor: [28, 29, 30], doorOpen: 31, player: pf, disguised: xf, guard: gf, officer: of, dog: df } };
    }
    const sheet = createSpriteSheet();
    const sprites = { sheet: sheet.img, frames: sheet.frames, ready: false };
    sprites.sheet.onload = () => { sprites.ready = true; };
    const light = document.createElement('canvas'); const lctx = light.getContext('2d');

    // ---- audio: Wolfenstein-style retro synth, overridable by files ---------
    // Drop your own clips in public_html/sounds/<name>.(mp3|ogg|wav) and they
    // replace the synthesised versions (the server lists them in data-sounds).
    // Names: alert, caught, pickup, treasure, door, win, gameover, hide, portal,
    // alarm, spikes, crumble, gas, fall, blade, step.
    const volume = { sfx: 1, music: 1 };
    try { const v = JSON.parse(localStorage.getItem('woolfie.volume') || '{}'); if (typeof v.sfx === 'number') volume.sfx = v.sfx; if (typeof v.music === 'number') volume.music = v.music; } catch {}
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    let audioCtx = null, noiseBuf = null;
    const sampleFiles = {}; let samplesLoaded = false;
    function ensureAudio() {
        if (!AudioCtx) return;
        if (!audioCtx) {
            audioCtx = new AudioCtx();
            noiseBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
            const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            loadSamples();
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
    }
    async function loadSamples() {
        if (samplesLoaded) return; samplesLoaded = true;
        let files = {};
        try { files = JSON.parse(wrap.dataset.sounds || '{}'); } catch { /* no custom clips */ }
        for (const [name, url] of Object.entries(files)) {
            try {
                const res = await fetch(url);
                if (res.ok) sampleFiles[name] = await audioCtx.decodeAudioData(await res.arrayBuffer());
            } catch { /* fall back to the synthesised effect */ }
        }
    }
    let panX = null; // x position (map px) of the sound being played, for stereo placement
    const master = () => {
        const g = audioCtx.createGain(); g.gain.value = 0.25 * volume.sfx;
        if (panX !== null && audioCtx.createStereoPanner) { const p = audioCtx.createStereoPanner(); p.pan.value = Math.max(-0.85, Math.min(0.85, ((panX - VW / 2) / (VW / 2)) * 0.85)); g.connect(p); p.connect(audioCtx.destination); }
        else g.connect(audioCtx.destination);
        return g;
    };
    function tone({ freq = 440, to = null, dur = 0.1, type = 'square', vol = 1, delay = 0 }) {
        const t0 = audioCtx.currentTime + delay; const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(master()); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    function noise({ dur = 0.2, vol = 1, delay = 0, filter = 1200, q = 0.7 }) {
        const t0 = audioCtx.currentTime + delay; const s = audioCtx.createBufferSource(); s.buffer = noiseBuf;
        const f = audioCtx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = filter; f.Q.value = q;
        const g = audioCtx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        s.connect(f); f.connect(g); g.connect(master()); s.start(t0); s.stop(t0 + dur + 0.05);
    }
    const synth = {
        // guard shout: a barked two-syllable "Ach-tung!"
        alert: () => { noise({ dur: 0.12, vol: 0.5, filter: 900 }); tone({ freq: 330, to: 250, dur: 0.12, type: 'sawtooth' }); tone({ freq: 420, to: 300, dur: 0.18, type: 'sawtooth', delay: 0.14 }); noise({ dur: 0.18, vol: 0.4, filter: 1400, delay: 0.14 }); },
        // rifle shot: crack + low thump
        caught: () => { noise({ dur: 0.25, vol: 1, filter: 2500, q: 0.3 }); tone({ freq: 140, to: 40, dur: 0.35, type: 'triangle', vol: 1 }); noise({ dur: 0.5, vol: 0.5, filter: 300, delay: 0.05 }); },
        pickup: () => { tone({ freq: 660, dur: 0.07 }); tone({ freq: 880, dur: 0.07, delay: 0.08 }); tone({ freq: 1320, dur: 0.16, delay: 0.16 }); },
        treasure: () => { tone({ freq: 1047, dur: 0.06, type: 'triangle' }); tone({ freq: 1319, dur: 0.06, type: 'triangle', delay: 0.07 }); tone({ freq: 1568, dur: 0.14, type: 'triangle', delay: 0.14 }); },
        door: () => { tone({ freq: 90, to: 60, dur: 0.45, type: 'sawtooth', vol: 0.6 }); noise({ dur: 0.4, vol: 0.3, filter: 500 }); },
        win: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: i === 3 ? 0.4 : 0.12, type: 'square', delay: i * 0.13 })); },
        gameover: () => { [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, dur: i === 3 ? 0.7 : 0.25, type: 'sawtooth', delay: i * 0.28 })); },
        hide: () => tone({ freq: 220, to: 160, dur: 0.12, type: 'triangle', vol: 0.5 }),
        portal: () => { tone({ freq: 200, to: 600, dur: 0.3, type: 'sine' }); noise({ dur: 0.3, vol: 0.3, filter: 800 }); },
        step: () => noise({ dur: 0.04, vol: 0.12, filter: 600 }),
        creak: () => { tone({ freq: 180, to: 120, dur: 0.28, type: 'sawtooth', vol: 0.35 }); tone({ freq: 230, to: 150, dur: 0.22, type: 'square', vol: 0.15, delay: 0.05 }); },
        // alarm bell: tripwire pulled
        alarm: () => { for (let i = 0; i < 4; i++) { tone({ freq: 1760, dur: 0.18, type: 'triangle', delay: i * 0.22 }); tone({ freq: 2217, dur: 0.14, type: 'sine', delay: i * 0.22 + 0.02, vol: 0.6 }); } },
        spikes: () => { noise({ dur: 0.12, vol: 0.7, filter: 3500, q: 0.4 }); tone({ freq: 2400, to: 1200, dur: 0.15, type: 'triangle', vol: 0.5 }); },
        crumble: () => { noise({ dur: 0.45, vol: 0.8, filter: 250, q: 0.5 }); tone({ freq: 90, to: 35, dur: 0.5, type: 'triangle', vol: 0.7 }); },
        gas: () => noise({ dur: 1.2, vol: 0.35, filter: 1800, q: 0.2 }),
        fall: () => { tone({ freq: 700, to: 90, dur: 0.6, type: 'sine' }); noise({ dur: 0.3, vol: 0.5, filter: 400, delay: 0.5 }); },
        blade: () => noise({ dur: 0.15, vol: 0.25, filter: 2000, q: 0.5 }),
        shoot: () => { noise({ dur: 0.18, vol: 1, filter: 3000, q: 0.3 }); tone({ freq: 220, to: 50, dur: 0.22, type: 'square', vol: 0.8 }); noise({ dur: 0.4, vol: 0.4, filter: 400, delay: 0.03 }); },
        empty: () => { noise({ dur: 0.03, vol: 0.5, filter: 4000, q: 1 }); tone({ freq: 1200, dur: 0.03, type: 'square', vol: 0.3 }); },
        hit: () => { tone({ freq: 180, to: 60, dur: 0.25, type: 'sawtooth', vol: 0.7 }); noise({ dur: 0.2, vol: 0.5, filter: 700 }); },
        siren: () => { tone({ freq: 520, dur: 0.35, type: 'square', vol: 0.35 }); tone({ freq: 660, dur: 0.35, type: 'square', vol: 0.35, delay: 0.38 }); },
        free: () => { [660, 880, 1100, 1320].forEach((f, i) => tone({ freq: f, dur: 0.1, type: 'triangle', delay: i * 0.09 })); },
        plans: () => { [392, 523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: i === 4 ? 0.5 : 0.11, type: 'square', delay: i * 0.12 })); },
        bark: () => { noise({ dur: 0.08, vol: 0.9, filter: 700, q: 2 }); tone({ freq: 520, to: 300, dur: 0.09, type: 'sawtooth', vol: 0.8 }); noise({ dur: 0.1, vol: 0.9, filter: 900, q: 2, delay: 0.14 }); tone({ freq: 560, to: 320, dur: 0.1, type: 'sawtooth', vol: 0.8, delay: 0.14 }); },
        heartbeat: () => { tone({ freq: 60, to: 40, dur: 0.12, type: 'sine', vol: 1.2 }); tone({ freq: 55, to: 38, dur: 0.16, type: 'sine', vol: 0.9, delay: 0.18 }); },
        cock: () => { noise({ dur: 0.03, vol: 0.6, filter: 3500, q: 2 }); noise({ dur: 0.04, vol: 0.5, filter: 2500, q: 2, delay: 0.09 }); },
        boom: () => { noise({ dur: 0.9, vol: 1.4, filter: 180, q: 0.3 }); noise({ dur: 0.35, vol: 1, filter: 1200, q: 0.3 }); tone({ freq: 80, to: 25, dur: 0.9, type: 'triangle', vol: 1.2 }); },
        clink: () => { tone({ freq: 2200, to: 1500, dur: 0.06, type: 'triangle', vol: 0.5 }); noise({ dur: 0.08, vol: 0.4, filter: 3000, q: 1 }); tone({ freq: 1800, to: 1200, dur: 0.05, type: 'triangle', vol: 0.3, delay: 0.09 }); },
        huh: () => { tone({ freq: 260, to: 340, dur: 0.16, type: 'sawtooth', vol: 0.5 }); },
        uniform: () => { noise({ dur: 0.3, vol: 0.4, filter: 900, q: 0.4 }); noise({ dur: 0.25, vol: 0.4, filter: 700, q: 0.4, delay: 0.3 }); },
        reinforce: () => { tone({ freq: 90, to: 60, dur: 0.3, type: 'sawtooth', vol: 0.7 }); noise({ dur: 0.25, vol: 0.5, filter: 600 }); tone({ freq: 330, to: 250, dur: 0.14, type: 'sawtooth', delay: 0.3 }); },
    };
    // Ambient music: a slow drone of detuned voices through a low-pass filter
    // and a sparse minor-key melody, all procedural. A music.(mp3|ogg|wav) in
    // public_html/sounds replaces it with a looped track.
    const musicToggle = document.getElementById('musicToggle');
    let music = null, melodyNext = 0, heartbeatNext = 0;
    function startMusic() {
        if (music || !audioCtx) return;
        const out = audioCtx.createGain(); out.gain.value = 0; out.connect(audioCtx.destination);
        if (sampleFiles.music) { const src = audioCtx.createBufferSource(); src.buffer = sampleFiles.music; src.loop = true; src.connect(out); src.start(); music = { out, filt: null }; out.gain.linearRampToValueAtTime(0.6, audioCtx.currentTime + 3); return; }
        const filt = audioCtx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 320; filt.Q.value = 2; filt.connect(out);
        const lfo = audioCtx.createOscillator(); lfo.frequency.value = 0.07; const lfoGain = audioCtx.createGain(); lfoGain.gain.value = 120; lfo.connect(lfoGain); lfoGain.connect(filt.frequency); lfo.start();
        [55, 55.3, 82.4, 110.5].forEach((f, i) => { const o = audioCtx.createOscillator(); o.type = i < 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; const g = audioCtx.createGain(); g.gain.value = i < 2 ? 0.12 : 0.07; o.connect(g); g.connect(filt); o.start(); });
        music = { out, filt };
        out.gain.linearRampToValueAtTime(0.6, audioCtx.currentTime + 4);
    }
    function updateMusic() {
        if (!audioCtx) return;
        const want = !!musicToggle?.checked && phase !== 'title';
        if (want && !music) startMusic();
        if (music) {
            const tense = alarmUntil > time || guards.some((g) => g.state === 'alert');
            music.out.gain.setTargetAtTime(want ? (phase === 'playing' ? (tense ? 0.75 : 0.5) : 0.25) * volume.music : 0, audioCtx.currentTime, 0.8);
            if (music.filt) music.filt.frequency.setTargetAtTime(tense ? 900 : 320, audioCtx.currentTime, 1.5);
            if (want && !sampleFiles.music && phase === 'playing' && time >= melodyNext) {
                const scale = tense ? [220, 233, 261, 311, 349] : [110, 130.8, 146.8, 164.8, 196]; const f = scale[Math.floor(Math.random() * scale.length)];
                tone({ freq: f, dur: tense ? 0.5 : 1.6, type: tense ? 'square' : 'triangle', vol: tense ? 0.25 : 0.18 });
                melodyNext = time + (tense ? 0.4 + Math.random() * 0.5 : 2.5 + Math.random() * 4);
            }
        }
        if (phase === 'playing' && soundCheckbox.checked && time >= heartbeatNext) {
            let nearest = Infinity; for (const g of guards) nearest = Math.min(nearest, Math.hypot(g.px - player.px, g.py - player.py));
            if (nearest < 150) { synth.heartbeat(); heartbeatNext = time + (nearest < 70 ? 0.5 : 0.9); } else heartbeatNext = time + 0.3;
        }
    }
    function playSoundAt(name, x) { panX = x; try { playSound(name); } finally { panX = null; } }
    function playSound(name) {
        if (!soundCheckbox.checked) return;
        ensureAudio(); if (!audioCtx) return;
        if (sampleFiles[name]) { const s = audioCtx.createBufferSource(); s.buffer = sampleFiles[name]; s.connect(master()); s.start(); return; }
        synth[name]?.();
    }

    // ---- helpers -------------------------------------------------------
    const now = () => performance.now();
    const elapsedMs = () => ((phase === 'paused' || phase === 'map') ? pausedAt : now()) - runStart;
    function tileAt(x, y) { if (y < 0 || y >= map.length || x < 0 || x >= map[0].length) return WALL; return map[y][x]; }
    function walkable(x, y, ignoreDoors = false, forGuard = false) { const t = tileAt(x, y); if (t === WALL || t === CRACKED || t === PIT) return false; if (t === DOOR && !ignoreDoors && !player.hasKey) return false; if (forGuard && t === TRAPDOOR) return false; return true; }
    const DIR_ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
    const dirFromVec = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    const spawnParticles = (x, y, n, col, speed = 60) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random()); particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 0.5 + Math.random() * 0.5, col }); } };
    const popup = (text, x, y, col = '#ffe066') => popups.push({ text, x, y, life: 1.1, col });

    const freshGuard = (g) => ({ patrol: g.patrol.slice(), i: 0, spd: g.spd, type: GUARD_TYPES[g.type] ? g.type : 'guard', state: 'calm', path: [], pathIdx: 0, lastSeen: null, wait: 0, px: g.patrol[0][0] * TILE, py: g.patrol[0][1] * TILE, dir: 'down', frameIdx: 0, frameTimer: 0, cooldown: 0, aimTimer: 0 });
    function makeRoomState(i) {
        const lvl = levels[i];
        return { map: lvl.map.map((r) => r.slice()), hasKey: false, treasureFound: 0, levelScore: 0, alarmed: false, bodies: [],
            guards: lvl.guards.map(freshGuard),
            lights: (lvl.traps ?? []).filter((t) => t.type === 'light').map((t) => ({ x: t.at[0] * TILE + 16, y: t.at[1] * TILE + 16, tx: t.at[0], ty: t.at[1], from: t.from * Math.PI / 180, to: t.to * Math.PI / 180, spd: t.spd * Math.PI / 180, angle: t.from * Math.PI / 180, dir: 1, broken: false, notice: 0 })),
            blades: (lvl.traps ?? []).filter((t) => t.type === 'blade').map((t) => ({ ...t, px: t.from[0] * TILE, py: t.from[1] * TILE, dir: 1, angle: 0 })) };
    }
    const roomState = (i) => { if (!levelStates.has(i)) levelStates.set(i, makeRoomState(i)); return levelStates.get(i); };
    function saveState() {
        if (player.carrying) { bodies.push({ ...player.carrying, px: player.px, py: player.py }); player.carrying = null; }
        levelStates.set(levelIndex, { map: map.map((r) => r.slice()), hasKey: player.hasKey, treasureFound, levelScore, alarmed: levelAlarmed, spotted: levelSpotted, bodies: bodies.map((b) => ({ ...b })), guards: guards.map((g) => ({ ...g })), blades: blades.map((b) => ({ ...b })), lights: lights.map((l) => ({ ...l, notice: 0 })) });
    }
    function loadLevel(i, { fromPortal = null, resume = false } = {}) {
        if (i !== levelIndex || !roomCardName) { roomCardAt = time; roomCardName = levels[i].name; }
        levelIndex = i;
        const lvl = levels[i];
        const st = resume ? roomState(i) : makeRoomState(i);
        map = st.map.map((row) => row.slice());
        VW = map[0].length * TILE; VH = map.length * TILE;
        canvas.width = VW * SCALE; canvas.height = VH * SCALE; light.width = canvas.width; light.height = canvas.height;
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); lctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); ctx.imageSmoothingEnabled = false;
        motes = Array.from({ length: 36 }, () => ({ x: Math.random() * VW, y: Math.random() * VH, s: 0.3 + Math.random() * 0.8, ph: Math.random() * 6.28 }));
        doorsOpenedAt = st.hasKey ? -10 : -1;
        portals = lvl.portals ?? [];
        creaks = new Set(); prints = [];
        if (i >= DEPTH.creaks) {
            const keep = new Set([`${lvl.player_start[0]},${lvl.player_start[1]}`, ...(lvl.portals ?? []).map((p) => `${p.x},${p.y}`)]);
            for (let y = 1; y < map.length - 1; y++) for (let x = 1; x < map[0].length - 1; x++) if (map[y][x] === FLOOR && !keep.has(`${x},${y}`) && hash(x + i * 31, y + i * 17) < CREAK_SHARE) creaks.add(`${x},${y}`);
        }
        const start = fromPortal ? [fromPortal.x, fromPortal.y] : lvl.player_start;
        player.x = start[0]; player.y = start[1]; player.px = player.x * TILE; player.py = player.y * TILE;
        player.carrying = null;
        player.hasKey = st.hasKey; player.alive = true; player.dir = 'down'; player.hidden = false;
        treasureTotal = lvl.map.flat().filter((t) => t === TREASURE).length;
        treasureFound = st.treasureFound; levelScore = st.levelScore; levelAlarmed = st.alarmed; levelSpotted = st.spotted ?? st.alarmed;
        if (mods.size && !resume) {
            for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) { if (mod('no_gun') && map[y][x] === GUN) map[y][x] = FLOOR; if (mod('no_hiding') && map[y][x] === HIDE) map[y][x] = FLOOR; }
            if (mod('extra_guard') && st.guards.length) { const g0 = st.guards[0]; const extra = freshGuard({ patrol: g0.patrol.slice().reverse(), spd: g0.spd, type: g0.type }); extra.i = 0; st.guards.push(extra); }
        }
        guards = st.guards.map((g) => ({ ...g, path: [...(g.path ?? [])] }));
        blades = st.blades.map((b) => ({ ...b })); lights = (st.lights ?? []).map((l) => ({ ...l })); bodies = st.bodies.map((b) => ({ ...b }));
        bullets = []; enemyBullets = []; stones = []; reinforcements = []; alarmUntil = -1; muzzle = 0;
        if (!resume && !mod('no_stones')) player.stones = Math.min(MAX_STONES, player.stones + 1);
        if (mod('no_stones')) player.stones = 0;
        grenades = []; chestTimer = 0; chestAt = null; powerOutUntil = 0; fuseArmed = true; papersCheck = null;
        onPortal = true;
        dizzy = 0; lastTile = [player.x, player.y]; trippedAt = -1;
        if (!resume) { runStart = now(); runReported = false; message = ''; }
        visited.add(i);
        levelSpan.textContent = lvl.number;
        particles = []; popups = []; ripples = [];
        phase = 'playing';
    }

    function saveCampaign() {
        try {
            if (phase !== 'dead') saveState(); // a death has already decided what the room keeps
            const snapshot = { v: 2, campaignId, difficulty, score, lives, levelIndex, kills, completed: [...completed], visited: [...visited], objectivesDone: [...objectivesDone.entries()].map(([k, v]) => [k, [...v]]), levelStates: [...levelStates.entries()], gun: player.gun, ammo: player.ammo, stones: player.stones, disguised: player.disguised, roomStars: [...roomStars.entries()], lockdown, stats, grenades: player.grenades, vest: player.vest, code: player.code, dailyDate, mods: [...mods], savedAt: Date.now() };
            localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
            hasSave = true;
            pushSave(snapshot);
        } catch { /* storage unavailable */ }
    }
    function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch {} hasSave = false; if (api.save) { clearTimeout(pushTimer); fetch(api.save, { method: 'DELETE', headers: serverHeaders() }).catch(() => {}); } }
    function resumeCampaign() {
        roomCardName = ''; // show the room card again when play begins
        let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch {}
        if (!d || d.v !== 2 || d.levelIndex >= levels.length) { clearSave(); return false; }
        ensureAudio();
        campaignId = d.campaignId; difficulty = DIFFICULTY[d.difficulty] ? d.difficulty : 'normal'; score = d.score; lives = d.lives; kills = d.kills ?? 0;
        completed = new Set(d.completed); visited = new Set(d.visited); objectivesDone = new Map(d.objectivesDone.map(([k, v]) => [k, new Set(v)]));
        levelStates = new Map(d.levelStates); player.gun = d.gun; player.ammo = d.ammo; player.stones = d.stones ?? 3; player.disguised = !!d.disguised; roomStars = new Map(d.roomStars ?? []); player.grenades = d.grenades ?? 0; player.vest = !!d.vest; player.code = !!d.code; dailyDate = d.dailyDate ?? null; mods = new Set(d.mods ?? []); lockdown = !!d.lockdown; stats = d.stats ?? { alarms: 0, stones: 0, livesLost: 0, timeMs: 0, bodiesHidden: 0 };
        levelIndex = d.levelIndex;
        const target = completed.has(levelIndex) ? nextTarget() : levelIndex;
        loadLevel(target === -1 ? levelIndex : target, { resume: true });
        message = 'Campaign resumed.';
        return true;
    }
    // ?level=N starts a new campaign in that room (used by the editor's play-test link)
    const startAt = (() => { const n = +new URLSearchParams(location.search).get('level'); const i = levels.findIndex((l) => l.number === n); return i >= 0 ? i : 0; })();
    function startCampaign({ dailyRun = false } = {}) {
        roomCardName = ''; // show the room card again when play begins
        clearSave();
        mods = new Set(dailyRun && daily ? daily.modifiers.map((m) => m.key) : []); dailyDate = dailyRun && daily ? daily.date : null;
        if (dailyRun) difficulty = 'normal';
        score = 0; lives = diff().lives; completed = new Set(); visited = new Set(); levelStates = new Map(); objectivesDone = new Map(); kills = 0; player.gun = false; player.ammo = 0; player.stones = 3; player.disguised = false; player.grenades = 0; player.vest = false; player.code = false; roomStars = new Map(); clearSummary = null; lockdown = false; earned = []; resultPosted = false; stats = { alarms: 0, stones: 0, livesLost: 0, timeMs: 0, bodiesHidden: 0 };
        campaignId = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`.slice(0, 36));
        if (mod('fragile')) lives = 1;
        if (mod('lockdown_start')) lockdown = true;
        loadLevel(startAt);
        if (dailyRun) { message = `Daily challenge: ${daily.title}`; showHint('daily'); }
    }

    async function reportRun(outcome) {
        if (runReported) return;
        runReported = true;
        const payload = { level_id: levels[levelIndex].id, player_name: nameInput.value, outcome, time_ms: Math.round(elapsedMs()), score: levelScore, stars: outcome === 'completed' ? (clearSummary?.stars ?? null) : null, campaign: campaignId, difficulty };
        try {
            const res = await fetch(api.runs, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': api.csrf }, body: JSON.stringify(payload) });
            stats.timeMs += payload.time_ms;
            if (!res.ok) return;
            const body = await res.json();
            if (outcome === 'completed') message += `\nTime ${(payload.time_ms / 1000).toFixed(2)}s` + (body.is_personal_best ? ' — fastest ever on this room!' : ` (record ${(body.best_time_ms / 1000).toFixed(2)}s)`);
        } catch { /* leaderboard is optional */ }
    }

    const doneSet = (i) => { if (!objectivesDone.has(i)) objectivesDone.set(i, new Set()); return objectivesDone.get(i); };
    const isDone = (i, id) => doneSet(i).has(id);
    function markObjective(id, { silent = false } = {}) {
        const obj = (levels[levelIndex].objectives ?? []).find((o) => o.id === id);
        if (!obj || isDone(levelIndex, id)) return;
        doneSet(levelIndex).add(id); levelScore += obj.points; score += obj.points;
        if (!silent) { popup(`${obj.label} +${obj.points}`, player.px + 16, player.py - 16, '#9fffa0'); }
    }
    function missingRequired() { const out = []; levels.forEach((l, i) => (l.objectives ?? []).forEach((o) => { if (o.required && !isDone(i, o.id)) out.push({ level: i, obj: o }); })); if (lockdown) out.push({ level: 0, obj: { id: 'gate', label: 'Escape through the castle gate', required: true } }); return out; }
    async function postResult(outcome) {
        if (resultPosted || !api.campaigns) return;
        resultPosted = true;
        const allGold = levels.every((l, i) => !(l.objectives ?? []).some((o) => o.id === 'all_gold') || isDone(i, 'all_gold'));
        const allPrisoners = levels.every((l, i) => !(l.objectives ?? []).some((o) => o.id === 'prisoner') || isDone(i, 'prisoner'));
        const payload = { campaign: campaignId, player_name: nameInput.value, difficulty, daily: dailyDate, outcome, score: Math.max(0, score), time_ms: Math.round(stats.timeMs + (phase === 'won' ? elapsedMs() : 0)), kills, alarms: stats.alarms, lives_lost: stats.livesLost, stones: stats.stones, rooms_cleared: completed.size, rooms_total: levels.length, all_gold: allGold, all_prisoners: allPrisoners, disguised_at_end: player.disguised, bodies_hidden: stats.bodiesHidden || 0 };
        try {
            const res = await fetch(api.campaigns, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': api.csrf }, body: JSON.stringify(payload) });
            if (res.ok) { const body = await res.json(); earned = body.earned ?? []; if (earned.length) playSound('plans'); }
        } catch { /* achievements are optional */ }
    }
    function nextTarget() {
        for (let k = 1; k <= levels.length; k++) { const j = (levelIndex + k) % levels.length; if (!completed.has(j)) return j; }
        const miss = missingRequired(); return miss.length ? (miss[0].obj.id === 'gate' ? levelIndex : miss[0].level) : -1;
    }
    function bestLine(sum) {
        const t = (ms) => `${(ms / 1000).toFixed(1)}s`;
        if (sum.newRecord) return `Castle record! Previous best ${t(sum.record)}`;
        const mine = sum.previous === null ? 'First clear' : sum.newBest ? `New best (was ${t(sum.previous)})` : `Your best ${t(sum.previous)}`;
        return sum.record === null ? mine : `${mine}   ·   Castle record ${t(sum.record)}`;
    }
    function completeLevel() {
        levelScore += LEVEL_BONUS; score += LEVEL_BONUS;
        if (treasureFound === treasureTotal && treasureTotal > 0) markObjective('all_gold', { silent: true });
        if (!levelAlarmed) markObjective('no_alarm', { silent: true });
        if (!levelSpotted) { levelScore += GHOST_POINTS; score += GHOST_POINTS; stats.ghosts = (stats.ghosts || 0) + 1; popup(`Ghost! +${GHOST_POINTS}`, player.px + 16, player.py - 36, '#c8f0ff'); }
        {
            const allGold = treasureTotal === 0 || treasureFound === treasureTotal;
            const stars = 1 + (allGold ? 1 : 0) + (levelAlarmed ? 0 : 1);
            roomStars.set(levelIndex, Math.max(stars, roomStars.get(levelIndex) ?? 0));
            const ms = Math.round(elapsedMs()), previous = myBest(levelIndex), record = castleRecord(levelIndex);
            clearSummary = { stars, time: ms / 1000, gold: `${treasureFound}/${treasureTotal}`, alarm: levelAlarmed, ghost: !levelSpotted, allGold, newBest: ms < previous, previous: previous === Infinity ? null : previous, record, newRecord: record !== null && ms < record };
            noteBest(levelIndex, ms);
            if (clearSummary.newRecord) { score += RECORD_POINTS; levelScore += RECORD_POINTS; popup(`Castle record! +${RECORD_POINTS}`, player.px + 16, player.py - 20, '#ffe066'); }
            else if (clearSummary.newBest && clearSummary.previous !== null) popup('New best time!', player.px + 16, player.py - 20, '#ffe066');
        }
        const earned = (levels[levelIndex].objectives ?? []).filter((o) => isDone(levelIndex, o.id)).map((o) => o.label);
        message = `Room clear! +${LEVEL_BONUS}` + (earned.length ? `\nObjectives: ${earned.join(', ')}` : '');
        player.alive = false; completed.add(levelIndex); saveState();
        playSound('win'); spawnParticles(player.px + 16, player.py + 16, 30, '#6c9be0', 90);
        reportRun('completed');
        const miss = missingRequired();
        { phase = 'levelclear'; saveCampaign(); if (completed.size === levels.length && miss.length) message += `\nStill needed: ${miss[0].obj.label} (${levels[miss[0].level].name})`; }
    }
    function caught() { die('Caught by a guard!'); }
    function die(reason) {
        message = reason;
        player.alive = false; flash = 0.4; shake = 0.4; deathAt = time;
        lives -= 1; stats.livesLost++;
        if (diff().keepLoot && lives > 0) {
            // easy: the room keeps what you have done; only the guards go back to their posts
            saveState();
            const st = levelStates.get(levelIndex);
            st.guards = st.guards.map((g) => freshGuard({ patrol: g.patrol, spd: g.spd, type: g.type }));
        } else {
            score -= levelScore; // gold respawns with the room, so give it back
            levelStates.delete(levelIndex);
        }
        spawnParticles(player.px + 16, player.py + 16, 20, '#ff4040', 80);
        reportRun('caught');
        if (lives <= 0) { phase = 'gameover'; playSound('gameover'); clearSave(); postResult('failed'); } else { phase = 'dead'; playSound('caught'); saveCampaign(); }
    }
    function travel(portal) {
        saveState();
        const dest = levelByNumber.get(portal.to_level);
        const back = (levels[dest].portals ?? []).find((p) => p.id === portal.id) ?? null;
        playSound('portal');
        enterRoom(dest, back, `Entered ${levels[dest].name}`);
        saveCampaign();
    }
    function enterRoom(dest, at, note) {
        loadLevel(dest, { fromPortal: at, resume: levelStates.has(dest) });
        runStart = now(); runReported = false; // each room's timer restarts on entry
        message = note;
        popup(levels[dest].name, player.px + 16, player.py - 6, '#9fd0ff');
    }
    const exitOf = (i) => { const m = levelStates.get(i)?.map ?? levels[i].map; for (let y = 0; y < m.length; y++) for (let x = 0; x < m[0].length; x++) if (m[y][x] === EXIT) return [x, y]; return levels[i].player_start; };
    const atEntrance = () => player.x === levels[levelIndex].player_start[0] && player.y === levels[levelIndex].player_start[1];
    function goBackUpstairs() {
        const dest = levelIndex - 1; if (dest < 0) return;
        saveState(); playSound('portal');
        const ex = exitOf(dest);
        enterRoom(dest, { x: ex[0], y: ex[1] }, `Back up the stairs to ${levels[dest].name}`);
        saveCampaign();
    }
    function escapeThroughGate() {
        if (!lockdown || !isDone(levelByNumber.get(levels.find((l) => (l.objectives ?? []).some((o) => o.id === 'plans'))?.number ?? -1) ?? -1, 'plans')) { message = 'The gate is barred. Come back with the war plans.'; return; }
        message = 'You slip out through the gate with the plans!';
        player.alive = false; phase = 'won'; clearSave(); playSound('win'); spawnParticles(player.px + 16, player.py + 16, 40, '#ffe066', 100);
        postResult('escaped');
    }
    function fallThroughTrapdoor() {
        const cur = levels[levelIndex];
        let dest = levels.findIndex((l) => l.castle_x === cur.castle_x && l.castle_y === cur.castle_y + 1);
        if (dest === -1) { let best = -1, by = -1; levels.forEach((l, i) => { if (i !== levelIndex && l.castle_y > by) { by = l.castle_y; best = i; } }); dest = best; }
        if (dest === -1) return;
        map[player.y][player.x] = PIT; // the trapdoor stays open behind you
        saveState(); playSound('fall'); shake = 0.5;
        const start = levels[dest].player_start;
        enterRoom(dest, { x: start[0], y: start[1] }, `Fell through a trapdoor into ${levels[dest].name}!`);
        onPortal = true;
    }
    function alertAllGuards() {
        for (const g of guards) { g.state = 'alert'; g.wait = 0; g.lastSeen = { x: player.x, y: player.y, time: now() }; g.alertAt = g.alertAt ?? time; const gx = Math.floor((g.px + TILE / 2) / TILE), gy = Math.floor((g.py + TILE / 2) / TILE); const path = astar(gx, gy, player.x, player.y); if (path && path.length > 1) { g.path = path; g.pathIdx = 1; } }
    }
    // The alarm: every guard in the room converges on you, and guards from
    // the rooms connected to this one (portals, and the stairs up and down)
    // come running through those entrances. They leave their own rooms.
    function raiseAlarm(reason) {
        alertAllGuards();
        if (alarmUntil > time) { alarmUntil = time + ALARM_TIME; return; }
        playSound('alarm'); message = reason; flash = 0.2; levelAlarmed = true; levelSpotted = true; stats.alarms++;
        alarmUntil = time + ALARM_TIME; sirenNext = time + 1.2;
        const entrances = [];
        for (const p of portals) entrances.push({ room: levelByNumber.get(p.to_level), at: [p.x, p.y] });
        if (levelIndex > 0) entrances.push({ room: levelIndex - 1, at: levels[levelIndex].player_start });
        if (levelIndex + 1 < levels.length) { let exit = null; map.forEach((r, y) => r.forEach((t, x) => { if (t === EXIT) exit = [x, y]; })); if (exit) entrances.push({ room: levelIndex + 1, at: exit }); }
        let n = 0;
        for (const e of entrances) {
            if (n >= diff().reinforcements) break;
            const st = roomState(e.room);
            if (!st.guards.length) continue;
            const g = st.guards.shift(); // that guard is now gone from its own room
            reinforcements.push({ due: time + 1.5 + n * 1.4, at: e.at, spd: Math.max(1.4, g.spd), from: levels[e.room].name });
            n++;
        }
        if (n) popup('Reinforcements are coming!', player.px + 16, player.py - 28, '#ff6060');
    }
    function spawnReinforcements() {
        while (reinforcements.length && reinforcements[0].due <= time) {
            const r = reinforcements.shift();
            const g = { ...freshGuard({ patrol: [r.at, r.at], spd: r.spd }), state: 'alert', alertAt: time, lastSeen: { x: player.x, y: player.y, time: now() } };
            const path = astar(r.at[0], r.at[1], player.x, player.y); if (path && path.length > 1) { g.path = path; g.pathIdx = 1; }
            guards.push(g); playSound('reinforce');
            popup(`Guard from ${r.from}!`, r.at[0] * TILE + 16, r.at[1] * TILE - 6, '#ff6060');
            spawnParticles(r.at[0] * TILE + 16, r.at[1] * TILE + 16, 10, '#ff6060', 40);
        }
    }

    // ---- suspicion -------------------------------------------------------
    // A guard that hears something goes to look, stands there turning for a
    // while, then walks back to its patrol. Seeing you turns it to alert.
    function investigate(g, x, y) {
        if (g.state === 'alert') return;
        if (g.state === 'calm') say(g, 'suspicious');
        const gx = Math.floor((g.px + TILE / 2) / TILE), gy = Math.floor((g.py + TILE / 2) / TILE);
        const path = astar(gx, gy, x, y);
        g.state = 'suspicious'; g.wait = 0; g.look = 0; g.target = [x, y];
        if (path && path.length > 1) { g.path = path; g.pathIdx = 1; } else { g.path = []; g.pathIdx = 0; g.look = INVESTIGATE_LOOK; }
    }
    function returnToPatrol(g) {
        say(g, 'calm');
        g.state = 'calm'; g.path = []; g.pathIdx = 0; g.alertAt = null; g.look = 0;
        let best = 0, bd = Infinity; g.patrol.forEach((p, i) => { const dd = Math.hypot(p[0] * TILE - g.px, p[1] * TILE - g.py); if (dd < bd) { bd = dd; best = i; } }); g.i = best;
    }
    function noiseAt(x, y, radius, { alertDogs = true } = {}) {
        ripples.push({ x: x * TILE + 16, y: y * TILE + 16, r: radius, born: time });
        for (const g of guards) {
            const d = Math.hypot(g.px + 16 - (x * TILE + 16), g.py + 16 - (y * TILE + 16));
            const gt = GUARD_TYPES[g.type ?? 'guard'];
            if (d > radius * gt.hearing) continue;
            if (g.type === 'dog' && alertDogs) { g.state = 'alert'; g.lastSeen = { x, y, time: now() }; g.path = []; continue; }
            if (g.state === 'calm' || g.state === 'suspicious') { if (g.state === 'calm') playSoundAt('huh', g.px); investigate(g, x, y); }
        }
    }
    function throwStone() {
        if (phase !== 'playing' || player.stones <= 0) { if (phase === 'playing') message = 'No stones left. You find one in each new room.'; return; }
        player.stones--; stats.stones++;
        const a = DIR_ANGLE[player.dir]; const dx = Math.round(Math.cos(a)), dy = Math.round(Math.sin(a));
        let tx = player.x, ty = player.y;
        for (let i = 0; i < STONE_RANGE; i++) { const nx = tx + dx, ny = ty + dy; const t = tileAt(nx, ny); if (t === WALL || t === CRACKED || (t === DOOR && !player.hasKey)) break; tx = nx; ty = ny; }
        stones.push({ x0: player.px + 16, y0: player.py + 16, x1: tx * TILE + 16, y1: ty * TILE + 16, t: 0, dur: 0.45, tx, ty });
        player.hidden = false;
    }
    function throwGrenade() {
        if (phase !== 'playing') return;
        if (player.carrying) { message = 'Your hands are full. Drop the body first (E).'; return; }
        if (player.grenades <= 0) { message = 'No grenades. Supply chests sometimes hold them.'; return; }
        player.grenades--;
        const a = DIR_ANGLE[player.dir]; const dx = Math.round(Math.cos(a)), dy = Math.round(Math.sin(a));
        let tx = player.x, ty = player.y;
        for (let i = 0; i < GRENADE_RANGE; i++) { const nx = tx + dx, ny = ty + dy; const t = tileAt(nx, ny); if (t === WALL || t === CRACKED || (t === DOOR && !player.hasKey)) break; tx = nx; ty = ny; }
        grenades.push({ x0: player.px + 16, y0: player.py + 16, x1: tx * TILE + 16, y1: ty * TILE + 16, t: 0, dur: 0.45, fuse: GRENADE_FUSE, tx, ty });
        player.hidden = false;
    }
    // Pulling the fuse blacks the room out for a while. The nearest guard that
    // is not already hunting you walks over to see what happened.
    function cutPower() {
        powerOutUntil = time + POWER_OUT; playSound('clink'); flash = 0.15;
        message = `Power cut! The room is dark for ${POWER_OUT} seconds.`; popup('Lights out', player.px + 16, player.py - 8, '#cfe6ff');
        let nearest = null, best = Infinity;
        for (const g of guards) { if (g.state === 'alert') continue; const d = Math.hypot(g.px - player.px, g.py - player.py); if (d < best) { best = d; nearest = g; } }
        if (nearest) { investigate(nearest, player.x, player.y); nearest.say = { text: 'Who cut the lights?', until: time + 2.2 }; }
    }
    function breakLight(l) { l.broken = true; l.notice = 0; playSoundAt('clink', l.x); spawnParticles(l.x, l.y, 14, '#cfe6ff', 90); popup('Lamp out', l.x, l.y - 12, '#cfe6ff'); message = 'You shot out the searchlight.'; }
    function explode(cx, cy) {
        for (const l of lights) { if (!l.broken && Math.hypot(l.x - cx, l.y - cy) <= GRENADE_RADIUS) breakLight(l); }
        playSoundAt('boom', cx); shake = 0.6; flash = 0.25; spawnParticles(cx, cy, 40, '#ffb040', 160); spawnParticles(cx, cy, 20, '#555', 60);
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
            const t = map[y][x]; if (t !== CRACKED) continue;
            if (Math.hypot(x * TILE + 16 - cx, y * TILE + 16 - cy) <= GRENADE_RADIUS + 8) { map[y][x] = FLOOR; spawnParticles(x * TILE + 16, y * TILE + 16, 14, '#8a8a96', 80); popup('The wall gives way!', x * TILE + 16, y * TILE - 6, '#ffd080'); }
        }
        for (let k = guards.length - 1; k >= 0; k--) { const g = guards[k]; if (Math.hypot(g.px + 16 - cx, g.py + 16 - cy) <= GRENADE_RADIUS) { guards.splice(k, 1); bodies.push({ px: g.px, py: g.py, dir: g.dir, type: g.type, born: time }); kills++; score += KILL_POINTS; levelScore += KILL_POINTS; popup(`+${KILL_POINTS}`, g.px + 16, g.py - 6, '#ff8080'); } }
        if (player.disguised) { player.disguised = false; message = 'Your cover is blown!'; }
        noiseAt(Math.floor(cx / TILE), Math.floor(cy / TILE), SHOT_NOISE);
        raiseAlarm('An explosion rocks the castle!');
        if (player.alive && Math.hypot(player.px + 16 - cx, player.py + 16 - cy) <= GRENADE_RADIUS) die('Caught in your own blast!');
    }
    function updateGrenades(dt) {
        grenades = grenades.filter((gr) => {
            gr.t += dt;
            if (gr.t < gr.dur) return true;
            if (gr.t === gr.dur + 0) { /* landed */ }
            gr.fuse -= dt;
            if (gr.fuse > 0) return true;
            explode(gr.x1, gr.y1);
            return false;
        });
    }
    function updateStones(dt) {
        stones = stones.filter((st) => {
            st.t += dt;
            if (st.t < st.dur) return true;
            playSoundAt('clink', st.x1); spawnParticles(st.x1, st.y1, 5, '#bbb', 30); popup('clink', st.x1, st.y1 - 10, '#bbb');
            noiseAt(st.tx, st.ty, STONE_NOISE, { alertDogs: false });
            return false;
        });
    }
    function showHint(key) {
        if (hintsSeen.has(key) || !HINTS[key]) return false;
        hintsSeen.add(key); try { localStorage.setItem('woolfie.hints', JSON.stringify([...hintsSeen])); } catch {}
        hint = { key, text: HINTS[key], at: time, until: time + (URGENT_HINTS.includes(key) ? 4.5 : 7) };
        return true;
    }
    function tileNear(types, r = 2) { for (let y = player.y - r; y <= player.y + r; y++) for (let x = player.x - r; x <= player.x + r; x++) if (types.includes(tileAt(x, y))) return true; return false; }
    function checkHints() {
        const urgent = [['aim', () => guards.some((g) => g.state === 'alert' && g.aimTimer > 0)], ['lockdown', () => lockdown]];
        for (const [k, cond] of urgent) if (!hintsSeen.has(k) && cond()) { showHint(k); return; }
        if (hint && hint.until > time) return;
        const checks = [
            ['suspicious', () => guards.some((g) => g.state === 'suspicious')],
            ['body', () => !!nearBody() || !!player.carrying],
            ['gun', () => player.gun],
            ['meter', () => guards.some((g) => g.state !== 'alert' && (g.notice ?? 0) > 0.15)],
            ['start', () => true],
            ['stairs', () => levelIndex > 0],
            ['trap', () => tileNear([SPIKES, TRIPWIRE, GAS, CRUMBLE, TRAPDOOR])],
            ['crates', () => tileNear([HIDE])],
            ['portal', () => tileNear([PORTAL], 3)],
            ['chest', () => tileNear([CHEST], 3)],
            ['knockout', () => !player.carrying && guards.some((g) => g.type !== 'dog' && g.state !== 'alert' && Math.hypot(g.px - player.px, g.py - player.py) < TILE * 3.5)],
            ['fuse', () => tileNear([FUSE], 3)],
            ['light', () => lights.some((l) => !l.broken && Math.hypot(l.x - player.px - 16, l.y - player.py - 16) < TILE * 7)],
            ['stone', () => player.stones > 0 && guards.some((g) => g.state === 'calm' && Math.hypot(g.px - player.px, g.py - player.py) < TILE * 6)],
        ];
        for (const [k, cond] of checks) if (!hintsSeen.has(k) && cond()) { showHint(k); return; }
    }
    function nearBody() { return bodies.find((b) => !b.hidden && Math.hypot(b.px - player.px, b.py - player.py) < 20) ?? null; }
    const canStrip = (b) => b && !player.disguised && !b.stripped && b.type !== 'dog';
    const roomHasPlans = () => map.some((row) => row.includes(PLANS));
    const needsCode = () => !player.code && roomHasPlans();
    // An officer close enough to reach: just outside the arm's length at which he would notice you.
    function pickpocketTarget() {
        if (!needsCode() || player.carrying) return null;
        return guards.find((g) => g.type === 'officer' && g.state !== 'alert' && Math.hypot(g.px - player.px, g.py - player.py) < 46) ?? null;
    }
    function pickpocket(g) {
        let a = Math.atan2(player.py - g.py, player.px - g.px) - DIR_ANGLE[g.dir]; a = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(a) < Math.PI * 0.6) {
            g.state = 'alert'; g.alertAt = time; g.notice = 1; g.lastSeen = { x: player.x, y: player.y, time: now() }; say(g, 'alert'); playSoundAt('alert', g.px);
            message = 'The officer catches your hand! Reach from behind him.';
            return;
        }
        player.code = true; playSound('pickup'); popup('Combination!', player.px + 16, player.py - 8, '#fff3a8');
        message = 'You lift the safe combination from the officer\'s pocket.';
    }
    // A guard you are standing right behind, who has not noticed you. Dogs cannot be knocked out.
    /** True when the player stands outside the front half of a guard's view. */
    function behindGuard(g) { let a = Math.atan2(player.py - g.py, player.px - g.px) - DIR_ANGLE[g.dir]; a = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(a) >= KO_REAR; }
    function canKnockOut(g, reach = KO_REACH) { return g.type !== 'dog' && g.state !== 'alert' && Math.hypot(g.px - player.px, g.py - player.py) <= reach; }
    function knockoutTarget() {
        if (player.carrying) return null;
        const ready = guards.filter((g) => canKnockOut(g) && behindGuard(g)).sort((a, b) => Math.hypot(a.px - player.px, a.py - player.py) - Math.hypot(b.px - player.px, b.py - player.py))[0];
        if (ready) { koGrace = { g: ready, until: time + KO_GRACE }; return ready; }
        // Forgive a guard who turned round in the instant before the key press.
        if (koGrace && time < koGrace.until && guards.includes(koGrace.g) && canKnockOut(koGrace.g, KO_REACH * 1.25)) return koGrace.g;
        return null;
    }
    /** A guard close enough to take down but facing the player, used to explain why E did nothing. */
    function guardFacingClose() { return player.carrying ? null : guards.find((g) => canKnockOut(g) && !behindGuard(g)) ?? null; }
    // Knocked-out guards are bodies that keep their guard, so they can wake up again.
    function knockOut(g) {
        guards.splice(guards.indexOf(g), 1); koGrace = null;
        bodies.push({ px: g.px, py: g.py, dir: g.dir, type: g.type, born: time, guard: { ...g, say: null }, sleep: KO_TIME });
        score += KO_POINTS; levelScore += KO_POINTS; stats.knockouts = (stats.knockouts || 0) + 1; playSound('hide'); shake = 0.1;
        popup(`Knocked out +${KO_POINTS}`, g.px + 16, g.py - 6, '#9fd0ff');
        message = 'Out cold. Hide him behind crates before he wakes or someone finds him.';
    }
    function wakeSleepers(dt) {
        for (let i = bodies.length - 1; i >= 0; i--) {
            const b = bodies[i]; if (!b.guard || b.hidden) continue;
            b.sleep -= dt; if (b.sleep > 0) continue;
            bodies.splice(i, 1);
            const g = { ...b.guard, px: b.px, py: b.py, state: 'calm', notice: 0, aimTimer: 0, target: null };
            guards.push(g); investigate(g, Math.floor((b.px + 16) / TILE), Math.floor((b.py + 16) / TILE));
            g.say = { text: b.stripped ? 'My uniform!' : 'Ugh... my head!', until: time + 2.2 }; playSoundAt('huh', g.px);
            if (b.stripped && player.disguised) { player.disguised = false; message = 'The guard woke up and missed his uniform. Your disguise is blown!'; }
        }
    }
    function passPapers() {
        const g = papersCheck.g; papersCheck = null; g.papersAt = time; g.say = { text: 'Carry on.', until: time + 1.8 };
        score += PAPERS_POINTS; levelScore += PAPERS_POINTS; playSound('pickup'); popup(`Papers ✓ +${PAPERS_POINTS}`, player.px + 16, player.py - 8, '#9fd0ff');
        message = 'The officer waves you through. He will not look at you twice for a while.';
    }
    function failPapers(why) {
        const g = papersCheck.g; papersCheck = null; g.papersAt = time;
        g.state = 'alert'; g.alertAt = time; g.notice = 1; g.lastSeen = { x: player.x, y: player.y, time: now() }; say(g, 'alert'); playSoundAt('alert', g.px);
        raiseAlarm(why);
    }
    /** What pressing E would do right now, for the prompt above the player (mirrors interact()). */
    function interactLabel() {
        if (papersCheck) return 'Show papers';
        if (player.carrying) return 'Drop body';
        if (pickpocketTarget()) return 'Pickpocket';
        if (knockoutTarget()) return 'Knock out';
        const b = nearBody(); if (!b) return null;
        if (b.type === 'officer' && needsCode()) return 'Search';
        return canStrip(b) ? 'Take uniform' : 'Carry body';
    }
    function interact() {
        if (phase !== 'playing') return;
        if (papersCheck) { passPapers(); return; }
        if (player.carrying) { dropBody(); return; }
        const officer = pickpocketTarget(); if (officer) { pickpocket(officer); return; }
        const sleeper = knockoutTarget(); if (sleeper) { knockOut(sleeper); return; }
        const b = nearBody();
        if (!b) { const facing = guardFacingClose(); if (facing) { message = facing.type === 'dog' ? 'Dogs cannot be knocked out. Lure them away with a stone.' : 'He can see you. Get behind him first.'; } return; }
        if (b.type === 'officer' && needsCode()) { player.code = true; playSound('pickup'); popup('Combination!', player.px + 16, player.py - 8, '#fff3a8'); message = 'You find the safe combination in the officer\'s coat.'; return; }
        if (canStrip(b)) { takeUniform(); return; }
        bodies.splice(bodies.indexOf(b), 1); player.carrying = b; playSound('uniform');
        message = 'You heave the body onto your shoulder. You move slowly and cannot fire. Drop it on crates to hide it.';
    }
    function dropBody() {
        const b = player.carrying; if (!b) return;
        player.carrying = null; b.px = player.px; b.py = player.py; b.born = time - 1;
        if (tileAt(player.x, player.y) === HIDE) {
            b.hidden = true; stats.bodiesHidden = (stats.bodiesHidden || 0) + 1;
            message = 'You stuff the body behind the crates. Nobody will find it there.'; popup('Hidden', player.px + 16, player.py - 6, '#9fd0ff');
        } else message = 'You put the body down.';
        bodies.push(b); playSound('hide');
    }
    function takeUniform() {
        if (phase !== 'playing' || player.disguised) return;
        const b = bodies.find((q) => canStrip(q) && !q.hidden && Math.hypot(q.px - player.px, q.py - player.py) < 20); if (!b) return;
        b.stripped = true; player.disguised = true; playSound('uniform');
        message = 'You put on the uniform. Guards will only notice you up close; dogs are not fooled. An officer who sees you will ask for papers: press E quickly. Firing blows your cover.';
        popup('Disguised', player.px + 16, player.py - 6, '#9fd0ff');
    }

    // ---- gun -----------------------------------------------------------
    function fire() {
        if (phase !== 'playing' || !player.gun) return;
        if (player.carrying) { message = 'Your hands are full. Drop the body first (E).'; return; }
        if (player.ammo <= 0) { playSound('empty'); message = 'Click. Out of ammo.'; return; }
        player.ammo--; muzzle = 0.08; playSound('shoot'); shake = 0.15;
        const a = DIR_ANGLE[player.dir];
        bullets.push({ x: player.px + 16 + Math.cos(a) * 12, y: player.py + 16 + Math.sin(a) * 12, vx: Math.cos(a) * BULLET_SPEED, vy: Math.sin(a) * BULLET_SPEED, life: 1.2 });
        player.hidden = false;
        if (player.disguised) { player.disguised = false; message = 'Your cover is blown!'; }
        ripples.push({ x: player.px + 16, y: player.py + 16, r: SHOT_NOISE, born: time });
        for (const g of guards) if (Math.hypot(g.px - player.px, g.py - player.py) < SHOT_NOISE) { g.state = 'alert'; g.lastSeen = { x: player.x, y: player.y, time: now() }; }
        raiseAlarm('Gunshot! The whole castle heard that.');
    }
    function updateBullets(dt) {
        bullets = bullets.filter((b) => {
            b.life -= dt; if (b.life <= 0) return false;
            for (let i = 0; i < 2; i++) {
                b.x += b.vx / 2; b.y += b.vy / 2;
                const tx = Math.floor(b.x / TILE), ty = Math.floor(b.y / TILE), t = tileAt(tx, ty);
                if (t === WALL || t === CRACKED || (t === DOOR && !player.hasKey)) { spawnParticles(b.x, b.y, 5, '#ffd080', 40); return false; }
                for (const l of lights) { if (!l.broken && Math.hypot(l.x - b.x, l.y - b.y) < 12) { breakLight(l); return false; } }
                for (let k = 0; k < guards.length; k++) {
                    const g = guards[k];
                    if (Math.hypot(g.px + 16 - b.x, g.py + 16 - b.y) < 13) {
                        guards.splice(k, 1); bodies.push({ px: g.px, py: g.py, dir: g.dir, type: g.type, born: time }); kills++;
                        score += KILL_POINTS; levelScore += KILL_POINTS; playSound('hit');
                        spawnParticles(g.px + 16, g.py + 16, 16, '#c02020', 70); popup(`+${KILL_POINTS}`, g.px + 16, g.py - 6, '#ff8080');
                        return false;
                    }
                }
            }
            return true;
        });
    }

    // ---- input ---------------------------------------------------------
    function advance() {
        ensureAudio();
        if (phase === 'title' || phase === 'won' || (phase === 'gameover' && time - deathAt > 0.7)) startCampaign();
        else if (phase === 'levelclear') { const t = nextTarget(); loadLevel(t === -1 ? levelIndex : t, { resume: t === -1 || t === levelIndex || completed.has(t) }); }
        else if (phase === 'dead') { if (time - deathAt > 0.7) { loadLevel(levelIndex, { resume: levelStates.has(levelIndex) }); runStart = now(); runReported = false; message = ''; } }
        else if (phase === 'paused' || phase === 'map') togglePause();
    }
    function togglePause(mode = 'paused') {
        if (phase === 'playing') { phase = mode; pausedAt = now(); }
        else if (phase === 'paused' || phase === 'map') { runStart += now() - pausedAt; phase = 'playing'; }
    }
    const pauseMenu = document.getElementById('pauseMenu');
    function quitToTitle() { if (phase !== 'paused') return; phase = 'playing'; saveCampaign(); loadLevel(startAt); phase = 'title'; }
    if (pauseMenu) {
        const sfx = document.getElementById('volSfx'), mus = document.getElementById('volMusic');
        sfx.value = Math.round(volume.sfx * 100); mus.value = Math.round(volume.music * 100);
        const storeVolume = () => { volume.sfx = sfx.value / 100; volume.music = mus.value / 100; try { localStorage.setItem('woolfie.volume', JSON.stringify(volume)); } catch {} };
        sfx.addEventListener('input', storeVolume); mus.addEventListener('input', storeVolume);
        sfx.addEventListener('change', () => playSound('pickup'));
        pauseMenu.addEventListener('click', (e) => {
            const action = e.target.closest('[data-menu]')?.dataset.menu; if (!action) return;
            if (action === 'resume') togglePause();
            else if (action === 'restart') restartLevel();
            else if (action === 'guide') toggleAssist();
            else if (action === 'fullscreen') toggleFullscreen();
            else if (action === 'quit') quitToTitle();
            e.target.blur();
        });
    }
    let restartAskedAt = null;
    function restartLevel() { if (phase === 'title') return; if (phase === 'playing' || phase === 'paused' || phase === 'map') score -= levelScore; levelStates.delete(levelIndex); loadLevel(levelIndex); }

    restartBtn.onclick = restartLevel;
    window.addEventListener('keydown', (e) => {
        if (e.target === nameInput) return;
        const k = e.key.toLowerCase();
        if (e.target?.type === 'range' && k.startsWith('arrow')) return;
        keysPressed[k] = true;
        if (phase === 'title' && (k === '1' || k === '2' || k === '3')) { difficulty = ['easy', 'normal', 'hard'][+k - 1]; try { localStorage.setItem('woolfie.difficulty', difficulty); } catch {} return; }
        if (phase === 'title' && k === 'c' && hasSave) { resumeCampaign(); return; }
        if (phase === 'title' && k === 'd' && daily) { ensureAudio(); startCampaign({ dailyRun: true }); return; }
        if (k === ' ' || k === 'enter') { e.preventDefault(); advance(); }
        else if (k === 'p' || k === 'escape') togglePause();
        else if (k === 'h') toggleAssist();
        else if (k === 'v') toggleFullscreen();
        else if (k === 'm') { if (phase === 'playing') togglePause('map'); else if (phase === 'map') togglePause(); }
        else if (k === 'r') {
            // in play, R asks first: a stray key press should not throw away the room
            if (phase === 'playing' && time - (restartAskedAt ?? -9) > 2) { restartAskedAt = time; message = 'Press R again to restart this room.'; }
            else { restartAskedAt = null; restartLevel(); }
        }
        else if (k === 'f' || k === 'control') { e.preventDefault(); fire(); }
        else if (k === 'q') throwStone();
        else if (k === 'g') throwGrenade();
        else if (k === 'e') interact();
        if (e.key.startsWith('Arrow')) e.preventDefault();
    });
    // Full screen: the whole stage (canvas, pause menu, touch controls). Where the Fullscreen API is missing
    // (iPhone Safari) the stage is stretched over the window instead.
    const stage = document.getElementById('stage'), fsBtn = document.getElementById('fullscreenBtn');
    const isFullscreen = () => document.fullscreenElement === stage || document.webkitFullscreenElement === stage || stage.classList.contains('stage--max');
    function syncFullscreen() { const on = isFullscreen(); fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); document.body.classList.toggle('game-maximised', on); }
    function toggleFullscreen() {
        if (isFullscreen()) {
            if (stage.classList.contains('stage--max')) stage.classList.remove('stage--max');
            else (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
        } else if (stage.requestFullscreen || stage.webkitRequestFullscreen) {
            Promise.resolve((stage.requestFullscreen ?? stage.webkitRequestFullscreen).call(stage, { navigationUI: 'hide' }))
                .then(() => screen.orientation?.lock?.('landscape').catch(() => {}))
                .catch(() => { stage.classList.add('stage--max'); syncFullscreen(); });
        } else stage.classList.add('stage--max');
        syncFullscreen();
    }
    fsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); fsBtn.blur(); });
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    canvas.addEventListener('dblclick', toggleFullscreen);
    window.addEventListener('keyup', (e) => { keysPressed[e.key.toLowerCase()] = false; });
    canvas.addEventListener('pointerdown', () => { if (phase !== 'playing') advance(); });
    const dirKey = { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright' };
    // virtual joystick: drag from the centre; four-way with diagonals, like the keyboard
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    let touchSprint = false;
    function setStick(dx, dy) {
        const dead = 0.28;
        keysPressed.arrowleft = dx < -dead; keysPressed.arrowright = dx > dead; keysPressed.arrowup = dy < -dead; keysPressed.arrowdown = dy > dead;
        keysPressed.shift = touchSprint && (Math.abs(dx) > dead || Math.abs(dy) > dead);
        if (knob) knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
    }
    if (stick) {
        const move = (e) => { const r = stick.getBoundingClientRect(); let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2); const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } setStick(dx, dy); };
        stick.addEventListener('pointerdown', (e) => { e.preventDefault(); stick.setPointerCapture(e.pointerId); if (phase !== 'playing') advance(); move(e); });
        stick.addEventListener('pointermove', (e) => { if (stick.hasPointerCapture(e.pointerId)) move(e); });
        const end = (e) => { e.preventDefault(); setStick(0, 0); };
        stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    }
    document.querySelector('#touch [data-action=sprint]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); touchSprint = !touchSprint; e.currentTarget.setAttribute('aria-pressed', String(touchSprint)); });
    document.querySelector('#touch [data-action=pause]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); togglePause(); });
    document.querySelector('#touch [data-action=fire]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); if (phase !== 'playing') advance(); else fire(); });
    document.querySelector('#touch [data-action=stone]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); throwStone(); });
    document.querySelector('#touch [data-action=grenade]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); throwGrenade(); });
    document.querySelector('#touch [data-action=use]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); interact(); });
    function pollGamepad() {
        const gp = navigator.getGamepads?.()?.[0]; if (!gp) return;
        const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
        const b = (i) => !!gp.buttons[i]?.pressed;
        keysPressed.gpleft = ax < -0.5 || b(14); keysPressed.gpright = ax > 0.5 || b(15);
        keysPressed.gpup = ay < -0.5 || b(12); keysPressed.gpdown = ay > 0.5 || b(13);
        keysPressed.gpsprint = b(2) || b(5) || b(7);
        const edge = (name, pressed, fn) => { if (pressed && !gpPrev[name]) fn(); gpPrev[name] = pressed; };
        edge('a', b(0), () => { if (phase !== 'playing') advance(); else fire(); });
        edge('b', b(1), fire);
        edge('y', b(3), throwStone);
        edge('lb', b(4), throwGrenade);
        edge('x', b(2) && !(keysPressed.gpup || keysPressed.gpdown || keysPressed.gpleft || keysPressed.gpright), interact);
        edge('start', b(9), () => togglePause());
        edge('select', b(8), () => { if (phase === 'playing') togglePause('map'); else if (phase === 'map') togglePause(); });
    }

    // ---- A* & LOS ------------------------------------------------------
    function astar(sx, sy, ex, ey) {
        const cols = map[0].length, rows = map.length;
        const h = (x, y) => Math.abs(x - ex) + Math.abs(y - ey);
        const key = (x, y) => `${x},${y}`;
        const open = new Map(); const closed = new Set();
        open.set(key(sx, sy), { x: sx, y: sy, g: 0, f: h(sx, sy), came: null });
        while (open.size) {
            let best = null, bk = null;
            for (const [k, v] of open) { if (!best || v.f < best.f) { best = v; bk = k; } }
            open.delete(bk);
            const { x, y, g } = best;
            if (x === ex && y === ey) { const path = []; let cur = best; while (cur) { path.push([cur.x, cur.y]); cur = cur.came; } return path.reverse(); }
            closed.add(key(x, y));
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || !walkable(nx, ny, false, true) || closed.has(key(nx, ny))) continue;
                const ng = g + 1; const existing = open.get(key(nx, ny));
                if (!existing || ng < existing.g) open.set(key(nx, ny), { x: nx, y: ny, g: ng, f: ng + h(nx, ny), came: best });
            }
        }
        return null;
    }
    function rayBlocked(x0, y0, x1, y1) {
        let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1, err = dx + dy, x = x0, y = y0;
        while (true) {
            if (x === x1 && y === y1) return false;
            const t = tileAt(x, y); if (t === WALL || t === CRACKED || (t === DOOR && !player.hasKey)) return true;
            const e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; }
        }
    }
    function moveGuardToward(g, tx, ty) {
        const spd = g.spd * GUARD_TYPES[g.type ?? 'guard'].speed * diff().speed * (lockdown ? LOCKDOWN.speed : 1) * (mod('fast_guards') ? 1.2 : 1) * (g.state === 'alert' ? 1.35 : g.state === 'suspicious' ? 1.15 : 1);
        const dxg = tx - g.px, dyg = ty - g.py, dist = Math.hypot(dxg, dyg);
        if (dist < 2) { g.px = tx; g.py = ty; return true; }
        g.px += (dxg / dist) * Math.min(spd, dist); g.py += (dyg / dist) * Math.min(spd, dist); g.dir = dirFromVec(dxg, dyg);
        return false;
    }

    // ---- update --------------------------------------------------------
    let stepTimer = 0;
    function update(dt) {
        time += dt;
        if (flash > 0) flash -= dt; if (shake > 0) shake -= dt;
        particles = particles.filter((p) => (p.life -= dt) > 0); particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; });
        popups = popups.filter((p) => (p.life -= dt) > 0); popups.forEach((p) => { p.y -= 28 * dt; });
        pollGamepad();
        if (phase !== 'playing') return;
        if (muzzle > 0) muzzle -= dt;
        updateMusic();
        updateBullets(dt); updateStones(dt); updateGrenades(dt); spawnReinforcements();
        if (phase !== 'playing') return;
        enemyBullets = enemyBullets.filter((b) => {
            b.life -= dt; if (b.life <= 0) return false;
            for (let i = 0; i < 2; i++) {
                b.x += b.vx / 2; b.y += b.vy / 2;
                const t = tileAt(Math.floor(b.x / TILE), Math.floor(b.y / TILE));
                if (t === WALL || t === CRACKED || (t === DOOR && !player.hasKey)) { spawnParticles(b.x, b.y, 4, '#ffd080', 40); return false; }
                if (Math.hypot(player.px + 16 - b.x, player.py + 16 - b.y) < 11) { if (player.vest) { player.vest = false; playSound('hit'); flash = 0.2; shake = 0.2; message = 'The vest took the bullet!'; popup('Vest!', player.px + 16, player.py - 6, '#9fd0ff'); return false; } playSound('hit'); die('Shot by a guard!'); return false; }
            }
            return true;
        });
        if (phase !== 'playing') return;
        checkHints();
        if (alarmUntil > time && time >= sirenNext) { playSound('siren'); sirenNext = time + 1.5; }
        else if (lockdown && time >= lockdownSiren) { playSound('siren'); lockdownSiren = time + LOCKDOWN.sirenEvery; }

        let dx = 0, dy = 0;
        if (keysPressed['w'] || keysPressed['arrowup'] || keysPressed.gpup) dy = -1;
        if (keysPressed['s'] || keysPressed['arrowdown'] || keysPressed.gpdown) dy = 1;
        if (keysPressed['a'] || keysPressed['arrowleft'] || keysPressed.gpleft) dx = -1;
        if (keysPressed['d'] || keysPressed['arrowright'] || keysPressed.gpright) dx = 1;
        if (dizzy > 0) { dizzy -= dt; dx = -dx; dy = -dy; }
        player.sprinting = !!(keysPressed['shift'] || keysPressed.gpsprint) && (dx || dy) && !player.carrying;
        const speed = player.carrying ? WALK_SPEED * CARRY_SPEED : player.sprinting ? SPRINT_SPEED : WALK_SPEED;

        let moving = false;
        if (dx || dy) {
            moving = true; player.dir = dirFromVec(dx, dy);
            const n = dx && dy ? Math.SQRT1_2 : 1;
            for (const [mx, my] of [[dx * n, dy * n], [dx, 0], [0, dy]]) {
                if (!mx && !my) continue;
                const nx = player.px + mx * speed, ny = player.py + my * speed;
                const tx = Math.floor((nx + TILE / 2) / TILE), ty = Math.floor((ny + TILE / 2) / TILE);
                if (walkable(tx, ty, true) && (tileAt(tx, ty) !== DOOR || player.hasKey)) { player.px = nx; player.py = ny; player.x = tx; player.y = ty; break; }
            }
        }
        if (moving) {
            player.frameTimer += dt * (player.sprinting ? 1.6 : 1);
            if (player.sprinting && (dustTimer -= dt) <= 0) { dustTimer = 0.07; spawnParticles(player.px + 16, player.py + 29, 2, 'rgba(170,160,140,0.6)', 22); }
            if (player.frameTimer > 0.12) { player.frameTimer = 0; player.frameIdx = (player.frameIdx + 1) % 4; }
            stepTimer += dt; if (stepTimer > (player.sprinting ? 0.18 : 0.3)) { stepTimer = 0; playSound('step'); }
        } else { player.frameIdx = 0; player.frameTimer = 0; }

        const pcx = player.px + TILE / 2, pcy = player.py + TILE / 2;
        const here = tileAt(player.x, player.y);
        const wasHidden = player.hidden; player.hidden = here === HIDE && !moving;
        if (player.hidden && !wasHidden) { playSound('hide'); message = 'Hidden in the crates.'; }
        if (here === KEY) { player.hasKey = true; map[player.y][player.x] = FLOOR; message = 'Got the key! Doors are open.'; playSound('pickup'); playSound('door'); popup('Key!', player.px + 16, player.py - 4); spawnParticles(player.px + 16, player.py + 16, 14, '#ffd23a'); doorsOpenedAt = time; }
        else if (here === TREASURE) { map[player.y][player.x] = FLOOR; treasureFound++; { const pts = TREASURE_POINTS * (mod('double_gold') ? 2 : 1); levelScore += pts; score += pts; } message = `Gold! (${treasureFound}/${treasureTotal})`; playSound('treasure'); popup(`+${TREASURE_POINTS}`, player.px + 16, player.py - 4); spawnParticles(player.px + 16, player.py + 16, 16, '#ffe066'); }
        else if (here === EXIT) {
            if (onPortal) { /* arrived on these stairs from the room below; step off first */ }
            else if (completed.has(levelIndex) && levelIndex + 1 < levels.length) { // already cleared: just go down
                saveState(); playSound('portal'); const dest = levelIndex + 1; const sp = levels[dest].player_start;
                enterRoom(dest, { x: sp[0], y: sp[1] }, `Down the stairs to ${levels[dest].name}`); saveCampaign(); return;
            } else { completeLevel(); return; }
        }
        else if (here === PLANS && !player.code) { message = 'The plans are locked in a safe. An officer here carries the combination.'; showHint('safe'); }
        else if (here === PLANS) { map[player.y][player.x] = FLOOR; playSound('plans'); message = 'The war plans! Sirens wail: the castle is on lockdown. Get back to the gate!'; markObjective('plans'); lockdown = true; lockdownSiren = time + 1; flash = 0.3; shake = 0.4; saveCampaign(); spawnParticles(player.px + 16, player.py + 16, 24, '#fff3a8', 80); }
        else if (here === GUN) { map[player.y][player.x] = FLOOR; player.gun = true; player.ammo += GUN_AMMO; playSound('pickup'); message = `A pistol with ${GUN_AMMO} rounds. F or Ctrl fires. Shots are loud.`; popup('Pistol!', player.px + 16, player.py - 4, '#dddddd'); }
        else if (here === AMMO) { map[player.y][player.x] = FLOOR; player.ammo += AMMO_BOX; playSound('pickup'); message = `+${AMMO_BOX} rounds.`; popup(`+${AMMO_BOX} ammo`, player.px + 16, player.py - 4, '#dddddd'); }
        else if (here === PRISONER) { map[player.y][player.x] = FLOOR; playSound('free'); message = 'You freed the prisoner. They slip away into the dark.'; markObjective('prisoner'); if (lives < diff().lives + 2) { lives++; popup('+1 life', player.px + 16, player.py - 30, '#ff8080'); message = 'You freed the prisoner. They press a field dressing into your hand: +1 life.'; } spawnParticles(player.px + 16, player.py + 16, 18, '#9fffa0', 60); }
        if (here === PORTAL) { if (!onPortal) { const p = portals.find((q) => q.x === player.x && q.y === player.y); if (p) { travel(p); return; } } }
        else if (atEntrance()) { if (!onPortal) { if (levelIndex === 0) { onPortal = true; escapeThroughGate(); if (phase !== 'playing') return; } else { goBackUpstairs(); return; } } }
        else if (here !== EXIT) onPortal = false;

        wakeSleepers(dt);
        // tracking dogs: a calm dog that crosses your fresh trail follows it towards you
        prints = prints.filter((p) => time - p.t < PRINT_LIFE);
        if (levelIndex >= DEPTH.tracking && prints.length) for (const g of guards) {
            if (g.type !== 'dog' || g.state !== 'calm') continue;
            const gx = Math.floor((g.px + 16) / TILE), gy = Math.floor((g.py + 16) / TILE);
            if (prints.some((p) => Math.abs(p.x - gx) + Math.abs(p.y - gy) <= 1)) { const last = prints[prints.length - 1]; g.say = { text: '*sniff*', until: time + 1.2 }; investigate(g, last.x, last.y); showHint('tracking'); }
        }
        // ---- traps ----
        if (lastTile && (lastTile[0] !== player.x || lastTile[1] !== player.y)) {
            if (tileAt(lastTile[0], lastTile[1]) === CRUMBLE) { map[lastTile[1]][lastTile[0]] = PIT; playSound('crumble'); shake = 0.25; spawnParticles(lastTile[0] * TILE + 16, lastTile[1] * TILE + 16, 14, '#55555f', 50); message = 'The floor gave way behind you!'; }
            if (creaks.has(`${player.x},${player.y}`)) { noiseAt(player.x, player.y, CREAK_NOISE, { alertDogs: false }); playSound('creak'); popup('creak', player.px + 16, player.py - 2, '#d8c49a'); showHint('creak'); }
            if (levelIndex >= DEPTH.tracking && !player.hidden) prints.push({ x: player.x, y: player.y, t: time, dir: player.dir });
            lastTile = [player.x, player.y];
        }
        if (here === CHEST && !moving && !player.carrying) {
            if (!chestAt || chestAt[0] !== player.x || chestAt[1] !== player.y) { chestAt = [player.x, player.y]; chestTimer = 0; }
            chestTimer += dt;
            if (chestTimer >= CHEST_TIME) {
                map[player.y][player.x] = FLOOR; chestTimer = 0; chestAt = null; playSound('pickup'); spawnParticles(pcx, pcy, 12, '#ffd080', 50);
                const loot = CHEST_LOOT[levelIndex % CHEST_LOOT.length];
                if (loot === 'grenade') { player.grenades += 2; message = 'Two stick grenades. G throws one.'; popup('+2 grenades', pcx, pcy - 8, '#dddddd'); showHint('grenade'); }
                else if (loot === 'vest') { player.vest = true; message = 'A bulletproof vest. It will stop one shot.'; popup('Vest', pcx, pcy - 8, '#9fd0ff'); showHint('vest'); }
                else if (loot === 'ammo') { player.ammo += AMMO_BOX; message = `+${AMMO_BOX} rounds.`; popup(`+${AMMO_BOX} ammo`, pcx, pcy - 8, '#dddddd'); }
                else if (loot === 'stones') { player.stones = Math.min(MAX_STONES, player.stones + 3); message = 'A pouch of stones.'; popup('+3 stones', pcx, pcy - 8, '#bbbbbb'); }
            }
        } else { chestTimer = 0; chestAt = null; }
        if (here === FUSE) { if (fuseArmed && !powerOut()) cutPower(); fuseArmed = false; } else fuseArmed = true;
        if (here === SPIKES && spikeState(player.x, player.y) === 'up') { playSound('spikes'); die('Impaled on the spikes!'); return; }
        if (here === TRIPWIRE && player.sprinting && trippedAt < time - 2) { trippedAt = time; raiseAlarm('You tripped the alarm wire!'); }
        if (here === TRAPDOOR) { fallThroughTrapdoor(); return; }
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) if (map[y][x] === GAS && gasActive(x, y) && Math.hypot(x * TILE + 16 - pcx, y * TILE + 16 - pcy) < GAS_RADIUS) { if (dizzy <= 0) { playSound('gas'); message = 'Gas! Your head spins... controls reversed.'; } dizzy = DIZZY_TIME; }
        for (const l of lights) {
            if (l.broken) continue;
            if (powerOut()) { l.notice = 0; continue; }
            l.angle += l.dir * l.spd * dt;
            if (l.angle >= Math.max(l.from, l.to)) { l.angle = Math.max(l.from, l.to); l.dir = -1; } else if (l.angle <= Math.min(l.from, l.to)) { l.angle = Math.min(l.from, l.to); l.dir = 1; }
            const lvx = pcx - l.x, lvy = pcy - l.y, ld = Math.hypot(lvx, lvy);
            let da = Math.atan2(lvy, lvx) - l.angle; da = Math.atan2(Math.sin(da), Math.cos(da));
            const lit = ld < LIGHT_RANGE && Math.abs(da) < LIGHT_HALF && !player.hidden && !(player.disguised && !player.carrying) && !rayBlocked(l.tx, l.ty, player.x, player.y);
            l.notice = lit ? Math.min(1, l.notice + dt / LIGHT_NOTICE) : Math.max(0, l.notice - dt / 0.8);
            if (l.notice >= 1 && alarmUntil <= time) { l.notice = 0; raiseAlarm('Caught in the searchlight!'); }
        }
        for (const b of blades) {
            const [fx, fy] = b.from, [tx, ty] = b.to; const target = b.dir > 0 ? [tx * TILE, ty * TILE] : [fx * TILE, fy * TILE];
            const ddx = target[0] - b.px, ddy = target[1] - b.py, dist = Math.hypot(ddx, ddy);
            if (dist < 1) { b.dir *= -1; playSound('blade'); } else { b.px += (ddx / dist) * Math.min(b.spd, dist); b.py += (ddy / dist) * Math.min(b.spd, dist); }
            b.angle += dt * 14;
            if (Math.hypot(b.px + 16 - pcx, b.py + 16 - pcy) < 15) { playSound('spikes'); die('Sliced by a swinging blade!'); return; }
        }


        const alarmOn = alarmUntil > time;
        for (const g of guards) {
            const gx = Math.floor((g.px + TILE / 2) / TILE), gy = Math.floor((g.py + TILE / 2) / TILE);
            const vx = pcx - (g.px + TILE / 2), vy = pcy - (g.py + TILE / 2), d = Math.hypot(vx, vy);
            const gt = GUARD_TYPES[g.type ?? 'guard'];
            const cleared = g.type === 'officer' && g.papersAt !== undefined && time - g.papersAt < PAPERS_GRACE;
            const disguiseFactor = player.disguised && !player.carrying && !alarmOn && g.state !== 'alert' ? (cleared ? 0.15 : DISGUISE_SIGHT[g.type ?? 'guard']) : 1;
            const sight = VIEW_DIST * gt.sight * diff().sight * disguiseFactor * (lockdown ? LOCKDOWN.sight : 1) * (mod('eagle_eyes') ? 1.3 : 1) * (powerOut() && g.state !== 'alert' ? POWER_SIGHT : 1);
            g.sight = sight;
            let inView = false;
            if (d < sight && !player.hidden) {
                let ang = Math.atan2(vy, vx) - DIR_ANGLE[g.dir]; ang = Math.atan2(Math.sin(ang), Math.cos(ang));
                const inCone = g.state === 'alert' || d < TILE * 0.55 || Math.abs(ang) < VIEW_FOV / 2;
                inView = inCone && !rayBlocked(gx, gy, player.x, player.y);
            }
            // Detection meter: a guard needs a moment of clear sight before it reacts,
            // quicker up close. Dogs, alerted guards and anything within arm's reach are instant.
            const instant = g.state === 'alert' || alarmOn || g.type === 'dog' || player.carrying || d < TILE * 1.2;
            if (inView) { g.notice = Math.min(1, (g.notice ?? 0) + dt / (diff().notice * (g.type === 'officer' ? 0.7 : 1) * (0.45 + 0.55 * d / sight))); }
            else { g.notice = Math.max(0, (g.notice ?? 0) - dt / 1.2); }
            // Papers, please: an officer who gets a look at your uniform demands papers instead of shooting on sight.
            if (inView && player.disguised && !player.carrying && !alarmOn && g.type === 'officer' && g.state !== 'alert' && !cleared && !papersCheck && d < TILE * 3.2) {
                papersCheck = { g, until: time + PAPERS_TIME }; g.notice = 0; g.dir = dirFromVec(vx, vy); g.say = { text: 'Papers!', until: time + PAPERS_TIME }; playSoundAt('huh', g.px);
                message = 'An officer wants to see your papers. Press E before he loses patience.';
            }
            if (papersCheck && papersCheck.g === g) { g.notice = 0; g.dir = dirFromVec(vx, vy); if (time >= papersCheck.until || d > TILE * 4.5) { failPapers(d > TILE * 4.5 ? 'You walked away from an inspection!' : 'Your papers were not in order!'); } }
            const canSee = inView && (instant || g.notice >= 1) && !(papersCheck && papersCheck.g === g);
            const noticing = inView && !canSee;
            if (noticing) { g.dir = dirFromVec(vx, vy); if (!g.noticed) { g.noticed = true; playSoundAt('huh', g.px); } }
            else if (g.notice === 0) { g.noticed = false; }
            if (canSee) { g.notice = 1; }
            g.sees = canSee;
            const heard = player.sprinting && d < SPRINT_NOISE * gt.hearing;
            if (canSee || (heard && (g.type === 'dog' || d < TILE * 1.5))) {
                levelSpotted = true;
                if (g.state !== 'alert' && g.type === 'officer' && levelIndex >= DEPTH.whistle) {
                    g.say = { text: '*WHISTLE*', until: time + 1.4 }; playSoundAt('alarm', g.px); ripples.push({ x: g.px + 16, y: g.py + 16, r: WHISTLE_REACH, born: time });
                    for (const o of guards) if (o !== g && o.state !== 'alert' && Math.hypot(o.px - g.px, o.py - g.py) < WHISTLE_REACH) investigate(o, player.x, player.y);
                    showHint('whistle');
                }
                if (g.state !== 'alert') { say(g, 'alert'); playSoundAt(g.type === 'dog' ? 'bark' : 'alert', g.px); message = g.type === 'dog' ? 'A dog caught your scent!' : player.disguised ? 'A guard saw through your disguise!' : heard && !canSee ? 'A guard heard you!' : 'Spotted!'; g.alertAt = time; }
                if (canSee && time - (g.alertAt ?? time) > diff().alarmChase && alarmUntil <= time) raiseAlarm('A guard raised the alarm!');
                if (canSee && player.carrying && alarmUntil <= time) raiseAlarm('A guard saw you carrying a body!');
                g.state = 'alert'; g.wait = 0; g.look = 0; g.lastSeen = { x: player.x, y: player.y, time: now() };
                const tail = g.path[g.path.length - 1];
                if (!tail || tail[0] !== player.x || tail[1] !== player.y) { const path = astar(gx, gy, player.x, player.y); if (path && path.length > 1) { g.path = path; g.pathIdx = 1; } }
            } else if (heard && g.state !== 'alert') {
                // footsteps: go and have a look where the noise came from
                if (g.state === 'calm') { playSoundAt('huh', g.px); message = 'A guard heard something.'; }
                if (!g.target || g.target[0] !== player.x || g.target[1] !== player.y) investigate(g, player.x, player.y);
            }
            // a body in view raises the alarm
            if (g.state !== 'alert' && alarmUntil <= time) {
                for (const b of bodies) {
                    if (b.found || b.hidden) continue;
                    const bx = Math.floor((b.px + 16) / TILE), by = Math.floor((b.py + 16) / TILE);
                    const bvx = b.px - g.px, bvy = b.py - g.py, bd = Math.hypot(bvx, bvy);
                    if (bd > VIEW_DIST * 0.8) continue;
                    let ang = Math.atan2(bvy, bvx) - DIR_ANGLE[g.dir]; ang = Math.atan2(Math.sin(ang), Math.cos(ang));
                    if ((bd < TILE || Math.abs(ang) < VIEW_FOV / 2) && !rayBlocked(gx, gy, bx, by)) { b.found = true; say(g, 'body'); raiseAlarm('A guard found a body!'); break; }
                }
            }
            g.cooldown = Math.max(0, (g.cooldown ?? 0) - dt);
            let aiming = false;
            if (g.state === 'alert' && canSee && gt.gun && diff().shoot && d < GUARD_RANGE && d > TILE) {
                aiming = true; if (!g.aimTimer) playSoundAt('cock', g.px); g.aimTimer = (g.aimTimer ?? 0) + dt; g.dir = dirFromVec(vx, vy);
                if (g.aimTimer > diff().aim * gt.aim && g.cooldown <= 0) {
                    g.cooldown = diff().cooldown * gt.cooldown; g.flash = 0.07; g.aimTimer = 0.0001; playSoundAt('shoot', g.px);
                    const a = Math.atan2(vy, vx) + (Math.random() - 0.5) * 2 * GUARD_SPREAD;
                    enemyBullets.push({ x: g.px + 16 + Math.cos(a) * 12, y: g.py + 16 + Math.sin(a) * 12, vx: Math.cos(a) * ENEMY_BULLET_SPEED, vy: Math.sin(a) * ENEMY_BULLET_SPEED, life: 1.5 });
                }
            } else g.aimTimer = 0;
            if (g.flash > 0) g.flash -= dt;
            let moving = false;
            if (aiming || noticing) { /* stands: firing, or peering at something it has half seen */ }
            else if (g.state === 'alert') {
                if (g.path && g.pathIdx < g.path.length) { moving = true; if (moveGuardToward(g, g.path[g.pathIdx][0] * TILE, g.path[g.pathIdx][1] * TILE)) g.pathIdx++; }
                else if (g.lastSeen && now() - g.lastSeen.time > ALERT_MEMORY_MS) { g.state = 'calm'; investigate(g, g.lastSeen.x, g.lastSeen.y); g.alertAt = null; }
            } else if (g.state === 'suspicious') {
                if (g.path && g.pathIdx < g.path.length) { moving = true; if (moveGuardToward(g, g.path[g.pathIdx][0] * TILE, g.path[g.pathIdx][1] * TILE)) { g.pathIdx++; if (g.pathIdx >= g.path.length) g.look = INVESTIGATE_LOOK; } }
                else { g.look -= dt; g.dir = ['down', 'left', 'up', 'right'][Math.floor((INVESTIGATE_LOOK - g.look) / 0.55) % 4]; if (g.look <= 0) returnToPatrol(g); }
            } else if (g.wait > 0) {
                g.wait -= dt;
                // look around while waiting: face the next leg
                const nxt = g.patrol[(g.i) % g.patrol.length]; g.dir = dirFromVec(nxt[0] * TILE - g.px || 0.001, nxt[1] * TILE - g.py);
            } else {
                const target = g.patrol[g.i]; moving = true;
                if (moveGuardToward(g, target[0] * TILE, target[1] * TILE)) { g.i = (g.i + 1) % g.patrol.length; g.wait = WAYPOINT_WAIT; }
            }
            g.frameTimer += dt;
            if (moving && g.frameTimer > (g.state === 'alert' ? 0.08 : 0.14)) { g.frameTimer = 0; g.frameIdx = (g.frameIdx + 1) % 4; }
            if (!moving) g.frameIdx = 0;
            if (Math.hypot(pcx - (g.px + TILE / 2), pcy - (g.py + TILE / 2)) < 14 && !(player.disguised && !player.carrying && g.type !== 'dog' && g.state !== 'alert')) { die(g.type === 'dog' ? 'Mauled by a guard dog!' : 'Caught by a guard!'); return; }
        }
    }

    // ---- draw ----------------------------------------------------------
    function blit(f, x, y) { ctx.drawImage(sprites.sheet, f.x * TILE, f.y * TILE, TILE, TILE, x, y, TILE, TILE); }
    const fallbackColour = { [FUSE]: '#3a3f4a', [CHEST]: '#8a6a30', [CRACKED]: '#4a4a3a', [WALL]: '#444', [DOOR]: '#3a3', [KEY]: '#ff8800', [EXIT]: '#06f', [TREASURE]: '#dba51a', [HIDE]: '#8a6230', [PORTAL]: '#335', [SPIKES]: '#888', [TRIPWIRE]: '#666', [TRAPDOOR]: '#5a4020', [GAS]: '#3c4a3c', [CRUMBLE]: '#2a2a30', [PIT]: '#000' };
    function torches() { const out = []; for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) if (map[y][x] === WALL && tileAt(x, y + 1) !== WALL && hash(x * 3 + levelIndex, y * 5) < 0.16 && hash(x * 11 + levelIndex, y * 17) <= 0.84) out.push([x, y]); return out; }
    let torchCache = null, torchLevel = -1;

    function drawWorld() {
        const fr = sprites.frames;
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
            const t = map[y][x], px = x * TILE, py = y * TILE;
            if (!sprites.ready) { ctx.fillStyle = fallbackColour[t] ?? '#222'; ctx.fillRect(px, py, TILE, TILE); continue; }
            if (t === CRACKED) { blit({ x: fr.tiles[CRACKED], y: 0 }, px, py); continue; }
            if (t === WALL) {
                const faces = tileAt(x, y + 1) !== WALL;
                blit({ x: faces ? fr.wallFace : fr.tiles[WALL], y: 0 }, px, py);
                if (faces) { const h = hash(x * 11 + levelIndex, y * 17); if (h > 0.84) blit({ x: fr.decor[Math.floor((h - 0.84) / 0.16 * 3) % 3], y: 0 }, px, py); }
                if (!faces && tileAt(x, y - 1) !== WALL) { ctx.fillStyle = 'rgba(190,190,215,0.35)'; ctx.fillRect(px, py, TILE, 2); }
                if (tileAt(x - 1, y) !== WALL) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(px, py, 2, TILE); }
                if (tileAt(x + 1, y) !== WALL) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px + TILE - 2, py, 2, TILE); }
                continue;
            }
            blit({ x: Math.floor(hash(x, y) * 4), y: 0 }, px, py); // floor under everything
            const dh = hash(x * 7 + 3, y * 5 + 1);
            if (dh > 0.9 && (t === FLOOR || t === SPIKES || t === TRIPWIRE)) blit({ x: fr.decals[Math.floor((dh - 0.9) * 40) % 4], y: 0 }, px, py);
            if (x === levels[levelIndex].player_start[0] && y === levels[levelIndex].player_start[1] && t === FLOOR) {
                if (levelIndex === 0) { // the castle gate: a portcullis
                    ctx.fillStyle = '#3a3a42'; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4); ctx.fillStyle = lockdown ? '#2a1a1a' : '#0a0a0e'; ctx.fillRect(px + 5, py + 5, TILE - 10, TILE - 8);
                    ctx.fillStyle = '#8a8a96'; for (let i = 0; i < 4; i++) ctx.fillRect(px + 7 + i * 6, py + 5, 2, TILE - 8); for (let i = 0; i < 3; i++) ctx.fillRect(px + 5, py + 8 + i * 7, TILE - 10, 2);
                    if (lockdown) { ctx.fillStyle = `rgba(255,220,80,${0.3 + 0.3 * Math.abs(Math.sin(time * 4))})`; ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8); }
                } else { // stairs back up to the previous room
                    ctx.fillStyle = '#2a2a30'; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
                    for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#4a4a52' : '#5a5a62'; ctx.fillRect(px + 3 + i * 2, py + 26 - i * 5, TILE - 6 - i * 4, 5); ctx.fillStyle = '#7a7a86'; ctx.fillRect(px + 3 + i * 2, py + 26 - i * 5, TILE - 6 - i * 4, 1); }
                    ctx.fillStyle = '#9fd0ff'; ctx.font = '10px VT323, monospace'; ctx.fillText('▲', px + 12, py + 11);
                }
            }
            if (t === DOOR) {
                if (doorsOpenedAt < 0) blit({ x: fr.tiles[DOOR], y: 0 }, px, py);
                else { const k = Math.min(1, (time - doorsOpenedAt) / 0.6); ctx.save(); ctx.beginPath(); ctx.rect(px, py, TILE, TILE); ctx.clip(); blit({ x: fr.tiles[DOOR], y: 0 }, px, py - k * TILE); ctx.restore(); blit({ x: fr.doorOpen, y: 0 }, px, py); }
            }
            else if (t === SPIKES) { const st = spikeState(x, y); blit({ x: fr.spikes[st === 'up' ? 2 : st === 'warn' ? 1 : 0], y: 0 }, px, py); }
            else if (BOBBING.has(t)) { // loose pickups float gently above a soft shadow
                const bob = Math.round(Math.sin(time * 3 + x * 1.7 + y) * 1.5 + 1.5);
                ctx.fillStyle = `rgba(0,0,0,${0.35 - bob * 0.04})`; ctx.beginPath(); ctx.ellipse(px + 16, py + 27, 8 - bob * 0.6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
                blit({ x: fr.tiles[t], y: 0 }, px, py - bob);
            }
            else if (t !== FLOOR) blit({ x: fr.tiles[t], y: 0 }, px, py);
            if (t === PLANS && !player.code) { ctx.fillStyle = 'rgba(40,40,48,0.82)'; ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8); ctx.strokeStyle = '#8a8a96'; ctx.strokeRect(px + 4.5, py + 4.5, TILE - 9, TILE - 9); ctx.fillStyle = '#e8c33a'; ctx.fillRect(px + 12, py + 15, 8, 7); ctx.strokeStyle = '#e8c33a'; ctx.beginPath(); ctx.arc(px + 16, py + 15, 3, Math.PI, 0); ctx.stroke(); }
            if (t === TREASURE || t === KEY || (t === PLANS && player.code)) { const pulse = 0.25 + 0.2 * Math.sin(time * 5 + x); ctx.fillStyle = `rgba(255,220,80,${pulse * 0.25})`; ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8); }
        }
        // soft ambient occlusion: walls cast a fading shadow onto the floor below and beside them
        if (!aoGrad) {
            aoGrad = { down: ctx.createLinearGradient(0, 0, 0, 14), right: ctx.createLinearGradient(0, 0, 8, 0), left: ctx.createLinearGradient(8, 0, 0, 0) };
            for (const k in aoGrad) { aoGrad[k].addColorStop(0, 'rgba(0,0,0,0.5)'); aoGrad[k].addColorStop(1, 'rgba(0,0,0,0)'); }
        }
        const isWall = (x, y) => { const t = tileAt(x, y); return t === WALL || t === CRACKED; };
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
            if (isWall(x, y)) continue;
            const px = x * TILE, py = y * TILE;
            ctx.save(); ctx.translate(px, py);
            if (isWall(x, y - 1)) { ctx.fillStyle = aoGrad.down; ctx.fillRect(0, 0, TILE, 14); }
            if (isWall(x - 1, y)) { ctx.fillStyle = aoGrad.right; ctx.fillRect(0, 0, 8, TILE); }
            if (isWall(x + 1, y)) { ctx.translate(TILE - 8, 0); ctx.fillStyle = aoGrad.left; ctx.fillRect(0, 0, 8, TILE); }
            ctx.restore();
        }
        if (torchLevel !== levelIndex) { torchCache = torches(); torchLevel = levelIndex; }
        for (const [x, y] of torchCache) {
            const fl = Math.sin(time * 9 + x) * 1.5;
            ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x * TILE + 14, y * TILE + 19, 4, 11); ctx.fillStyle = '#55555f'; ctx.fillRect(x * TILE + 12, y * TILE + 18, 8, 2);
            ctx.fillStyle = 'rgba(255,120,30,0.55)'; ctx.beginPath(); ctx.ellipse(x * TILE + 16, y * TILE + 14 + fl * 0.3, 5 + fl * 0.5, 8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ffb53a'; ctx.beginPath(); ctx.ellipse(x * TILE + 16, y * TILE + 15, 3.5 + fl * 0.4, 6, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.ellipse(x * TILE + 16, y * TILE + 17, 1.8, 3.2, 0, 0, Math.PI * 2); ctx.fill();
            // smoke
            for (let i = 0; i < 3; i++) { const tt = (time * 0.6 + i * 0.33 + x * 0.1) % 1; ctx.fillStyle = `rgba(200,200,210,${0.12 * (1 - tt)})`; ctx.beginPath(); ctx.arc(x * TILE + 16 + Math.sin(time * 2 + i) * 3, y * TILE + 8 - tt * 14, 2 + tt * 3, 0, Math.PI * 2); ctx.fill(); }
        }
    }
    /** Coloured light added on top of the darkness: warm torches, cool exits, glinting loot, and a red wash in an alarm. */
    function drawGlow() {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const glow = (x, y, r, rgb, a) => { const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
        if (!powerOut()) for (const [x, y] of torchCache ?? []) glow(x * TILE + 16, y * TILE + 22, 84 + Math.sin(time * 9 + x) * 5, '255,130,40', 0.1 + Math.sin(time * 13 + y) * 0.012);
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
            const t = map[y][x], cx = x * TILE + 16, cy = y * TILE + 16;
            if (t === EXIT || t === PORTAL) glow(cx, cy, 56, '80,140,255', 0.18 + 0.05 * Math.sin(time * 2 + x));
            else if (t === TREASURE || t === KEY || t === PLANS || t === GUN || t === AMMO) {
                glow(cx, cy, 26, '255,210,90', 0.12);
                const ph = (time * 0.8 + hash(x, y) * 5) % 2.5; // a brief sparkle every couple of seconds
                if (ph < 0.35) { const k = Math.sin((ph / 0.35) * Math.PI), sx = cx + 6 - hash(y, x) * 12, sy = cy - 8; ctx.fillStyle = `rgba(255,250,220,${k})`; ctx.fillRect(sx - 3 * k, sy - 0.5, 6 * k, 1); ctx.fillRect(sx - 0.5, sy - 3 * k, 1, 6 * k); }
            }
        }
        if (muzzle > 0) glow(player.px + 16, player.py + 16, 120, '255,200,120', 0.35);
        ctx.restore();
        if (alarmUntil > time) { ctx.fillStyle = `rgba(200,20,20,${0.06 + 0.06 * Math.abs(Math.sin(time * 5))})`; ctx.fillRect(0, 0, VW, VH); }
        if (!vignette || vignette.w !== VW || vignette.h !== VH) { const gr = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.35, VW / 2, VH / 2, Math.hypot(VW, VH) / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.45)'); vignette = { w: VW, h: VH, gr }; }
        ctx.fillStyle = vignette.gr; ctx.fillRect(0, 0, VW, VH);
    }
    let vignette = null;
    /** Fade in from black on entering a room, with the room's name drifting in and out. */
    function drawRoomTransition() {
        if (phase !== 'playing') return;
        const t = time - roomCardAt;
        if (t < 0.4) { ctx.fillStyle = `rgba(0,0,0,${1 - t / 0.4})`; ctx.fillRect(0, 0, VW, VH); }
        if (t > 0.15 && t < 2.2) {
            const a = Math.min(1, (t - 0.15) / 0.35, (2.2 - t) / 0.5), y = VH * 0.28 - (1 - a) * 6;
            ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center';
            const w = Math.min(VW - 40, 300); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(VW / 2 - w / 2, y - 30, w, 46);
            ctx.fillStyle = '#c8a050'; ctx.fillRect(VW / 2 - w / 2 + 12, y - 30, w - 24, 1); ctx.fillRect(VW / 2 - w / 2 + 12, y + 15, w - 24, 1);
            ctx.font = '14px VT323, monospace'; ctx.fillStyle = '#b8b0a0'; ctx.fillText(`ROOM ${levelIndex + 1} OF ${levels.length}`, VW / 2, y - 14);
            ctx.font = 'bold 20px Cinzel, Georgia, serif'; ctx.fillStyle = '#f2d06b'; ctx.fillText(roomCardName, VW / 2, y + 8);
            ctx.restore();
        }
    }
    /** Vision cone clipped against walls, using the guard's real sight range, so what you see is what they see. */
    function conePoints(g) {
        const cx = g.px + TILE / 2, cy = g.py + TILE / 2, a = DIR_ANGLE[g.dir];
        const reach = g.sight ?? VIEW_DIST, rays = 36, step = 4, pts = [[cx, cy]];
        const blocks = (x, y) => { const t = tileAt(Math.floor(x / TILE), Math.floor(y / TILE)); return t === WALL || t === CRACKED || (t === DOOR && !player.hasKey); };
        for (let i = 0; i <= rays; i++) {
            const ang = a - VIEW_FOV / 2 + (VIEW_FOV * i) / rays, dx = Math.cos(ang), dy = Math.sin(ang);
            let r = step; while (r < reach && !blocks(cx + dx * r, cy + dy * r)) r += step;
            pts.push([cx + dx * Math.min(r, reach), cy + dy * Math.min(r, reach)]);
        }
        return pts;
    }
    function tracePoly(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
    function drawCone(g) {
        g.cone = conePoints(g);
        const cx = g.px + TILE / 2, cy = g.py + TILE / 2, reach = g.sight ?? VIEW_DIST;
        const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, reach);
        if (g.state === 'alert') { grad.addColorStop(0, 'rgba(255,50,50,0.30)'); grad.addColorStop(1, 'rgba(255,50,50,0.04)'); }
        else if (g.state === 'suspicious') { grad.addColorStop(0, 'rgba(255,200,60,0.28)'); grad.addColorStop(1, 'rgba(255,200,60,0.04)'); }
        else { grad.addColorStop(0, 'rgba(255,230,120,0.22)'); grad.addColorStop(1, 'rgba(255,230,120,0.03)'); }
        ctx.fillStyle = grad; tracePoly(ctx, g.cone); ctx.fill();
        // A faint rim marks exactly where sight ends.
        ctx.strokeStyle = g.state === 'alert' ? 'rgba(255,80,80,0.35)' : 'rgba(255,230,120,0.18)'; ctx.lineWidth = 1;
        ctx.beginPath(); g.cone.slice(1).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }
    function drawLighting() {
        lctx.globalCompositeOperation = 'source-over';
        lctx.fillStyle = 'rgba(4,4,10,0.78)'; lctx.fillRect(0, 0, VW, VH);
        lctx.globalCompositeOperation = 'destination-out';
        const hole = (x, y, r, inner = 0.9) => { const gr = lctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(0,0,0,${inner})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); lctx.fillStyle = gr; lctx.beginPath(); lctx.arc(x, y, r, 0, Math.PI * 2); lctx.fill(); };
        hole(player.px + 16, player.py + 16, mod('fog') ? 80 : player.hidden ? 90 : 150, 0.95);
        for (const [x, y] of torchCache ?? []) hole(x * TILE + 16, y * TILE + 20, powerOut() ? 26 : 80 + Math.sin(time * 9 + x) * 4, powerOut() ? 0.35 : 0.7);
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) { const t = map[y][x]; if (t === EXIT) hole(x * TILE + 16, y * TILE + 16, 70, 0.8); else if (t === TREASURE || t === KEY) hole(x * TILE + 16, y * TILE + 16, 34, 0.5); else if (t === PORTAL) hole(x * TILE + 16, y * TILE + 16, 50, 0.6); else if (t === GAS && gasActive(x, y)) hole(x * TILE + 16, y * TILE + 16, 50, 0.5); }
        for (const b of blades) hole(b.px + 16, b.py + 16, 30, 0.5);
        for (const l of lights) { if (l.broken || powerOut()) continue; lctx.fillStyle = 'rgba(0,0,0,0.6)'; lctx.beginPath(); lctx.moveTo(l.x, l.y); lctx.arc(l.x, l.y, LIGHT_RANGE * 0.95, l.angle - LIGHT_HALF, l.angle + LIGHT_HALF); lctx.closePath(); lctx.fill(); hole(l.x, l.y, 36, 0.7); }
        if (muzzle > 0) hole(player.px + 16, player.py + 16, 220, 0.9);
        for (const b of bullets) hole(b.x, b.y, 24, 0.6);
        for (const b of enemyBullets) hole(b.x, b.y, 24, 0.6);
        for (const g of guards) if (g.flash > 0) hole(g.px + 16, g.py + 16, 160, 0.8);
        for (const g of guards) { lctx.fillStyle = 'rgba(0,0,0,0.55)'; tracePoly(lctx, g.cone ?? conePoints(g)); lctx.fill(); hole(g.px + 16, g.py + 16, 40, 0.6); }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(light, 0, 0); ctx.restore();
    }
    function castleSilhouette() {
        ctx.fillStyle = '#07070a';
        const base = VH * 0.78;
        ctx.fillRect(0, base, VW, VH - base);
        const towers = [[0.08, 0.42], [0.22, 0.3], [0.5, 0.18], [0.78, 0.3], [0.92, 0.42]];
        for (const [cx, top] of towers) { const w = VW * 0.1, x = VW * cx - w / 2, y = VH * top; ctx.fillRect(x, y, w, base - y); for (let i = 0; i < 4; i++) ctx.fillRect(x + i * (w / 4) + 2, y - 8, w / 8, 8); }
        ctx.fillRect(VW * 0.08, VH * 0.55, VW * 0.84, base - VH * 0.55);
        for (let i = 0; i < 18; i++) ctx.fillRect(VW * 0.08 + i * (VW * 0.84 / 18) + 3, VH * 0.55 - 7, VW * 0.84 / 36, 7);
        // lit windows
        for (let i = 0; i < 9; i++) { const h = hash(i, 3); if (h > 0.4) { ctx.fillStyle = `rgba(255,180,70,${0.5 + 0.4 * Math.sin(time * 2 + i)})`; ctx.fillRect(VW * (0.14 + i * 0.09), VH * 0.62 + (h * 20), 4, 6); } }
    }
    function overlay(title, lines, sub = null, { castle = false } = {}) {
        ctx.fillStyle = castle ? 'rgba(10,8,16,0.88)' : 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, VW, VH);
        if (castle) castleSilhouette();
        ctx.textAlign = 'center';
        let size = castle ? 38 : 30;
        ctx.font = `bold ${size}px Cinzel, Georgia, serif`;
        while (size > 16 && ctx.measureText(title).width > VW - 40) { size -= 2; ctx.font = `bold ${size}px Cinzel, Georgia, serif`; }
        // Lay the block out from its content: shrink body text until title, lines and prompt all fit without overlapping.
        let font = 19, lineH = 22, wrapped = [];
        const wrap = () => {
            ctx.font = `${font}px VT323, monospace`; wrapped = [];
            for (const l of lines) {
                const words = String(l).split(' '); let cur = '';
                for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > VW - 48 && cur) { wrapped.push(cur); cur = w; } else cur = t; }
                wrapped.push(cur);
            }
        };
        const subH = sub ? 34 : 0, total = () => size + 14 + wrapped.length * lineH + subH;
        wrap();
        while (total() > VH - 16 && font > 14) { font -= 1; lineH = Math.round(font * 1.15); wrap(); }
        const top = Math.max(8, (VH - total()) / 2), titleY = top + size * 0.85;
        ctx.font = `bold ${size}px Cinzel, Georgia, serif`;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(title, VW / 2 + 2, titleY + 2);
        ctx.fillStyle = castle ? '#f2d06b' : '#fff'; ctx.fillText(title, VW / 2, titleY);
        ctx.font = `${font}px VT323, monospace`; ctx.fillStyle = '#e6e6e6';
        wrapped.forEach((l, k) => ctx.fillText(l, VW / 2, titleY + 14 + font * 0.8 + k * lineH));
        if (sub) { ctx.fillStyle = '#ffe066'; ctx.font = '21px VT323, monospace'; ctx.globalAlpha = 0.7 + 0.3 * Math.sin(time * 3); ctx.fillText(sub, VW / 2, Math.min(VH - 12, titleY + 14 + wrapped.length * lineH + 26)); ctx.globalAlpha = 1; }
        ctx.textAlign = 'left';
    }

    // Castle overview: every room drawn as a mini map at its castle position,
    // with exits (stairs to the next room) and portal links between rooms.
    /** Shorten text with an ellipsis so it fits in maxW pixels. */
    function fitText(c, text, maxW) {
        if (c.measureText(text).width <= maxW) return text;
        let t = text; while (t.length > 1 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1);
        return t.trimEnd() + '…';
    }
    function drawCastle(c, W, H, big) {
        const cols = Math.max(...levels.map((l) => l.castle_x)) + 1, rows = Math.max(...levels.map((l) => l.castle_y)) + 1;
        const mw = levels[0].map[0].length, mh = levels[0].map.length;
        const pad = big ? 34 : 10, gapX = big ? 40 : 14, gapY = big ? 34 : 16;
        const s = Math.min((W - pad * 2 - gapX * (cols - 1)) / (cols * mw), (H - pad * 2 - gapY * (rows - 1)) / (rows * mh));
        const rw = mw * s, rh = mh * s;
        const totalW = cols * rw + (cols - 1) * gapX, totalH = rows * rh + (rows - 1) * gapY;
        const ox = (W - totalW) / 2, oy = big ? pad - 2 + (H - pad * 2 - totalH) / 2 : (H - totalH) / 2;
        const pos = (l) => [ox + l.castle_x * (rw + gapX), oy + l.castle_y * (rh + gapY)];
        c.clearRect(0, 0, W, H); c.fillStyle = '#0b0b0e'; c.fillRect(0, 0, W, H);
        // links
        c.lineWidth = big ? 3 : 1.5;
        levels.forEach((l, i) => {
            const [x, y] = pos(l);
            if (i + 1 < levels.length) { const [x2, y2] = pos(levels[i + 1]); c.strokeStyle = completed.has(i) ? '#6c9be0' : '#3a4a66'; c.setLineDash([]); c.beginPath(); c.moveTo(x + rw / 2, y + rh / 2); c.lineTo(x2 + rw / 2, y2 + rh / 2); c.stroke(); }
            for (const p of l.portals ?? []) { const j = levelByNumber.get(p.to_level); if (j < i) continue; const [x2, y2] = pos(levels[j]); c.strokeStyle = '#a070ff'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(x + p.x * s, y + p.y * s); c.lineTo(x2 + (levels[j].portals.find((q) => q.id === p.id)?.x ?? 0) * s, y2 + (levels[j].portals.find((q) => q.id === p.id)?.y ?? 0) * s); c.stroke(); c.setLineDash([]); }
        });
        // rooms
        levels.forEach((l, i) => {
            const [x, y] = pos(l); const known = visited.has(i) || i === levelIndex || phase === 'title';
            const m = i === levelIndex ? map : (levelStates.get(i)?.map ?? l.map);
            for (let ty = 0; ty < mh; ty++) for (let tx = 0; tx < mw; tx++) {
                const t = m[ty][tx]; let col = '#1c1c22';
                if (!known) col = t === WALL ? '#202026' : '#141418';
                else if (t === WALL) col = '#5e5e68'; else if (t === CRACKED) col = '#4a4a3a'; else if (t === CHEST) col = '#8a6a30'; else if (t === FUSE) col = '#cfe6ff'; else if (t === DOOR) col = '#8a6230'; else if (t === KEY) col = '#ffd23a'; else if (t === EXIT) col = '#3a64a8'; else if (t === TREASURE) col = '#e8c33a'; else if (t === HIDE) col = '#6b4a24'; else if (t === PORTAL) col = '#a070ff'; else if (t === SPIKES || t === TRIPWIRE || t === GAS) col = '#8a3a3a'; else if (t === TRAPDOOR || t === PIT) col = '#0a0a0c'; else if (t === CRUMBLE) col = '#33333a'; else if (t === PLANS) col = '#fff3a8'; else if (t === PRISONER) col = '#9fffa0'; else if (t === GUN || t === AMMO) col = '#bbbbcc';
                c.fillStyle = col; c.fillRect(x + tx * s, y + ty * s, Math.ceil(s), Math.ceil(s));
            }
            if (i === 0) { c.fillStyle = lockdown ? '#ffe066' : '#8a8a96'; c.fillRect(x + l.player_start[0] * s - 1, y + l.player_start[1] * s - 1, Math.ceil(s) + 2, Math.ceil(s) + 2); }
            if (i === levelIndex && phase !== 'title') { c.fillStyle = '#3f6bb5'; c.fillRect(x + player.x * s, y + player.y * s, Math.ceil(s), Math.ceil(s)); for (const g of guards) { c.fillStyle = g.state === 'alert' ? '#ff4040' : '#c33'; c.fillRect(x + (g.px / TILE) * s, y + (g.py / TILE) * s, Math.ceil(s), Math.ceil(s)); } for (const b of blades) { c.fillStyle = '#c8c8d4'; c.fillRect(x + (b.px / TILE) * s, y + (b.py / TILE) * s, Math.ceil(s), Math.ceil(s)); } }
            c.strokeStyle = i === levelIndex ? '#ffe066' : completed.has(i) ? '#6c9be0' : '#333'; c.lineWidth = i === levelIndex ? 2 : 1; c.strokeRect(x - 1, y - 1, rw + 2, rh + 2);
            c.fillStyle = completed.has(i) ? '#6c9be0' : known ? '#ddd' : '#555'; c.font = `${big ? 'bold 14px' : '10px'} system-ui, sans-serif`; c.textAlign = 'center';
            const goal = l.map.some((row) => row.includes(PLANS));
            if (big) c.fillText(fitText(c, `${l.number}. ${known || goal ? l.name : '???'}${completed.has(i) ? ' ' + starText(roomStars.get(i) ?? 1) : ''}`, rw + gapX - 8), x + rw / 2, y - 8);
            else { c.fillStyle = i === levelIndex ? '#ffe066' : c.fillStyle; c.font = `${i === levelIndex ? 'bold ' : ''}10px system-ui, sans-serif`; c.fillText(`${l.number}${completed.has(i) ? ' ✓' : ''}`, x + rw / 2, y - 3); }
            if (goal && !lockdown) { c.fillStyle = '#fff3a8'; c.font = `${big ? 'bold 11px' : 'bold 9px'} system-ui, sans-serif`; c.fillText(big ? '✦ war plans' : '✦', x + rw / 2, y + rh + (big ? 12 : 9)); }
            if (big && known) {
                const goldLeft = m.flat().filter((t) => t === TREASURE).length, goldAll = l.map.flat().filter((t) => t === TREASURE).length;
                const guardCount = i === levelIndex ? guards.length : (levelStates.get(i)?.guards.length ?? l.guards.length);
                const prisoner = m.flat().includes(PRISONER) ? ' · prisoner' : '';
                c.fillStyle = '#aab'; c.font = '10px system-ui, sans-serif';
                c.fillText(`${goldAll - goldLeft}/${goldAll} gold · ${guardCount} guard${guardCount === 1 ? '' : 's'}${prisoner}`, x + rw / 2, y + rh + (goal && !lockdown ? 23 : 12));
            }
        });
        // where to go next, and a beacon on the player
        if (phase !== 'title') {
            const next = nextTarget();
            if (next >= 0 && next !== levelIndex && levels[next]) {
                const [x, y] = pos(levels[next]), a = 0.55 + 0.45 * Math.sin(time * 4);
                c.strokeStyle = `rgba(110,230,140,${a})`; c.lineWidth = big ? 2.5 : 1.5; c.setLineDash(big ? [6, 4] : [3, 2]); c.strokeRect(x - 3, y - 3, rw + 6, rh + 6); c.setLineDash([]);
                c.fillStyle = `rgba(110,230,140,${a})`; c.font = `bold ${big ? 11 : 8}px system-ui, sans-serif`; c.textAlign = 'center'; c.fillText(big ? '▶ next' : 'next', x + rw / 2, y + rh / 2 + (big ? 4 : 3));
            }
            const [hx, hy] = pos(levels[levelIndex]), r = (big ? 6 : 3.5) + Math.abs(Math.sin(time * 3)) * (big ? 5 : 3);
            c.strokeStyle = 'rgba(120,170,255,0.9)'; c.lineWidth = big ? 2 : 1.2; c.beginPath(); c.arc(hx + (player.x + 0.5) * s, hy + (player.y + 0.5) * s, r, 0, Math.PI * 2); c.stroke();
        }
        if (big) {
            const items = [['#3f6bb5', 'you'], ['#c33', 'guard'], ['#ffd23a', 'key'], ['#3a64a8', 'stairs'], ['#e8c33a', 'gold'], ['#a070ff', 'portal'], ['#8a3a3a', 'trap'], ['#6b4a24', 'crates'], ['#9fffa0', 'prisoner'], ['#6c9be0', 'cleared']];
            c.font = '10px system-ui, sans-serif'; c.textAlign = 'left';
            let lx = (W - items.reduce((w, [, t]) => w + 20 + c.measureText(t).width, 0)) / 2;
            for (const [col, label] of items) { c.fillStyle = col; c.fillRect(lx, H - 29, 8, 8); c.fillStyle = '#bbb'; c.fillText(label, lx + 11, H - 21); lx += 20 + c.measureText(label).width; }
        }
        c.textAlign = 'left';
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 20, (Math.random() - 0.5) * shake * 20);
        ctx.clearRect(-20, -20, VW + 40, VH + 40);
        drawWorld();
        // gas clouds
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) if (map[y][x] === GAS && gasActive(x, y)) { const cx = x * TILE + 16, cy = y * TILE + 16; const gr = ctx.createRadialGradient(cx, cy, 4, cx, cy, GAS_RADIUS + Math.sin(time * 6) * 4); gr.addColorStop(0, 'rgba(120,220,90,0.45)'); gr.addColorStop(1, 'rgba(120,220,90,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, GAS_RADIUS + 6, 0, Math.PI * 2); ctx.fill(); }
        // searchlights
        for (const l of lights) {
            if (!l.broken && !powerOut()) {
                const hot = l.notice > 0;
                const grad = ctx.createRadialGradient(l.x, l.y, 6, l.x, l.y, LIGHT_RANGE);
                grad.addColorStop(0, hot ? 'rgba(255,120,100,0.45)' : 'rgba(210,235,255,0.40)'); grad.addColorStop(1, hot ? 'rgba(255,120,100,0.04)' : 'rgba(210,235,255,0.03)');
                ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.arc(l.x, l.y, LIGHT_RANGE, l.angle - LIGHT_HALF, l.angle + LIGHT_HALF); ctx.closePath(); ctx.fill();
            }
            ctx.fillStyle = '#2a2a30'; ctx.fillRect(l.x - 2, l.y - 2, 4, 14); ctx.fillStyle = '#55555f'; ctx.fillRect(l.x - 6, l.y + 10, 12, 3);
            ctx.save(); ctx.translate(l.x, l.y - 2); ctx.rotate(l.angle); ctx.fillStyle = '#6a6a76'; ctx.fillRect(-6, -5, 12, 10); ctx.fillStyle = l.broken ? '#222' : '#eaf4ff'; ctx.fillRect(4, -4, 3, 8); ctx.restore();
        }
        // swinging blades
        for (const b of blades) {
            ctx.save(); ctx.translate(b.px + 16, b.py + 16); ctx.rotate(b.angle);
            ctx.fillStyle = '#c8c8d4'; ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(0, -5); ctx.lineTo(14, 0); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill();
            ctx.rotate(Math.PI / 2); ctx.fillStyle = '#9a9aa8'; ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(0, -5); ctx.lineTo(14, 0); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        guards.forEach(drawCone);
        for (const k of creaks) { const [x, y] = k.split(',').map(Number); if (map[y][x] !== FLOOR) continue; ctx.fillStyle = 'rgba(200,170,110,0.22)'; ctx.fillRect(x * TILE + 3, y * TILE + 9, TILE - 6, 5); ctx.fillRect(x * TILE + 3, y * TILE + 18, TILE - 6, 5); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x * TILE + 3, y * TILE + 14, TILE - 6, 1); ctx.fillRect(x * TILE + 3, y * TILE + 23, TILE - 6, 1); }
        for (const p of prints) { const a = 0.35 * (1 - (time - p.t) / PRINT_LIFE); ctx.fillStyle = `rgba(40,25,15,${a})`; const side = (p.x + p.y) % 2 ? 4 : -4; const vert = p.dir === 'up' || p.dir === 'down'; ctx.beginPath(); ctx.ellipse(p.x * TILE + 16 + (vert ? side : 0), p.y * TILE + 16 + (vert ? 0 : side), vert ? 3 : 5, vert ? 5 : 3, 0, 0, Math.PI * 2); ctx.fill(); }
        for (const b of bodies) { if (b.hidden) { ctx.fillStyle = '#1a1a1e'; ctx.fillRect(b.px + 21, b.py + 23, 7, 4); ctx.fillStyle = '#3e4a36'; ctx.fillRect(b.px + 21, b.py + 19, 4, 4); continue; } const k = b.born === undefined ? 1 : Math.min(1, (time - b.born) / 0.35); ctx.save(); ctx.translate(b.px + 16, b.py + 16); ctx.rotate((Math.PI / 2) * k); ctx.globalAlpha = 0.85; ctx.fillStyle = b.guard ? 'rgba(0,0,0,0.25)' : 'rgba(120,10,10,0.5)'; ctx.beginPath(); ctx.ellipse(0, 4, 14, 8, 0, 0, Math.PI * 2); ctx.fill(); if (sprites.ready) { if (b.stripped) ctx.globalAlpha = 0.55; blit((sprites.frames[b.type] ?? sprites.frames.guard)[b.dir][0], -16, -16); } ctx.restore(); }
        if (sprites.ready) {
            ctx.save(); ctx.globalAlpha = player.hidden ? 0.45 : 1;
            if (!player.alive && (phase === 'dead' || phase === 'gameover')) { const k = Math.min(1, (time - deathAt) / 0.4); ctx.translate(player.px + 16, player.py + 16); ctx.rotate(-(Math.PI / 2) * k); ctx.translate(-16, -16); blit(sprites.frames.player[player.dir][0], 0, 0); }
            else blit((player.disguised ? sprites.frames.disguised : sprites.frames.player)[player.dir][player.frameIdx], player.px, player.py);
            ctx.restore();
        }
        else { ctx.fillStyle = player.alive ? '#ffdd00' : '#777'; ctx.fillRect(player.px + 6, player.py + 6, TILE - 12, TILE - 12); }
        if (muzzle > 0) { const a = DIR_ANGLE[player.dir]; ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.arc(player.px + 16 + Math.cos(a) * 16, player.py + 16 + Math.sin(a) * 16, 6, 0, Math.PI * 2); ctx.fill(); }
        for (const gr of grenades) {
            const k = Math.min(1, gr.t / gr.dur); const x = gr.x0 + (gr.x1 - gr.x0) * k, y = gr.y0 + (gr.y1 - gr.y0) * k - Math.sin(k * Math.PI) * 26;
            ctx.fillStyle = '#3a3a30'; ctx.fillRect(x - 3, y - 6, 6, 9); ctx.fillStyle = '#5a4a2a'; ctx.fillRect(x - 1.5, y - 12, 3, 7);
            if (k >= 1) { ctx.fillStyle = (Math.floor(time * (gr.fuse < 0.4 ? 20 : 8)) % 2) ? '#ff4040' : '#ffd080'; ctx.fillRect(x - 1.5, y - 14, 3, 3); }
        }
        if (powerOut()) { const left = powerOutUntil - time, w = TILE * 3, x = VW / 2 - w / 2; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, 6, w, 5); ctx.fillStyle = '#cfe6ff'; ctx.fillRect(x, 6, w * left / POWER_OUT, 5); ctx.fillStyle = '#cfe6ff'; ctx.font = '12px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText(`POWER OUT ${Math.ceil(left)}s`, VW / 2, 22); ctx.textAlign = 'left'; }
        for (const b of bodies) { if (!b.guard || b.hidden) continue; ctx.fillStyle = b.sleep < 6 ? '#ffb060' : '#cfe6ff'; ctx.font = '12px VT323, monospace'; const bob = Math.sin(time * 3) * 2; ctx.fillText(b.sleep < 6 ? 'z!' : 'z z', b.px + 20, b.py + 2 + bob); }
        if (papersCheck) { const left = Math.max(0, papersCheck.until - time), w = TILE * 2.6, x = player.px + 16 - w / 2, y = player.py < 48 ? player.py + 52 : player.py - 30; ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x - 4, y - 14, w + 8, 26); ctx.fillStyle = left < 0.5 ? '#ff6060' : '#ffe066'; ctx.font = 'bold 12px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText('PAPERS!  press E', player.px + 16, y - 3); ctx.fillRect(x, y + 3, w * left / PAPERS_TIME, 5); ctx.textAlign = 'left'; }
        if (chestTimer > 0 && chestAt) { const w = TILE * 1.4, x = player.px + 16 - w / 2, y = player.py - 10; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, 5); ctx.fillStyle = '#ffd080'; ctx.fillRect(x, y, w * Math.min(1, chestTimer / CHEST_TIME), 5); }
        for (const st of stones) { const k = st.t / st.dur; const x = st.x0 + (st.x1 - st.x0) * k, y = st.y0 + (st.y1 - st.y0) * k - Math.sin(k * Math.PI) * 26; ctx.fillStyle = '#c8c8c8'; ctx.fillRect(x - 2, y - 2, 4, 4); }
        { const nb = nearBody(); const koT = phase === 'playing' ? knockoutTarget() : null;
        if (koT) { const pulse = 0.6 + 0.4 * Math.sin(time * 10); ctx.strokeStyle = `rgba(159,208,255,${pulse})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(koT.px + 16, koT.py + 28, 13, 5, 0, 0, Math.PI * 2); ctx.stroke(); }
        const label = pickpocketTarget() ? 'E: lift the combination' : koT ? 'E: knock out' : nearBody()?.type === 'officer' && needsCode() ? 'E: search the officer' : player.carrying ? (tileAt(player.x, player.y) === HIDE ? 'E: hide body in crates' : 'E: drop body') : nb ? (canStrip(nb) ? 'E: take uniform' : 'E: pick up body') : null; if (label && phase === 'playing') { ctx.fillStyle = '#9fd0ff'; ctx.font = '16px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText(label, player.px + 16, player.py - 10); ctx.textAlign = 'left'; } }
        for (const b of enemyBullets) { ctx.strokeStyle = '#ff9050'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x - b.vx, b.y - b.vy); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        for (const b of bullets) { ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x - b.vx, b.y - b.vy); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        guards.forEach((g) => {
            if (sprites.ready) blit((sprites.frames[g.type] ?? sprites.frames.guard)[g.dir][g.frameIdx], g.px, g.py);
            else { ctx.fillStyle = g.state === 'alert' ? '#ff5555' : '#c33'; ctx.fillRect(g.px + 6, g.py + 6, TILE - 12, TILE - 12); }
            if (g.flash > 0) { const a = DIR_ANGLE[g.dir]; ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.arc(g.px + 16 + Math.cos(a) * 16, g.py + 16 + Math.sin(a) * 16, 5, 0, Math.PI * 2); ctx.fill(); }
            if (g.state !== 'alert' && (g.notice ?? 0) > 0.02) {
                const n = g.notice, cx = g.px + 16, cy = g.py - 7;
                ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 5, 0, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = n > 0.7 ? '#ff4040' : '#ffd23a'; ctx.beginPath(); ctx.ellipse(cx, cy, 9 * n, 5 * Math.min(1, n + 0.3), 0, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(cx, cy, 1.8, 0, Math.PI * 2); ctx.fill();
            }
            if (g.state === 'alert') { const bob = Math.abs(Math.sin(time * 8)) * 4; ctx.fillStyle = '#ff3b3b'; ctx.font = 'bold 20px Georgia, serif'; ctx.fillText('!', g.px + 12, g.py - 4 - bob); }
            else if (g.state === 'suspicious') { ctx.fillStyle = '#ffd23a'; ctx.font = 'bold 20px Georgia, serif'; ctx.fillText('?', g.px + 10, g.py - 4); }
            if (g.say && g.say.until > time) {
                ctx.font = '15px VT323, monospace'; const w = ctx.measureText(g.say.text).width + 10; const bx = Math.max(2, Math.min(VW - w - 2, g.px + 16 - w / 2)), by = g.py - 34;
                ctx.globalAlpha = Math.min(1, (g.say.until - time) * 3);
                ctx.fillStyle = 'rgba(240,240,230,0.95)'; ctx.fillRect(bx, by, w, 16); ctx.beginPath(); ctx.moveTo(g.px + 12, by + 16); ctx.lineTo(g.px + 16, by + 21); ctx.lineTo(g.px + 20, by + 16); ctx.fill();
                ctx.fillStyle = '#111'; ctx.fillText(g.say.text, bx + 5, by + 12); ctx.globalAlpha = 1;
            }
        });
        // aim telegraph: dashed while the guard is lining up, solid just before the shot
        for (const g of guards) {
            if (!(g.aimTimer > 0.0001) || g.state !== 'alert') continue;
            const k = Math.min(1, g.aimTimer / (diff().aim * GUARD_TYPES[g.type ?? 'guard'].aim));
            ctx.strokeStyle = `rgba(255,40,40,${0.25 + 0.6 * k})`; ctx.lineWidth = 1 + k * 1.5; ctx.setLineDash(k < 1 ? [4, 4] : []);
            ctx.beginPath(); ctx.moveTo(g.px + 16, g.py + 16); ctx.lineTo(player.px + 16, player.py + 16); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
        }
        // carried body over the shoulder
        if (player.carrying && sprites.ready) { const b = player.carrying; ctx.save(); ctx.translate(player.px + 16, player.py + 6); ctx.rotate(Math.PI / 2); ctx.scale(0.7, 0.7); blit((sprites.frames[b.type] ?? sprites.frames.guard)[b.dir ?? 'down'][0], -16, -16); ctx.restore(); }
        particles.forEach((p) => { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.col; ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }); ctx.globalAlpha = 1;
        // ambient dust motes
        for (const m of motes) { m.x += Math.sin(time * 0.7 + m.ph) * 0.15; m.y -= m.s * 0.12; if (m.y < -4) { m.y = VH + 4; m.x = Math.random() * VW; } ctx.fillStyle = `rgba(255,240,200,${0.08 + 0.1 * Math.sin(time * 1.3 + m.ph) ** 2})`; ctx.fillRect(m.x, m.y, 1.5, 1.5); }
        drawLighting();
        drawGlow();
        drawRoomTransition();
        // beginner guide (H): where to go next and where the patrols walk
        if (assistOn() && phase === 'playing') {
            const find = (tile) => { for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) if (map[y][x] === tile) return [x, y]; return null; };
            let goal = null, label = '';
            const plansHere = find(PLANS);
            if (lockdown) { goal = levels[levelIndex].player_start; label = levelIndex === 0 ? 'Escape through the gate' : 'Take the stairs back up'; }
            else if (plansHere && player.hasKey && !player.code) {
                const body = bodies.find((b) => b.type === 'officer' && !b.hidden);
                const off = guards.filter((g) => g.type === 'officer').sort((a, b) => Math.hypot(a.px - player.px, a.py - player.py) - Math.hypot(b.px - player.px, b.py - player.py))[0];
                const src = body ?? off;
                if (src) { goal = [Math.floor((src.px + 16) / TILE), Math.floor((src.py + 16) / TILE)]; label = body ? 'Search the officer for the safe combination (E)' : 'Lift the safe combination from an officer (E from behind)'; }
                else { goal = plansHere; label = 'Take the war plans'; }
            }
            else if (plansHere && player.hasKey) { goal = plansHere; label = 'Open the safe and take the war plans'; }
            else if (!player.hasKey && find(KEY)) { goal = find(KEY); label = 'Get the key'; }
            else { goal = find(EXIT); label = 'Take the stairs down'; }
            ctx.setLineDash([2, 5]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,120,120,0.35)';
            for (const g of guards) { if (g.state !== 'calm' || g.patrol.length < 2) continue; ctx.beginPath(); g.patrol.forEach((p, i) => { const x = p[0] * TILE + 16, y = p[1] * TILE + 16; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.closePath(); ctx.stroke(); }
            ctx.setLineDash([]);
            if (goal) {
                const gx = goal[0] * TILE + 16, gy = goal[1] * TILE + 16, pxc = player.px + 16, pyc = player.py + 16;
                const pulse = 0.5 + 0.5 * Math.sin(time * 4);
                ctx.strokeStyle = `rgba(120,255,160,${0.35 + 0.4 * pulse})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(gx, gy, 13 + pulse * 4, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
                const dist = Math.hypot(gx - pxc, gy - pyc);
                if (dist > 48) { const a = Math.atan2(gy - pyc, gx - pxc); ctx.save(); ctx.translate(pxc + Math.cos(a) * 26, pyc + Math.sin(a) * 26); ctx.rotate(a); ctx.fillStyle = 'rgba(120,255,160,0.9)'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore(); }
                ctx.font = '17px VT323, monospace'; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(6, 6, ctx.measureText(`Goal: ${label}`).width + 12, 19); ctx.fillStyle = '#9fffa0'; ctx.fillText(`Goal: ${label}`, 12, 20);
            }
        }
        // one-time hint box
        if (hint && hint.until > time && phase === 'playing') {
            const a = Math.max(0, Math.min(1, (time - hint.at) * 4, hint.until - time));
            ctx.save(); ctx.globalAlpha = a; ctx.font = '17px VT323, monospace';
            const words = hint.text.split(' '); const lines = []; let cur = '';
            for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > VW - 90 && cur) { lines.push(cur); cur = w; } else cur = t; }
            lines.push(cur);
            const h = 12 + lines.length * 18, y = VH - h - 10;
            ctx.fillStyle = URGENT_HINTS.includes(hint.key) ? 'rgba(60,8,8,0.88)' : 'rgba(8,8,14,0.85)'; ctx.fillRect(30, y, VW - 60, h);
            ctx.strokeStyle = URGENT_HINTS.includes(hint.key) ? '#ff6060' : '#f2d06b'; ctx.strokeRect(30.5, y + 0.5, VW - 61, h - 1);
            ctx.fillStyle = '#eee'; ctx.textAlign = 'center'; lines.forEach((l, i) => ctx.fillText(l, VW / 2, y + 20 + i * 18));
            ctx.restore();
        }
        // vignette
        const vg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.45, VW / 2, VH / 2, VW * 0.72); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
        ripples = ripples.filter((rp) => time - rp.born < 0.9);
        for (const rp of ripples) { const k = (time - rp.born) / 0.9; ctx.strokeStyle = `rgba(255,230,160,${0.5 * (1 - k)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(rp.x, rp.y, rp.r * (0.25 + 0.75 * k), 0, Math.PI * 2); ctx.stroke(); } ctx.lineWidth = 1;
        // last known position: where the hunting guards think you are, once they have lost sight of you
        const hunt = guards.find((g) => g.state === 'alert' && !g.sees && g.lastSeen && now() - g.lastSeen.time < ALERT_MEMORY_MS);
        if (hunt && sprites.ready && player.alive && (hunt.lastSeen.x !== player.x || hunt.lastSeen.y !== player.y)) {
            const lx = hunt.lastSeen.x * TILE, ly = hunt.lastSeen.y * TILE;
            ctx.globalAlpha = 0.28 + 0.1 * Math.sin(time * 5); blit(sprites.frames.player[player.dir][0], lx, ly); ctx.globalAlpha = 1;
            ctx.strokeStyle = 'rgba(255,90,90,0.7)'; ctx.setLineDash([4, 3]); ctx.strokeRect(lx + 3, ly + 3, TILE - 6, TILE - 6); ctx.setLineDash([]);
        }
        if (phase === 'playing' && player.alive) {
            const label = interactLabel();
            if (label) {
                ctx.font = '15px VT323, monospace'; const text = `E  ${label}`, w = ctx.measureText(text).width + 12;
                const bx = Math.max(2, Math.min(VW - w - 2, player.px + 16 - w / 2)), by = Math.max(2, player.py - 22 - Math.abs(Math.sin(time * 4)) * 2);
                ctx.fillStyle = 'rgba(10,12,20,0.85)'; ctx.fillRect(bx, by, w, 16); ctx.strokeStyle = '#8fc8ff'; ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, 15);
                ctx.fillStyle = '#cfe6ff'; ctx.fillText(text, bx + 6, by + 12);
            }
        }
        popups.forEach((p) => { ctx.globalAlpha = Math.min(1, p.life); ctx.fillStyle = p.col; ctx.font = '18px VT323, monospace'; ctx.textAlign = 'center'; ctx.fillText(p.text, p.x, p.y); }); ctx.globalAlpha = 1; ctx.textAlign = 'left';
        if (player.sprinting) { ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.arc(player.px + 16, player.py + 16, SPRINT_NOISE * (0.6 + 0.4 * ((time * 2) % 1)), 0, Math.PI * 2); ctx.stroke(); }
        if (lockdown && alarmUntil <= time) { ctx.fillStyle = `rgba(255,0,0,${0.03 + 0.03 * Math.abs(Math.sin(time * 2))})`; ctx.fillRect(-20, -20, VW + 40, VH + 40); ctx.fillStyle = '#ff6060'; ctx.font = 'bold 14px Cinzel, Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText('LOCKDOWN — ESCAPE TO THE GATE', VW / 2, 18); ctx.textAlign = 'left'; }
        if (alarmUntil > time) { ctx.fillStyle = `rgba(255,0,0,${0.06 + 0.07 * Math.abs(Math.sin(time * 6))})`; ctx.fillRect(-20, -20, VW + 40, VH + 40); ctx.fillStyle = '#ff4040'; ctx.font = 'bold 18px Cinzel, Georgia, serif'; ctx.textAlign = 'center'; ctx.fillText(`ALARM  ${Math.ceil(alarmUntil - time)}`, VW / 2, 22); ctx.textAlign = 'left'; }
        if (dizzy > 0) { ctx.fillStyle = `rgba(120,220,90,${0.08 + 0.08 * Math.sin(time * 7)})`; ctx.fillRect(-20, -20, VW + 40, VH + 40); }
        if (flash > 0) { ctx.fillStyle = `rgba(255,0,0,${Math.min(0.5, flash)})`; ctx.fillRect(-20, -20, VW + 40, VH + 40); }
        ctx.restore();

        const lvl = levels[levelIndex];
        if (phase === 'title') overlay('Mini Castle Wolfenstein', ['Steal the war plans from the War Room, then escape back to the gate.', 'Guards investigate noises: throw stones (Q) to lure them away.', 'Take a fallen guard\'s uniform (E) to walk past the rest.', `Difficulty:  ${['easy', 'normal', 'hard'].map((d, i) => `${i + 1} ${d === difficulty ? '[' + DIFFICULTY[d].label + ']' : DIFFICULTY[d].label}`).join('   ')}`, `${diff().label}: ${diff().blurb}.`, ...(hasSave ? ['Press C to continue your saved campaign'] : []), ...(daily ? [`Press D for today's challenge: ${daily.title}`] : [])], 'Press Space or tap to start a new campaign', { castle: true });
        else if (phase === 'paused') { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, VW, VH); }
        else if (phase === 'map') { ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, 0, VW, VH); drawCastle(ctx, VW, VH, true); ctx.fillStyle = '#ffe066'; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('The castle · M or Esc to return · exits lead to the next room, dotted lines are portals', VW / 2, VH - 8); ctx.font = 'bold 13px Cinzel, Georgia, serif'; ctx.fillText(lockdown ? 'Lockdown. Get back to the gate in the Cellar.' : `Castle map · room ${levelIndex + 1} of ${levels.length}`, VW / 2, 13); ctx.textAlign = 'left'; }
        else if (phase === 'levelclear') overlay(`${lvl.name} cleared`, [...(clearSummary ? [`${starText(clearSummary.stars)}   ${clearSummary.time.toFixed(1)}s`, `Gold ${clearSummary.gold}${clearSummary.allGold ? ' ✓' : ''}   ·   ${clearSummary.alarm ? 'Alarm raised ✗' : 'No alarm ✓'}   ·   ${clearSummary.ghost ? `Unseen ✓ +${GHOST_POINTS}` : 'Spotted ✗'}`, bestLine(clearSummary)] : []), `Score ${score}   ·   ${completed.size} of ${levels.length} rooms cleared`, ...(completed.size === levels.length && missingRequired().length ? [`Go back for the ${missingRequired()[0].obj.label.toLowerCase()}`] : [])], 'Press Space to continue');
        else if (phase === 'dead') { if (time - deathAt > 0.7) overlay(message.split('\n')[0].replace(/[!.]$/, '') || 'Caught!', [`${lives} ${lives === 1 ? 'life' : 'lives'} left`, ...(diff().keepLoot ? ['You keep your key and gold.'] : [])], 'Press Space to retry'); }
        else if (phase === 'gameover') { if (time - deathAt > 0.7) overlay('Game over', [`Final score ${score}`], 'Press Space to try again'); }
        else if (phase === 'won') overlay('You escaped with the plans!', [`Final score ${score}  ·  ${kills} guard${kills === 1 ? '' : 's'} shot  ·  ${stats.alarms} alarm${stats.alarms === 1 ? '' : 's'}`, ...(earned.length ? ['New achievements: ' + earned.map((e) => `${e.icon}\u00a0${e.title.replace(/ /g, '\u00a0')}`).join('  ·  ')] : ['See the leaderboard for your achievements.'])], 'Press Space to play again');
        if (pauseMenu) { const show = phase === 'paused'; if (pauseMenu.hidden === show) pauseMenu.hidden = !show; if (show) document.getElementById('menuGuide').textContent = assistOn() ? 'on' : 'off'; }

        drawCastle(cctx, 260, 190, false);
        if (bestEl && phase !== 'title') { const mine = myBest(levelIndex), rec = castleRecord(levelIndex); const txt = [mine !== Infinity ? `Best ${(mine / 1000).toFixed(1)}s` : null, rec !== null ? `Record ${(rec / 1000).toFixed(1)}s` : null].filter(Boolean).join(' · '); if (bestEl.textContent !== txt) bestEl.textContent = txt; }
        timerEl.textContent = phase === 'title' ? '0.0s' : `${(elapsedMs() / 1000).toFixed(1)}s`;
        scoreEl.textContent = score;
        livesEl.textContent = '♥'.repeat(Math.max(0, lives)) + '♡'.repeat(Math.max(0, diff().lives - lives));
        const objEl = document.getElementById('objectives');
        if (objEl) {
            const rows = (lvl.objectives ?? []).map((o) => { const done = isDone(levelIndex, o.id); const failed = o.id === 'no_alarm' && levelAlarmed; return `<li class="${done ? 'done' : failed ? 'failed' : ''}">${done ? '✓' : failed ? '✗' : '○'} ${o.label}${o.required ? ' <em>(required)</em>' : ''}</li>`; });
            const miss = missingRequired();
            const main = miss.length ? `○ ${miss[0].obj.label}${miss[0].obj.id === 'gate' ? ` (${levels[0].name})` : ` in ${levels[miss[0].level].name}`}` : phase === 'won' ? '✓ Castle escaped' : '○ Steal the war plans';
            objEl.innerHTML = `<div class="main">${main}</div><ul>${rows.join('')}</ul>`;
        }
        const weaponEl = document.getElementById('weapon');
        if (weaponEl) weaponEl.textContent = `${player.gun ? `Pistol: ${player.ammo} rounds` : 'Unarmed'} · Stones: ${player.stones}${player.disguised ? ' · Disguised' : ''}${player.carrying ? ' · Carrying a body' : ''}${player.grenades ? ` · Grenades: ${player.grenades}` : ''}${player.vest ? ' · Vest' : ''}${player.code ? ' · Safe combination' : ''}${dailyDate ? ' · DAILY' : ''}`;
        info.textContent = `${lvl.name}${player.hidden ? '  (hidden)' : dizzy > 0 ? '  (dizzy!)' : player.sprinting ? '  (sprinting!)' : player.disguised ? '  (in uniform)' : ''}\nKey: ${player.hasKey ? 'yes' : 'no'}   Gold: ${treasureFound}/${treasureTotal}   Rooms: ${completed.size}/${levels.length}   ${levelSpotted ? 'Seen' : 'Unseen 👻'}\n${message}`;
    }

    // Debug hook for automated checks: only when the page is opened with ?debug=1
    if (new URLSearchParams(location.search).has('debug')) {
        window.__woolfie = {
            state: () => ({ phase, levelIndex, papers: papersCheck ? +(papersCheck.until - time).toFixed(2) : null, sleepers: bodies.filter((b) => b.guard).map((b) => +b.sleep.toFixed(1)), score, powerOut: powerOut(), powerLeft: Math.max(0, +(powerOutUntil - time).toFixed(1)), guards: guards.length, bodies: bodies.length, alarm: alarmUntil > time, reinforcements: reinforcements.length, kills, difficulty, hasSave, enemyBullets: enemyBullets.length, message, guardTypes: guards.map((g) => g.type), guardStates: guards.map((g) => g.state), code: player.code, guardPos: guards.map((g) => [Math.round(g.px), Math.round(g.py), g.dir, g.type]), lights: lights.map((l) => ({ broken: l.broken, notice: +l.notice.toFixed(2), angle: +l.angle.toFixed(2), tx: l.tx, ty: l.ty })), stars: [...roomStars.entries()], says: guards.map((g) => (g.say && g.say.until > time ? g.say.text : null)), notice: guards.map((g) => +(g.notice ?? 0).toFixed(2)), assist: assistOn(), hasKey: player.hasKey, user: api.user, serverSave: !!api.save, grenades: player.grenades, vest: player.vest, mods: [...mods], dailyDate, dailyLoaded: !!daily, chestTimer, carrying: !!player.carrying, hiddenBodies: bodies.filter((b) => b.hidden).length, hint: hint?.key ?? null, aimTimers: guards.map((g) => g.aimTimer ?? 0), lockdown, stats, earned, atEntrance: atEntrance(), lives, stones: player.stones, disguised: player.disguised, bodiesFound: bodies.filter((b) => b.found).length, ammo: player.ammo, gun: player.gun, score, objectives: [...objectivesDone.entries()].map(([k, v]) => [k, [...v]]), roomGuards: [...levelStates.entries()].map(([k, v]) => [k, v.guards.length]) }),
            givePistol: () => { player.gun = true; player.ammo = GUN_AMMO; }, fire, raiseAlarm, markObjective,
            teleport: (x, y) => { player.x = x; player.y = y; player.px = x * TILE; player.py = y * TILE; lastTile = [x, y]; },
            face: (d) => { player.dir = d; }, resumeCampaign, saveCampaign, setDifficulty: (d) => { difficulty = d; }, alertAll: alertAllGuards, throwStone, takeUniform, interact, throwGrenade, clearBodies: () => { bodies = []; }, givePapersCheck: () => { const g = guards.find((q) => q.type === 'officer'); if (g) papersCheck = { g, until: time + PAPERS_TIME }; }, explode, giveGrenades: (n) => { player.grenades = n; }, startDaily: () => startCampaign({ dailyRun: true }), goBack: goBackUpstairs, pickPlans: () => { lockdown = true; markObjective('plans'); }, markPlans: () => doneSet(levels.findIndex((l) => (l.objectives ?? []).some((o) => o.id === 'plans'))).add('plans'), addBody: (x, y) => bodies.push({ px: x * TILE, py: y * TILE, dir: 'down', type: 'guard', born: time - 1 }), killGuard: (i) => { const g = guards.splice(i, 1)[0]; bodies.push({ px: g.px, py: g.py, dir: g.dir, type: g.type, born: time - 1 }); },
        };
    }

    let last = now();
    function loop(t) { const dt = Math.min(0.05, (t - last) / 1000); last = t; update(dt); draw(); requestAnimationFrame(loop); }
    loadLevel(startAt); phase = 'title';
    requestAnimationFrame(loop);
}
