(function(){
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = 800;
canvas.height = 600;

const $ = (id)=>document.getElementById(id);
const scoreEl = $('score');
const hiEl = $('hi');
const stageEl = $('stage');
const waveEl = $('wave');
const lifeIconsEl = $('lifeicons');
const wrapEl = $('wrap');

// Spiel Fenster an Browser-Fenstergröße anpassen (Seitenverhältnis bleibt 4:3)
function fitGameToWindow(){
  const pad = 24;
  const scale = Math.max(0.2, Math.min(
    (window.innerWidth - pad) / 810,
    (window.innerHeight - pad) / 610
  ));
  wrapEl.style.transform = 'scale(' + scale + ')';
}
window.addEventListener('resize', fitGameToWindow);
fitGameToWindow();

// ---------- Audio (Web Audio API, 80er Arcade-Stil) ----------
let audioCtx;
function startAudio(){
  try{
    if(!audioCtx){
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if(audioCtx.state === 'suspended'){
      const p = audioCtx.resume();
      if(p && p.catch) p.catch(()=>{});
    }
  }catch(e){
    audioCtx = null;
  }
}
function audioReady(){
  if(!audioCtx) startAudio();
  return !!audioCtx;
}
function playTone(type, freq, duration, vol, startTime){
  if(!audioReady()) return;
  const t = startTime || audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  o.connect(g);
  g.connect(audioCtx.destination);
  o.start(t);
  o.stop(t + duration);
  return {o,g};
}
function playShoot(){ playTone('square', 900, 0.08, 0.1); }
function playExplosion(vol = 0.35, dur = 0.4){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * dur, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i] = (Math.random()*2 - 1) * Math.exp(-i / (audioCtx.sampleRate * dur * 0.15));
  const b = audioCtx.createBufferSource();
  b.buffer = buf;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  b.connect(g); g.connect(audioCtx.destination);
  b.start(t);
}
function playDeepBoom(startFreq, endFreq, dur, vol, noiseVol){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  // Tiefer Sub-Bass-Sweep
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(startFreq, t);
  o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(t); o.stop(t + dur);
  // Tief gefiltertes Rauschen als Druckwelle
  const nDur = Math.min(dur, 1.0);
  const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * nDur, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for(let i=0;i<d.length;i++){
    d[i] = (Math.random()*2 - 1) * Math.exp(-i / (audioCtx.sampleRate * nDur * 0.3));
  }
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  const filt = audioCtx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(520, t);
  filt.frequency.exponentialRampToValueAtTime(90, t + nDur);
  const ng = audioCtx.createGain();
  ng.gain.setValueAtTime(noiseVol, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + nDur);
  src.connect(filt); filt.connect(ng); ng.connect(audioCtx.destination);
  src.start(t);
}
function playPlayerExplosion(){
  playDeepBoom(150, 42, 0.75, 0.38, 0.22);
}
function playBossBigExplosion(){
  playDeepBoom(85, 22, 1.6, 0.42, 0.26);
  playDeepBoom(55, 16, 1.2, 0.18, 0.08);
}
function playBossHit(){ playTone('sawtooth', 120, 0.25, 0.25); }
function playBossShoot(){ playTone('square', 140, 0.15, 0.12); }
function playTick(){
  playTone('square', 1320, 0.035, 0.07);
  playTone('square', 880, 0.03, 0.045);
}
function playShieldHit(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  playTone('square', 1500, 0.05, 0.06, t);
  playTone('sawtooth', 320, 0.14, 0.10, t);
}
function playShieldDown(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(760, t);
  o.frequency.exponentialRampToValueAtTime(80, t + 0.5);
  g.gain.setValueAtTime(0.16, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(t); o.stop(t + 0.5);
}
function playShieldUp(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  playTone('sine', 300, 0.12, 0.08, t);
  playTone('sine', 620, 0.20, 0.06, t + 0.08);
}
function playDive(x, mode){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  const pan = Math.max(-1, Math.min(1, (x / 800) * 2 - 1));
  const sweep = (type, f0, f1, start, dur, vol) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t + start);
    o.frequency.exponentialRampToValueAtTime(f1, t + start + dur);
    g.gain.setValueAtTime(0.0001, t + start);
    g.gain.linearRampToValueAtTime(vol, t + start + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
    o.connect(g);
    let dest = g;
    if(audioCtx.createStereoPanner){
      const p = audioCtx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      dest = p;
    }
    dest.connect(audioCtx.destination);
    o.start(t + start);
    o.stop(t + start + dur + 0.02);
  };
  // Doppler-artiger Absturz-Sweep.
  sweep('sawtooth', 1450, 180, 0, 0.72, 0.075);
  if(mode === 'loop'){
    // Zusätzliches Aufheulen für den Looping.
    sweep('triangle', 300, 1250, 0.06, 0.34, 0.05);
    sweep('sawtooth', 1200, 260, 0.42, 0.52, 0.04);
  }
}
function playPowerup(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  [520,660,780,1040].forEach((f,i)=>{
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type='square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.1, t + i*0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i*0.07 + 0.2);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t + i*0.07); o.stop(t + i*0.07 + 0.2);
  });
}
function playWaveClear(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  [440,554,659,880].forEach((f,i)=>{
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type='square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.12, t + i*0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i*0.09 + 0.25);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t + i*0.09); o.stop(t + i*0.09 + 0.25);
  });
}
function playVictoryFanfare(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  const notes = [
    {f:523.25, at:0.00, d:0.32, v:0.11},
    {f:659.25, at:0.30, d:0.32, v:0.11},
    {f:783.99, at:0.60, d:0.32, v:0.12},
    {f:1046.50, at:0.90, d:1.10, v:0.13},
    {f:783.99, at:0.90, d:1.10, v:0.08},
    {f:1046.50, at:1.44, d:1.30, v:0.12},
    {f:1318.51, at:1.44, d:1.30, v:0.08}
  ];
  notes.forEach(n=>{
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(n.f, t + n.at);
    g.gain.setValueAtTime(0.0001, t + n.at);
    g.gain.linearRampToValueAtTime(n.v, t + n.at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.at + n.d);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t + n.at); o.stop(t + n.at + n.d);
  });
}
function playGameOver(){
  if(!audioReady()) return;
  const t = audioCtx.currentTime;
  [220,180,140,100,60].forEach((f,i)=>{
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type='sawtooth'; o.frequency.value = f;
    g.gain.setValueAtTime(0.2, t + i*0.15);
    g.gain.linearRampToValueAtTime(0.0001, t + i*0.15 + 0.5);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t + i*0.15); o.stop(t + i*0.15 + 0.5);
  });
}

// ---------- Sprite-Pixelart (prozedural, kein externes Bild nötig) ----------
function makeSprite(fn,w,h){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  fn(c.getContext('2d'));
  return c;
}
const sprites = {};

// Die drei Helden in Einsatzreihenfolge (3 Leben -> 2 -> 1)
const heroes = [
  {name:'CMDR Flaume', color:'#00e5ff'},
  {name:'ChrisRichi', color:'#ff4fd8'},
  {name:'Solitudinarian', color:'#ffd23f'}
];

// Hintergrundbild aus dem CSS laden und im Canvas zeichnen
const bgEl = document.querySelector('.title-bg');
const bgUrl = getComputedStyle(bgEl).backgroundImage.replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
const bgImage = new Image();
bgImage.src = bgUrl;

// Pixelmap -> Sprite (jedes Zeichen = ein Pixelblock)
function pixelSprite(rows, palette, scale){
  const h = rows.length, w = rows[0].length;
  return makeSprite((c)=>{
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const col = palette[rows[y][x]];
        if(col){ c.fillStyle = col; c.fillRect(x*scale, y*scale, scale, scale); }
      }
    }
  }, w*scale, h*scale);
}

// Porträt-Büste der drei Helden (Pixelart)
function makePortrait(o){
  return makeSprite((c)=>{
    const u=2;
    const p=(x,y,w,h,col)=>{ c.fillStyle=col; c.fillRect(x*u,y*u,w*u,h*u); };
    // Schultern / Anzug
    p(2,12,12,4,o.suit);
    p(3,11,10,1,o.suit);
    p(2,15,12,1,o.suitDark);
    p(1,13,1,3,o.suitDark); p(14,13,1,3,o.suitDark);
    // Kragen
    p(5,10,6,2,o.collar);
    p(7,10,2,2,o.suitDark);
    // Hals
    p(7,8,2,2,o.skinDark);
    // Kopf
    p(5,2,6,7,o.skin);
    // Haare
    p(5,1,6,1,o.hair);
    p(4,2,8,2,o.hair);
    p(4,4,1,2,o.hair); p(11,4,1,2,o.hair);
    // Ohren
    p(4,6,1,1,o.skin); p(11,6,1,1,o.skin);
    // Augen
    p(6,5,1,1,'#12121a'); p(9,5,1,1,'#12121a');
    // Brille
    if(o.glasses){
      p(5,4,3,1,o.glasses); p(8,4,3,1,o.glasses);
      p(5,5,1,1,o.glasses); p(10,5,1,1,o.glasses);
      p(5,6,3,1,o.glasses); p(8,6,3,1,o.glasses);
      p(7,5,1,1,o.glasses);
    }
    // Nase
    p(8,6,1,1,o.skinDark);
    // Bart
    if(o.beard) p(5,7,6,2,o.beard);
    // Mund
    p(7,7,2,1,o.mouth);
    // Stoppeln
    if(o.stubble) p(5,8,6,1,o.stubble);
    // Anzugdetails
    p(3,12,1,2,o.accent); p(12,12,1,2,o.accent);
    p(7,13,2,2,o.accent);
  },32,32);
}

