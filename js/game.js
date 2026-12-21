/* ==========================================================================
   SHENZHEN SOLITAIRE — game engine + interface
   A faithful web recreation of the solitaire mini-game from SHENZHEN I/O.

   Layout is authored in "table pixels" (the 1277 × 803 felt board) and the
   whole 1920 × 1080 stage is scaled to the viewport with CSS.
   ========================================================================== */
(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants and static deck
  // ---------------------------------------------------------------------------
  // Geometry lives in the active layout object `L` (desktop 1920×1080 stage,
  // or a dedicated portrait / landscape phone stage). See "Geometry & layouts".
  const CARD_ASPECT = 237 / 122;

  const LOCKED_SCALE = 0.955;
  const LOCKED_Y_STEP = 4.2;
  const LOCKED_Y_START = -3;

  const SUITS = ["bamboo", "char", "coins"];
  const DRAGON_ORDER = ["red", "green", "white"];
  const DRAGON_SYMBOL = { red: "中", green: "發", white: "□" };
  const DRAGON_SUIT = { red: "coins", green: "bamboo", white: "char" };
  const STORE_WINS = "shenzhen_solitaire_wins_v1";
  const STORE_SEEN = "shenzhen_solitaire_seen_manual_v1";
  const STORE_LANG = "shenzhen_solitaire_lang_v1";
  const STORE_MUSIC = "shenzhen_solitaire_music_v1";

  const EASE_MOVE = "cubic-bezier(0.2, 0.72, 0.25, 1)";
  const EASE_DEAL = "cubic-bezier(0.2, 0.72, 0.28, 1)";
  const EASE_RETURN = "cubic-bezier(0.3, 0.1, 0.3, 1)";

  function buildDeck() {
    const deck = [];
    for (let value = 1; value <= 9; value += 1) {
      for (const suit of SUITS) {
        deck.push({
          id: `num-${suit}-${value}`,
          kind: "num",
          suit,
          value,
          img: `${suit}_${value}.png`,
        });
      }
    }
    for (const dragon of DRAGON_ORDER) {
      for (let i = 0; i < 4; i += 1) {
        deck.push({
          id: `dragon-${dragon}-${i}`,
          kind: "dragon",
          dragon,
          img: `dragon_${dragon}.png`,
        });
      }
    }
    deck.push({ id: "flower", kind: "flower", img: "flower.png" });
    return deck;
  }

  const CARDS = buildDeck();
  const CARD_BY_ID = new Map(CARDS.map((card) => [card.id, card]));
  const ALL_IDS = CARDS.map((card) => card.id);

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function readStore(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (error) {
      /* private mode or file:// — the game still works, preferences are just not saved */
    }
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function normalizeSeed(input) {
    if (input === null || input === undefined || input === "") return null;
    if (typeof input === "number") {
      const n = Math.floor(input);
      return Number.isFinite(n) && n > 0 && n <= 999999999 ? n : null;
    }
    const match = String(input).trim().match(/^#?(\d{1,9})$/);
    if (!match) return null;
    const n = parseInt(match[1], 10);
    return n > 0 ? n : null;
  }

  function randomSeed() {
    return 100000 + Math.floor(Math.random() * 900000);
  }

  function hashSeed() {
    return normalizeSeed(window.location.hash.slice(1));
  }

  function writeHash(seed) {
    try {
      const base = window.location.pathname + window.location.search;
      window.history.replaceState(null, "", `${base}#${seed}`);
    } catch (error) {
      /* ignore — likely a sandboxed context */
    }
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffledDeck(seed) {
    const rng = mulberry32(seed);
    const arr = ALL_IDS.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function pickLang() {
    const stored = readStore(STORE_LANG, "");
    if (stored === "ru" || stored === "en") return stored;
    const nav = (navigator.language || "ru").toLowerCase();
    return nav.startsWith("ru") ? "ru" : "en";
  }

  // ---------------------------------------------------------------------------
  // Text: UI overlay strings + illustrated manual
  // ---------------------------------------------------------------------------
  const OVERLAY_TEXT = {
    ru: {
      winTitle: "DEAL COMPLETE",
      winText: "Раздача <strong>#%seed%</strong> разобрана. Победа засчитана — <strong>WIN COUNT</strong> увеличен на 1.",
      deadTitle: "NO MOVES LEFT",
      deadText: "В раздаче <strong>#%seed%</strong> не осталось допустимых ходов. Можно повторить её или начать новую.",
      newGame: "NEW GAME",
      retry: "RETRY DEAL",
      winHint: "N — новая раздача · R — повторить эту · нажмите кнопку, чтобы продолжить",
      deadHint: "N — новая раздача · R — повторить эту · Esc — посмотреть стол",
      musicOn: "MUSIC ON",
      musicOff: "MUSIC OFF",
    },
    en: {
      winTitle: "DEAL COMPLETE",
      winText: "Deal <strong>#%seed%</strong> is solved. Victory counted — <strong>WIN COUNT</strong> goes up by 1.",
      deadTitle: "NO MOVES LEFT",
      deadText: "Deal <strong>#%seed%</strong> has no legal moves left. Retry it or start a fresh one.",
      newGame: "NEW GAME",
      retry: "RETRY DEAL",
      winHint: "N — new deal · R — retry this one · pick an option to continue",
      deadHint: "N — new deal · R — retry this one · Esc — inspect the table",
      musicOn: "MUSIC ON",
      musicOff: "MUSIC OFF",
    },
  };

  const MANUAL_TEXT = {
    ru: {
      title: "HOW TO PLAY",
      pageOf: (n, total) => `${n} / ${total}`,
      back: "BACK",
      next: "NEXT",
      finish: "START PLAYING",
      closeLabel: "Закрыть инструкцию",
      pages: [
        {
          eyebrow: "Цель игры",
          title: "Соберите все карты",
          body: `
            <p class="page__lead">Перед вами 40 карт: три числовые масти, двенадцать драконов и один цветок. Разберите все восемь колонок и перенесите карты в верхний ряд.</p>
            <ul class="page__list">
              <li><strong>Числовые карты</strong> — в три правых слота, по мастям, от 1 до 9.</li>
              <li><strong>Цветок</strong> — в центр верхнего ряда, между кнопками и числами.</li>
              <li><strong>Драконы</strong> — в три левых слота, по четыре одинаковых в каждом.</li>
            </ul>
            <p class="page__note">Левые слоты — это свободные ячейки. Пока они не заняты драконами, туда можно временно положить любую карту.</p>
          `,
          artTitle: "Верхний ряд",
          artCaption: "Слева — свободные ячейки и драконы, в центре — цветок, справа — три числовые масти.",
        },
        {
          eyebrow: "Правила перемещения",
          title: "Стройте цепочки по порядку",
          body: `
            <p class="page__lead">В колонках числовая карта ложится только на карту <em>на единицу старше</em> и <em>другой масти</em>: семёрка на восьмёрку, шестёрка на семёрку.</p>
            <p>Любая правильная цепочка из верхней части колонки двигается целиком, за один жест. На пустую колонку можно положить одну карту или целую цепочку.</p>
            <div class="page__chips">
              <span class="page__chip"><b>ТЯНИТЕ</b> карту мышью</span>
              <span class="page__chip"><b>ИЛИ</b> нажмите на карту, затем на цель</span>
            </div>
            <p class="page__note">Драконы и цветок не строятся в цепочки: их можно положить только в пустую колонку или в свободную ячейку. В каждой ячейке помещается одна карта.</p>
          `,
          artTitle: "Пример цепочки",
          artCaption: "Семёрка ложится на восьмёрку, восьмёрка — на девятку: каждый раз на единицу меньше и другая масть.",
        },
        {
          eyebrow: "Домашние слоты",
          title: "Отправляйте карты домой",
          body: `
            <p class="page__lead">Верхние правые слоты собирают числовые карты по мастям: сначала единица, затем двойка, тройка и так до девятки.</p>
            <p>Игра сама отправляет карту домой, когда это безопасно:</p>
            <ul class="page__list">
              <li><strong>Единицы</strong> улетают сразу, как только оказываются сверху.</li>
              <li><strong>Двойка</strong> — когда её единица уже дома.</li>
              <li><strong>Тройка и старше</strong> — когда все три карты предыдущего числа уже дома.</li>
            </ul>
            <p class="page__note">Цветок улетает в свой слот автоматически. Карту можно отправить домой и вручную, если она подходит по масти и числу, но вернуть её из дома уже нельзя.</p>
          `,
          artTitle: "Автоматика",
          artCaption: "Карты одной масти собираются по порядку. Следующая карта уходит домой, когда предыдущие уже на месте.",
        },
        {
          eyebrow: "Драконы",
          title: "Освободите место для драконов",
          body: `
            <p class="page__lead">Драконы не встают на числовые карты и не строятся друг на друга. Но когда все четыре одинаковых дракона лежат сверху — на колонках или в свободных ячейках — кнопка с их знаком загорается.</p>
            <ul class="page__list">
              <li>Нажмите на загоревшуюся кнопку: все четыре дракона перелетят в одну свободную ячейку и закроют её.</li>
              <li>Нужна хотя бы одна пустая ячейка — или ячейка, где уже лежит один дракон этого вида.</li>
              <li>Соберите всех трёх драконов, иначе раздача не будет завершена.</li>
            </ul>
            <p class="page__note">Сначала освобождайте единицы и собирайте драконов, затем стройте длинные цепочки. Если ходов не осталось, нажмите <strong>RETRY DEAL</strong> или клавишу <kbd>R</kbd>.</p>
          `,
          artTitle: "Кнопки драконов",
          artCaption: "Горит кнопка — все четыре дракона на виду и готовы занять свободную ячейку.",
        },
        {
          eyebrow: "Управление",
          title: "Мышь, клавиатура и счёт",
          body: `
            <p class="page__lead">Играйте перетаскиванием или кликами: нажмите на карту, и все допустимые места подсветятся. Повторный клик по выбранной карте снимает выбор.</p>
            <div class="page__keys">
              <span><kbd>N</kbd> новая раздача</span>
              <span><kbd>R</kbd> повторить раздачу</span>
              <span><kbd>I</kbd> эта инструкция</span>
              <span><kbd>M</kbd> музыка вкл/выкл</span>
              <span><kbd>Esc</kbd> закрыть окно</span>
              <span><kbd>←</kbd> <kbd>→</kbd> листать страницы</span>
            </div>
            <p>Счётчик <strong>WIN COUNT</strong> внизу слева хранит число побед в этом браузере. Номер текущей раздачи виден в адресной строке после знака <strong>#</strong>, а также в окне победы или тупика.</p>
            <p class="page__note">Совет: свободные ячейки можно занимать числовыми картами, но помните, что три финальные ячейки нужны драконам. Не бойтесь разбирать длинные цепочки ради единиц.</p>
          `,
          artTitle: "Горячие клавиши",
          artCaption: "Текущая раздача сохраняется в адресе страницы — её можно повторить или открыть заново.",
        },
      ],
    },
    en: {
      title: "HOW TO PLAY",
      pageOf: (n, total) => `${n} / ${total}`,
      back: "BACK",
      next: "NEXT",
      finish: "START PLAYING",
      closeLabel: "Close instructions",
      pages: [
        {
          eyebrow: "The goal",
          title: "Gather every card",
          body: `
            <p class="page__lead">You have 40 cards: three numbered suits, twelve dragons and one flower. Clear all eight columns and move every card up into the top row.</p>
            <ul class="page__list">
              <li><strong>Numbered cards</strong> go to the three right-hand slots, by suit, from 1 up to 9.</li>
              <li><strong>The flower</strong> goes to the centre slot between the buttons and the numbers.</li>
              <li><strong>Dragons</strong> go to the three left-hand slots, four identical dragons per slot.</li>
            </ul>
            <p class="page__note">The left-hand slots are free cells. Until dragons lock them, any single card can be parked there temporarily.</p>
          `,
          artTitle: "The top row",
          artCaption: "Left: free cells and dragons. Centre: the flower. Right: the three numbered suits.",
        },
        {
          eyebrow: "Tableau rules",
          title: "Build descending runs",
          body: `
            <p class="page__lead">On the tableau a numbered card may rest only on a card <em>one rank higher</em> and of a <em>different suit</em>: a 7 on an 8, a 6 on a 7.</p>
            <p>Any valid run at the top of a column moves as one piece, in a single gesture. An empty column accepts a single card or a whole run.</p>
            <div class="page__chips">
              <span class="page__chip"><b>DRAG</b> a card with the mouse</span>
              <span class="page__chip"><b>OR</b> click a card, then click the target</span>
            </div>
            <p class="page__note">Dragons and the flower never join a run: they only go to an empty column or a free cell. Each free cell holds one card at a time.</p>
          `,
          artTitle: "A valid run",
          artCaption: "A 7 rests on an 8, and the 8 rests on a 9: one rank lower each time and a different suit.",
        },
        {
          eyebrow: "Home slots",
          title: "Send cards home",
          body: `
            <p class="page__lead">The three slots in the top right collect numbered cards by suit: first the 1, then the 2, the 3 and so on up to the 9.</p>
            <p>The game automatically sends a card home whenever it is safe:</p>
            <ul class="page__list">
              <li><strong>Ones</strong> fly home as soon as they are exposed.</li>
              <li><strong>A two</strong> flies home once its own one is home.</li>
              <li><strong>Threes and higher</strong> fly home once all three cards of the previous rank are home.</li>
            </ul>
            <p class="page__note">The flower flies to its own slot automatically. You may also send a card home by hand if it fits by suit and rank — but a card that has gone home can never come back.</p>
          `,
          artTitle: "Automatic moves",
          artCaption: "Cards of one suit stack in order. The next card goes home once the earlier ones are already there.",
        },
        {
          eyebrow: "Dragons",
          title: "Make room for the dragons",
          body: `
            <p class="page__lead">Dragons cannot rest on numbered cards or on each other. But when all four identical dragons are exposed — on top of columns or in free cells — the button with their symbol lights up.</p>
            <ul class="page__list">
              <li>Press a lit button: all four dragons fly into one free cell and lock it for the rest of the deal.</li>
              <li>You need an empty free cell — or a cell that already holds one dragon of that kind.</li>
              <li>Collect all three dragon sets, or the deal cannot be finished.</li>
            </ul>
            <p class="page__note">Free the ones and collect dragons first, then build long runs. If no moves remain, press <strong>RETRY DEAL</strong> or hit <kbd>R</kbd>.</p>
          `,
          artTitle: "Dragon buttons",
          artCaption: "A lit button means all four dragons are exposed and ready to take a free cell.",
        },
        {
          eyebrow: "Controls",
          title: "Mouse, keyboard and score",
          body: `
            <p class="page__lead">Play by dragging, or by clicking: click a card and every legal destination lights up. Clicking the selected card again deselects it.</p>
            <div class="page__keys">
              <span><kbd>N</kbd> new deal</span>
              <span><kbd>R</kbd> retry this deal</span>
              <span><kbd>I</kbd> this manual</span>
              <span><kbd>M</kbd> music on/off</span>
              <span><kbd>Esc</kbd> close a window</span>
              <span><kbd>←</kbd> <kbd>→</kbd> turn pages</span>
            </div>
            <p>The <strong>WIN COUNT</strong> in the bottom-left corner stores your wins in this browser. The current deal number is kept in the address bar after <strong>#</strong>, and is shown on the victory or dead-end panel.</p>
            <p class="page__note">Tip: free cells may hold numbered cards, but remember that the final three cells are needed for dragons. Do not be afraid to break long runs to reach the ones.</p>
          `,
          artTitle: "Keyboard shortcuts",
          artCaption: "The current deal is stored in the page address, so you can retry it or open it again later.",
        },
      ],
    },
  };

  // ---------------------------------------------------------------------------
  // DOM references
  // ---------------------------------------------------------------------------
  const ui = {
    stage: $("#stage"),
    window: $("#game-window"),
    table: $("#table"),
    slotsLayer: $("#slots-layer"),
    cardsLayer: $("#cards-layer"),
    bottomBar: $(".bottom-bar"),
    sceneControls: $(".scene-controls"),
    winCount: $("#win-count"),
    btnNew: $("#btn-new-game"),
    btnHint: $("#btn-hint"),
    btnInstructions: $("#btn-instructions"),
    btnMusic: $("#btn-music"),
    musicLabel: $("#music-label"),
    dragonBtns: {
      red: $("#dragon-red"),
      green: $("#dragon-green"),
      white: $("#dragon-white"),
    },
    overlay: $("#board-overlay"),
    overlayTitle: $("#board-overlay-title"),
    overlayText: $("#board-overlay-text"),
    overlayNew: $("#overlay-new"),
    overlayRetry: $("#overlay-retry"),
    overlayHint: $("#board-overlay-hint"),
    manual: $("#manual"),
    manualTitle: $("#manual-title"),
    manualPages: $("#manual-pages"),
    manualArt: $("#manual-art"),
    manualDots: $("#manual-dots"),
    manualPrev: $("#manual-prev"),
    manualNext: $("#manual-next"),
    manualPrevLabel: $("#manual-prev-label"),
    manualNextLabel: $("#manual-next-label"),
    manualCounter: $("#manual-counter"),
    manualClose: $(".manual__close"),
    langButtons: $$(".lang-switch__btn"),
    srStatus: $("#sr-status"),
  };
  const els = new Map(); // card id -> DOM element
  const slotEls = new Map(); // "zone:index" -> slot element

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  const state = {
    generation: 0,
    phase: "boot", // boot | dealing | idle | animating | auto | dragon | won | dead
    seed: 0,
    trays: Array.from({ length: 8 }, () => []),
    spares: [[], [], []],
    spareLocked: [false, false, false],
    out: [[], [], []],
    flower: [],
    winCount: 0,
    lang: "ru",
    selection: null, // { zone, index, cardIndex }
    drag: null,
    pending: null,
    hoverDest: null,
    overlayKind: null,
    dead: false,
    timers: new Set(),
    manualOpen: false,
    manualPage: 0,
    musicOn: true,
    hint: null,
    hintTimer: null,
    hintBusy: false,
    hintRequestId: 0,
    hintJob: null,
    hintJobToken: 0,
    reachedKeys: new Set(),
    moveHistory: [],
  };

  // ---------------------------------------------------------------------------
  // Sound: procedural SFX + gentle pentatonic ambient music (Web Audio)
  // ---------------------------------------------------------------------------
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfxBus = null;
      this.musicBus = null;
      this.delay = null;
      this.feedback = null;
      this.noiseBuf = null;
      this.musicOn = true;
      this.suspended = false;
      this.timer = null;
      this.nextStepTime = 0;
      this.step = 0;
      this.tempo = 0.57;
      this.masterVolume = 0.86;
      this.phrases = [
        [62, null, 69, null, 71, null, 69, 66, null, null, 64, 66, 69, null, 66, null],
        [62, null, 64, 66, 69, null, 71, 69, 66, null, 64, 62, null, 64, null, null],
        [66, null, 69, null, 74, null, 71, 69, 66, null, 64, 66, 62, null, null, null],
        [64, null, 66, 69, 71, null, 69, 66, 64, null, 62, null, 64, 66, 62, null],
      ];
      this.bassRoots = [50, 47, 45, 52];
      this.chords = [
        [50, 57, 64, 69],
        [47, 54, 62, 66],
        [45, 52, 59, 64],
        [52, 59, 64, 69],
      ];
    }

    unlock() {
      if (this.ctx) {
        if (!this.suspended && this.ctx.state !== "running") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch (error) {
        this.ctx = null;
        return;
      }
      const c = this.ctx;

      this.master = c.createGain();
      this.master.gain.value = this.masterVolume;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.005;
      comp.release.value = 0.25;
      this.master.connect(comp);
      comp.connect(c.destination);

      this.sfxBus = c.createGain();
      this.sfxBus.gain.value = 0.8;
      this.sfxBus.connect(this.master);

      this.musicBus = c.createGain();
      this.musicBus.gain.value = 0.0001;
      this.musicBus.connect(this.master);

      // Tempo echo for the music only.
      this.delay = c.createDelay(1.0);
      this.delay.delayTime.value = 0.43;
      this.feedback = c.createGain();
      this.feedback.gain.value = 0.27;
      const damp = c.createBiquadFilter();
      damp.type = "lowpass";
      damp.frequency.value = 2100;
      const wet = c.createGain();
      wet.gain.value = 0.28;
      this.musicBus.connect(this.delay);
      this.delay.connect(damp);
      damp.connect(this.feedback);
      this.feedback.connect(this.delay);
      damp.connect(wet);
      wet.connect(this.master);

      // Shared noise buffer.
      const len = Math.floor(c.sampleRate * 1.4);
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;

      if (this.musicOn && !this.suspended) this.startMusic();
    }

    setSuspended(paused) {
      paused = !!paused;
      if (this.suspended === paused) return;
      this.suspended = paused;
      if (!this.ctx) return;
      const c = this.ctx;
      if (paused) {
        if (this.timer) {
          window.clearInterval(this.timer);
          this.timer = null;
        }
        if (this.musicBus) {
          const now = c.currentTime;
          const g = this.musicBus.gain;
          g.cancelScheduledValues(now);
          g.setValueAtTime(0.0001, now);
        }
        if (c.state === "running") c.suspend().catch(() => {});
      } else {
        const resume = c.state !== "running" ? c.resume() : Promise.resolve();
        Promise.resolve(resume)
          .then(() => {
            if (!this.suspended && this.musicOn) this.startMusic();
          })
          .catch(() => {});
      }
    }

    setMusic(on) {
      this.musicOn = !!on;
      if (!this.ctx) return;
      if (this.musicOn) {
        if (!this.suspended) this.startMusic();
      } else {
        this.stopMusic();
      }
    }

    startMusic() {
      if (!this.ctx || !this.musicOn || this.suspended) return;
      const c = this.ctx;
      const now = c.currentTime;
      const g = this.musicBus.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(0.0001, now);
      g.exponentialRampToValueAtTime(0.95, now + 2.4);
      if (this.timer) return;
      this.nextStepTime = now + 0.12;
      this.step = 0;
      this.timer = window.setInterval(() => this.scheduler(), 110);
    }

    stopMusic() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const g = this.musicBus.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(0.95, now);
      g.exponentialRampToValueAtTime(0.0001, now + 0.6);
      if (this.timer) {
        window.clearInterval(this.timer);
        this.timer = null;
      }
    }

    scheduler() {
      if (!this.ctx || !this.musicOn || this.suspended) return;
      const c = this.ctx;
      while (this.nextStepTime < c.currentTime + 0.34) {
        this.scheduleStep(this.step, Math.max(this.nextStepTime, c.currentTime + 0.03));
        this.nextStepTime += this.tempo;
        this.step += 1;
      }
    }

    scheduleStep(step, when) {
      const phraseIndex = Math.floor(step / 16) % this.phrases.length;
      const inPhrase = step % 16;
      const phrase = this.phrases[phraseIndex];
      const note = phrase[inPhrase];
      const c = this.ctx;

      if (note !== null && note !== undefined) {
        const freq = 440 * Math.pow(2, (note - 69) / 12);
        this.pluck(freq, when, 2.5, 0.105, this.musicBus, { bright: 0.2, detune: (Math.random() - 0.5) * 5 });
        // Soft octave shimmer on accented beats.
        if (inPhrase === 0 || inPhrase === 8) {
          this.pluck(freq * 2, when + 0.014, 1.8, 0.032, this.musicBus, { bright: 0.1 });
        }
      }

      if (inPhrase === 0) {
        const root = this.bassRoots[phraseIndex];
        const rootFreq = 440 * Math.pow(2, (root - 69) / 12);
        this.pluck(rootFreq, when, 4.2, 0.075, this.musicBus, { bright: 0.12, sineOnly: true });
      }

      if (inPhrase === 8) {
        const root = this.bassRoots[phraseIndex];
        const fifth = root + 7;
        this.pluck(440 * Math.pow(2, (fifth - 69) / 12), when, 3.0, 0.055, this.musicBus, { bright: 0.1, sineOnly: true });
      }

      if (inPhrase === 0) {
        const chord = this.chords[phraseIndex];
        const padGain = c.createGain();
        padGain.gain.setValueAtTime(0.0001, when);
        padGain.gain.linearRampToValueAtTime(0.028, when + 1.8);
        padGain.gain.setValueAtTime(0.028, when + 6.2);
        padGain.gain.linearRampToValueAtTime(0.0001, when + 9.1);
        padGain.connect(this.musicBus);
        chord.forEach((midi, idx) => {
          const osc = c.createOscillator();
          osc.type = idx === chord.length - 1 ? "triangle" : "sine";
          osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
          osc.detune.value = (idx - 1.5) * 3.2;
          const trem = c.createOscillator();
          trem.frequency.value = 0.13 + idx * 0.04;
          const tremGain = c.createGain();
          tremGain.gain.value = 0.006;
          trem.connect(tremGain);
          tremGain.connect(padGain.gain);
          osc.connect(padGain);
          osc.start(when);
          trem.start(when);
          osc.stop(when + 9.2);
          trem.stop(when + 9.2);
        });
      }
    }

    // -- primitives -----------------------------------------------------------
    pluck(freq, when, dur, gain, bus, opts = {}) {
      if (!this.ctx || this.suspended) return;
      const c = this.ctx;
      const out = c.createGain();
      out.gain.setValueAtTime(0.0001, when);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + 0.008);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * 0.33), when + Math.min(0.2, dur * 0.28));
      out.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(5600, freq * 7.5), when);
      filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 2.4), when + dur);
      filter.Q.value = 0.7;

      const o1 = c.createOscillator();
      o1.type = opts.sineOnly ? "sine" : "triangle";
      o1.frequency.value = freq;
      if (opts.detune) o1.detune.value = opts.detune;
      o1.connect(filter);

      let o2 = null;
      let g2 = null;
      if (!opts.sineOnly) {
        o2 = c.createOscillator();
        o2.type = "sine";
        o2.frequency.value = freq * 2.004;
        g2 = c.createGain();
        g2.gain.value = opts.bright || 0.2;
        o2.connect(g2);
        g2.connect(filter);
      }

      filter.connect(out);
      out.connect(bus);
      o1.start(when);
      if (o2) o2.start(when);
      o1.stop(when + dur + 0.06);
      if (o2) o2.stop(when + dur + 0.06);
    }

    noise(when, opts = {}) {
      if (!this.ctx || this.suspended || !this.noiseBuf) return;
      const c = this.ctx;
      const dur = opts.dur || 0.08;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = opts.rate || 1;
      const filter = c.createBiquadFilter();
      filter.type = opts.type || "bandpass";
      filter.frequency.setValueAtTime(opts.freq || 1400, when);
      if (opts.freqTo) filter.frequency.exponentialRampToValueAtTime(opts.freqTo, when + dur);
      filter.Q.value = opts.q || 0.8;
      const g = c.createGain();
      const gain = Math.max(0.0002, opts.gain || 0.05);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(gain, when + Math.min(0.012, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(opts.bus || this.sfxBus);
      src.start(when, Math.random());
      src.stop(when + dur + 0.05);
    }

    blip(freq, when, dur, gain, freqTo, type = "sine", bus) {
      if (!this.ctx || this.suspended) return;
      const c = this.ctx;
      const osc = c.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, when);
      if (freqTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), when + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(g);
      g.connect(bus || this.sfxBus);
      osc.start(when);
      osc.stop(when + dur + 0.04);
    }

    // -- public SFX -----------------------------------------------------------
    deal() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.005;
      const rate = 0.88 + Math.random() * 0.24;
      this.noise(t, { dur: 0.075, gain: 0.04, freq: 1500 * rate, freqTo: 760 * rate, q: 0.9 });
      this.blip(360 * rate, t, 0.045, 0.014, 190 * rate, "sine");
    }

    pickup() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.003;
      const rate = 0.92 + Math.random() * 0.16;
      this.noise(t, { dur: 0.055, gain: 0.045, freq: 2700 * rate, freqTo: 1900 * rate, q: 0.7 });
      this.blip(760 * rate, t, 0.055, 0.022, 980 * rate, "sine");
    }

    place(strength = 1) {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.003;
      const rate = 0.93 + Math.random() * 0.14;
      this.noise(t, { dur: 0.05, gain: 0.07 * strength, freq: 1050 * rate, freqTo: 700 * rate, q: 0.8 });
      this.blip(168 * rate, t, 0.11, 0.11 * strength, 92 * rate, "sine");
      this.blip(1320 * rate, t + 0.012, 0.018, 0.018 * strength, 900 * rate, "triangle");
    }

    invalid() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.003;
      this.blip(148, t, 0.085, 0.055, 110, "sine");
      this.blip(128, t + 0.085, 0.1, 0.045, 92, "sine");
      this.noise(t, { dur: 0.07, gain: 0.022, freq: 420, freqTo: 280, q: 1.0 });
    }

    tap() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.002;
      this.noise(t, { dur: 0.03, gain: 0.025, freq: 1900, freqTo: 1300, q: 0.8 });
    }

    buttonPress() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.003;
      this.noise(t, { dur: 0.06, gain: 0.13, freq: 760, freqTo: 480, q: 1.2 });
      this.blip(175, t, 0.13, 0.16, 112, "sine");
      this.blip(520, t + 0.005, 0.07, 0.045, 390, "triangle");
    }

    flip() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.002;
      const rate = 0.9 + Math.random() * 0.2;
      this.noise(t, { dur: 0.11, gain: 0.055, freq: 2300 * rate, freqTo: 1100 * rate, q: 0.7 });
      this.blip(540 * rate, t + 0.05, 0.055, 0.024, 380 * rate, "triangle");
    }

    dragon() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.006;
      const notes = [196.0, 293.66, 392.0, 587.33];
      notes.forEach((f, i) => this.pluck(f, t + i * 0.07, 1.7 - i * 0.14, 0.085, this.sfxBus, { bright: 0.22, sineOnly: i === 0 }));
      this.noise(t, { dur: 0.34, gain: 0.04, freq: 900, freqTo: 2400, q: 0.6 });
    }

    win() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.06;
      const run = [293.66, 369.99, 440.0, 587.33, 739.99, 880.0, 1174.66];
      run.forEach((f, i) => {
        const when = t + i * 0.105;
        this.pluck(f, when, 2.3, 0.12, this.sfxBus, { bright: 0.28 });
        this.pluck(f / 2, when, 1.8, 0.045, this.sfxBus, { bright: 0.1, sineOnly: true });
      });
      this.pluck(146.83, t, 3.4, 0.12, this.sfxBus, { bright: 0.15, sineOnly: true });
      this.pluck(440.0, t + 0.84, 3.4, 0.075, this.sfxBus, { bright: 0.2 });
      this.pluck(587.33, t + 0.84, 3.4, 0.065, this.sfxBus, { bright: 0.2 });
      this.pluck(739.99, t + 0.84, 3.4, 0.06, this.sfxBus, { bright: 0.2 });
    }

    dead() {
      if (!this.ctx || this.suspended) return;
      const t = this.ctx.currentTime + 0.01;
      this.pluck(293.66, t, 1.6, 0.075, this.sfxBus, { bright: 0.15, sineOnly: true });
      this.pluck(246.94, t + 0.2, 1.7, 0.07, this.sfxBus, { bright: 0.15, sineOnly: true });
      this.pluck(196.0, t + 0.42, 2.0, 0.07, this.sfxBus, { bright: 0.12, sineOnly: true });
    }
  }

  const sound = new SoundEngine();
  sound.musicOn = readStore(STORE_MUSIC, "1") !== "0";

  // ---------------------------------------------------------------------------
  // Geometry & layouts
  // ---------------------------------------------------------------------------
  // Desktop keeps the original 1920×1080 stage 1:1. Phones get dedicated
  // stage profiles: portrait uses a 4×2 tableau with larger cards, landscape
  // spreads the classic 8 columns across the wide screen. Geometry is kept in
  // "stage pixels"; fitStage() scales the whole stage to the real viewport.
  let L = null;

  function makeDesktopLayout() {
    const cardW = 122;
    const cardH = 237;
    const trayX = [46, 198, 350, 502, 654, 806, 958, 1110];
    return {
      mode: "desktop",
      stageW: 1920,
      stageH: 1080,
      cardW,
      cardH,
      topCardW: cardW,
      topCardH: cardH,
      topScale: 1,
      stackGap: 30,
      topStackGap: 30,
      tableW: 1277,
      tableH: 803,
      topY: 18,
      spareX: [46, 198, 350],
      outX: [806, 958, 1110],
      flowerX: 614,
      trayX,
      trayRows: [{ y: 282, indexes: [0, 1, 2, 3, 4, 5, 6, 7] }],
      trayRowOf: [0, 0, 0, 0, 0, 0, 0, 0],
      trayPadX: 15,
      trayPadTop: 28,
      topHitPad: 8,
      win: { left: 290, top: 106, width: 1362, height: 866 },
      table: { left: 67, top: 2, width: 1277, height: 803 },
      bar: { left: 67, top: 805, width: 1287, height: 60 },
      dragon: { x: 496, y: [10, 92, 174], size: 80 },
    };
  }

  function makePortraitLayout() {
    const cardW = 157;
    const cardH = Math.round(cardW * CARD_ASPECT);
    const topCardW = 80;
    const topCardH = Math.round(topCardW * CARD_ASPECT);
    const topX = [11, 97, 183, 269, 355, 441, 527, 613];
    const trayColX = [17, 188, 359, 530];
    const trayX = trayColX.concat(trayColX);
    return {
      mode: "portrait",
      stageW: 720,
      stageH: 1560,
      cardW,
      cardH,
      topCardW,
      topCardH,
      topScale: topCardW / cardW,
      stackGap: 30,
      topStackGap: 22,
      tableW: 704,
      tableH: 1453,
      topY: 16,
      spareX: topX.slice(0, 3),
      outX: topX.slice(5, 8),
      flowerX: topX[4],
      trayX,
      trayRows: [
        { y: 205, indexes: [0, 1, 2, 3] },
        { y: 790, indexes: [4, 5, 6, 7] },
      ],
      trayRowOf: [0, 0, 0, 0, 1, 1, 1, 1],
      trayPadX: (trayColX[1] - trayColX[0] - cardW) / 2,
      trayPadTop: 24,
      topHitPad: 3,
      win: { left: 6, top: 6, width: 708, height: 1548 },
      table: { left: 2, top: 2, width: 704, height: 1435 },
      bar: { left: 2, top: 1437, width: 704, height: 110 },
      dragon: { x: topX[3] + (topCardW - 62) / 2, y: [8, 72, 136], size: 62 },
    };
  }

  function makeLandscapeLayout() {
    const cardW = 104;
    const cardH = Math.round(cardW * CARD_ASPECT);
    const startX = 229;
    const step = 140;
    const cols = Array.from({ length: 8 }, (_, i) => startX + i * step);
    return {
      mode: "landscape",
      stageW: 1560,
      stageH: 720,
      cardW,
      cardH,
      topCardW: cardW,
      topCardH: cardH,
      topScale: 1,
      stackGap: 21,
      topStackGap: 22,
      tableW: 1542,
      tableH: 608,
      topY: 12,
      spareX: cols.slice(0, 3),
      outX: cols.slice(5, 8),
      flowerX: cols[4],
      trayX: cols.slice(),
      trayRows: [{ y: 236, indexes: [0, 1, 2, 3, 4, 5, 6, 7] }],
      trayRowOf: [0, 0, 0, 0, 0, 0, 0, 0],
      trayPadX: (step - cardW) / 2,
      trayPadTop: 24,
      topHitPad: 8,
      win: { left: 6, top: 6, width: 1548, height: 708 },
      table: { left: 3, top: 3, width: 1542, height: 608 },
      bar: { left: 3, top: 611, width: 1542, height: 96 },
      dragon: { x: cols[3] + (cardW - 70) / 2, y: [10, 83, 156], size: 70 },
    };
  }

  function makeLayout(mode) {
    if (mode === "portrait") return makePortraitLayout();
    if (mode === "landscape") return makeLandscapeLayout();
    return makeDesktopLayout();
  }

  function detectLayoutMode(vw, vh) {
    const min = Math.min(vw || 1920, vh || 1080);
    if (min <= 600) return (vh || 1080) >= (vw || 1920) ? "portrait" : "landscape";
    return "desktop";
  }

  function syncMusicButton() {
    if (!L || !ui.btnMusic) return;
    const target = L.mode === "desktop" ? ui.sceneControls : ui.bottomBar;
    if (target && ui.btnMusic.parentElement !== target) target.appendChild(ui.btnMusic);
  }

  function slotPosition(zone, index) {
    switch (zone) {
      case "spare":
        return { x: L.spareX[index], y: L.topY, w: L.topCardW, h: L.topCardH };
      case "flower":
        return { x: L.flowerX, y: L.topY, w: L.topCardW, h: L.topCardH };
      case "out":
        return { x: L.outX[index], y: L.topY, w: L.topCardW, h: L.topCardH };
      case "tray": {
        const row = L.trayRows[L.trayRowOf[index]];
        return { x: L.trayX[index], y: row.y, w: L.cardW, h: L.cardH };
      }
      default:
        return { x: 0, y: 0, w: L.cardW, h: L.cardH };
    }
  }

  function layoutSlots() {
    if (!L) return;
    for (const [key, el] of slotEls) {
      const [zone, indexStr] = key.split(":");
      const pos = slotPosition(zone, Number(indexStr));
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
      el.style.width = `${pos.w}px`;
      el.style.height = `${pos.h}px`;
    }
  }

  function applyLayout(next) {
    L = next;
    const stage = ui.stage;
    stage.style.width = `${L.stageW}px`;
    stage.style.height = `${L.stageH}px`;
    stage.style.setProperty("--card-w", `${L.cardW}px`);
    stage.style.setProperty("--card-h", `${L.cardH}px`);
    stage.style.setProperty("--top-card-w", `${L.topCardW}px`);
    stage.style.setProperty("--top-card-h", `${L.topCardH}px`);
    stage.classList.toggle("is-mobile", L.mode !== "desktop");
    stage.classList.toggle("is-portrait", L.mode === "portrait");
    stage.classList.toggle("is-landscape", L.mode === "landscape");

    const setBox = (el, box) => {
      el.style.left = `${box.left}px`;
      el.style.top = `${box.top}px`;
      el.style.width = `${box.width}px`;
      el.style.height = `${box.height}px`;
    };
    setBox(ui.window, L.win);
    setBox(ui.table, L.table);
    setBox(ui.bottomBar, L.bar);

    for (let i = 0; i < DRAGON_ORDER.length; i += 1) {
      const btn = ui.dragonBtns[DRAGON_ORDER[i]];
      if (!btn) continue;
      btn.style.left = `${L.dragon.x}px`;
      btn.style.top = `${L.dragon.y[i]}px`;
      btn.style.width = `${L.dragon.size}px`;
      btn.style.height = `${L.dragon.size}px`;
    }

    syncMusicButton();
    layoutSlots();
  }

  function syncCardPositions() {
    if (!L) return;
    for (const id of ALL_IDS) {
      const el = els.get(id);
      if (!el) continue;
      el.classList.remove("is-dragging", "is-flying");
      setCardTransform(el, targetForCard(id));
    }
  }

  function switchLayout(next) {
    state.pending = null;
    state.hoverDest = null;
    if (state.drag) {
      for (const item of state.drag.items) item.el.classList.remove("is-dragging");
      state.drag = null;
    }
    applyLayout(next);
    if (state.phase === "dealing") {
      skipDeal();
      return;
    }
    cancelAllCardAnimations();
    syncCardPositions();
    updateAll();
  }

  function transformStr(pos) {
    const scale = pos.scale === undefined ? 1 : pos.scale;
    return `translate3d(${pos.x}px, ${pos.y}px, 0)${scale !== 1 ? ` scale(${scale})` : ""}`;
  }

  function setCardTransform(el, pos) {
    el.style.transform = transformStr(pos);
    el.style.zIndex = String(pos.z);
    el._pos = { x: pos.x, y: pos.y, z: pos.z, scale: pos.scale === undefined ? 1 : pos.scale };
  }

  function trayRowYFor(index) {
    return L.trayRows[L.trayRowOf[index]].y;
  }

  function zoneScale(zone) {
    return zone === "tray" ? 1 : L.topScale;
  }

  function positionFor(zone, index, depth, locked = false) {
    switch (zone) {
      case "spare": {
        if (locked) {
          const scale = L.topScale * LOCKED_SCALE;
          return {
            x: L.spareX[index] + (L.topCardW * (1 - LOCKED_SCALE)) / 2,
            y: L.topY + LOCKED_Y_START + depth * LOCKED_Y_STEP,
            z: 100 + index * 24 + depth * 2,
            scale,
          };
        }
        return { x: L.spareX[index], y: L.topY, z: 100 + index * 24 + depth, scale: L.topScale };
      }
      case "flower":
        return { x: L.flowerX, y: L.topY, z: 420 + depth * 2, scale: L.topScale };
      case "out":
        return {
          x: L.outX[index],
          y: L.topY + depth * L.topStackGap,
          z: 300 + index * 24 + depth * 2,
          scale: L.topScale,
        };
      case "tray":
        return {
          x: L.trayX[index],
          y: trayRowYFor(index) + depth * L.stackGap,
          z: 1000 + index * 2 + depth,
          scale: 1,
        };
      default:
        return { x: L.flowerX, y: L.topY, z: 10, scale: L.topScale };
    }
  }

  function targetForCard(cardId) {
    const loc = locate(cardId);
    if (!loc) return { x: L.flowerX, y: L.topY, z: 10, scale: L.topScale };
    const locked = loc.zone === "spare" && state.spareLocked[loc.index];
    return positionFor(loc.zone, loc.index, loc.cardIndex, locked);
  }

  function tablePoint(event) {
    const rect = ui.table.getBoundingClientRect();
    const scale = rect.width / L.tableW || 1;
    return {
      x: (event.clientX - rect.left) / scale,
      y: (event.clientY - rect.top) / scale,
    };
  }

  function slotKey(zone, index) {
    return `${zone}:${index}`;
  }

  function toSlotName(zone, index) {
    switch (zone) {
      case "tray":
        return `колонка ${index + 1}`;
      case "spare":
        return `свободная ячейка ${index + 1}`;
      case "out":
        return `дом ${index + 1}`;
      default:
        return "слот цветка";
    }
  }

  // Hit-testing a point in table coordinates. Returns { zone, index } or null.
  function hitSlot(point) {
    const pad = L.topHitPad;
    const inRect = (x, y, w, h) =>
      point.x >= x - pad && point.x <= x + w + pad && point.y >= y - pad && point.y <= y + h + pad;

    for (let i = 0; i < 3; i += 1) {
      if (inRect(L.spareX[i], L.topY, L.topCardW, L.topCardH)) return { zone: "spare", index: i };
    }
    if (inRect(L.flowerX, L.topY, L.topCardW, L.topCardH)) return { zone: "flower", index: 0 };
    // Out piles can grow below the first card — test the whole stack height.
    for (let i = 0; i < 3; i += 1) {
      const bottom = Math.max(
        L.topY + L.topCardH,
        L.topY + Math.max(0, state.out[i].length - 1) * L.topStackGap + L.topCardH
      );
      if (
        point.x >= L.outX[i] - pad &&
        point.x <= L.outX[i] + L.topCardW + pad &&
        point.y >= L.topY - pad &&
        point.y <= bottom + pad
      ) {
        return { zone: "out", index: i };
      }
    }
    // Trays: forgiving full-width bands, one band per tableau row.
    for (let r = 0; r < L.trayRows.length; r += 1) {
      const row = L.trayRows[r];
      const yStart = row.y - L.trayPadTop;
      const next = L.trayRows[r + 1];
      const yEnd = next ? next.y - L.trayPadTop : L.tableH + 20;
      if (point.y < yStart || point.y >= yEnd) continue;
      for (const idx of row.indexes) {
        const x = L.trayX[idx];
        if (point.x >= x - L.trayPadX && point.x < x + L.cardW + L.trayPadX) {
          return { zone: "tray", index: idx };
        }
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Rules
  // ---------------------------------------------------------------------------
  function zoneCards(zone, index) {
    switch (zone) {
      case "tray":
        return state.trays[index];
      case "spare":
        return state.spares[index];
      case "out":
        return state.out[index];
      case "flower":
        return state.flower;
      default:
        return [];
    }
  }

  function locate(cardId) {
    const card = CARD_BY_ID.get(cardId);
    if (!card) return null;
    if (card.kind === "flower") {
      if (state.flower.length) return { zone: "flower", index: 0, cardIndex: 0 };
    }
    for (let i = 0; i < state.trays.length; i += 1) {
      const idx = state.trays[i].indexOf(cardId);
      if (idx !== -1) return { zone: "tray", index: i, cardIndex: idx };
    }
    for (let i = 0; i < state.spares.length; i += 1) {
      const idx = state.spares[i].indexOf(cardId);
      if (idx !== -1) return { zone: "spare", index: i, cardIndex: idx };
    }
    for (let i = 0; i < state.out.length; i += 1) {
      const idx = state.out[i].indexOf(cardId);
      if (idx !== -1) return { zone: "out", index: i, cardIndex: idx };
    }
    return null;
  }

  function isNumbered(card) {
    return !!card && card.kind === "num";
  }

  function formsRun(stack) {
    if (!stack.length) return false;
    if (stack.length === 1) return true;
    for (let i = 1; i < stack.length; i += 1) {
      const lower = CARD_BY_ID.get(stack[i]);
      const upper = CARD_BY_ID.get(stack[i - 1]);
      if (!isNumbered(lower) || !isNumbered(upper)) return false;
      if (lower.value !== upper.value - 1 || lower.suit === upper.suit) return false;
    }
    return true;
  }

  // Returns a movable source for a card, or null if it can't be picked up.
  function getSourceFromCard(cardId) {
    const loc = locate(cardId);
    if (!loc) return null;
    if (loc.zone === "tray") {
      const stack = state.trays[loc.index].slice(loc.cardIndex);
      if (!formsRun(stack)) return null;
      return { zone: "tray", index: loc.index, cardIndex: loc.cardIndex, stack };
    }
    if (loc.zone === "spare") {
      if (state.spareLocked[loc.index]) return null;
      if (loc.cardIndex !== 0 || state.spares[loc.index].length !== 1) return null;
      return { zone: "spare", index: loc.index, cardIndex: 0, stack: [cardId] };
    }
    return null;
  }

  function sourceFromSelection() {
    if (!state.selection) return null;
    const { zone, index, cardIndex } = state.selection;
    const cards = zoneCards(zone, index);
    if (!cards || cards.length <= cardIndex) return null;
    const src = getSourceFromCard(cards[cardIndex]);
    if (!src) return null;
    if (src.zone !== zone || src.index !== index || src.cardIndex !== cardIndex) return null;
    return src;
  }

  function isSameSourceZone(src, dest) {
    return !!src && src.zone === dest.zone && src.index === dest.index;
  }

  // Can the given (already valid) run be placed on destination zone/index?
  function canDrop(stack, destZone, destIndex) {
    if (!stack || !stack.length) return false;
    const base = CARD_BY_ID.get(stack[0]);
    if (!base) return false;
    const dest = zoneCards(destZone, destIndex);
    if (!dest) return false;

    if (destZone === "tray") {
      // An empty column takes any single card or a valid run; otherwise the
      // base card must be one rank lower and of a different suit than the top.
      if (dest.length === 0) return true;
      const top = CARD_BY_ID.get(dest[dest.length - 1]);
      return isNumbered(base) && isNumbered(top) && base.value + 1 === top.value && base.suit !== top.suit;
    }
    if (destZone === "spare") {
      if (state.spareLocked[destIndex]) return false;
      return dest.length === 0 && stack.length === 1;
    }
    if (destZone === "flower") {
      return state.flower.length === 0 && stack.length === 1 && base.kind === "flower";
    }
    if (destZone === "out") {
      if (stack.length !== 1 || !isNumbered(base)) return false;
      if (dest.length === 0) return base.value === 1;
      const top = CARD_BY_ID.get(dest[dest.length - 1]);
      return isNumbered(top) && top.suit === base.suit && base.value === top.value + 1;
    }
    return false;
  }

  function findValidDests(src) {
    const dests = [];
    const push = (zone, index) => {
      if (isSameSourceZone(src, { zone, index })) return;
      if (canDrop(src.stack, zone, index)) dests.push({ zone, index });
    };
    for (let i = 0; i < 8; i += 1) push("tray", i);
    for (let i = 0; i < 3; i += 1) push("spare", i);
    for (let i = 0; i < 3; i += 1) push("out", i);
    push("flower", 0);
    return dests;
  }

  function isValidDest(src, dest) {
    if (!src || !dest) return false;
    if (isSameSourceZone(src, dest)) return false;
    return canDrop(src.stack, dest.zone, dest.index);
  }

  function getAccessible() {
    const result = [];
    for (let i = 0; i < state.trays.length; i += 1) {
      const cards = state.trays[i];
      if (cards.length) result.push(cards[cards.length - 1]);
    }
    for (let i = 0; i < state.spares.length; i += 1) {
      const cards = state.spares[i];
      if (!state.spareLocked[i] && cards.length) result.push(cards[cards.length - 1]);
    }
    return result;
  }

  function dragonStatus(color) {
    for (let i = 0; i < state.spares.length; i += 1) {
      if (state.spareLocked[i] && state.spares[i].length) {
        const card = CARD_BY_ID.get(state.spares[i][0]);
        if (card.kind === "dragon" && card.dragon === color) return { status: "complete", target: i };
      }
    }
    const accessible = getAccessible().filter((id) => {
      const card = CARD_BY_ID.get(id);
      return card.kind === "dragon" && card.dragon === color;
    });
    if (accessible.length !== 4) return { status: "up", cards: accessible };

    let existing = -1;
    let empty = -1;
    for (let i = 0; i < state.spares.length; i += 1) {
      if (state.spareLocked[i]) continue;
      const pile = state.spares[i];
      if (pile.length === 0 && empty === -1) empty = i;
      if (pile.length === 1) {
        const card = CARD_BY_ID.get(pile[0]);
        if (card.kind === "dragon" && card.dragon === color) existing = i;
      }
    }
    const target = existing !== -1 ? existing : empty;
    if (target === -1) return { status: "up", cards: accessible };
    return { status: "ready", target, cards: accessible };
  }

  function autoEligible(card) {
    if (!isNumbered(card)) return false;
    if (card.value === 1) return true;
    if (card.value === 2) {
      const ownOne = locate(`num-${card.suit}-1`);
      return !!ownOne && ownOne.zone === "out";
    }
    for (const suit of SUITS) {
      const lower = locate(`num-${suit}-${card.value - 1}`);
      if (!lower || lower.zone !== "out") return false;
    }
    return true;
  }

  function outDestinationFor(card) {
    if (!isNumbered(card)) return -1;
    if (card.value === 1) {
      for (let i = 0; i < state.out.length; i += 1) {
        if (state.out[i].length === 0) return i;
      }
      return -1;
    }
    const prevId = `num-${card.suit}-${card.value - 1}`;
    for (let i = 0; i < state.out.length; i += 1) {
      const pile = state.out[i];
      if (pile.length && pile[pile.length - 1] === prevId) return i;
    }
    return -1;
  }

  // The next automatic move, or null.
  function findAutoMove() {
    const accessible = getAccessible();
    // The flower always flies to its slot when exposed.
    for (const id of accessible) {
      const card = CARD_BY_ID.get(id);
      if (card.kind === "flower" && state.flower.length === 0) {
        return { cardId: id, destZone: "flower", destIndex: 0 };
      }
    }
    for (const id of accessible) {
      const card = CARD_BY_ID.get(id);
      if (!isNumbered(card) || !autoEligible(card)) continue;
      const destIndex = outDestinationFor(card);
      if (destIndex !== -1) return { cardId: id, destZone: "out", destIndex };
    }
    return null;
  }

  function isWin() {
    if (!state.spareLocked.every(Boolean)) return false;
    if (state.flower.length !== 1) return false;
    if (!state.trays.every((pile) => pile.length === 0)) return false;
    if (!state.out.every((pile) => pile.length === 9)) return false;
    return true;
  }

  // Every legal player move from the current position (used for dead-end
  // detection, automation and the small debugging surface at the bottom).
  function listLegalMoves() {
    const moves = [];
    for (const color of DRAGON_ORDER) {
      if (dragonStatus(color).status === "ready") moves.push({ type: "dragon", color });
    }
    for (let i = 0; i < state.trays.length; i += 1) {
      const cards = state.trays[i];
      for (let c = 0; c < cards.length; c += 1) {
        const src = getSourceFromCard(cards[c]);
        if (!src) continue;
        for (const dest of findValidDests(src)) {
          moves.push({
            type: "move",
            from: { zone: "tray", index: i, cardIndex: c },
            to: dest,
          });
        }
      }
    }
    for (let i = 0; i < state.spares.length; i += 1) {
      if (state.spareLocked[i] || !state.spares[i].length) continue;
      const src = getSourceFromCard(state.spares[i][0]);
      if (!src) continue;
      for (const dest of findValidDests(src)) {
        moves.push({
          type: "move",
          from: { zone: "spare", index: i, cardIndex: 0 },
          to: dest,
        });
      }
    }
    return moves;
  }

  function hasAnyMove() {
    for (const color of DRAGON_ORDER) {
      if (dragonStatus(color).status === "ready") return true;
    }
    for (let i = 0; i < state.trays.length; i += 1) {
      const cards = state.trays[i];
      for (let c = 0; c < cards.length; c += 1) {
        const src = getSourceFromCard(cards[c]);
        if (src && findValidDests(src).length > 0) return true;
      }
    }
    for (let i = 0; i < state.spares.length; i += 1) {
      if (state.spareLocked[i] || !state.spares[i].length) continue;
      const src = getSourceFromCard(state.spares[i][0]);
      if (src && findValidDests(src).length > 0) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // DOM construction
  // ---------------------------------------------------------------------------
  function buildSlots() {
    const defs = [];
    for (let i = 0; i < 3; i += 1) defs.push({ zone: "spare", index: i, cls: "slot--spare" });
    defs.push({ zone: "flower", index: 0, cls: "slot--flower" });
    for (let i = 0; i < 3; i += 1) defs.push({ zone: "out", index: i, cls: "slot--out" });
    for (let i = 0; i < 8; i += 1) defs.push({ zone: "tray", index: i, cls: "slot--tray" });

    for (const def of defs) {
      const el = document.createElement("div");
      el.className = `slot ${def.cls}`;
      el.dataset.zone = def.zone;
      el.dataset.index = String(def.index);
      const pos = slotPosition(def.zone, def.index);
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
      el.style.width = `${pos.w}px`;
      el.style.height = `${pos.h}px`;
      ui.slotsLayer.appendChild(el);
      slotEls.set(slotKey(def.zone, def.index), el);
    }
    layoutSlots();
    ui.dragonBtns = {
      red: $("#dragon-red"),
      green: $("#dragon-green"),
      white: $("#dragon-white"),
    };
  }

  function buildCards() {
    let deckIndex = 0;
    for (const card of CARDS) {
      const el = document.createElement("div");
      el.className = "card is-static locked";
      el.dataset.id = card.id;
      el.setAttribute("role", "img");
      el.innerHTML =
        `<div class="card-inner">` +
        `<img class="card-face card-face--front" src="assets/cards/${card.img}" alt="" draggable="false">` +
        `<img class="card-face card-face--back" src="assets/cards/card_back_locked.png" alt="" draggable="false">` +
        `</div>`;
      ui.cardsLayer.appendChild(el);
      els.set(card.id, el);
      if (L) {
        setCardTransform(el, {
          x: L.flowerX,
          y: L.topY,
          z: 2600 + deckIndex,
          scale: L.topScale,
        });
      }
      deckIndex += 1;
    }
  }

  function slotted(zone, index, el) {
    return slotEls.get(slotKey(zone, index)) || el;
  }

  // ---------------------------------------------------------------------------
  // Visual state updates
  // ---------------------------------------------------------------------------
  function updateSlots() {
    for (let i = 0; i < 8; i += 1) {
      const el = slotted("tray", i);
      const len = state.trays[i].length;
      el.classList.toggle("has-cards", len > 0);
      el.style.height = `${len > 0 ? L.cardH + (len - 1) * L.stackGap : L.cardH}px`;
    }
  }

  function updateButtons() {
    for (const color of DRAGON_ORDER) {
      const btn = ui.dragonBtns[color];
      if (!btn) continue;
      const info = dragonStatus(color);
      const status = info.status;
      if (btn.dataset.status !== status) {
        btn.dataset.status = status;
        const img = btn.querySelector("img");
        const artState = status === "ready" ? "active" : status;
        img.src = `assets/icons/button_${color}_${artState}.png`;
      }
      btn.classList.toggle("is-ready", status === "ready");
      btn.classList.toggle("is-complete", status === "complete");
      btn.setAttribute("aria-disabled", status === "ready" ? "false" : "true");
    }
  }

  function updateSelectable() {
    const idle = state.phase === "idle";
    for (const card of CARDS) {
      const el = els.get(card.id);
      const selectable = idle && !el.classList.contains("locked") && !!getSourceFromCard(card.id);
      el.classList.toggle("is-selectable", selectable);
      el.classList.toggle("is-static", !selectable);
    }
  }

  function updateSelectionVisuals() {
    for (const el of els.values()) el.classList.remove("is-selected");
    if (state.phase !== "idle") return;
    const src = sourceFromSelection();
    if (!src) return;
    for (const id of src.stack) els.get(id).classList.add("is-selected");
  }

  function clearHighlightClasses() {
    for (const el of slotEls.values()) el.classList.remove("is-target", "is-hover");
  }

  function refreshHighlights() {
    clearHighlightClasses();
    if (state.phase !== "idle") return;
    let src = null;
    if (state.drag) src = state.drag.src;
    else if (state.selection) src = sourceFromSelection();
    if (!src) return;
    const dests = findValidDests(src);
    for (const dest of dests) {
      const el = slotEls.get(slotKey(dest.zone, dest.index));
      if (el) el.classList.add("is-target");
    }
    if (state.drag && state.hoverDest) {
      const dest = state.hoverDest;
      if (isValidDest(src, dest)) {
        const el = slotEls.get(slotKey(dest.zone, dest.index));
        if (el) el.classList.add("is-hover");
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Hint: light look-ahead solver
  // ---------------------------------------------------------------------------
  // A hint should be a useful move, not merely a legal one. We run a small
  // heuristic DFS (same rules/auto-moves as the game) with a wall-clock budget
  // sliced across short tasks. If it finds a forced win, we suggest the first
  // move of that winning line; if the budget runs out, we fall back to the
  // best-scored move from the heuristic ordering. Found lines are cached by
  // exact position, so following hints is instant.
  const LOW_POWER = !!(
    typeof navigator !== "undefined" &&
    ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
      (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
      (navigator.connection && navigator.connection.saveData))
  );
  const HINT_SEARCH_BUDGET_MS = LOW_POWER ? 2000 : 1400;
  const HINT_SLICE_MS = LOW_POWER ? 3.5 : 8;
  const HINT_CHECK_MASK = LOW_POWER ? 3 : 31;
  const HINT_MAX_DEPTH = 300;
  const hintSolutionCache = new Map();

  function solClone(s) {
    return {
      trays: s.trays.map((t) => t.slice()),
      spares: s.spares.map((t) => t.slice()),
      locks: s.locks.slice(),
      out: s.out.map((t) => t.slice()),
      flower: s.flower.slice(),
    };
  }

  function currentSolverState() {
    return {
      trays: state.trays.map((t) => t.slice()),
      spares: state.spares.map((t) => t.slice()),
      locks: state.spareLocked.slice(),
      out: state.out.map((t) => t.slice()),
      flower: state.flower.slice(),
    };
  }

  function solLocate(s, id) {
    for (let i = 0; i < s.trays.length; i += 1) {
      const k = s.trays[i].indexOf(id);
      if (k !== -1) return { zone: "tray", index: i, cardIndex: k };
    }
    for (let i = 0; i < s.spares.length; i += 1) {
      const k = s.spares[i].indexOf(id);
      if (k !== -1) return { zone: "spare", index: i, cardIndex: k };
    }
    for (let i = 0; i < s.out.length; i += 1) {
      const k = s.out[i].indexOf(id);
      if (k !== -1) return { zone: "out", index: i, cardIndex: k };
    }
    if (s.flower.includes(id)) return { zone: "flower", index: 0, cardIndex: 0 };
    return null;
  }

  function solFormsRun(stack) {
    if (!stack.length) return false;
    for (let i = 1; i < stack.length; i += 1) {
      const a = CARD_BY_ID.get(stack[i - 1]);
      const b = CARD_BY_ID.get(stack[i]);
      if (!a || !b || !isNumbered(a) || !isNumbered(b)) return false;
      if (b.value !== a.value - 1 || a.suit === b.suit) return false;
    }
    return true;
  }

  function solAccessible(s) {
    const res = [];
    for (const t of s.trays) if (t.length) res.push(t[t.length - 1]);
    for (let i = 0; i < 3; i += 1) {
      if (!s.locks[i] && s.spares[i].length) res.push(s.spares[i][s.spares[i].length - 1]);
    }
    return res;
  }

  function solAutoEligible(s, card) {
    if (!isNumbered(card)) return false;
    if (card.value === 1) return true;
    if (card.value === 2) {
      const loc = solLocate(s, `num-${card.suit}-1`);
      return !!loc && loc.zone === "out";
    }
    for (const suit of SUITS) {
      const loc = solLocate(s, `num-${suit}-${card.value - 1}`);
      if (!loc || loc.zone !== "out") return false;
    }
    return true;
  }

  function solOutDest(s, card) {
    if (!isNumbered(card)) return -1;
    if (card.value === 1) {
      for (let i = 0; i < 3; i += 1) if (s.out[i].length === 0) return i;
      return -1;
    }
    const prev = `num-${card.suit}-${card.value - 1}`;
    for (let i = 0; i < 3; i += 1) {
      const pile = s.out[i];
      if (pile.length && pile[pile.length - 1] === prev) return i;
    }
    return -1;
  }

  function solNormalizeInPlace(s) {
    for (let guard = 0; guard < 200; guard += 1) {
      const acc = solAccessible(s);
      let moved = false;
      for (const id of acc) {
        const card = CARD_BY_ID.get(id);
        if (card && card.kind === "flower" && s.flower.length === 0) {
          const loc = solLocate(s, id);
          if (!loc) continue;
          if (loc.zone === "tray") s.trays[loc.index].pop();
          else if (loc.zone === "spare") s.spares[loc.index].pop();
          s.flower.push(id);
          moved = true;
          break;
        }
      }
      if (moved) continue;
      for (const id of acc) {
        const card = CARD_BY_ID.get(id);
        if (card && isNumbered(card) && solAutoEligible(s, card)) {
          const d = solOutDest(s, card);
          if (d !== -1) {
            const loc = solLocate(s, id);
            if (!loc) continue;
            if (loc.zone === "tray") s.trays[loc.index].pop();
            else if (loc.zone === "spare") s.spares[loc.index].pop();
            else continue;
            s.out[d].push(id);
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }
    return s;
  }

  function solNormalize(raw) {
    return solNormalizeInPlace(solClone(raw));
  }

  function solIsWin(s) {
    return (
      s.locks.every(Boolean) &&
      s.flower.length === 1 &&
      s.trays.every((t) => t.length === 0) &&
      s.out.every((p) => p.length === 9)
    );
  }

  function solDragonReady(s, color) {
    let lockedIdx = -1;
    for (let i = 0; i < 3; i += 1) {
      if (s.locks[i] && s.spares[i].length) {
        const c = CARD_BY_ID.get(s.spares[i][0]);
        if (c && c.kind === "dragon" && c.dragon === color) lockedIdx = i;
      }
    }
    if (lockedIdx !== -1) return { status: "complete", target: lockedIdx };
    const acc = solAccessible(s).filter((id) => {
      const c = CARD_BY_ID.get(id);
      return c && c.kind === "dragon" && c.dragon === color;
    });
    if (acc.length !== 4) return { status: "up" };
    let existing = -1;
    let empty = -1;
    for (let i = 0; i < 3; i += 1) {
      if (s.locks[i]) continue;
      const pile = s.spares[i];
      if (pile.length === 0 && empty === -1) empty = i;
      if (pile.length === 1) {
        const c = CARD_BY_ID.get(pile[0]);
        if (c && c.kind === "dragon" && c.dragon === color) existing = i;
      }
    }
    const target = existing !== -1 ? existing : empty;
    if (target === -1) return { status: "up" };
    return { status: "ready", target, cards: acc };
  }

  function solApplyDragon(s, color, target) {
    const ns = solClone(s);
    const info = solDragonReady(s, color);
    if (info.status !== "ready") return ns;
    const ordered = [];
    if (ns.spares[target].length === 1) ordered.push(ns.spares[target][0]);
    for (const id of info.cards) {
      if (ordered.includes(id)) continue;
      const loc = solLocate(ns, id);
      if (!loc) continue;
      if (loc.zone === "tray") ns.trays[loc.index].pop();
      else if (loc.zone === "spare") ns.spares[loc.index].pop();
      else continue;
      ordered.push(id);
    }
    ns.spares[target] = ordered;
    ns.locks[target] = true;
    return ns;
  }

  function solApplyPlain(s, from, to) {
    const ns = solClone(s);
    let stack;
    if (from.zone === "tray") {
      stack = ns.trays[from.index].splice(from.cardIndex);
    } else {
      stack = ns.spares[from.index].splice(from.cardIndex, 1);
    }
    if (to.zone === "tray") ns.trays[to.index].push(...stack);
    else if (to.zone === "spare") ns.spares[to.index].push(...stack);
    else if (to.zone === "out") ns.out[to.index].push(...stack);
    else if (to.zone === "flower") ns.flower.push(...stack);
    return ns;
  }

  function solCanGoOut(s, id) {
    const c = CARD_BY_ID.get(id);
    if (!isNumbered(c)) return -1;
    for (let i = 0; i < 3; i += 1) {
      const pile = s.out[i];
      if (pile.length === 0) {
        if (c.value === 1) return i;
      } else {
        const top = CARD_BY_ID.get(pile[pile.length - 1]);
        if (top && top.kind === "num" && top.suit === c.suit && c.value === top.value + 1) return i;
      }
    }
    return -1;
  }

  function solCanPlaceOnTray(baseId, topId) {
    const b = CARD_BY_ID.get(baseId);
    const t = CARD_BY_ID.get(topId);
    return isNumbered(b) && isNumbered(t) && b.value + 1 === t.value && b.suit !== t.suit;
  }

  function solInOut(s, id) {
    for (let i = 0; i < 3; i += 1) if (s.out[i].includes(id)) return true;
    return false;
  }

  function solExposureScore(s, card) {
    if (!card) return 0;
    if (!isNumbered(card)) return card.kind === "dragon" ? 25 : 0;
    if (card.value === 1) return 180;
    if (card.value === 2) {
      return solInOut(s, `num-${card.suit}-1`) ? 120 : 20;
    }
    let allLowerOut = true;
    for (const suit of SUITS) {
      if (!solInOut(s, `num-${suit}-${card.value - 1}`)) allLowerOut = false;
    }
    if (allLowerOut) return 200;
    return solInOut(s, `num-${card.suit}-${card.value - 1}`) ? 80 : 10;
  }

  function solGenMoves(s) {
    const moves = [];
    for (const color of DRAGON_ORDER) {
      const info = solDragonReady(s, color);
      if (info.status === "ready") moves.push({ type: "dragon", color, target: info.target, score: 10000 });
    }

    const firstEmptyTray = s.trays.findIndex((t) => t.length === 0);
    const firstEmptySpare = s.spares.findIndex((t, i) => !s.locks[i] && t.length === 0);

    for (let i = 0; i < 8; i += 1) {
      const pile = s.trays[i];
      for (let start = 0; start < pile.length; start += 1) {
        const stack = pile.slice(start);
        if (!solFormsRun(stack)) continue;
        const baseId = stack[0];
        const base = CARD_BY_ID.get(baseId);

        let firstEmptyDest = -1;
        for (let j = 0; j < 8; j += 1) {
          if (j !== i && s.trays[j].length === 0) {
            firstEmptyDest = j;
            break;
          }
        }
        for (let j = 0; j < 8; j += 1) {
          if (j === i) continue;
          const dest = s.trays[j];
          if (dest.length === 0) {
            if (start === 0) continue;
            if (j !== firstEmptyDest) continue;
            let score = 35 + stack.length * 3;
            if (start === pile.length - 1) score += 5;
            moves.push({
              type: "move",
              from: { zone: "tray", index: i, cardIndex: start },
              to: { zone: "tray", index: j },
              score: score + 50,
            });
          } else {
            if (!solCanPlaceOnTray(baseId, dest[dest.length - 1])) continue;
            let score = 55 + stack.length * 6;
            if (start === 0) score += 120;
            if (start > 0) {
              score += solExposureScore(s, CARD_BY_ID.get(pile[start - 1]));
            }
            if (stack.length === 1 && base && base.kind === "dragon") score -= 15;
            moves.push({
              type: "move",
              from: { zone: "tray", index: i, cardIndex: start },
              to: { zone: "tray", index: j },
              score,
            });
          }
        }

        if (stack.length === 1) {
          if (firstEmptySpare !== -1) {
            let score = 15;
            if (start > 0) score += solExposureScore(s, CARD_BY_ID.get(pile[start - 1])) * 0.5;
            if (start === 0) score += 60;
            if (base && base.kind === "dragon") score += 15;
            moves.push({
              type: "move",
              from: { zone: "tray", index: i, cardIndex: start },
              to: { zone: "spare", index: firstEmptySpare },
              score,
            });
          }
          const od = solCanGoOut(s, baseId);
          if (od !== -1) {
            let score = 260;
            if (start === 0) score += 120;
            moves.push({
              type: "move",
              from: { zone: "tray", index: i, cardIndex: start },
              to: { zone: "out", index: od },
              score,
            });
          }
        }
      }
    }

    for (let i = 0; i < 3; i += 1) {
      if (s.locks[i] || s.spares[i].length !== 1) continue;
      const id = s.spares[i][0];
      const base = CARD_BY_ID.get(id);
      for (let j = 0; j < 8; j += 1) {
        const dest = s.trays[j];
        if (dest.length === 0) {
          if (j !== firstEmptyTray) continue;
          moves.push({
            type: "move",
            from: { zone: "spare", index: i, cardIndex: 0 },
            to: { zone: "tray", index: j },
            score: 30,
          });
        } else if (solCanPlaceOnTray(id, dest[dest.length - 1])) {
          let score = 50;
          if (base && base.kind === "num" && base.value === 1) score += 100;
          moves.push({
            type: "move",
            from: { zone: "spare", index: i, cardIndex: 0 },
            to: { zone: "tray", index: j },
            score,
          });
        }
      }
      const od = solCanGoOut(s, id);
      if (od !== -1) {
        moves.push({
          type: "move",
          from: { zone: "spare", index: i, cardIndex: 0 },
          to: { zone: "out", index: od },
          score: 280,
        });
      }
    }
    return moves;
  }

  function solCanonical(s) {
    const trays = s.trays.map((t) => t.join(",")).sort();
    const spares = s.spares.map((t, i) => (s.locks[i] ? "L:" : "U:") + t.join(",")).sort();
    const out = s.out.map((t) => t.join(",")).sort();
    return `${trays.join("|")}#${spares.join("|")}#${out.join("|")}#${s.flower.length ? "F" : "-"}`;
  }

  // Keeps column/cell indices intact, so cached moves are valid without remapping.
  function solExactKey(s) {
    return (
      s.trays.map((t) => t.join(",")).join("|") +
      "#" +
      s.spares.map((t, i) => (s.locks[i] ? "L:" : "U:") + t.join(",")).join("|") +
      "#" +
      s.out.map((t) => t.join(",")).join("|") +
      "#" +
      (s.flower.length ? "F" : "-")
    );
  }

  function solCacheMove(key, move, nextCanonical) {
    if (hintSolutionCache.size >= 2000) hintSolutionCache.clear();
    hintSolutionCache.set(key, { move, nextCanonical });
  }

  function currentPositionKey() {
    const trays = state.trays.map((t) => t.join(",")).sort();
    const spares = state.spares.map((t, i) => (state.spareLocked[i] ? "L:" : "U:") + t.join(",")).sort();
    const out = state.out.map((t) => t.join(",")).sort();
    return `${trays.join("|")}#${spares.join("|")}#${out.join("|")}#${state.flower.length ? "F" : "-"}`;
  }

  function currentExactKey() {
    return (
      state.trays.map((t) => t.join(",")).join("|") +
      "#" +
      state.spares.map((t, i) => (state.spareLocked[i] ? "L:" : "U:") + t.join(",")).join("|") +
      "#" +
      state.out.map((t) => t.join(",")).join("|") +
      "#" +
      (state.flower.length ? "F" : "-")
    );
  }

  function getCachedHintEntry() {
    if (state.phase !== "idle") return null;
    const key = currentExactKey();
    const entry = hintSolutionCache.get(key);
    if (!entry) return null;
    const root = {
      trays: state.trays,
      spares: state.spares,
      locks: state.spareLocked,
      out: state.out,
      flower: state.flower,
    };
    if (state.reachedKeys.has(entry.nextCanonical)) {
      hintSolutionCache.delete(key);
      return null;
    }
    return entry;
  }

  function solNextKey(s, mv) {
    const move = mv.type === "dragon" ? solApplyDragon(s, mv.color, mv.target) : solApplyPlain(s, mv.from, mv.to);
    return solCanonical(solNormalize(move));
  }

  function solIdsKey(ids) {
    return ids.slice().sort().join("|");
  }

  function solMoveCardIds(s, mv) {
    if (!mv || mv.type === "dragon") return [];
    if (mv.from.zone === "tray") {
      const pile = s.trays[mv.from.index];
      return pile ? pile.slice(mv.from.cardIndex) : [];
    }
    const pile = s.spares[mv.from.index];
    return pile ? pile.slice(mv.from.cardIndex, mv.from.cardIndex + 1) : [];
  }

  function solHistoryPenalty(s, mv, history) {
    if (!mv || mv.type === "dragon" || !history || !history.length) return 0;
    const idsKey = solIdsKey(solMoveCardIds(s, mv));
    if (!idsKey) return 0;
    let penalty = 0;
    let sameCount = 0;
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const rec = history[i];
      if (rec.idsKey !== idsKey) continue;
      sameCount += 1;
      if (
        rec.from.zone === mv.to.zone &&
        rec.from.index === mv.to.index &&
        rec.to.zone === mv.from.zone &&
        rec.to.index === mv.from.index
      ) {
        penalty += 3000;
      }
    }
    if (sameCount >= 2) penalty += 800 + (sameCount - 2) * 300;
    return penalty;
  }

  function solSortMoves(s, moves, history) {
    if (!history || !history.length) {
      moves.sort((a, b) => b.score - a.score);
      return;
    }
    const scored = moves.map((mv) => ({ mv, score: mv.score - solHistoryPenalty(s, mv, history) }));
    scored.sort((a, b) => b.score - a.score);
    for (let i = 0; i < moves.length; i += 1) moves[i] = scored[i].mv;
  }

  function solSearchHint(initial, isCancelled, options) {
    return new Promise((resolve) => {
      const root = solNormalize(initial);
      if (solIsWin(root)) {
        resolve(null);
        return;
      }
      const reached = options && options.reached ? options.reached : state.reachedKeys;
      const baseHistory = options && options.history ? options.history : state.moveHistory.slice(-8);
      const background = !!(options && options.background);
      const rootExact = solExactKey(root);
      if (hintSolutionCache.has(rootExact)) {
        const entry = hintSolutionCache.get(rootExact);
        if (entry && !reached.has(entry.nextCanonical)) {
          resolve({
            move: entry.move,
            nextCanonical: entry.nextCanonical,
            solved: true,
            cached: true,
            nodes: 0,
          });
          return;
        }
        hintSolutionCache.delete(rootExact);
      }

      // Never suggest a move that merely returns to a position already seen
      // in this deal: hints must make progress, not oscillate.
      const rootMoves = solGenMoves(root).filter((mv) => !reached.has(solNextKey(root, mv)));
      if (!rootMoves.length) {
        resolve({ move: null, solved: false, nodes: 0 });
        return;
      }
      solSortMoves(root, rootMoves, baseHistory);
      const fallback = rootMoves[0];

      let nodes = 0;
      let spentMs = 0;
      const visited = new Set();
      const stack = [];
      const rootKey = solCanonical(root);
      visited.add(rootKey);
      stack.push({
        state: root,
        key: rootKey,
        exactKey: rootExact,
        depth: 0,
        moves: rootMoves,
        idx: 0,
        via: null,
        history: baseHistory,
      });

      const finishWithFallback = () => {
        resolve({ move: fallback, solved: false, nodes });
      };

      const scheduleNextSlice = () => {
        if (background && typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(runSlice, { timeout: LOW_POWER ? 500 : 300 });
        } else if (background && LOW_POWER) {
          window.setTimeout(runSlice, 24);
        } else {
          window.setTimeout(runSlice, LOW_POWER ? 4 : 0);
        }
      };

      function runSlice(deadline) {
        if (isCancelled()) {
          resolve(null);
          return;
        }
        const sliceStart = performance.now();
        while (stack.length) {
          nodes += 1;
          if ((nodes & HINT_CHECK_MASK) === 0) {
            const now = performance.now();
            const sliceElapsed = now - sliceStart;
            if (spentMs + sliceElapsed > HINT_SEARCH_BUDGET_MS) {
              finishWithFallback();
              return;
            }
            if (
              sliceElapsed > HINT_SLICE_MS ||
              (deadline && deadline.timeRemaining && deadline.timeRemaining() < 1)
            ) {
              spentMs += sliceElapsed;
              scheduleNextSlice();
              return;
            }
          }

          const frame = stack[stack.length - 1];
          if (frame.idx >= frame.moves.length) {
            stack.pop();
            continue;
          }
          const mv = frame.moves[frame.idx];
          frame.idx += 1;
          if (frame.depth >= HINT_MAX_DEPTH) continue;

          const child =
            mv.type === "dragon"
              ? solApplyDragon(frame.state, mv.color, mv.target)
              : solApplyPlain(frame.state, mv.from, mv.to);
          solNormalizeInPlace(child);
          const childKey = solCanonical(child);

          if (solIsWin(child)) {
            for (let i = 0; i < stack.length; i += 1) {
              const nextMove = i === stack.length - 1 ? mv : stack[i + 1].via;
              const nextCanonical = i === stack.length - 1 ? childKey : stack[i + 1].key;
              solCacheMove(stack[i].exactKey, nextMove, nextCanonical);
            }
            const firstMove = stack.length > 1 ? stack[1].via : mv;
            resolve({ move: firstMove, nextCanonical: childKey, solved: true, nodes });
            return;
          }

          if (reached.has(childKey) || visited.has(childKey)) continue;
          visited.add(childKey);
          const childMoves = solGenMoves(child);
          if (!childMoves.length) continue;
          const childHistory = frame.history.slice(-7);
          if (mv.type === "move") {
            childHistory.push({
              from: mv.from,
              to: mv.to,
              idsKey: solIdsKey(solMoveCardIds(frame.state, mv)),
            });
          }
          solSortMoves(child, childMoves, childHistory);
          stack.push({
            state: child,
            key: childKey,
            exactKey: solExactKey(child),
            depth: frame.depth + 1,
            moves: childMoves,
            idx: 0,
            via: mv,
            history: childHistory,
          });
        }
        finishWithFallback();
      }

      runSlice();
    });
  }

  function clearHintVisuals() {
    for (const el of els.values()) el.classList.remove("is-hint-source");
    for (const el of slotEls.values()) el.classList.remove("is-hint-target");
    for (const color of DRAGON_ORDER) {
      const btn = ui.dragonBtns[color];
      if (btn) btn.classList.remove("is-hint");
    }
  }

  function updateHintVisuals() {
    clearHintVisuals();
    if (!state.hint || state.phase !== "idle") return;
    if (state.hint.type === "dragon") {
      const btn = ui.dragonBtns[state.hint.color];
      if (btn) btn.classList.add("is-hint");
      const slot = slotEls.get(slotKey("spare", state.hint.target));
      if (slot) slot.classList.add("is-hint-target");
      return;
    }
    for (const id of state.hint.cardIds) {
      const el = els.get(id);
      if (el) el.classList.add("is-hint-source");
    }
    const slot = slotEls.get(slotKey(state.hint.dest.zone, state.hint.dest.index));
    if (slot) slot.classList.add("is-hint-target");
  }

  function cancelHintJob() {
    state.hintJobToken += 1;
    state.hintJob = null;
  }

  function ensureHintSearch(background = false) {
    if (state.phase !== "idle" || state.manualOpen || state.overlayKind) return Promise.resolve(null);
    const cached = getCachedHintEntry();
    if (cached) {
      return Promise.resolve({
        move: cached.move,
        nextCanonical: cached.nextCanonical,
        solved: true,
        cached: true,
        nodes: 0,
      });
    }
    const initial = currentSolverState();
    const root = solNormalize(initial);
    const key = solExactKey(root);
    if (state.hintJob && state.hintJob.key === key && state.hintJob.gen === state.generation) {
      return state.hintJob.promise;
    }
    cancelHintJob();
    const token = state.hintJobToken;
    const gen = state.generation;
    const isCancelled = () =>
      token !== state.hintJobToken ||
      gen !== state.generation ||
      state.phase !== "idle" ||
      state.manualOpen ||
      !!state.overlayKind;
    const promise = solSearchHint(root, isCancelled, { background });
    const job = { key, gen, token, promise };
    state.hintJob = job;
    promise.then(
      () => {
        if (state.hintJob === job) state.hintJob = null;
      },
      () => {
        if (state.hintJob === job) state.hintJob = null;
      }
    );
    return promise;
  }

  function scheduleHintPrefetch() {
    if (state.phase !== "idle" || state.manualOpen || state.overlayKind) return;
    if (getCachedHintEntry()) return;
    window.setTimeout(() => {
      if (state.phase !== "idle" || state.manualOpen || state.overlayKind) return;
      if (getCachedHintEntry()) return;
      ensureHintSearch(true);
    }, 30);
  }

  function clearHint() {
    state.hintRequestId += 1;
    if (ui.btnHint) ui.btnHint.classList.remove("is-armed", "is-empty");
    if (state.hintBusy) {
      state.hintBusy = false;
      if (ui.btnHint) ui.btnHint.classList.remove("is-thinking");
    }
    if (state.hintTimer) {
      window.clearTimeout(state.hintTimer);
      state.hintTimer = null;
    }
    if (!state.hint) return;
    state.hint = null;
    clearHintVisuals();
  }

  function recordPlayerMove(from, to, cardIds) {
    if (!cardIds || !cardIds.length) return;
    state.moveHistory.push({
      from: { zone: from.zone, index: from.index },
      to: { zone: to.zone, index: to.index },
      idsKey: solIdsKey(cardIds),
    });
    if (state.moveHistory.length > 16) state.moveHistory.shift();
  }

  function isMoveRepeating(move, knownNextCanonical) {
    if (!move) return false;
    const root = {
      trays: state.trays,
      spares: state.spares,
      locks: state.spareLocked,
      out: state.out,
      flower: state.flower,
    };
    let mv = move;
    if (move.type === "dragon") {
      const info = dragonStatus(move.color);
      if (info.status !== "ready") return true;
      mv = { type: "dragon", color: move.color, target: info.target };
    }
    if (knownNextCanonical) {
      if (state.reachedKeys.has(knownNextCanonical)) return true;
    } else if (state.reachedKeys.has(solNextKey(root, mv))) {
      return true;
    }
    return false;
  }

  function findFallbackHintMove() {
    const moves = listLegalMoves();
    if (!moves.length) return null;
    let best = null;
    let bestScore = -Infinity;
    for (const move of moves) {
      if (isMoveRepeating(move)) continue;
      let score = 0;
      if (move.type === "dragon") {
        score = 1000;
      } else {
        const from = move.from;
        const dest = move.to;
        const cards = zoneCards(from.zone, from.index);
        const stackLen = from.zone === "tray" ? cards.length - from.cardIndex : 1;
        const destCards = zoneCards(dest.zone, dest.index);
        if (dest.zone === "out" || dest.zone === "flower") {
          score = 900 + stackLen;
        } else if (dest.zone === "tray") {
          if (destCards.length > 0) {
            score = (from.zone === "spare" ? 820 : 700) + stackLen * 10;
            if (from.zone === "tray" && from.cardIndex > 0) score += 30;
          } else if (from.zone === "spare") {
            score = 640;
          } else if (from.cardIndex > 0) {
            score = 520 + stackLen * 5;
          } else {
            score = 200;
          }
        } else if (dest.zone === "spare") {
          score = 300;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = move;
      }
    }
    return best;
  }

  function findMatchingLegalMove(move) {
    if (!move) return null;
    const legal = listLegalMoves();
    for (const lm of legal) {
      if (move.type === "dragon" && lm.type === "dragon" && lm.color === move.color) return lm;
      if (
        move.type === "move" &&
        lm.type === "move" &&
        lm.from.zone === move.from.zone &&
        lm.from.index === move.from.index &&
        lm.from.cardIndex === move.from.cardIndex &&
        lm.to.zone === move.to.zone &&
        lm.to.index === move.to.index
      ) {
        return lm;
      }
    }
    return null;
  }

  function applyHintMove(move) {
    if (move.type === "dragon") {
      const info = dragonStatus(move.color);
      if (info.status !== "ready") return false;
      state.hint = { type: "dragon", color: move.color, target: info.target, move };
    } else {
      const cards = zoneCards(move.from.zone, move.from.index);
      if (!cards || !cards.length) return false;
      const cardIds =
        move.from.zone === "tray"
          ? cards.slice(move.from.cardIndex)
          : [cards[move.from.cardIndex || 0]];
      if (cardIds.some((id) => !id)) return false;
      state.hint = {
        type: "move",
        cardIds,
        dest: { zone: move.to.zone, index: move.to.index },
        move,
      };
    }
    updateHintVisuals();
    if (ui.btnHint) ui.btnHint.classList.add("is-armed");
    state.hintTimer = window.setTimeout(() => {
      state.hintTimer = null;
      clearHint();
    }, 6000);
    return true;
  }

  function executeHintMove(move) {
    const legal = findMatchingLegalMove(move);
    if (!legal) {
      sound.invalid();
      return false;
    }
    if (legal.type === "dragon") {
      collectDragon(legal.color);
      return true;
    }
    const cards = zoneCards(legal.from.zone, legal.from.index);
    const cardId = cards && cards[legal.from.cardIndex];
    const src = cardId ? getSourceFromCard(cardId) : null;
    if (!src) {
      sound.invalid();
      return false;
    }
    performMove(src, legal.to);
    return true;
  }

  async function requestHint() {
    if (state.phase !== "idle" || state.manualOpen || state.overlayKind) return;
    // Second press while a hint is on screen performs the suggested move.
    if (state.hint && state.hint.move) {
      const move = state.hint.move;
      sound.unlock();
      clearHint();
      executeHintMove(move);
      return;
    }
    if (state.hintBusy) return;
    clearSelection();
    clearHint();
    const requestId = ++state.hintRequestId;
    const gen = state.generation;
    let result = null;
    const cached = getCachedHintEntry();
    if (cached) {
      result = {
        move: cached.move,
        nextCanonical: cached.nextCanonical,
        solved: true,
        cached: true,
      };
    } else {
      state.hintBusy = true;
      if (ui.btnHint) ui.btnHint.classList.add("is-thinking");
      try {
        result = await ensureHintSearch();
      } catch (error) {
        result = null;
      }
      if (requestId !== state.hintRequestId) return;
      state.hintBusy = false;
      if (ui.btnHint) ui.btnHint.classList.remove("is-thinking");
    }
    if (gen !== state.generation || state.phase !== "idle" || state.manualOpen || state.overlayKind) return;
    let move = result && result.move ? findMatchingLegalMove(result.move) : null;
    if (move && isMoveRepeating(move, result && result.nextCanonical)) move = null;
    if (!move) move = findFallbackHintMove();
    if (!move) {
      sound.invalid();
      announce(
        state.lang === "ru"
          ? "Полезных ходов не осталось — попробуйте RETRY DEAL."
          : "No useful moves left — try RETRY DEAL."
      );
      if (ui.btnHint) {
        ui.btnHint.classList.remove("is-empty");
        void ui.btnHint.offsetWidth;
        ui.btnHint.classList.add("is-empty");
        window.setTimeout(() => ui.btnHint && ui.btnHint.classList.remove("is-empty"), 620);
      }
      return;
    }
    if (!applyHintMove(move)) {
      sound.invalid();
      return;
    }
    sound.tap();
  }

  // ---------------------------------------------------------------------------
  // Solvable deal generation for random NEW GAME deals
  // ---------------------------------------------------------------------------
  const EMPTY_REACHED = new Set();
  // Verified-fast solvable seeds used as an instant fallback when the random
  // next deal is not ready yet (e.g. right after boot or on a slow device).
  const QUICK_SOLVABLE_SEEDS = [
    1, 4, 6, 7, 12, 13, 14, 16, 18, 22, 23, 27, 28, 29, 32, 33, 36, 37, 38, 39,
    41, 43, 48, 49, 50, 53, 59, 60, 62, 63, 64, 65, 66, 67, 68, 70, 71, 72, 75, 77,
    79, 80, 81, 84, 86, 87, 91, 92, 93, 94, 95, 98, 99, 100, 103, 104, 110, 111, 118, 120,
    121, 122, 123, 124, 126, 127, 128, 129, 130, 131, 135, 139, 142, 150, 152, 154, 156, 159, 160, 162,
    163, 164, 166, 167, 169, 172, 176, 178, 180, 184, 185, 187, 190, 191, 192, 193, 194, 196, 198, 201,
    202, 204, 207, 212, 214, 218, 221, 222, 223, 225, 228, 229, 231, 232, 234, 235, 239, 241, 246, 247,
    250, 252, 254, 255, 256, 260, 261, 262, 265, 266, 267, 271, 274, 278, 279, 282, 284, 285, 287, 290,
    291, 295, 298, 299, 302, 303, 305, 309, 315, 318, 319, 320, 321, 323, 325, 326, 328, 329, 331, 333,
    335, 336, 339, 341, 343, 344, 345, 347, 348, 350, 353, 354, 356, 357, 359, 360, 362, 367, 368, 370,
    375, 376, 379, 382, 384, 386, 387, 388, 389, 391, 392, 395, 396, 398, 401, 404, 405, 406, 407, 409,
    412, 414, 415, 416, 417, 422, 425, 426, 427, 428, 436, 437, 438, 442, 443, 445, 446, 447, 449, 452,
    454, 457, 459, 462, 468, 472, 473, 475, 477, 479, 481, 482, 485, 487, 490, 491, 493, 494, 496, 500,
    502, 503, 507, 512, 513, 515, 516, 519, 521, 522, 523, 528, 532, 538, 539, 540, 542, 543, 546, 547,
    548, 549, 551, 554, 555, 557, 560, 564, 570, 573, 575, 577, 579, 583, 584, 586, 598, 603, 606, 607,
    609, 610, 611, 612, 613, 622, 626, 631, 634, 637, 638, 640, 642, 643, 646, 648, 650, 652, 654, 657,
    658, 660, 661, 663, 668, 670, 671, 674, 676, 679, 680, 681, 683, 684, 685, 687, 689, 691, 696, 697,
    699, 700, 701, 702, 705, 708, 713, 714, 716, 719, 720, 721, 723, 730, 732, 733, 736, 740, 744, 746,
    747, 748, 749, 750, 754, 755, 759, 760, 765, 770, 772, 774, 775, 776, 778, 779, 780, 784, 785, 787,
    791, 793, 794, 795, 796, 800, 804, 808, 809, 810, 812, 814, 815, 816, 817, 822, 826, 827, 828, 829,
    833, 841, 843, 844, 845, 846, 848, 850, 852, 853, 857, 858, 859, 860, 861, 862, 863, 864, 867, 871,
    872, 873, 875, 876, 877, 880, 882, 883, 884, 887, 888, 890, 892, 894, 895, 896, 901, 903, 904, 905,
    906, 907, 911, 913, 915, 916, 918, 921, 922, 924, 927, 928, 929, 930, 934, 936, 937, 939, 940, 941,
    942, 944, 945, 947, 949, 951, 954, 955, 957, 959, 960, 962, 964, 970, 971, 977, 978, 981, 982, 988,
    993, 994, 997, 998, 1002, 1006, 1011, 1013, 1014, 1015, 1016, 1017, 1019, 1020, 1022, 1023, 1024, 1025, 1028, 1031,
    1032, 1035, 1036, 1037, 1039, 1041, 1042, 1043, 1045, 1046, 1049, 1055, 1057, 1059, 1061, 1062, 1063, 1064, 1066, 1067,
    1068, 1069, 1070, 1072, 1074, 1076, 1077, 1079, 1080, 1081, 1083, 1086, 1089, 1090, 1091, 1092, 1093, 1094, 1095, 1096,
    1097, 1105, 1106, 1107, 1108, 1109, 1110, 1113, 1114, 1115, 1119, 1121, 1124, 1127, 1128, 1130, 1132, 1133, 1134, 1137,
    1139, 1141, 1142, 1144, 1145, 1149, 1151, 1155, 1156, 1157, 1163, 1165, 1166, 1167, 1173, 1177, 1178, 1179, 1181, 1182,
    1183, 1184, 1185, 1186, 1189, 1190, 1192, 1193, 1195, 1196, 1197, 1198, 1200, 1202, 1203, 1205, 1206, 1211, 1212, 1213,
    1216, 1217, 1218, 1219, 1220, 1222, 1223, 1224, 1225, 1229, 1232, 1235, 1236, 1237, 1238, 1241, 1245, 1248, 1252, 1253,
    1254, 1255, 1256, 1258, 1259, 1260, 1261, 1262, 1263, 1264, 1265, 1268, 1271, 1272, 1274, 1276, 1277, 1279, 1280, 1282,
    1283, 1284, 1288, 1292, 1293, 1294, 1295, 1296, 1298, 1299, 1300, 1302, 1303, 1306, 1308, 1309, 1310, 1311, 1313, 1315,
    1316, 1317, 1318, 1319, 1320, 1321, 1322, 1325, 1327, 1328, 1329, 1331, 1332, 1333, 1334, 1335, 1337, 1340, 1341, 1345,
    1348, 1349, 1351, 1352, 1353, 1355, 1362, 1365, 1366, 1369, 1370, 1371, 1372, 1373, 1374, 1375, 1377, 1378, 1382, 1383,
    1386, 1388, 1389, 1390, 1393, 1395, 1397, 1398, 1399, 1402, 1403, 1404, 1405, 1407, 1408, 1410, 1412, 1414, 1415, 1416,
    1419, 1420, 1421, 1424, 1425, 1426, 1431, 1432, 1433, 1434, 1435, 1439, 1440, 1441, 1442, 1443, 1445, 1448, 1451, 1452,
    1454, 1456, 1459, 1463, 1465, 1468, 1473, 1475, 1476, 1478, 1483, 1485, 1486, 1488, 1490, 1491, 1492, 1493, 1494, 1495,
    1497, 1498, 1499, 1500, 1501, 1502, 1503, 1504, 1505, 1507, 1508, 1509, 1512, 1515, 1516, 1517, 1518, 1519, 1520, 1523,
    1524, 1528, 1530, 1538, 1541, 1542, 1544, 1546, 1547, 1548, 1549, 1550, 1553, 1556, 1557, 1559, 1560, 1563, 1564, 1565,
    1567, 1568, 1570, 1571, 1573, 1575, 1577, 1578, 1580, 1582, 1586, 1590, 1591, 1592, 1593, 1594, 1595, 1596, 1599, 1601,
    1602, 1603, 1604, 1607, 1608, 1609, 1611, 1612, 1613, 1614, 1617, 1619, 1620, 1621, 1622, 1624, 1630, 1631, 1634, 1636,
    1640, 1643, 1645, 1646, 1647, 1649, 1651, 1653, 1657, 1660, 1661, 1665, 1669, 1670, 1673, 1674, 1675, 1676, 1679, 1680,
    1686, 1689, 1691, 1693, 1696, 1697, 1698, 1700, 1701, 1702, 1703, 1704, 1706, 1709, 1713, 1715, 1716, 1719, 1720, 1721,
    1722, 1723, 1724, 1727, 1730, 1734, 1737, 1738, 1742, 1743, 1745, 1746, 1748, 1756, 1758, 1761, 1762, 1763, 1765, 1766,
    1769, 1770, 1773, 1775, 1777, 1779, 1781, 1782, 1789, 1792, 1793, 1796, 1799, 1801, 1802, 1804, 1806, 1807, 1808, 1809,
    1810, 1811, 1815, 1816, 1817, 1818, 1819, 1820, 1822, 1823, 1824, 1825, 1828, 1830, 1831, 1832, 1833, 1834, 1835, 1836,
    1838, 1840, 1841, 1843, 1845, 1848, 1850, 1852, 1853, 1854, 1855, 1857, 1858, 1861, 1862, 1864, 1866, 1867, 1870, 1871,
    1872, 1873, 1877, 1878, 1880, 1881, 1882, 1884, 1887, 1891, 1892, 1893, 1896, 1897, 1898, 1899, 1900, 1901, 1903, 1904,
    1907, 1908, 1911, 1913, 1914, 1915, 1916, 1917, 1921, 1922, 1924, 1930, 1934, 1937, 1938, 1939, 1940, 1943, 1944, 1945,
    1946, 1947, 1948, 1949, 1952, 1953, 1954, 1955, 1956, 1957, 1958, 1959, 1961, 1963, 1966, 1967, 1969, 1971, 1973, 1974,
    1975, 1977, 1979, 1982, 1983, 1984, 1985, 1987, 1989, 1991, 1995, 1997, 1998, 1999, 2003, 2004, 2005, 2006, 2007, 2008,
    2009, 2010, 2011, 2013,
  ];
  let nextSeedWorker = null;
  let nextSeedToken = 0;

  function randomQuickSolvableSeed(exclude) {
    const list = QUICK_SOLVABLE_SEEDS;
    for (let tries = 0; tries < list.length; tries += 1) {
      const seed = list[Math.floor(Math.random() * list.length)];
      if (seed !== exclude) return seed;
    }
    return list[0] === exclude ? list[1] : list[0];
  }

  function initialSolverStateForSeed(seed) {
    const deck = shuffledDeck(seed);
    const trays = Array.from({ length: 8 }, (_, col) =>
      Array.from({ length: 5 }, (_, row) => deck[row * 8 + col])
    );
    return {
      trays,
      spares: [[], [], []],
      locks: [false, false, false],
      out: [[], [], []],
      flower: [],
    };
  }

  function prepareNextSolvableSeed() {
    if (nextSeedWorker) return nextSeedWorker.promise;
    const token = ++nextSeedToken;
    const currentSeed = state.seed;
    const promise = (async () => {
      let seed = randomSeed();
      if (seed === currentSeed) seed = seed >= 999999 ? 100000 : seed + 1;
      for (let tries = 0; tries < 30; tries += 1) {
        if (token !== nextSeedToken) return null;
        const initial = initialSolverStateForSeed(seed);
        const res = await solSearchHint(initial, () => token !== nextSeedToken, {
          reached: EMPTY_REACHED,
          history: [],
          background: true,
        });
        if (res && res.solved && res.move) return seed;
        seed = seed >= 999999 ? 100000 : seed + 1;
        if (seed === currentSeed) seed = seed >= 999999 ? 100000 : seed + 1;
      }
      return null;
    })();
    const worker = { token, promise, ready: false, seed: null };
    nextSeedWorker = worker;
    promise.then(
      (seed) => {
        worker.ready = true;
        worker.seed = seed || null;
        if (!seed && nextSeedWorker === worker) nextSeedWorker = null;
      },
      () => {
        if (nextSeedWorker === worker) nextSeedWorker = null;
      }
    );
    return promise;
  }

  // Never blocks the player: takes an already prepared random seed if it is
  // ready, otherwise starts/keeps preparing one in the background and uses a
  // known fast solvable seed immediately.
  async function takeSolvableSeed() {
    const worker = nextSeedWorker;
    if (worker && worker.ready && worker.seed) {
      const seed = worker.seed;
      nextSeedWorker = null;
      nextSeedToken += 1;
      if (seed !== state.seed) return seed;
    } else if (!worker) {
      prepareNextSolvableSeed();
    }
    return randomQuickSolvableSeed(state.seed);
  }

  function scheduleNextSeedPrep(delay = 150) {
    if (nextSeedWorker) return;
    window.setTimeout(() => {
      if (state.phase !== "idle" || state.manualOpen || state.overlayKind) return;
      if (!nextSeedWorker) prepareNextSolvableSeed();
    }, delay);
  }

  function updateWinCountDisplay(bump = false) {
    ui.winCount.textContent = String(state.winCount);
    if (bump) {
      ui.winCount.classList.remove("is-bumping");
      // restart the bump animation
      void ui.winCount.offsetWidth;
      ui.winCount.classList.add("is-bumping");
    }
  }

  function updateAll() {
    updateSlots();
    updateButtons();
    updateSelectable();
    updateSelectionVisuals();
    refreshHighlights();
    updateHintVisuals();
  }

  function clearSelection() {
    state.selection = null;
    updateSelectionVisuals();
    refreshHighlights();
  }

  function announce(text) {
    ui.srStatus.textContent = "";
    window.setTimeout(() => {
      ui.srStatus.textContent = text;
    }, 30);
  }

  // ---------------------------------------------------------------------------
  // Timers
  // ---------------------------------------------------------------------------
  function later(fn, ms) {
    const id = window.setTimeout(() => {
      state.timers.delete(id);
      fn();
    }, ms);
    state.timers.add(id);
    return id;
  }

  function clearTimers() {
    for (const id of state.timers) window.clearTimeout(id);
    state.timers.clear();
  }

  function wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  // ---------------------------------------------------------------------------
  // Card animations
  // ---------------------------------------------------------------------------
  function flipInner(el, direction) {
    if (prefersReducedMotion()) return;
    const inner = el.querySelector(".card-inner");
    if (!inner) return;
    const frames =
      direction === "toBack"
        ? [{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }]
        : [{ transform: "rotateY(180deg)" }, { transform: "rotateY(360deg)" }];
    try {
      const anim = inner.animate(frames, { duration: 235, easing: "ease-in-out" });
      anim.finished
        .catch(() => {})
        .finally(() => {
          try {
            anim.cancel();
          } catch (error) {
            /* ignore */
          }
        });
    } catch (error) {
      /* ignore */
    }
  }

  function animateCard(el, target, opts = {}) {
    const from = el._pos || { x: 0, y: 0, scale: 1 };
    const duration = opts.duration === undefined ? 235 : opts.duration;
    const delay = opts.delay || 0;
    const zBase = opts.zBase === undefined ? 5600 : opts.zBase;
    el.style.zIndex = String(zBase);
    if (opts.flying !== false) el.classList.add("is-flying");

    if (prefersReducedMotion() || duration <= 1) {
      return Promise.resolve(true);
    }

    let anim;
    try {
      anim = el.animate(
        [{ transform: transformStr(from) }, { transform: transformStr(target) }],
        { duration, delay, easing: opts.easing || EASE_MOVE, fill: "both" }
      );
    } catch (error) {
      return Promise.resolve(false);
    }
    el._anim = anim;
    return anim.finished.then(
      () => {
        if (el._anim === anim) el._anim = null;
        try {
          anim.cancel();
        } catch (error) {
          /* ignore */
        }
        return true;
      },
      () => {
        if (el._anim === anim) el._anim = null;
        try {
          anim.cancel();
        } catch (error) {
          /* ignore */
        }
        return false;
      }
    );
  }

  function finalizeCard(el, target) {
    el.classList.remove("is-flying", "is-dragging");
    setCardTransform(el, target);
  }

  function cancelAllCardAnimations() {
    for (const el of els.values()) {
      if (el._anim) {
        try {
          el._anim.cancel();
        } catch (error) {
          /* ignore */
        }
        el._anim = null;
      }
      try {
        el.getAnimations({ subtree: true }).forEach((anim) => anim.cancel());
      } catch (error) {
        /* ignore */
      }
    }
  }

  function resetCardElements() {
    cancelAllCardAnimations();
    for (const el of els.values()) {
      el.classList.remove(
        "is-selectable",
        "is-static",
        "is-selected",
        "is-hint-source",
        "is-dragging",
        "is-flying",
        "is-incoming",
        "is-nope",
        "is-swept",
        "locked"
      );
      el.classList.add("is-static");
    }
  }

  // ---------------------------------------------------------------------------
  // Board overlay (victory / no moves left)
  // ---------------------------------------------------------------------------
  function overlayStrings() {
    return OVERLAY_TEXT[state.lang] || OVERLAY_TEXT.ru;
  }

  function showBoardOverlay(kind) {
    const text = overlayStrings();
    state.overlayKind = kind;
    const isWinOverlay = kind === "win";
    ui.overlay.classList.toggle("board-overlay--dead", !isWinOverlay);
    ui.overlay.classList.remove("is-hidden");
    ui.overlayTitle.textContent = isWinOverlay ? text.winTitle : text.deadTitle;
    ui.overlayText.innerHTML = (isWinOverlay ? text.winText : text.deadText).replace("%seed%", String(state.seed));
    $("#overlay-new .chip-btn__label").textContent = text.newGame;
    $("#overlay-retry .chip-btn__label").textContent = text.retry;
    ui.overlayHint.textContent = isWinOverlay ? text.winHint : text.deadHint;
  }

  function hideBoardOverlay() {
    state.overlayKind = null;
    ui.overlay.classList.add("is-hidden");
    ui.overlay.classList.remove("board-overlay--dead");
  }

  function updateOverlayLanguage() {
    if (state.overlayKind) showBoardOverlay(state.overlayKind);
  }

  // ---------------------------------------------------------------------------
  // Dealing
  // ---------------------------------------------------------------------------
  function skipDeal() {
    if (state.phase !== "dealing") return;
    const gen = ++state.generation;
    clearTimers();
    cancelAllCardAnimations();
    for (const id of ALL_IDS) {
      const el = els.get(id);
      el.classList.remove("locked", "is-flying", "is-dragging", "is-selected", "is-incoming");
      setCardTransform(el, targetForCard(id));
    }
    state.phase = "auto";
    updateAll();
    resolveBoard(gen);
  }

  async function startNewGame(seedInput) {
    const gen = ++state.generation;
    clearHint();
    cancelHintJob();
    clearTimers();
    cancelAllCardAnimations();
    hideBoardOverlay();

    let seed = normalizeSeed(seedInput);
    if (!seed) {
      state.phase = "searching";
      state.selection = null;
      state.drag = null;
      state.pending = null;
      state.hoverDest = null;
      updateSelectable();
      updateSelectionVisuals();
      refreshHighlights();
      seed = await takeSolvableSeed();
      if (gen !== state.generation) return;
    }
    state.seed = seed;
    writeHash(seed);
    // Start preparing the next solvable deal right away, while this deal is
    // being laid out and played.
    prepareNextSolvableSeed();
    const deck = shuffledDeck(seed);

    // Row-major deal: 8 columns, 5 rows.
    state.trays = Array.from({ length: 8 }, (_, col) => Array.from({ length: 5 }, (_, row) => deck[row * 8 + col]));
    state.spares = [[], [], []];
    state.spareLocked = [false, false, false];
    state.out = [[], [], []];
    state.flower = [];
    state.selection = null;
    state.drag = null;
    state.pending = null;
    state.hoverDest = null;
    state.dead = false;
    state.overlayKind = null;
    state.reachedKeys.clear();
    state.moveHistory.length = 0;
    state.phase = "dealing";

    resetCardElements();

    // All cards start as a face-down deck in the flower slot.
    for (let i = 0; i < deck.length; i += 1) {
      const el = els.get(deck[i]);
      el.classList.add("locked");
      setCardTransform(el, { x: L.flowerX, y: L.topY, z: 2600 + i, scale: L.topScale });
    }

    updateSlots();
    updateButtons();
    updateSelectable();
    updateSelectionVisuals();
    clearHighlightClasses();
    updateWinCountDisplay(false);

    if (prefersReducedMotion()) {
      for (const id of ALL_IDS) {
        const el = els.get(id);
        el.classList.remove("locked");
        setCardTransform(el, targetForCard(id));
      }
      state.phase = "auto";
      updateAll();
      await resolveBoard(gen);
      return;
    }

    const DEAL_STEP = 26;
    const DEAL_DUR = 250;
    const promises = [];

    for (let n = 0; n < deck.length; n += 1) {
      const col = n % 8;
      const row = (n - col) / 8;
      const id = deck[n];
      const el = els.get(id);
      const target = positionFor("tray", col, row, false);

      el.style.zIndex = String(5400 + n);
      let anim;
      try {
        anim = el.animate(
          [
            { transform: transformStr({ x: L.flowerX, y: L.topY, scale: L.topScale }) },
            { transform: transformStr(target) },
          ],
          { duration: DEAL_DUR, delay: n * DEAL_STEP, easing: EASE_DEAL, fill: "both" }
        );
      } catch (error) {
        continue;
      }
      el._anim = anim;
      const landed = anim.finished.then(
        () => {
          if (el._anim === anim) el._anim = null;
          if (gen !== state.generation) return;
          try {
            anim.cancel();
          } catch (error) {
            /* ignore */
          }
          el.classList.remove("locked");
          setCardTransform(el, target);
          el.classList.add("is-incoming");
          flipInner(el, "toFront");
          later(() => el.classList.remove("is-incoming"), 190);
        },
        () => {
          if (el._anim === anim) el._anim = null;
        }
      );
      promises.push(landed);

      if (n % 2 === 0) {
        later(() => sound.deal(), Math.round(n * DEAL_STEP + 40));
      }
    }

    await Promise.all(promises);
    if (gen !== state.generation) return;

    state.phase = "auto";
    updateAll();
    await resolveBoard(gen);
  }

  // ---------------------------------------------------------------------------
  // Moving cards
  // ---------------------------------------------------------------------------
  async function performMove(src, dest) {
    if (state.phase !== "idle" || !src) return;
    clearHint();
    cancelHintJob();
    const gen = state.generation;
    const stack = src.stack.slice();
    const srcLoc = { zone: src.zone, index: src.index, cardIndex: src.cardIndex };
    if (!isValidDest(src, dest)) return;
    recordPlayerMove(srcLoc, dest, stack);

    state.phase = "animating";
    state.selection = null;
    state.hoverDest = null;
    clearSelection();

    // Mutate state: take the cards off the source, append them to the destination.
    const srcArr = zoneCards(srcLoc.zone, srcLoc.index);
    srcArr.splice(srcLoc.cardIndex, stack.length);
    const destArr = zoneCards(dest.zone, dest.index);
    for (const id of stack) destArr.push(id);

    // Update the static board around the flying cards.
    updateSlots();
    updateButtons();
    updateSelectable();

    // Targets are computed from the already-mutated state.
    const targets = stack.map((id) => targetForCard(id));
    sound.pickup();

    const promises = stack.map((id, i) =>
      animateCard(els.get(id), targets[i], {
        duration: 235,
        delay: i * 11,
        zBase: 5600 + i,
        easing: EASE_MOVE,
      })
    );

    await Promise.all(promises);
    if (gen !== state.generation) return;

    stack.forEach((id, i) => finalizeCard(els.get(id), targets[i]));
    sound.place(dest.zone === "out" || dest.zone === "flower" ? 0.85 : 1);

    state.phase = "auto";
    updateAll();
    await resolveBoard(gen);
  }

  async function returnDraggedCards(drag, gen) {
    state.phase = "animating";
    state.selection = null;
    clearSelection();
    updateSelectable();

    // Double-check nothing else touched these cards.
    if (gen !== state.generation) return;

    const promises = drag.items.map((item, i) =>
      animateCard(item.el, item.orig, {
        duration: 215,
        delay: i * 9,
        zBase: 5600 + i,
        easing: EASE_RETURN,
      })
    );
    await Promise.all(promises);
    if (gen !== state.generation) return;

    drag.items.forEach((item) => finalizeCard(item.el, item.orig));
    const base = drag.items[0] && drag.items[0].el;
    if (base) {
      base.classList.remove("is-nope");
      void base.offsetWidth;
      base.classList.add("is-nope");
      later(() => base.classList.remove("is-nope"), 380);
    }
    state.phase = "idle";
    updateAll();
  }

  // ---------------------------------------------------------------------------
  // Resolving the board: automatic moves, win, dead-end
  // ---------------------------------------------------------------------------
  async function resolveBoard(gen) {
    if (gen !== state.generation) return;
    state.phase = "auto";
    state.selection = null;
    state.hoverDest = null;
    updateSelectionVisuals();
    clearHighlightClasses();
    updateSelectable();

    let guard = 0;
    while (gen === state.generation && guard < 120) {
      guard += 1;
      const auto = findAutoMove();
      if (!auto) break;

      const loc = locate(auto.cardId);
      if (!loc) break;
      if (loc.zone === "tray") {
        state.trays[loc.index].splice(loc.cardIndex, 1);
      } else if (loc.zone === "spare") {
        state.spares[loc.index].splice(loc.cardIndex, 1);
      }
      const destArr = zoneCards(auto.destZone, auto.destIndex);
      destArr.push(auto.cardId);

      updateSlots();
      updateButtons();

      const target = targetForCard(auto.cardId);
      const el = els.get(auto.cardId);
      await animateCard(el, target, {
        duration: 195,
        delay: 0,
        zBase: 5700,
        easing: EASE_MOVE,
      });
      if (gen !== state.generation) return;
      finalizeCard(el, target);
      sound.place(0.72);
      updateButtons();

      // A very short beat lets cascades read as separate steps.
      await wait(prefersReducedMotion() ? 0 : 34);
    }

    if (gen !== state.generation) return;

    state.reachedKeys.add(currentPositionKey());
    syncCardPositions();
    updateAll();

    if (isWin()) {
      onWin(gen);
      return;
    }

    if (!hasAnyMove()) {
      state.phase = "dead";
      state.dead = true;
      updateAll();
      sound.dead();
      await wait(prefersReducedMotion() ? 0 : 260);
      if (gen !== state.generation) return;
      showBoardOverlay("dead");
      return;
    }

    state.phase = "idle";
    updateAll();
    scheduleHintPrefetch();
    scheduleNextSeedPrep();
  }

  async function onWin(gen) {
    if (gen !== state.generation) return;
    state.phase = "won";
    state.dead = false;
    state.selection = null;
    state.hoverDest = null;
    updateAll();
    updateButtons();

    state.winCount += 1;
    writeStore(STORE_WINS, state.winCount);
    updateWinCountDisplay(true);
    sound.win();
    announce(state.lang === "ru" ? "Победа! Раздача разобрана." : "Victory! The deal is solved.");

    await wait(prefersReducedMotion() ? 20 : 380);
    if (gen !== state.generation) return;
    showBoardOverlay("win");

    if (prefersReducedMotion()) return;
    await wait(520);
    if (gen !== state.generation) return;
    await sweepCards(gen);
  }

  async function sweepCards(gen) {
    const cx = L.tableW / 2;
    const cy = L.tableH / 2;
    const items = [];
    let order = 0;
    for (const id of ALL_IDS) {
      const el = els.get(id);
      const pos = el._pos;
      if (!pos) continue;
      const sw = L.cardW * (pos.scale || 1);
      const sh = L.cardH * (pos.scale || 1);
      const angle = Math.atan2(pos.y + sh / 2 - cy, pos.x + sw / 2 - cx);
      const spin = (Math.random() - 0.5) * 0.42;
      const dir = angle + spin;
      const dist = (L.mode === "desktop" ? 950 : 620) + Math.random() * 360;
      const target = {
        x: pos.x + Math.cos(dir) * dist,
        y: pos.y + Math.sin(dir) * dist + 40,
        scale: (pos.scale || 1) * 0.94,
        z: 7000 + order,
      };
      items.push({ el, target, delay: order * 7 + Math.random() * 46, duration: 560 + Math.random() * 240 });
      order += 1;
    }

    const promises = items.map((item) =>
      animateCard(item.el, item.target, {
        duration: item.duration,
        delay: item.delay,
        zBase: item.target.z,
        easing: "cubic-bezier(0.45, 0.05, 0.75, 0.5)",
        flying: false,
      })
    );
    await Promise.all(promises);
    if (gen !== state.generation) return;
    for (const item of items) {
      item.el.classList.add("is-swept");
    }
  }

  // ---------------------------------------------------------------------------
  // Collecting dragons
  // ---------------------------------------------------------------------------
  async function collectDragon(color) {
    if (state.phase !== "idle") return;
    clearHint();
    cancelHintJob();
    const gen = state.generation;
    const info = dragonStatus(color);
    if (info.status !== "ready") {
      sound.tap();
      return;
    }
    const btn = ui.dragonBtns[color];
    const targetIndex = info.target;

    state.phase = "dragon";
    state.selection = null;
    state.hoverDest = null;
    btn.classList.add("is-pressed");
    updateSelectable();
    updateSelectionVisuals();
    clearHighlightClasses();

    // Existing dragon in the target spare (if any) stays at depth 0; the
    // other three fly in after it.
    const ordered = [];
    if (state.spares[targetIndex].length === 1) ordered.push(state.spares[targetIndex][0]);

    const accessible = getAccessible();
    const rest = accessible.filter((id) => {
      const card = CARD_BY_ID.get(id);
      return card.kind === "dragon" && card.dragon === color && !ordered.includes(id);
    });

    if (ordered.length + rest.length !== 4) {
      btn.classList.remove("is-pressed");
      state.phase = "idle";
      updateAll();
      return;
    }

    // Capture locations before mutating anything.
    const restLocs = rest.map((id) => ({ id, loc: locate(id) }));
    for (const { id, loc } of restLocs) {
      if (!loc) continue;
      if (loc.zone === "tray") state.trays[loc.index].splice(loc.cardIndex, 1);
      else if (loc.zone === "spare") state.spares[loc.index].splice(loc.cardIndex, 1);
    }
    // Build the final pile in the target spare; it locks when everyone lands.
    const finalOrder = ordered.concat(rest);
    state.spares[targetIndex] = finalOrder;

    updateSlots();
    updateSelectable();

    const targets = finalOrder.map((id, depth) => positionFor("spare", targetIndex, depth, true));
    const firstFlyingDepth = ordered.length;

    sound.buttonPress();

    const flyingIds = rest;
    const promises = flyingIds.map((id, k) => {
      const depth = firstFlyingDepth + k;
      return animateCard(els.get(id), targets[depth], {
        duration: 345,
        delay: k * 92,
        zBase: 6000 + k * 2,
        easing: "cubic-bezier(0.2, 0.7, 0.22, 1)",
      });
    });

    await Promise.all(promises);
    if (gen !== state.generation) return;

    // Lock the pile: place all four cards at their final tucked positions and
    // flip them over one after another.
    finalOrder.forEach((id, depth) => {
      const el = els.get(id);
      finalizeCard(el, targets[depth]);
      el.classList.add("locked");
      el.style.zIndex = String(targets[depth].z);
      later(() => flipInner(el, "toBack"), depth * 34);
      later(() => sound.flip(), 30 + depth * 34);
    });

    state.spareLocked[targetIndex] = true;
    btn.classList.remove("is-pressed");
    later(() => sound.dragon(), 150);

    await wait(prefersReducedMotion() ? 30 : 420);
    if (gen !== state.generation) return;

    state.phase = "auto";
    updateAll();
    announce(
      state.lang === "ru"
        ? `Драконы ${DRAGON_SYMBOL[color]} собраны в ячейке ${targetIndex + 1}.`
        : `The ${color} dragons are stacked in free cell ${targetIndex + 1}.`
    );
    await resolveBoard(gen);
  }

  // ---------------------------------------------------------------------------
  // Click interaction
  // ---------------------------------------------------------------------------
  function handleCardClick(cardId) {
    if (state.phase !== "idle") return;
    clearHint();
    const loc = locate(cardId);

    if (state.selection) {
      const src = sourceFromSelection();
      if (!src) {
        clearSelection();
        return;
      }
      if (src.stack.includes(cardId)) {
        clearSelection();
        sound.tap();
        return;
      }
      if (loc) {
        const dest = { zone: loc.zone, index: loc.index };
        if (isValidDest(src, dest)) {
          performMove(src, dest);
          return;
        }
      }
      // Not a legal destination: treat the click as choosing another card.
      const nextSrc = getSourceFromCard(cardId);
      if (nextSrc) {
        state.selection = { zone: nextSrc.zone, index: nextSrc.index, cardIndex: nextSrc.cardIndex };
        sound.pickup();
        updateSelectionVisuals();
        refreshHighlights();
      } else {
        sound.invalid();
        const base = els.get(src.stack[0]);
        if (base) {
          base.classList.remove("is-nope");
          void base.offsetWidth;
          base.classList.add("is-nope");
          later(() => base.classList.remove("is-nope"), 380);
        }
      }
      return;
    }

    const src = getSourceFromCard(cardId);
    if (src) {
      state.selection = { zone: src.zone, index: src.index, cardIndex: src.cardIndex };
      sound.pickup();
      updateSelectionVisuals();
      refreshHighlights();
    } else {
      sound.tap();
    }
  }

  function handleEmptyClick(event) {
    if (state.phase !== "idle") return;
    clearHint();
    const point = tablePoint(event);
    const hit = hitSlot(point);
    if (state.selection) {
      const src = sourceFromSelection();
      if (src && hit && isValidDest(src, hit)) {
        performMove(src, hit);
        return;
      }
      if (src) {
        sound.tap();
      }
      clearSelection();
    }
  }

  // ---------------------------------------------------------------------------
  // Drag interaction
  // ---------------------------------------------------------------------------
  function beginDrag(event, pending) {
    const src = getSourceFromCard(pending.cardId);
    if (!src || state.phase !== "idle") {
      state.pending = null;
      return;
    }
    clearSelection();
    clearHint();
    state.pending = null;

    const point = tablePoint(event);
    const dragScale = zoneScale(src.zone);
    const items = src.stack.map((id) => {
      const el = els.get(id);
      const orig = { ...(el._pos || { x: 0, y: 0, z: 1, scale: dragScale }) };
      return { id, el, orig, dx: orig.x - point.x, dy: orig.y - point.y, scale: dragScale };
    });

    state.drag = {
      pointerId: pending.pointerId,
      src,
      items,
      point,
      lastHoverKey: null,
    };

    for (const item of items) {
      item.el.classList.add("is-dragging");
      item.el.classList.remove("is-selected");
    }

    updateDragPositions(point);
    sound.pickup();
  }

  function updateDragPositions(point) {
    const drag = state.drag;
    if (!drag) return;
    drag.point = point;
    drag.items.forEach((item, i) => {
      const x = point.x + item.dx;
      const y = point.y + item.dy;
      const scale = item.scale === undefined ? 1 : item.scale;
      item.el.style.transform = transformStr({ x, y, scale });
      item.el.style.zIndex = String(6000 + i);
      item.el._pos = { x, y, z: 6000 + i, scale };
    });

    const hit = hitSlot(point);
    let hover = null;
    if (hit && isValidDest(drag.src, hit)) hover = hit;
    state.hoverDest = hover;
    const key = hover ? slotKey(hover.zone, hover.index) : "";
    if (key !== drag.lastHoverKey) {
      drag.lastHoverKey = key;
      refreshHighlights();
    }
  }

  function finishDrag(event, cancelled) {
    const drag = state.drag;
    if (!drag) return;
    const gen = state.generation;
    state.drag = null;
    state.pending = null;
    state.hoverDest = null;

    const point = cancelled ? drag.point : tablePoint(event);
    const hit = cancelled ? null : hitSlot(point);
    const valid = !!hit && isValidDest(drag.src, hit);

    for (const item of drag.items) item.el.classList.remove("is-dragging");

    if (valid && state.phase === "idle") {
      refreshHighlights();
      performMove(drag.src, hit);
    } else {
      sound.invalid();
      refreshHighlights();
      returnDraggedCards(drag, gen);
    }
  }

  // ---------------------------------------------------------------------------
  // Pointer event wiring
  // ---------------------------------------------------------------------------
  function onTablePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;

    if (state.phase === "dealing") {
      event.preventDefault();
      skipDeal();
      return;
    }
    if (state.overlayKind) return;
    // Dragon buttons and overlay controls use regular click handlers.
    if (event.target.closest(".dragon-btn") || event.target.closest(".board-overlay__panel")) return;

    sound.unlock();

    if (state.phase !== "idle") return;
    const cardEl = event.target.closest(".card");
    if (cardEl) {
      event.preventDefault();
      const cardId = cardEl.dataset.id;
      const selectable = !!getSourceFromCard(cardId) && !cardEl.classList.contains("locked");
      state.pending = {
        pointerId: event.pointerId,
        cardId,
        startX: event.clientX,
        startY: event.clientY,
        selectable,
      };
    } else {
      state.pending = {
        pointerId: event.pointerId,
        empty: true,
        startX: event.clientX,
        startY: event.clientY,
      };
    }
  }

  function onWindowPointerMove(event) {
    const pending = state.pending;
    if (state.drag) {
      if (event.pointerId !== state.drag.pointerId) return;
      event.preventDefault();
      updateDragPositions(tablePoint(event));
      return;
    }
    if (!pending || event.pointerId !== pending.pointerId) return;
    if (!pending.selectable) return;
    const dx = event.clientX - pending.startX;
    const dy = event.clientY - pending.startY;
    const rect = ui.table.getBoundingClientRect();
    const scale = rect.width / L.tableW || 1;
    if (Math.hypot(dx, dy) / scale > 6) {
      if (state.phase !== "idle") {
        state.pending = null;
        return;
      }
      event.preventDefault();
      beginDrag(event, pending);
    }
  }

  function onWindowPointerUp(event) {
    if (state.drag) {
      if (event.pointerId !== state.drag.pointerId) return;
      finishDrag(event, false);
      return;
    }
    const pending = state.pending;
    if (!pending || event.pointerId !== pending.pointerId) return;
    state.pending = null;

    if (pending.cardId) {
      handleCardClick(pending.cardId);
    } else if (pending.empty) {
      handleEmptyClick(event);
    }
  }

  function onWindowPointerCancel(event) {
    if (state.drag) {
      if (event.pointerId !== state.drag.pointerId) return;
      finishDrag(event, true);
      return;
    }
    if (state.pending && event.pointerId === state.pending.pointerId) {
      state.pending = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Manual (instructions) UI
  // ---------------------------------------------------------------------------
  const ART_BUILDERS = {
    goal(lang) {
      const flowerLabel = lang === "ru" ? "Цветок" : "Flower";
      const dragonLabel = lang === "ru" ? "Драконы" : "Dragons";
      const numberLabel = lang === "ru" ? "Числа" : "Numbers";
      return `
        <div class="art-stage">
          <div class="art-title">${lang === "ru" ? "Верхний ряд" : "The top row"}</div>
          <div class="art-slots-wrap">
            <div class="art-slot-col">
              <div class="art-slot art-slot--locked">
                <div class="art-pile art-pile--locked">
                  ${[0, 1, 2, 3].map((i) => `<img class="art-mini" style="--i:${i}" src="assets/cards/card_back_locked.png" alt="">`).join("")}
                </div>
              </div>
              <span class="art-slot-label">${dragonLabel}</span>
            </div>
            <div class="art-slot-col">
              <div class="art-slot art-slot--flower">
                <img class="art-mini" src="assets/cards/flower.png" alt="" style="position:absolute;left:-2px;top:-2px">
              </div>
              <span class="art-slot-label">${flowerLabel}</span>
            </div>
            <div class="art-slot-col">
              <div class="art-slot art-slot--out is-glow">
                <img class="art-mini" src="assets/cards/coins_1.png" alt="" style="position:absolute;left:-2px;top:-2px">
              </div>
              <span class="art-slot-label">${numberLabel}</span>
            </div>
          </div>
          <div class="art-divider"></div>
          <div class="art-caption">${lang === "ru"
            ? "Числовые карты собираются по мастям, драконы — по четыре в ячейку, цветок — в центр."
            : "Numbered cards collect by suit, dragons four to a cell, and the flower in the centre."}</div>
        </div>`;
    },

    runs(lang) {
      return `
        <div class="art-stage">
          <div class="art-title">${lang === "ru" ? "Стройная цепочка" : "A valid run"}</div>
          <div class="art-row">
            <div class="art-card-wrap is-glow">
              <div class="art-pile art-pile--up">
                <img class="art-mini" src="assets/cards/bamboo_9.png" alt="">
                <img class="art-mini" src="assets/cards/coins_8.png" alt="">
                <img class="art-mini" src="assets/cards/char_7.png" alt="">
              </div>
            </div>
            <div class="art-stack-arrow">
              <span class="art-arrow">›</span>
              <span>−1</span>
              <span>${lang === "ru" ? "другая масть" : "other suit"}</span>
            </div>
            <div class="art-slot"></div>
          </div>
          <div class="art-divider"></div>
          <div class="art-legend">
            <span class="art-legend__swatch" style="background:#1b7e5a"></span>${lang === "ru" ? "Бамбук" : "Bamboo"}
            <span class="art-legend__swatch" style="background:#a33a20;margin-left:10px"></span>${lang === "ru" ? "Монеты" : "Coins"}
            <span class="art-legend__swatch" style="background:#222a27;margin-left:10px"></span>${lang === "ru" ? "Иероглифы" : "Characters"}
          </div>
          <div class="art-caption">${lang === "ru"
            ? "Девятка bamboo, восьмёрка coins и семёрка char: каждая следующая карта на единицу меньше и другой масти."
            : "Bamboo 9, coins 8 and characters 7: every next card is one rank lower and of a different suit."}</div>
        </div>`;
    },

    home(lang) {
      return `
        <div class="art-stage">
          <div class="art-title">${lang === "ru" ? "Домой по порядку" : "Home in order"}</div>
          <div class="art-row art-row--slots art-row--labels">
            <div class="art-slot-col">
              <div class="art-slot art-slot--out art-slot--pile is-glow">
                <div class="art-pile art-pile--up">
                  <img class="art-mini" src="assets/cards/coins_1.png" alt="">
                  <img class="art-mini" src="assets/cards/coins_2.png" alt="">
                  <img class="art-mini" src="assets/cards/coins_3.png" alt="">
                </div>
              </div>
              <span class="art-slot-label">${lang === "ru" ? "МОНЕТЫ" : "COINS"}</span>
            </div>
            <div class="art-slot-col">
              <div class="art-slot art-slot--out art-slot--pile">
                <div class="art-pile art-pile--up">
                  <img class="art-mini" src="assets/cards/bamboo_1.png" alt="">
                  <img class="art-mini" src="assets/cards/bamboo_2.png" alt="">
                </div>
              </div>
              <span class="art-slot-label">${lang === "ru" ? "БАМБУК" : "BAMBOO"}</span>
            </div>
            <div class="art-slot-col">
              <div class="art-slot art-slot--flower" style="border-style:solid">
                <img class="art-mini" src="assets/cards/flower.png" alt="" style="position:absolute;left:-2px;top:-2px">
              </div>
              <span class="art-slot-label">${lang === "ru" ? "ЦВЕТОК" : "FLOWER"}</span>
            </div>
          </div>
          <div class="art-divider"></div>
          <div class="art-caption">${lang === "ru"
            ? "Единица уходит первой, за ней — двойка, затем тройка. Цветок всегда летит в центр сам."
            : "The 1 goes first, then the 2, then the 3. The flower always flies to the centre by itself."}</div>
        </div>`;
    },

    dragons(lang) {
      return `
        <div class="art-stage">
          <div class="art-title">${lang === "ru" ? "Собрать четырёх" : "Collect all four"}</div>
          <div class="art-slots-wrap" style="gap:26px">
            <div class="art-slot-col">
              <div class="art-slot art-slot--locked" style="width:62px;height:121px">
                <div class="art-pile art-pile--locked">
                  ${[0, 1, 2, 3].map((i) => `<img class="art-mini" style="--i:${i}" src="assets/cards/card_back_locked.png" alt="">`).join("")}
                </div>
              </div>
              <span class="art-slot-label">${lang === "ru" ? "ЯЧЕЙКА ЗАКРЫТА" : "CELL LOCKED"}</span>
            </div>
            <div class="art-stack-arrow">
              <span class="art-arrow">›</span>
              <span>×4</span>
            </div>
            <div class="art-buttons">
              <img class="art-btn" src="assets/icons/button_green_active.png" alt="">
              <img class="art-btn" src="assets/icons/button_red_up.png" alt="" style="width:56px;height:56px;opacity:.88">
            </div>
          </div>
          <div class="art-divider"></div>
          <div class="art-caption">${lang === "ru"
            ? "Горит кнопка <b>發</b> — все четыре зелёных дракона на виду. Нажмите её, и они займут одну свободную ячейку."
            : "The <b>發</b> button is lit — all four green dragons are exposed. Press it and they take one free cell."}</div>
        </div>`;
    },

    keys(lang) {
      const rows = lang === "ru"
        ? [["N", "новая раздача"], ["R", "повторить раздачу"], ["I", "инструкция"], ["M", "музыка"], ["Esc", "закрыть окно"], ["F", "во весь экран"]]
        : [["N", "new deal"], ["R", "retry deal"], ["I", "manual"], ["M", "music"], ["Esc", "close a window"], ["F", "fullscreen"]];
      return `
        <div class="art-stage">
          <div class="art-title">${lang === "ru" ? "Шпаргалка" : "Cheat sheet"}</div>
          <div class="art-keyline" style="margin-bottom:6px"><b>DRAG</b> ${lang === "ru" ? "или" : "or"} <b>CLICK → CLICK</b></div>
          <div style="display:grid;grid-template-columns:auto auto;gap:10px 16px;align-items:center;justify-items:start">
            ${rows.map(([key, label]) => `
              <span style="display:inline-flex;align-items:center;gap:8px;color:rgba(246,239,224,.9);font-size:15px">
                <kbd style="display:inline-block;min-width:40px;padding:4px 10px 5px;border:1px solid rgba(231,207,155,.42);border-bottom-width:3px;border-radius:4px;background:rgba(5,26,19,.6);font-family:Oswald,sans-serif;font-size:15px;font-weight:600;letter-spacing:.6px;text-align:center;color:#f7e1ad">${key}</kbd>
                ${label}
              </span>`).join("")}
          </div>
          <div class="art-divider"></div>
          <div class="art-caption">${lang === "ru"
            ? "Счётчик побед хранится в браузере. Номер раздачи — в адресе после <b>#</b>."
            : "Your win count is stored in the browser. The deal number lives in the address after <b>#</b>."}</div>
        </div>`;
    },
  };

  const ART_KEYS = ["goal", "runs", "home", "dragons", "keys"];

  function renderManual() {
    const text = MANUAL_TEXT[state.lang] || MANUAL_TEXT.ru;
    const total = text.pages.length;
    state.manualPage = Math.max(0, Math.min(total - 1, state.manualPage));

    ui.langButtons.forEach((btn) => btn.classList.toggle("is-active", btn.dataset.lang === state.lang));
    ui.manualTitle.textContent = text.title;
    ui.manualClose.setAttribute("aria-label", text.closeLabel);
    ui.manualClose.title = `${text.closeLabel} (Esc)`;
    document.documentElement.lang = state.lang;

    ui.manualPages.innerHTML = text.pages
      .map(
        (page, i) => `
          <article class="page${i === state.manualPage ? " is-active" : ""}" data-page="${i}" aria-hidden="${i === state.manualPage ? "false" : "true"}">
            <p class="page__eyebrow">${page.eyebrow} <span style="opacity:.35">/ ${String(i + 1).padStart(2, "0")}</span></p>
            <h3 class="page__h">${page.title}</h3>
            ${page.body}
          </article>`
      )
      .join("");

    ui.manualArt.innerHTML = ART_BUILDERS[ART_KEYS[state.manualPage]](state.lang);
    ui.manualArt.dataset.page = String(state.manualPage);

    ui.manualDots.innerHTML = text.pages
      .map(
        (_, i) =>
          `<button type="button" class="manual__dot${i === state.manualPage ? " is-active" : ""}" data-page="${i}" aria-label="${state.lang === "ru" ? "Страница" : "Page"} ${i + 1}" role="tab" aria-selected="${i === state.manualPage}"></button>`
      )
      .join("");

    ui.manualPrevLabel.textContent = text.back;
    ui.manualNextLabel.textContent = state.manualPage === total - 1 ? text.finish : text.next;
    ui.manualCounter.textContent = text.pageOf(state.manualPage + 1, total);
    ui.manualPrev.disabled = state.manualPage === 0;
    ui.manualNext.classList.toggle("manual-nav-btn--finish", state.manualPage === total - 1);
    ui.manualNext.disabled = false;
  }

  function goToManualPage(page) {
    const total = (MANUAL_TEXT[state.lang] || MANUAL_TEXT.ru).pages.length;
    const next = Math.max(0, Math.min(total - 1, page));
    if (next === state.manualPage) return;
    state.manualPage = next;
    renderManual();
    sound.tap();
  }

  function openManual() {
    if (state.manualOpen) return;
    state.manualOpen = true;
    state.pending = null;
    clearHint();
    cancelHintJob();
    renderManual();
    ui.manual.classList.remove("is-hidden");
    ui.manual.setAttribute("aria-hidden", "false");
    window.setTimeout(() => {
      if (state.manualOpen) ui.manualClose.focus({ preventScroll: true });
    }, 40);
  }

  function closeManual() {
    if (!state.manualOpen) return;
    state.manualOpen = false;
    ui.manual.classList.add("is-hidden");
    ui.manual.setAttribute("aria-hidden", "true");
    writeStore(STORE_SEEN, "1");
    state.pending = null;
    sound.tap();
    if (state.phase === "idle") {
      scheduleHintPrefetch();
      scheduleNextSeedPrep();
    }
  }

  function setLanguage(lang) {
    if (lang !== "ru" && lang !== "en") return;
    if (state.lang === lang) return;
    state.lang = lang;
    writeStore(STORE_LANG, lang);
    renderManual();
    updateOverlayLanguage();
    updateMusicUI();
  }

  // ---------------------------------------------------------------------------
  // Misc UI actions
  // ---------------------------------------------------------------------------
  function updateMusicUI() {
    ui.btnMusic.classList.toggle("is-off", !state.musicOn);
    ui.btnMusic.setAttribute("aria-pressed", state.musicOn ? "true" : "false");
    ui.musicLabel.textContent = state.musicOn ? overlayStrings().musicOn : overlayStrings().musicOff;
  }

  function toggleMusic() {
    state.musicOn = !state.musicOn;
    writeStore(STORE_MUSIC, state.musicOn ? "1" : "0");
    sound.setMusic(state.musicOn);
    updateMusicUI();
    sound.tap();
  }

  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        const target = document.documentElement;
        if (target.requestFullscreen) target.requestFullscreen();
      } else if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    } catch (error) {
      /* fullscreen may be blocked — ignore */
    }
  }

  function requestNewGame() {
    sound.unlock();
    sound.tap();
    startNewGame();
  }

  function requestRetryDeal() {
    sound.unlock();
    sound.tap();
    startNewGame(state.seed);
  }

  function readSafeInsets() {
    const probe = document.getElementById("safe-probe");
    if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 };
    const cs = window.getComputedStyle(probe);
    return {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0,
    };
  }

  function fitStage() {
    const vw = window.innerWidth || 1920;
    const vh = window.innerHeight || 1080;
    const mode = detectLayoutMode(vw, vh);
    if (!L) {
      applyLayout(makeLayout(mode));
    } else if (L.mode !== mode) {
      switchLayout(makeLayout(mode));
    }
    const insets = readSafeInsets();
    const availW = Math.max(1, vw - insets.left - insets.right);
    const availH = Math.max(1, vh - insets.top - insets.bottom);
    const scale = Math.min(availW / L.stageW, availH / L.stageH);
    ui.stage.style.setProperty("--stage-scale", scale.toFixed(5));
    ui.stage.style.setProperty("--stage-shift-x", `${((insets.left - insets.right) / 2).toFixed(2)}px`);
    ui.stage.style.setProperty("--stage-shift-y", `${((insets.top - insets.bottom) / 2).toFixed(2)}px`);
  }

  // ---------------------------------------------------------------------------
  // Global input wiring
  // ---------------------------------------------------------------------------
  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
  }

  function onKeyDown(event) {
    if (isTypingTarget(event.target)) return;

    if (state.manualOpen) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeManual();
      } else if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        const total = (MANUAL_TEXT[state.lang] || MANUAL_TEXT.ru).pages.length;
        if (state.manualPage < total - 1) goToManualPage(state.manualPage + 1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        if (state.manualPage > 0) goToManualPage(state.manualPage - 1);
      } else if (event.key === "Enter" && document.activeElement === ui.manualNext) {
        event.preventDefault();
        const total = (MANUAL_TEXT[state.lang] || MANUAL_TEXT.ru).pages.length;
        if (state.manualPage === total - 1) closeManual();
        else goToManualPage(state.manualPage + 1);
      }
      return;
    }

    sound.unlock();
    const key = event.key.toLowerCase();

    if (key === "escape") {
      if (state.overlayKind === "dead") {
        event.preventDefault();
        hideBoardOverlay();
        state.phase = "idle";
        updateAll();
      }
      return;
    }
    if (key === "n") {
      event.preventDefault();
      startNewGame();
      return;
    }
    if (key === "r") {
      event.preventDefault();
      startNewGame(state.seed);
      return;
    }
    if (key === "i") {
      event.preventDefault();
      openManual();
      return;
    }
    if (key === "h") {
      event.preventDefault();
      requestHint();
      return;
    }
    if (key === "m") {
      event.preventDefault();
      toggleMusic();
      return;
    }
    if (key === "f") {
      event.preventDefault();
      toggleFullscreen();
      return;
    }
    if (event.key === " " || event.code === "Space") {
      if (state.phase === "dealing") {
        event.preventDefault();
        skipDeal();
      }
    }
  }

  function wireEvents() {
    window.addEventListener("resize", fitStage);
    window.addEventListener("orientationchange", fitStage);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", fitStage);

    // Pause all audio when the tab/app is hidden, the screen goes off, or the
    // window loses focus, and resume only when the user returns.
    let windowFocused = true;
    const resumeAudio = () => {
      if (!document.hidden && windowFocused) sound.setSuspended(false);
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        sound.setSuspended(true);
      } else {
        windowFocused = true;
        resumeAudio();
      }
    });
    window.addEventListener("blur", () => {
      windowFocused = false;
      sound.setSuspended(true);
    });
    window.addEventListener("focus", () => {
      windowFocused = true;
      resumeAudio();
    });
    window.addEventListener("pagehide", () => {
      sound.setSuspended(true);
    });
    window.addEventListener("pageshow", () => {
      windowFocused = true;
      resumeAudio();
    });
    if (document.hidden) sound.setSuspended(true);

    // First user gesture unlocks Web Audio (browser autoplay policy).
    window.addEventListener(
      "pointerdown",
      () => {
        sound.unlock();
      },
      { capture: true, passive: true }
    );

    ui.table.addEventListener("pointerdown", onTablePointerDown);
    window.addEventListener("pointermove", onWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", onWindowPointerUp);
    window.addEventListener("pointercancel", onWindowPointerCancel);
    window.addEventListener("blur", () => {
      if (state.pending && !state.drag) state.pending = null;
    });
    window.addEventListener("keydown", onKeyDown);

    // Prevent the browser context menu from interrupting a drag.
    ui.table.addEventListener("contextmenu", (event) => event.preventDefault());

    // Dragon buttons.
    for (const color of DRAGON_ORDER) {
      ui.dragonBtns[color].addEventListener("click", (event) => {
        event.preventDefault();
        sound.unlock();
        if (state.phase !== "idle" || state.manualOpen || state.overlayKind) {
          if (state.phase === "dealing") skipDeal();
          return;
        }
        collectDragon(color);
      });
    }

    // Bottom bar.
    ui.btnNew.addEventListener("click", () => {
      requestNewGame();
    });
    ui.btnHint.addEventListener("click", () => {
      sound.unlock();
      requestHint();
    });
    ui.btnInstructions.addEventListener("click", () => {
      sound.unlock();
      sound.tap();
      openManual();
    });
    ui.btnMusic.addEventListener("click", () => {
      sound.unlock();
      toggleMusic();
    });

    // Overlay controls.
    ui.overlayNew.addEventListener("click", () => {
      requestNewGame();
    });
    ui.overlayRetry.addEventListener("click", () => {
      requestRetryDeal();
    });

    // Manual controls.
    $$("[data-manual-close]").forEach((el) => {
      el.addEventListener("click", () => closeManual());
    });
    ui.langButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        setLanguage(btn.dataset.lang);
        sound.tap();
      });
    });
    ui.manualPrev.addEventListener("click", () => goToManualPage(state.manualPage - 1));
    ui.manualNext.addEventListener("click", () => {
      const total = (MANUAL_TEXT[state.lang] || MANUAL_TEXT.ru).pages.length;
      if (state.manualPage >= total - 1) closeManual();
      else goToManualPage(state.manualPage + 1);
    });
    ui.manualDots.addEventListener("click", (event) => {
      const dot = event.target.closest(".manual__dot");
      if (!dot) return;
      goToManualPage(parseInt(dot.dataset.page, 10));
    });
    ui.manual.addEventListener("keydown", (event) => {
      // Keep keyboard focus cycling inside the modal for Tab/Shift+Tab.
      if (event.key !== "Tab") return;
      const focusables = $$(
        'button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        ui.manual
      ).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    window.addEventListener("hashchange", () => {
      const seed = hashSeed();
      if (seed && seed !== state.seed) {
        startNewGame(seed);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  function boot() {
    try {
      const initialMode = detectLayoutMode(window.innerWidth || 1920, window.innerHeight || 1080);
      applyLayout(makeLayout(initialMode));
      buildSlots();
      buildCards();
      fitStage();
      state.lang = pickLang();
      state.winCount = Math.max(0, parseInt(readStore(STORE_WINS, "0"), 10) || 0);
      updateWinCountDisplay(false);
      updateMusicUI();
      wireEvents();

      const initialSeed = hashSeed();
      startNewGame(initialSeed || undefined).then(() => {
        const skipHelp = new URLSearchParams(window.location.search).has("nohelp");
        if (!skipHelp && readStore(STORE_SEEN, "") !== "1") {
          // First visit: open the illustrated manual once, over the dealt table.
          state.manualPage = 0;
          openManual();
        }
      });

      // Small debugging / automation surface (also handy for sharing deals).
      window.ShenzhenSolitaire = {
        newGame: (seed) => startNewGame(seed),
        retry: () => startNewGame(state.seed),
        getState: () => ({
          phase: state.phase,
          seed: state.seed,
          winCount: state.winCount,
          trays: state.trays.map((t) => t.slice()),
          spares: state.spares.map((s) => s.slice()),
          spareLocked: state.spareLocked.slice(),
          out: state.out.map((o) => o.slice()),
          flower: state.flower.slice(),
          dead: state.dead,
          overlay: state.overlayKind,
          manualOpen: state.manualOpen,
        }),
        dragonStatus,
        getLegalMoves: listLegalMoves,
        hasAnyMove,
        isWin,
        openManual,
        closeManual,
      };
    } catch (error) {
      const box = $("#fatal");
      if (box) {
        box.classList.remove("is-hidden");
        box.textContent = `Не удалось запустить игру: ${error && error.message ? error.message : error}`;
      }
      // eslint-disable-next-line no-console
      console.error(error);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