function initSprites(){
  // Spieler: CMDR Flaume Schiff, 42x30 Pixelart
  const plMap = [
    "......CC......",
    ".....CCCC.....",
    ".....CWWC.....",
    "....CCWWCC....",
    "..CCCCWWCCCC..",
    ".CCCCCCCCCCCC.",
    "CC..CCCCCC..CC",
    "C....CCCC....C",
    "....MM..MM....",
    "...MYY..YYM..."
  ];
  const plPalettes = [
    {C:heroes[0].color, W:'#ffffff', M:'#ff4fd8', Y:'#ffd23f'},
    {C:heroes[1].color, W:'#ffffff', M:'#00e5ff', Y:'#ffd23f'},
    {C:heroes[2].color, W:'#ffffff', M:'#ff4fd8', Y:'#ff8c00'}
  ];
  sprites.playerHeroes = plPalettes.map(p => pixelSprite(plMap, p, 3));

  // Gegner 1: roter Jäger, 24x18, zwei Animationsframes (Flügel schlagen)
  const e1A = [
    "..R......R..",
    "...RRRRRR...",
    "..RRRRRRRR..",
    ".RRRRRRRRRR.",
    "RRRRRWWWRRRR",
    "RRRRRCCRRRRR",
    ".RRRRRRRRRR.",
    "..RR.RR.RR..",
    ".YY..YY..YY."
  ];
  const e1B = [
    "..R......R..",
    "...RRRRRR...",
    "..RRRRRRRR..",
    ".RRRRRRRRRR.",
    "RRRRRWWWRRRR",
    "RRRRRCCRRRRR",
    "RRRRRRRRRRRR",
    ".RR.RR.RR.R.",
    "YY..YY..YY.."
  ];
  const pal1 = {R:'#ff3b30', W:'#ffffff', C:'#00e5ff', Y:'#ffd23f'};
  sprites.enemy1 = [pixelSprite(e1A,pal1,2), pixelSprite(e1B,pal1,2)];

  // Gegner 2: grüner Elite-Jäger, 24x18, zwei Animationsframes
  const e2A = [
    "....GGGG....",
    "..GGGGGGGG..",
    ".GGGGGGGGGG.",
    "GGGGGGGGGGGG",
    "GGGGDDDDGGGG",
    "GGGDYWWYDGGG",
    "GGGGDDDDGGGG",
    "..GG.GG.GG..",
    ".Y..Y..Y..Y."
  ];
  const e2B = [
    "....GGGG....",
    "..GGGGGGGG..",
    ".GGGGGGGGGG.",
    "GGGGGGGGGGGG",
    "GGGGDDDDGGGG",
    "GGGDYWWYDGGG",
    "GGGGDDDDGGGG",
    "GGGGGGGGGGGG",
    "YY..YY..YY.."
  ];
  const pal2 = {G:'#39ff14', D:'#0a7a0a', W:'#ffffff', Y:'#ffd23f'};
  sprites.enemy2 = [pixelSprite(e2A,pal2,2), pixelSprite(e2B,pal2,2)];
  // Rote Variante derselben Pixelform für den Lebensbalken-Effekt
  const pal2red = {G:'#ff3b30', D:'#7a0a0a', W:'#ffffff', Y:'#ffd23f'};
  sprites.enemy2red = [pixelSprite(e2A,pal2red,2), pixelSprite(e2B,pal2red,2)];

  // Boss Aelon: großer, bedrohlicher Schlachtkreuzer (180x120), zwei Frames
  function makeBoss(frame){
    return makeSprite((c)=>{
      const u=5;
      const p=(x,y,w,h,col)=>{ c.fillStyle=col; c.fillRect(x*u,y*u,w*u,h*u); };
      const m=(x,y,w,h,col)=>p(36-x-w,y,w,h,col);
      const W1='#3b0d52', W2='#54136f', W3='#7a1fa2', H1='#220632', H2='#3b0d52', H3='#54136f',
            ED='#c04dff', DK='#0b0210', RD='#ff2a2a', RD2='#ff9a9a', CY='#00e5ff';
      // Hörner
      p(4,1,3,2,W2); p(4,3,2,4,W2); m(4,1,3,2,W2); m(4,3,2,4,W2);
      p(4,1,3,1,ED); m(4,1,3,1,ED);
      p(4,3,1,4,ED); m(4,3,1,4,ED);
      // Flügel
      p(2,7,9,3,W2); m(2,7,9,3,W2);
      p(0,10,12,6,W2); m(0,10,12,6,W2);
      p(3,16,9,3,W1); m(3,16,9,3,W1);
      p(6,19,7,2,W1); m(6,19,7,2,W1);
      // Flügelkanten + Streifen
      p(2,7,1,3,ED); m(2,7,1,3,ED);
      p(0,10,1,6,ED); m(0,10,1,6,ED);
      p(3,16,1,3,W3); m(3,16,1,3,W3);
      p(6,19,1,2,W3); m(6,19,1,2,W3);
      p(2,12,8,1,W3); m(2,12,8,1,W3);
      p(4,8,6,1,W3); m(4,8,6,1,W3);
      // Rumpf
      p(8,8,20,11,H1);
      p(10,19,16,1,H2);
      p(12,20,12,3,H1);
      // Rumpfkanten
      p(8,8,20,1,H3);
      p(8,8,1,11,ED); m(8,8,1,11,ED);
      p(10,19,16,1,H3);
      p(12,20,12,1,ED);
      // Brücke
      p(15,4,6,2,'#06222a');
      p(15,4,6,1,CY);
      p(12,3,12,1,H3);
      // Sensoren
      p(10,8,2,2,RD); m(10,8,2,2,RD);
      p(11,9,1,1,RD2); m(11,9,1,1,RD2);
      // Seitengeschütze
      p(1,12,2,3,DK); m(1,12,2,3,DK);
      // Bordkanonen
      p(7,19,3,4,DK); m(7,19,3,4,DK);
      p(8,22,1,1,RD); m(8,22,1,1,RD);
      // Triebwerke
      if(frame===0){
        p(14,21,2,2,CY); p(20,21,2,2,CY);
        p(14,23,3,1,'#aef6ff'); p(19,23,3,1,'#aef6ff');
      } else {
        p(14,20,2,3,CY); p(20,20,2,3,CY);
        p(14,23,4,1,'#ffffff'); p(18,23,4,1,'#ffffff');
      }
      // Energiekern (pulsiert)
      if(frame===0){
        p(14,11,8,7,H3);
        p(15,12,6,5,RD);
        p(17,14,2,1,RD2);
      } else {
        p(13,10,10,9,ED);
        p(15,11,6,7,RD);
        p(17,13,2,2,'#ffffff');
      }
    },180,120);
  }
  sprites.bossA = makeBoss(0);
  sprites.bossB = makeBoss(1);

  // Leben-Icons: Porträts der drei Helden
  sprites.life1 = makePortrait({ // CMDR Flaume: dunkle Haare, Stoppeln, Cyan-Anzug
    hair:'#2e2018', skin:'#e6b088', skinDark:'#c98f66',
    suit:'#123246', suitDark:'#0a1f2e', collar:'#cfeeff',
    accent:'#00e5ff', mouth:'#8a4a3a', stubble:'#6b4a34'
  });
  sprites.life2 = makePortrait({ // ChrisRichi: schwarzer Bart, Brille, Magenta-Anzug
    hair:'#141414', skin:'#d9a07a', skinDark:'#b97e58',
    suit:'#33102e', suitDark:'#20081d', collar:'#ffd6f6',
    accent:'#ff4fd8', mouth:'#7a3a30', beard:'#141414', glasses:'#cfd8e3'
  });
  sprites.life3 = makePortrait({ // Solitudinarian: graue Haare, goldene Brille, Gelb-Anzug
    hair:'#b9c2cc', skin:'#e0aa84', skinDark:'#c08a64',
    suit:'#33290c', suitDark:'#1f1906', collar:'#fff2c0',
    accent:'#ffd23f', mouth:'#8a4a3a', glasses:'#ffd23f'
  });
}

// ---------- Spielzustand ----------
let state = 'TITLE'; // TITLE, PLAYING, WAVE_CLEAR, BOSS_INTRO, BOSS, BOSS_EXPLODING, POST_BOSS_INTRO, STAGE_CLEAR, GAMEOVER
let score = 0;
let hiScore = 0;
let highScores = [];
let stage = 0;
let wave = 0;
let paused = false;
let pauseStartedAt = 0;
let pauseVideoWasPlaying = false;
let bossIntroHideAt = 0;
let bossIntroHideRemaining = 0;
let lives = 3;
let player = {x:379, y:505, w:42, h:30, speed:5, cd:0, invuln:0, tilt:0};
let enemies = [];
let pBullets = [];
let eBullets = [];
let particles = [];
let shockwaves = [];
let boss = null;
let shieldGens = [];
let deathPause = 0;
let countdownEnd = 0;
let countdownNext = null;
let lastCountdown = -1;
let scorePopups = [];
let bossIntroTimer = null;
let galaga = null;
const PLAYER_EXPLOSION_FRAMES = 54;
const GREEN_ENEMY_HP = 2;
const SHIELD_GEN_BASE_HP = 2;
const SHIELD_GEN_RESPAWN_MS = 6000;
let playerExplosionTimer = 0;
let pendingGameOver = false;
let bossExplosion = null;

function currentHeroIndex(){
  return 3 - Math.min(3, Math.max(1, lives));
}
function currentHero(){
  return heroes[currentHeroIndex()];
}

function canPause(){
  return state !== 'TITLE' && state !== 'GAMEOVER';
}
function setPaused(value){
  if(value === paused) return;
  if(value && !canPause()) return;
  paused = value;
  const overlay = $('pauseOverlay');
  if(paused){
    pauseStartedAt = performance.now();
    // Laufendes Video (auch reine Audio-Wiedergabe) anhalten.
    const vid = $('vid');
    pauseVideoWasPlaying = !vid.paused && !vid.ended;
    if(pauseVideoWasPlaying) vid.pause();
    // Pre-Boss-Video: verbleibende Zeit bis zum Ausblenden des Bildes merken.
    if(state === 'BOSS_INTRO' && bossIntroTimer){
      clearTimeout(bossIntroTimer);
      bossIntroTimer = null;
      bossIntroHideRemaining = Math.max(0, bossIntroHideAt - performance.now());
    }
    overlay.style.display = 'flex';
  } else {
    const now = performance.now();
    const delta = now - pauseStartedAt;
    if(state === 'WAVE_CLEAR' || state === 'STAGE_CLEAR'){
      countdownEnd += delta;
    }
    if(state === 'BOSS_INTRO'){
      if(bossIntroHideRemaining > 0){
        const wait = bossIntroHideRemaining;
        bossIntroHideRemaining = 0;
        bossIntroHideAt = now + wait;
        bossIntroTimer = setTimeout(()=>{
          if(state === 'BOSS_INTRO' && !paused) endBossIntro(false);
        }, wait);
      } else {
        endBossIntro(false);
      }
    }
    if(galaga){
      galaga.nextPauseAt += delta;
      galaga.pauseUntil += delta;
      galaga.diveAt += delta;
    }
    if(bossExplosion && bossExplosion.nextAt){
      bossExplosion.nextAt += delta;
    }
    if(pauseVideoWasPlaying){
      $('vid').play().catch(()=>{});
      pauseVideoWasPlaying = false;
    }
    overlay.style.display = 'none';
  }
}

const keys = {};
window.addEventListener('keydown',(e)=>{
  keys[e.code]=true;
  if(e.code==='Space') e.preventDefault();
  // Pause mit P beenden, alternativ mit Feuern oder Enter.
  if(paused && !e.repeat && (e.code==='KeyP' || e.code==='Space' || e.code==='Enter')){
    setPaused(false);
    return;
  }
  if(e.code==='KeyP' && !e.repeat){
    setPaused(true);
    return;
  }
  if(e.code==='Enter' && !e.repeat){
    if(state === 'TITLE'){
      startAudio();
      hideAllOverlays();
      resetGame();
      startStage();
    } else if(state === 'GAMEOVER'){
      returnToTitle();
    } else if(state === 'WAVE_CLEAR' || state === 'STAGE_CLEAR'){
      finishCountdown();
    } else if(state === 'BOSS_INTRO'){
      endBossIntro(false);
    } else if(state === 'POST_BOSS_INTRO'){
      endPostBossIntro(false);
    }
  }
});
window.addEventListener('keyup',(e)=>{ keys[e.code]=false; });

// Sterne-Hintergrund
const stars = [];
for(let i=0;i<100;i++) stars.push({x:Math.random()*800, y:Math.random()*600, s:0.5+Math.random()*1.5, sz:Math.random()*2});

// ---------- Helfer ----------
function rect(r1,r2){ return r1.x < r2.x+r2.w && r1.x+r1.w > r2.x && r1.y < r2.y+r2.h && r1.y+r1.h > r2.y; }
function addExplosion(x,y,color='#0f0',n=8,size=3,decay=0.04){
  for(let i=0;i<n;i++){
    particles.push({x,y, vx:(Math.random()-0.5)*5, vy:(Math.random()-0.5)*5, life:1, color, size, decay});
  }
}
function addShockwave(x,y,color,maxR,width=3,frames=24){
  shockwaves.push({x, y, r:4, maxR, color, width, speed:Math.max(1, maxR/frames)});
}
function drawExplosionFlash(x,y,elapsed,duration,maxR){
  if(elapsed < 0 || elapsed >= duration) return;
  const k = 1 - elapsed / duration;
  const t = elapsed / duration;
  ctx.globalAlpha = k * 0.75;
  ctx.fillStyle = '#ff7a1a';
  ctx.beginPath(); ctx.arc(x, y, maxR*0.55 + maxR*0.45*t, 0, Math.PI*2); ctx.fill();
  ctx.globalAlpha = k;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(x, y, maxR*0.32 + maxR*0.28*t, 0, Math.PI*2); ctx.fill();
  ctx.globalAlpha = k;
  ctx.fillStyle = '#fff6c0';
  ctx.beginPath(); ctx.arc(x, y, maxR*0.16 + maxR*0.16*t, 0, Math.PI*2); ctx.fill();
  ctx.globalAlpha = 1;
}
function damagePlayer(baseInvuln){
  lives--;
  const cx = player.x + player.w/2;
  const cy = player.y + player.h/2;
  addExplosion(cx, cy, '#fff1a8', 10, 4, 0.0185);
  addExplosion(cx, cy, '#ffcc33', 12, 4, 0.0185);
  addExplosion(cx, cy, '#ff5522', 14, 3, 0.0185);
  addShockwave(cx, cy, '#ffe066', 64, 4, 44);
  addShockwave(cx, cy, '#ffffff', 40, 2, 36);
  playPlayerExplosion();
  playerExplosionTimer = PLAYER_EXPLOSION_FRAMES;
  player.invuln = baseInvuln + PLAYER_EXPLOSION_FRAMES;
  deathPause = PLAYER_EXPLOSION_FRAMES;
  updateUI();
  if(lives <= 0) pendingGameOver = true;
}
function spawnBullet(x,y,vy,isPlayer){
  if(isPlayer){ pBullets.push({x,y,w:3,h:10,vy:-8,isPlayer:true}); }
  else { eBullets.push({x,y,w:6,h:12,vy:5+Math.random()*2,isPlayer:false}); }
}
function awardPoints(pts, x, y, color){
  score += pts;
  if(score > hiScore) hiScore = score;
  scorePopups.push({x, y, text:'+' + pts, color, life:1});
}
function hitGreenTarget(t, x, y){
  t.hp--;
  playTick();
  if(t.hp > 0) return false;
  // Grüne HP aufgebraucht: Verwandlung in den roten Standardgegner mit 1 HP.
  t.type = 1;
  t.hp = 1;
  awardPoints(30, x, y, '#39ff14');
  return true;
}

// ---------- Wellen ----------
function startStage(){
  stage++;
  wave = 1;
  paused = false;
  state = 'PLAYING';
  pBullets = [];
  eBullets = [];
  spawnInvaderWave();
  updateUI();
  playWaveClear();
}
function startWave2(){
  wave = 2;
  paused = false;
  state = 'PLAYING';
  pBullets = [];
  eBullets = [];
  spawnGalagaWave();
  updateUI();
  playWaveClear();
}
function spawnInvaderWave(){
  enemies = [];
  galaga = null;
  const rows = 3 + Math.min(stage,4);
  const cols = 5 + Math.min(stage,5);
  // Nach dem Reihen-Maximum (+3) wächst der grüne Block von oben nach unten.
  const greenRows = Math.min(rows, 1 + Math.max(0, stage - 4));
  const spx = Math.max(60, 800 / (cols+1));
  const spy = 55;
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const type = r < greenRows ? 2 : 1;
      const maxHp = type===2 ? GREEN_ENEMY_HP + (greenRows - 1 - r) : 1;
      const s = type===2 ? sprites.enemy2[0] : sprites.enemy1[0];
      const ex = 70 + c*spx;
      const ey = 50 + r*spy;
      enemies.push({
        x:ex, y:ey, w:s.width, h:s.height,
        dx: 0.25 + stage*0.025, dy:0,
        hp: maxHp,
        maxHp,
        shootTimer: 420 + Math.random()*280,
        type,
        ox: ex
      });
    }
  }
}

function spawnGalagaWave(){
  enemies = [];
  const rows = 2 + Math.min(stage, 2);
  const cols = 4 + Math.min(stage, 3);
  const greenRows = Math.min(rows, 1 + Math.max(0, stage - 2));
  const spacingX = 86, spacingY = 54;
  const totalW = (cols - 1) * spacingX + 24;
  const startX = (800 - totalW) / 2;
  const startY = 88;
  let index = 0;
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const type = r < greenRows ? 2 : 1;
      const maxHp = type===2 ? GREEN_ENEMY_HP + (greenRows - 1 - r) : 1;
      const s = type===2 ? sprites.enemy2[0] : sprites.enemy1[0];
      const fx = startX + c * spacingX;
      const fy = startY + r * spacingY;
      // Versetzter Einflug von wechselnden Seiten: ergibt einen schlangenartigen Strom.
      const entryOffset = (index % 2 === 0 ? -1 : 1) * (70 + (index % 5) * 20);
      const entryStartX = fx + entryOffset;
      const entryStartY = -40 - index * 12;
      enemies.push({
        x: entryStartX, y: entryStartY,
        w: s.width, h: s.height,
        hp: maxHp,
        maxHp,
        type,
        fx, fy,
        phase: c * 0.65 + r * 1.1,
        entering: true,
        entryDelay: index * 5,
        entryDur: 100,
        entryT: 0,
        entryStartX, entryStartY,
        entrySide: entryOffset < 0 ? -1 : 1,
        tilt: 0,
        spinAngle: 0,
        shootTimer: 520 + Math.random() * 520,
        diving: false,
        diveT: 0,
        diveDur: 0,
        diveStartX: 0, diveStartY: 0,
        diveApexX: 0, diveApexY: 0,
        diveLoopCx: 0, diveLoopCy: 0,
        diveSide: 1,
        diveMode: 'swoop',
        ox: fx
      });
      index++;
    }
  }
  galaga = {
    phase: 0,
    speed: 0.035 + Math.min(stage, 6) * 0.005,
    pauseUntil: 0,
    nextPauseAt: performance.now() + 3200,
    diveAt: performance.now() + 2600 + Math.random() * 1200
  };
}

function galagaSlot(en){
  const sway = Math.sin(galaga.phase * 0.55) * 42;
  return {
    x: en.fx + sway + Math.sin(galaga.phase + en.phase) * 8,
    y: en.fy + Math.sin(galaga.phase * 0.8 + en.phase) * 8
  };
}

function startGalagaDive(en){
  en.diving = true;
  en.diveT = 0;
  en.diveMode = Math.random() < 0.55 ? 'loop' : 'swoop';
  en.diveDur = en.diveMode === 'loop' ? 120 : 100;
  en.diveStartX = en.x;
  en.diveStartY = en.y;
  en.diveSide = Math.random() < 0.5 ? -1 : 1;
  en.diveApexX = player.x + player.w/2 - en.w/2 + (Math.random() - 0.5) * 80;
  en.diveApexY = player.y + (player.h - en.h) / 2 + (Math.random() - 0.5) * 16;
  en.diveLoopCx = Math.max(90, Math.min(800 - 90 - en.w, player.x + player.w/2 - en.w/2));
  en.diveLoopCy = player.y - 100 - en.h/2;
  en.spinAngle = 0;
  en.tilt = 0;
  playDive(en.x + en.w/2, en.diveMode);
  const col = en.type === 2 ? '#39ff14' : '#ff6060';
  addShockwave(en.x + en.w/2, en.y + en.h/2, col, 26, 2, 16);
  for(let i=0;i<5;i++){
    particles.push({
      x: en.x + en.w/2, y: en.y + en.h/2,
      vx: (Math.random()-0.5)*3, vy: (Math.random()-0.5)*3,
      life: 0.8, color: col, size: 2, decay: 0.05
    });
  }
}

function quadBezier(a,b,c,t){
  const u = 1 - t;
  return u*u*a + 2*u*t*b + t*t*c;
}
function cubicBezier(a,b,c,d,t){
  const u = 1 - t;
  return u*u*u*a + 3*u*u*t*b + 3*u*t*t*c + t*t*t*d;
}

function updateGalagaDive(en){
  en.diveT++;
  const t = Math.min(1, en.diveT / en.diveDur);
  const slot = galagaSlot(en);
  const prevX = en.x;
  if(en.diveMode === 'loop'){
    // Spektakuläre Loopings um den Spieler (Zentrum beim Start fixiert, damit ausweichbar).
    const loopCx = en.diveLoopCx;
    const loopCy = en.diveLoopCy;
    const R = 90;
    const loopStartX = loopCx;
    const loopStartY = loopCy - R;
    if(t < 0.38){
      const p = t / 0.38;
      const e = p*p*(3 - 2*p);
      const cx1 = en.diveStartX + en.diveSide * 210;
      const cy1 = en.diveStartY + 110;
      const cx2 = loopStartX - en.diveSide * 130;
      const cy2 = loopStartY - 50;
      en.x = cubicBezier(en.diveStartX, cx1, cx2, loopStartX, e);
      en.y = cubicBezier(en.diveStartY, cy1, cy2, loopStartY, e);
    } else if(t < 0.72){
      const p = (t - 0.38) / 0.34;
      const a = -Math.PI/2 + p * Math.PI * 2;
      en.x = loopCx + Math.cos(a) * R;
      en.y = loopCy + Math.sin(a) * R;
    } else {
      const p = (t - 0.72) / 0.28;
      const e = p*p*(3 - 2*p);
      const cx1 = loopStartX + 150;
      const cy1 = loopStartY - 70;
      const cx2 = slot.x - en.diveSide * 120;
      const cy2 = slot.y - 90;
      en.x = cubicBezier(loopStartX, cx1, cx2, slot.x, e);
      en.y = cubicBezier(loopStartY, cy1, cy2, slot.y, e);
    }
    en.spinAngle = t * Math.PI * 2;
  } else {
    // Weiter, schneller S-Schwung mit weitem Bogen zurück in die Formation.
    if(t < 0.52){
      const p = t / 0.52;
      const e = p*p*(3 - 2*p);
      const cx1 = en.diveStartX + en.diveSide * 190;
      const cy1 = en.diveStartY + 130;
      const cx2 = en.diveApexX - en.diveSide * 150;
      const cy2 = en.diveApexY - 150;
      en.x = cubicBezier(en.diveStartX, cx1, cx2, en.diveApexX, e);
      en.y = cubicBezier(en.diveStartY, cy1, cy2, en.diveApexY, e);
    } else {
      const p = (t - 0.52) / 0.48;
      const e = p*p*(3 - 2*p);
      const cx1 = en.diveApexX + en.diveSide * 170;
      const cy1 = en.diveApexY - 180;
      const cx2 = slot.x - en.diveSide * 130;
      const cy2 = slot.y - 110;
      en.x = cubicBezier(en.diveApexX, cx1, cx2, slot.x, e);
      en.y = cubicBezier(en.diveApexY, cy1, cy2, slot.y, e);
    }
    en.spinAngle = 0;
  }
  const vx = en.x - prevX;
  const targetTilt = Math.max(-0.7, Math.min(0.7, vx * 0.12));
  en.tilt += (targetTilt - en.tilt) * 0.25;
  // Leuchtspur hinter dem Sturzflug.
  if(en.diveT % 3 === 0){
    particles.push({
      x: en.x + en.w/2, y: en.y + en.h/2,
      vx: (Math.random()-0.5)*0.6, vy: (Math.random()-0.5)*0.6,
      life: 0.7, color: en.type === 2 ? '#39ff14' : '#ff6060',
      size: 2, decay: 0.06
    });
  }
  if(t >= 1){
    en.x = slot.x;
    en.y = slot.y;
    en.diving = false;
    en.tilt = 0;
    en.spinAngle = 0;
  }
}

function updateGalagaWave(){
  const now = performance.now();
  if(now >= galaga.nextPauseAt){
    galaga.pauseUntil = now + 650 + Math.random() * 350;
    galaga.nextPauseAt = now + 4200 + Math.random() * 1800;
  }
  if(now >= galaga.pauseUntil){
    galaga.phase += galaga.speed;
  }
  if(now >= galaga.diveAt){
    const candidates = enemies.filter(en => !en.entering && !en.diving);
    if(candidates.length){
      startGalagaDive(candidates[Math.floor(Math.random() * candidates.length)]);
    }
    galaga.diveAt = now + Math.max(1500, 4300 - stage * 320) + Math.random() * 1200;
  }
  enemies.forEach(en=>{
    if(en.entering){
      if(en.entryT < en.entryDelay){
        en.entryT++;
        return;
      }
      en.entryT++;
      const p = Math.min(1, (en.entryT - en.entryDelay) / en.entryDur);
      const e = p*p*(3 - 2*p);
      const slot = galagaSlot(en);
      const prevX = en.x;
      const cx1 = en.entryStartX + en.entrySide * 120;
      const cy1 = en.entryStartY + 160;
      const cx2 = slot.x - en.entrySide * 100;
      const cy2 = slot.y - 80;
      en.x = cubicBezier(en.entryStartX, cx1, cx2, slot.x, e);
      en.y = cubicBezier(en.entryStartY, cy1, cy2, slot.y, e);
      const vx = en.x - prevX;
      const targetTilt = Math.max(-0.6, Math.min(0.6, vx * 0.10));
      en.tilt += (targetTilt - en.tilt) * 0.2;
      if(p >= 1){
        en.x = slot.x;
        en.y = slot.y;
        en.entering = false;
        en.tilt = 0;
      }
      return;
    }
    if(en.diving){
      updateGalagaDive(en);
      return;
    }
    const slot = galagaSlot(en);
    en.x = slot.x;
    en.y = slot.y;
    en.tilt += (0 - en.tilt) * 0.2;
    if(--en.shootTimer <= 0){
      en.shootTimer = 600 - Math.min(stage * 35, 210) + Math.random() * 400;
      spawnBullet(en.x + en.w/2 - 3, en.y + en.h, 5, false);
    }
  });
}

// ---------- Boss ----------
function startBossIntro(){
  startAudio();
  state = 'BOSS_INTRO';
  const wrap = $('vidwrap');
  const vid = $('vid');
  wrap.style.display = 'flex';
  vid.pause();
  vid.src = 'assets/video/GlobalProtectorsVidPreBoss.mp4';
  try{ vid.currentTime = 0; }catch(e){}
  vid.onended = ()=> endBossIntro(true);
  vid.play().catch(()=>{});
  clearTimeout(bossIntroTimer);
  bossIntroHideRemaining = 0;
  bossIntroHideAt = performance.now() + 5200;
  // Bild spätestens nach 5,2 Sekunden ausblenden; der Ton läuft bis zum Videoende weiter.
  bossIntroTimer = setTimeout(()=>{
    if(state === 'BOSS_INTRO' && !paused) endBossIntro(false);
  }, 5200);
  updateUI();
}
function endBossIntro(naturalEnd){
  if(state !== 'BOSS_INTRO') return;
  const wrap = $('vidwrap');
  const vid = $('vid');
  clearTimeout(bossIntroTimer);
  bossIntroTimer = null;
  bossIntroHideRemaining = 0;
  bossIntroHideAt = 0;
  wrap.style.display = 'none';
  if(naturalEnd){
    // Video ist zu Ende: anhalten und aufräumen
    vid.pause();
    vid.onended = null;
  } else {
    // Übersprungen/ausgeblendet: nur den Ton bis zum Videoende weiterlaufen lassen.
    vid.onended = ()=>{ vid.pause(); vid.onended = null; };
  }
  startBoss();
}
function startPostBossIntro(){
  state = 'POST_BOSS_INTRO';
  const wrap = $('vidwrap');
  const vid = $('vid');
  wrap.style.display = 'flex';
  vid.pause();
  vid.src = 'assets/video/GlobalProtectorsVidPostBoss.mp4';
  try{ vid.currentTime = 0; }catch(e){}
  vid.onended = ()=> endPostBossIntro(true);
  vid.play().catch(()=>{});
  updateUI();
}
function endPostBossIntro(naturalEnd){
  if(state !== 'POST_BOSS_INTRO') return;
  const wrap = $('vidwrap');
  const vid = $('vid');
  wrap.style.display = 'none';
  if(naturalEnd){
    // Video ist zu Ende: anhalten und aufräumen
    vid.pause();
    vid.onended = null;
  } else {
    // Übersprungen: Stage Clear sofort zeigen, Ton läuft bis zum Videoende weiter.
    vid.onended = ()=>{ vid.pause(); vid.onended = null; };
  }
  stageClear();
}
$('skipvid').addEventListener('click', ()=>{
  if(state === 'BOSS_INTRO') endBossIntro(false);
  else if(state === 'POST_BOSS_INTRO') endPostBossIntro(false);
});

function startBoss(){
  state = 'BOSS';
  enemies = [];
  galaga = null;
  eBullets = [];
  pBullets = [];
  paused = false;
  const hpBase = (15 + stage*4) * 2;
  boss = {
    x: 310, y: 50, w:180, h:120,
    vx: 2 + stage*0.2,
    hp: hpBase, maxHp: hpBase,
    shootTimer: 0,
    phase: 0,
    moveDir: 1
  };
  // Generatoren sind ab dem ersten Bosskampf grün und werden pro Kampf zäher.
  const genHp = SHIELD_GEN_BASE_HP + (stage - 1);
  shieldGens = ['left','right'].map(side => ({
    side,
    x: 0, y: 0, w: 24, h: 18,
    baseType: 2,
    type: 2,
    maxHp: genHp,
    hp: genHp,
    alive: true,
    respawnAt: 0,
    flash: 0
  }));
  updateShieldGens();
  updateUI();
}

function updateShieldGens(){
  if(!boss) return;
  const now = performance.now();
  shieldGens.forEach(g=>{
    // Die Generatoren sitzen direkt seitlich am Boss und bewegen sich mit ihm.
    g.x = g.side === 'left' ? boss.x - 10 - g.w : boss.x + boss.w + 10;
    g.y = boss.y + boss.h/2 - g.h/2;
    if(g.flash > 0) g.flash = Math.max(0, g.flash - 0.07);
    // Ab dem zweiten Bosskampf respawnen zerstörte Generatoren nach 6 Sekunden.
    if(!g.alive && g.respawnAt && now >= g.respawnAt){
      g.alive = true;
      g.type = g.baseType;
      g.hp = g.maxHp;
      g.respawnAt = 0;
      g.flash = 1;
      const cx = g.x + g.w/2, cy = g.y + g.h/2;
      addShockwave(cx, cy, '#00e5ff', 40, 3, 26);
      addExplosion(cx, cy, '#aef6ff', 8, 2, 0.06);
      playShieldUp();
    }
  });
}

function hitShieldGen(g){
  const cx = g.x + g.w/2, cy = g.y + g.h/2;
  g.flash = 1;
  if(g.type === 2){
    // Grüner Generator: HP-Balken bis zur Verwandlung in den roten Standardgegner.
    hitGreenTarget(g, cx, cy);
  } else {
    awardPoints(15, cx, cy, '#ff6060');
    addExplosion(cx, cy, '#ff3b30', 8);
    addShockwave(cx, cy, g.baseType === 2 ? '#39ff14' : '#ff6060', 46, 3, 28);
    playExplosion();
    playShieldDown();
    g.alive = false;
    g.hp = 0;
    if(stage >= 2) g.respawnAt = performance.now() + SHIELD_GEN_RESPAWN_MS;
  }
}

function blockShield(g, b){
  g.flash = 1;
  const col = g.type === 2 ? '#39ff14' : '#ff6060';
  const ix = b.x + b.w/2, iy = b.y;
  addExplosion(ix, iy, col, 5, 2, 0.08);
  addExplosion(ix, iy, '#ffffff', 2, 1, 0.1);
  addShockwave(ix, iy, col, 20, 2, 14);
  playShieldHit();
}

function startBossExplosion(){
  if(!boss) return;
  state = 'BOSS_EXPLODING';
  pBullets = [];
  eBullets = [];
  shieldGens = [];
  bossExplosion = {
    timer: 0,
    nextSmall: 4,
    bigAt: 162,
    nextAt: 0,
    exploded: false,
    shakeX: 0,
    shakeY: 0,
    cx: boss.x + boss.w/2,
    cy: boss.y + boss.h/2
  };
  playBossHit();
}

function updateBossExplosion(){
  const be = bossExplosion;
  if(!be) return;
  be.timer++;
  if(!be.exploded){
    if(boss){
      be.shakeX = (Math.random()-0.5)*12;
      be.shakeY = (Math.random()-0.5)*8;
    }
    if(be.timer >= be.nextSmall){
      be.nextSmall = be.timer + 10 + Math.floor(Math.random()*7);
      if(boss){
        const ex = boss.x + Math.random()*boss.w;
        const ey = boss.y + Math.random()*boss.h;
        addExplosion(ex, ey, Math.random() < 0.5 ? '#ffcc33' : '#ff5522', 6);
        addExplosion(ex, ey, '#fff1a8', 2);
        addShockwave(ex, ey, '#ffb347', 16 + Math.random()*16, 2);
        playExplosion(0.18, 0.22);
      }
    }
    if(be.timer >= be.bigAt){
      be.exploded = true;
      if(boss){
        be.cx = boss.x + boss.w/2;
        be.cy = boss.y + boss.h/2;
      }
      boss = null;
      addExplosion(be.cx, be.cy, '#fff3b0', 16, 4);
      addExplosion(be.cx, be.cy, '#ffcc33', 24, 4);
      addExplosion(be.cx, be.cy, '#ff5522', 24, 3);
      addExplosion(be.cx, be.cy, '#ff2200', 16, 3);
      addShockwave(be.cx, be.cy, '#ffffff', 150, 5);
      addShockwave(be.cx, be.cy, '#ffcc33', 110, 4);
      addShockwave(be.cx, be.cy, '#ff5522', 70, 3);
      playBossBigExplosion();
      score += 2000;
      if(score > hiScore) hiScore = score;
      scorePopups.push({
        x: be.cx, y: be.cy,
        text: '+2000',
        color: '#ffd23f',
        life: 1,
        size: 30,
        rise: 0.08,
        decay: 0.0015
      });
      playVictoryFanfare();
      updateUI();
      be.nextAt = performance.now() + 3000;
    }
  }
  if(be.exploded && be.nextAt && performance.now() >= be.nextAt){
    bossExplosion = null;
    startPostBossIntro();
  }
}

// ---------- UI ----------
function drawLives(){
  lifeIconsEl.innerHTML = '';
  const icons = [sprites.life1, sprites.life2, sprites.life3];
  icons.forEach((ic,i)=>{
    const div = document.createElement('div');
    div.className = 'life ' + (i < 3 - lives ? 'dim' : '');
    div.style.backgroundImage = 'url(' + ic.toDataURL() + ')';
    div.style.backgroundSize = 'cover';
    div.title = heroes[i].name;
    lifeIconsEl.appendChild(div);
  });
}
function bossHudActive(){
  return state === 'BOSS_INTRO' || state === 'BOSS' || state === 'BOSS_EXPLODING' ||
         state === 'POST_BOSS_INTRO' || state === 'STAGE_CLEAR';
}
function updateUI(){
  scoreEl.textContent = score;
  hiEl.textContent = hiScore;
  stageEl.textContent = Math.max(1, stage);
  waveEl.textContent = bossHudActive() ? 'BOSS' : ('WAVE ' + Math.max(1, wave));
  drawLives();
}

// ---------- Overlays ----------
function showOverlay(id, titleText, text){
  $(id).style.display = 'flex';
  if(titleText) $(id).querySelector('h1').textContent = titleText;
  if(text) $(id).querySelector('p').textContent = text;
}
function hideAllOverlays(){
  ['title','msg','go'].forEach(id=> $(id).style.display='none');
  $('msgTimer').style.display='none';
}
function beginCountdown(newState, titleText, text, next){
  state = newState;
  countdownEnd = performance.now() + 3000;
  countdownNext = next;
  lastCountdown = 3;
  scorePopups = [];
  shockwaves = [];
  particles = [];
  $('msgTimer').style.display = 'block';
  $('msgTimer').textContent = '3';
  showOverlay('msg', titleText, text);
}
function finishCountdown(){
  if(!countdownNext) return;
  const next = countdownNext;
  countdownNext = null;
  $('msg').style.display = 'none';
  $('msgTimer').style.display = 'none';
  next();
}

$('btnStart').addEventListener('click',()=>{
  startAudio();
  hideAllOverlays();
  resetGame();
  startStage();
});

$('btnGo').addEventListener('click',()=>{
  returnToTitle();
});

function resetGame(){
  score = 0; stage = 0; wave = 0; lives = 3;
  paused = false; pauseStartedAt = 0;
  pauseVideoWasPlaying = false;
  bossIntroHideAt = 0; bossIntroHideRemaining = 0;
  galaga = null;
  deathPause = 0;
  countdownNext = null; countdownEnd = 0; lastCountdown = -1;
  scorePopups = [];
  shockwaves = [];
  playerExplosionTimer = 0;
  pendingGameOver = false;
  bossExplosion = null;
  clearTimeout(bossIntroTimer);
  bossIntroTimer = null;
  $('pauseOverlay').style.display = 'none';
  const vid = $('vid');
  vid.onended = null;
  vid.pause();
  try{ vid.currentTime = 0; }catch(e){}
  $('vidwrap').style.display = 'none';
  player = {x:379, y:505, w:42, h:30, speed:5, cd:0, invuln:0, tilt:0};
  enemies=[]; pBullets=[]; eBullets=[]; particles=[]; boss=null; shieldGens=[];
  updateUI();
}

function returnToTitle(){
  $('go').style.display = 'none';
  resetGame();
  state = 'TITLE';
  $('title').style.display = 'flex';
  updateUI();
}

function gameOver(){
  playGameOver();
  state = 'GAMEOVER';
  highScores.push(score);
  highScores.sort((a,b)=>b-a);
  highScores = highScores.slice(0,5);
  if(score > hiScore) hiScore = score;
  $('goScore').textContent = 'Score: ' + score;
  const hiDiv = $('goHi');
  hiDiv.innerHTML = '';
  highScores.forEach((s,i)=>{
    const d = document.createElement('div');
    d.textContent = (i+1) + '.  ' + s;
    hiDiv.appendChild(d);
  });
  $('go').style.display = 'flex';
  updateUI();
}

function stageClear(){
  pBullets = [];
  eBullets = [];
  beginCountdown('STAGE_CLEAR', 'STAGE CLEAR', 'AELON besiegt! +2000 Punkte · Nächste Stage startet automatisch...', startStage);
  updateUI();
}

// ---------- Haupt-Update ----------
function update(){
  if(paused) return;
  if(state === 'WAVE_CLEAR' || state === 'STAGE_CLEAR'){
    const left = countdownEnd - performance.now();
    const sec = Math.max(0, Math.ceil(left / 1000));
    if(sec !== lastCountdown){
      lastCountdown = sec;
      $('msgTimer').textContent = sec > 0 ? sec : 'GO';
    }
    if(left <= 0) finishCountdown();
    return;
  }
  if(state === 'TITLE' || state === 'GAMEOVER' || state === 'BOSS_INTRO' || state === 'POST_BOSS_INTRO') return;

  // Sterne
  stars.forEach(st=>{ st.y += st.s; if(st.y > 600) st.y = 0; });

  // Timer (laufen auch während Explosionen weiter)
  if(player.invuln > 0) player.invuln--;
  if(playerExplosionTimer > 0) playerExplosionTimer--;

  // Partikel
  particles.forEach((p,i)=>{
    p.x += p.vx; p.y += p.vy; p.life -= (p.decay || 0.04);
    if(p.life <= 0) particles.splice(i--,1);
  });

  // Schockwellen
  shockwaves.forEach((s,i)=>{
    s.r += s.speed;
    if(s.r >= s.maxR) shockwaves.splice(i--,1);
  });

  // Punkte-Popups
  scorePopups.forEach((p,i)=>{
    p.y -= (p.rise || 0.6);
    p.life -= (p.decay || 0.013);
    if(p.life <= 0) scorePopups.splice(i--,1);
  });

  // Boss-Explosionssequenz
  if(state === 'BOSS_EXPLODING'){
    updateBossExplosion();
    updateUI();
    return;
  }

  if(deathPause > 0){
    deathPause--;
    if(deathPause <= 0 && pendingGameOver){
      pendingGameOver = false;
      gameOver();
    }
    return;
  }

  // Spieler-Eingabe
  if(state === 'PLAYING' || state === 'BOSS'){
    const left = keys['ArrowLeft'] || keys['KeyA'];
    const right = keys['ArrowRight'] || keys['KeyD'];
    if(left && player.x > 0) player.x -= player.speed;
    if(right && player.x < 800 - player.w) player.x += player.speed;
    const tiltTarget = (left && !right) ? -0.16 : (right && !left ? 0.16 : 0);
    player.tilt += (tiltTarget - player.tilt) * 0.22;
    if(keys['Space'] && player.cd <= 0){
      playShoot();
      spawnBullet(player.x + player.w/2 - 1, player.y, -8, true);
      player.cd = 14 - Math.min(stage,6);
    }
    if(player.cd > 0) player.cd--;
  }

  // Spieler-Geschosse
  pBullets.forEach((b,i)=>{ b.y += b.vy; if(b.y < -10) pBullets.splice(i--,1); });

  // Gegner-Geschosse (auch horizontal fliegende Seitenlaser)
  eBullets.forEach((b,i)=>{
    b.x += b.vx || 0;
    b.y += b.vy || 0;
    if(b.y > 600 || b.y < -30 || b.x < -40 || b.x > 840) eBullets.splice(i--,1);
  });

  if(state === 'PLAYING'){
    if(wave === 2 && galaga){
      updateGalagaWave();
    } else {
      // Gegnerbewegung (Formation: Seitenweise + Abwärts beim Rand)
      let edgeHit = false;
      enemies.forEach(en=>{
        en.x += en.dx;
        if(en.x <= 10 || en.x + en.w >= 790) edgeHit = true;
        // Zufälliges Schießen
        if(--en.shootTimer <= 0){
          en.shootTimer = 420 - Math.min(stage*2,60) + Math.random()*280;
          spawnBullet(en.x + en.w/2 - 3, en.y + en.h, 5, false);
        }
      });
      if(edgeHit){
        enemies.forEach(en=>{ en.dx *= -1; en.y += 25; });
      }
    }

    // Kollision: Spieler-Bullets vs Gegner (grün -> rot -> zerstört)
    for(let bi = pBullets.length - 1; bi >= 0; bi--){
      const b = pBullets[bi];
      for(let ei = enemies.length - 1; ei >= 0; ei--){
        const en = enemies[ei];
        if(!rect(b,en)) continue;
        pBullets.splice(bi,1);
        const ex = en.x + en.w/2, ey = en.y + en.h/2;
        if(en.type === 2){
          // Grüne HP-Leiste: erst bei 0 HP Verwandlung in einen roten Gegner.
          hitGreenTarget(en, ex, ey);
        } else {
          addExplosion(ex, ey, '#f00', 6);
          playExplosion();
          awardPoints(15, ex, ey, '#ff6060');
          enemies.splice(ei,1);
        }
        break;
      }
    }

    // Kollision: Gegner vs Spieler
    if(player.invuln <= 0){
      for(let ei=0; ei<enemies.length; ei++){
        if(rect(player,enemies[ei])){
          enemies.splice(ei,1);
          damagePlayer(120);
          break;
        }
      }
      // Kollision: Gegner-Bullets vs Spieler
      if(player.invuln <= 0){
        for(let bi=0; bi<eBullets.length; bi++){
          if(rect(player,eBullets[bi])){
            eBullets.splice(bi,1);
            damagePlayer(120);
            break;
          }
        }
      }
    }

    // Welle geschafft? -> Wave 1 führt zu Wave 2, Wave 2 zum Bosskampf gegen AELON
    if(state !== 'PLAYING' || deathPause > 0) return;
    if(enemies.length === 0){
      playWaveClear();
      if(wave === 1){
        beginCountdown('WAVE_CLEAR', 'WAVE CLEAR', 'Welle 1 geschafft! Welle 2 startet...', startWave2);
      } else {
        beginCountdown('WAVE_CLEAR', 'WAVE CLEAR', 'Welle 2 geschafft! AELON greift an!', startBossIntro);
      }
    }
  } else if(state === 'BOSS'){
    // Boss bewegt sich (mit Platz für die seitlichen Schildgeneratoren)
    boss.x += boss.vx * boss.moveDir;
    if(boss.x <= 36){ boss.x = 36; boss.moveDir = 1; }
    else if(boss.x + boss.w >= 764){ boss.x = 764 - boss.w; boss.moveDir = -1; }
    boss.y = 50 + Math.sin(Date.now()/500)*12;
    updateShieldGens();

    // Boss schießt
    if(--boss.shootTimer <= 0){
      boss.shootTimer = 120 - Math.min(stage,4) + Math.random()*70;
      playBossShoot();
      // Streu-Schuss zum Spieler
      const tx = player.x + player.w/2;
      const bx = boss.x + boss.w/2;
      const dx = tx - bx, dy = player.y - boss.y;
      const dist = Math.hypot(dx,dy) || 1;
      for(let k=-1;k<=1;k+=1){
        eBullets.push({x:bx-4, y:boss.y+boss.h, w:8,h:16, vx:(dx/dist)*3 + k*0.8, vy:(dy/dist)*3, isPlayer:false});
      }
      // Seitenlaser aus den Bordkanonen
      eBullets.push({x:boss.x+45, y:boss.y+boss.h*0.8, w:6,h:18, vx:-4, vy:0, isPlayer:false});
      eBullets.push({x:boss.x+boss.w-51, y:boss.y+boss.h*0.8, w:6,h:18, vx:4, vy:0, isPlayer:false});
    }

    // Kollision: Spieler-Bullets vs Schildgeneratoren und Boss
    for(let bi = pBullets.length - 1; bi >= 0; bi--){
      if(state !== 'BOSS' || !boss) break;
      const b = pBullets[bi];
      let hitGen = null;
      for(let gi = 0; gi < shieldGens.length; gi++){
        const g = shieldGens[gi];
        if(g.alive && rect(b,g)){ hitGen = g; break; }
      }
      if(hitGen){
        pBullets.splice(bi,1);
        hitShieldGen(hitGen);
        continue;
      }
      if(rect(b,boss)){
        // Die Seite bestimmt, welches Schild den Treffer abfängt.
        const side = (b.x + b.w/2) < (boss.x + boss.w/2) ? 'left' : 'right';
        const gen = shieldGens.find(g => g.side === side);
        pBullets.splice(bi,1);
        if(gen && gen.alive){
          blockShield(gen, b);
        } else {
          boss.hp--;
          playBossHit();
          addExplosion(boss.x + Math.random()*boss.w, boss.y + Math.random()*boss.h, '#f0f', 3);
          score += 2;
          if(score > hiScore) hiScore = score;
          scorePopups.push({
            x: b.x + b.w/2,
            y: b.y,
            text: '+2',
            color: '#f0f',
            life: 1,
            size: 13,
            rise: 0.9,
            decay: 0.02
          });
          if(boss.hp <= 0) startBossExplosion();
        }
      }
    }
    if(state !== 'BOSS' || !boss) return;

    // Kollision: Boss vs Spieler
    if(player.invuln <= 0 && rect(player,boss)){
      damagePlayer(90);
    }

    // Kollision: Boss-Bullets vs Spieler
    if(player.invuln <= 0){
      for(let bi=0; bi<eBullets.length; bi++){
        if(rect(player,eBullets[bi])){
          eBullets.splice(bi,1);
          damagePlayer(90);
          break;
        }
      }
    }
  }
  updateUI();
}

// ---------- Zeichnen ----------
function drawPlayerShip(){
  const cx = player.x + player.w/2;
  const cy = player.y + player.h/2;
  const fl = 9 + (Math.floor(Date.now()/90)%2)*6;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(cx, cy);
  ctx.rotate(player.tilt);
  // Triebwerksflammen (animiert)
  ctx.fillStyle = '#ff8c00';
  ctx.fillRect(-10, player.h/2-3, 6, fl);
  ctx.fillRect(4, player.h/2-3, 6, fl);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(-9, player.h/2-3, 4, fl-3);
  ctx.fillRect(5, player.h/2-3, 4, fl-3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-8, player.h/2, 2, Math.max(2, fl-8));
  ctx.fillRect(6, player.h/2, 2, Math.max(2, fl-8));
  // Schiff in der Uniformfarbe des aktuellen Helden
  ctx.drawImage(sprites.playerHeroes[currentHeroIndex()], -player.w/2, -player.h/2);
  ctx.restore();
}

function drawHeroName(){
  const hero = currentHero();
  const cx = player.x + player.w/2;
  ctx.save();
  ctx.font = 'bold 13px "Courier New", Courier, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const half = ctx.measureText(hero.name).width / 2;
  const tx = Math.min(800 - half - 4, Math.max(half + 4, cx));
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.95)';
  ctx.strokeText(hero.name, tx, 543);
  ctx.fillStyle = hero.color;
  ctx.fillText(hero.name, tx, 543);
  ctx.restore();
}

function drawGreenHealthSprite(green, red, x, y, hp, maxHp){
  const h = green.height;
  const k = Math.max(0, Math.min(1, hp / maxHp));
  const greenH = h * k;
  if(greenH > 0){
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.beginPath();
    ctx.rect(x, y, green.width, greenH);
    ctx.clip();
    ctx.drawImage(green, x, y);
    ctx.restore();
  }
  if(greenH < h){
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.beginPath();
    ctx.rect(x, y + greenH, green.width, h - greenH);
    ctx.clip();
    ctx.drawImage(red, x, y);
    ctx.restore();
  }
}

function drawShieldHalf(g){
  if(!boss || !g.alive) return;
  const cx = boss.x + boss.w/2;
  const cy = boss.y + boss.h/2;
  const rx = boss.w/2 + 10;
  const ry = boss.h/2 + 12;
  const pulse = 0.5 + 0.5*Math.sin(Date.now()/240 + (g.side === 'left' ? 0 : Math.PI));
  const flash = Math.max(0, Math.min(1, g.flash || 0));
  const rgb = g.type === 2 ? '57,255,20' : '255,96,96';
  const a0 = g.side === 'left' ? Math.PI/2 : -Math.PI/2;
  const a1 = g.side === 'left' ? Math.PI*1.5 : Math.PI/2;
  ctx.save();
  // Halbkuppel-Fläche
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, a0, a1);
  ctx.fillStyle = 'rgba(' + rgb + ',' + (0.055 + pulse*0.035 + flash*0.12).toFixed(3) + ')';
  ctx.fill();
  // Leuchtende Außenkante
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, a0, a1);
  ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.5 + pulse*0.3 + flash*0.2).toFixed(3) + ')';
  ctx.lineWidth = 2 + flash*2;
  ctx.shadowColor = 'rgb(' + rgb + ')';
  ctx.shadowBlur = 14;
  ctx.stroke();
  // Innere Energielinie
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 7, ry - 7, 0, a0, a1);
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.10 + pulse*0.08 + flash*0.15).toFixed(3) + ')';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawShieldGens(anim){
  shieldGens.forEach(g=>{
    const cx = g.x + g.w/2, cy = g.y + g.h/2;
    if(g.alive){
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if(g.type === 2 && g.hp < g.maxHp){
        drawGreenHealthSprite(sprites.enemy2[anim], sprites.enemy2red[anim], g.x, g.y, g.hp, g.maxHp);
      } else {
        ctx.drawImage(g.type === 2 ? sprites.enemy2[anim] : sprites.enemy1[anim], g.x, g.y);
      }
      ctx.restore();
    } else if(g.respawnAt){
      // Respawn-Portal mit Countdown
      const now = performance.now();
      const remain = Math.max(0, g.respawnAt - now);
      const k = 1 - remain/SHIELD_GEN_RESPAWN_MS;
      const pulse = 0.5 + 0.5*Math.sin(now/140);
      ctx.save();
      ctx.globalAlpha = 0.35 + pulse*0.35;
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 17, 0, Math.PI*2);
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 17, -Math.PI/2, -Math.PI/2 + Math.PI*2*k);
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#aef6ff';
      ctx.font = 'bold 10px "Courier New", Courier, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(Math.ceil(remain/1000), cx, cy + 24);
      ctx.restore();
    }
  });
}

function draw(){
  ctx.clearRect(0,0,800,600);
  // Hintergrundbild nur im Titel (voll) sowie in Zwischen- und Endbildschirmen (abgedunkelt)
  const showBg = state === 'TITLE' || state === 'WAVE_CLEAR' || state === 'STAGE_CLEAR' || state === 'GAMEOVER';
  if(showBg && bgImage.complete && bgImage.naturalWidth > 0){
    // Bild seitenverhältnistreu einpassen (cover), damit die Helden nicht verzerrt werden
    const iw = bgImage.naturalWidth, ih = bgImage.naturalHeight;
    const s = Math.max(800/iw, 600/ih);
    const dw = iw*s, dh = ih*s;
    const dx = (800-dw)/2;
    const dy = (600-dh)*0.2; // etwas mehr unten abschneiden als oben
    ctx.drawImage(bgImage, dx, dy, dw, dh);
    // Zwischen- und Endbildschirme abdunkeln; im Titel volle Helligkeit
    if(state !== 'TITLE'){
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0,0,800,600);
    }
  } else {
    // Gameplay: kein Hintergrundbild, nur Sterne auf Schwarz
    ctx.fillStyle = '#000';
    ctx.fillRect(0,0,800,600);
  }

  // Sterne
  ctx.fillStyle = '#fff';
  stars.forEach(st=>{ ctx.globalAlpha = 0.5 + st.s/2; ctx.fillRect(st.x, st.y, st.sz, st.sz); });
  ctx.globalAlpha = 1;

  if(state === 'PLAYING' || state === 'BOSS' || state === 'BOSS_EXPLODING'){
    const anim = Math.floor(Date.now()/240)%2;
    // Gegner (zwei Animationsframes, grüne HP-Leiste, Rotation bei Flugmanövern)
    enemies.forEach(en=>{
      const rot = (en.spinAngle || 0) + (en.tilt || 0);
      const hasGreenBar = en.type === 2 && en.hp < en.maxHp;
      if(Math.abs(rot) > 0.01){
        ctx.save();
        ctx.translate(en.x + en.w/2, en.y + en.h/2);
        ctx.rotate(rot);
        if(hasGreenBar){
          drawGreenHealthSprite(sprites.enemy2[anim], sprites.enemy2red[anim], -en.w/2, -en.h/2, en.hp, en.maxHp);
        } else {
          ctx.drawImage(en.type===2 ? sprites.enemy2[anim] : sprites.enemy1[anim], -en.w/2, -en.h/2);
        }
        ctx.restore();
      } else if(hasGreenBar){
        drawGreenHealthSprite(sprites.enemy2[anim], sprites.enemy2red[anim], en.x, en.y, en.hp, en.maxHp);
      } else {
        ctx.drawImage(en.type===2 ? sprites.enemy2[anim] : sprites.enemy1[anim], en.x, en.y);
      }
    });

    // Boss
    if(boss){
      const bf = Math.floor(Date.now()/320)%2;
      const exploding = state === 'BOSS_EXPLODING';
      const sx = exploding && bossExplosion ? bossExplosion.shakeX : 0;
      const sy = exploding && bossExplosion ? bossExplosion.shakeY : 0;
      ctx.save();
      if(exploding) ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(Date.now()/45));
      ctx.drawImage(bf ? sprites.bossB : sprites.bossA, boss.x + sx, boss.y + sy);
      ctx.restore();
      if(!exploding && shieldGens.length){
        // Schildkuppeln über den beiden Bossseiten
        shieldGens.forEach(g=>{ if(g.alive) drawShieldHalf(g); });
        // Generatoren sitzen außerhalb der Schilde
        drawShieldGens(anim);
      }
      // Lebensbalken nur im Kampf
      if(!exploding){
        const bw = 300, bh = 12;
        const bx = 800/2 - bw/2;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(bx-3, 15, bw+6, bh+6);
        ctx.fillStyle = '#222';
        ctx.fillRect(bx, 18, bw, bh);
        ctx.fillStyle = '#f00';
        ctx.fillRect(bx, 18, bw * (boss.hp / boss.maxHp), bh);
        ctx.strokeStyle = '#fff';
        ctx.strokeRect(bx, 18, bw, bh);
        ctx.fillStyle = '#0ff';
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('AELON', 400, 13);
        ctx.textAlign = 'left';
      }
    }

    // Geschosse
    pBullets.forEach(b=>{ ctx.fillStyle='#0ff'; ctx.fillRect(b.x,b.y,b.w,b.h); });
    const pulse = 0.5 + 0.5*Math.sin(Date.now()/90);
    eBullets.forEach(b=>{
      // heller, pulsierender Glow
      ctx.fillStyle = 'rgba(255,40,40,' + (0.3 + 0.35*pulse).toFixed(2) + ')';
      ctx.fillRect(b.x-2, b.y-2, b.w+4, b.h+4);
      ctx.fillStyle = '#ff3030';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = pulse > 0.55 ? '#ffffff' : '#ffd23f';
      const cw = Math.max(2, Math.floor(b.w/3));
      const ch = Math.max(4, Math.floor(b.h/2));
      ctx.fillRect(b.x + (b.w-cw)/2, b.y + (b.h-ch)/2, cw, ch);
    });

    // Partikel
    particles.forEach(p=>{
      const ps = p.size || 3;
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, ps, ps);
    });
    ctx.globalAlpha = 1;

    // Schockwellen
    shockwaves.forEach(s=>{
      ctx.globalAlpha = Math.max(0, 1 - s.r / s.maxR);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI*2);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // Feuerbälle der Explosionen
    if(playerExplosionTimer > 0){
      drawExplosionFlash(
        player.x + player.w/2,
        player.y + player.h/2,
        PLAYER_EXPLOSION_FRAMES - playerExplosionTimer,
        36, 70
      );
    }
    if(state === 'BOSS_EXPLODING' && bossExplosion && bossExplosion.exploded){
      drawExplosionFlash(
        bossExplosion.cx,
        bossExplosion.cy,
        bossExplosion.timer - bossExplosion.bigAt,
        30, 150
      );
    }

    // Punkte-Popups an der Gegnerposition
    scorePopups.forEach(p=>{
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.6);
      ctx.font = 'bold ' + (p.size || 16) + 'px "Courier New", Courier, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = (p.size || 16) >= 24 ? 5 : 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#000';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    });

    // Spieler + beweglicher Heldenname (während der Explosion ausgeblendet)
    if(playerExplosionTimer <= 0){
      if(player.invuln === 0 || Math.floor(Date.now()/80)%2===0) drawPlayerShip();
      drawHeroName();
    }
  }
}

// ---------- Loop ----------
function loop(){
  update();
  draw();
  requestAnimationFrame(loop);
}

// ---------- Start ----------
initSprites();
drawLives();
updateUI();
loop();
})();