import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bluetooth,
  CircleDot,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  TimerReset,
  Trophy,
  Undo2,
  Users,
  Volume2,
} from "lucide-react";
import {
  MATCH_FORMATS,
  applyPointToState,
  clone,
  countSetsWon,
  createInitialState,
  formatDuration,
  getAnnounceName,
  getCurrentServerTeam,
  getDisplayPoints,
  getMatchStatusCall,
  getSetDisplayScore,
  snapshotState,
} from "./matchLogic.js";

const STORAGE_KEY = "legend-score-state-v1";

function getStoredState() {
  const base = createInitialState();

  if (typeof window === "undefined") {
    return base;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return base;
    }

    const saved = JSON.parse(raw);
    const next = {
      ...base,
      ...saved,
      isLive: false,
      remoteCaptureTarget: null,
      hidDeviceConnected: false,
    };

    if (Array.isArray(saved.teams) && saved.teams.length === 2) {
      next.teams = saved.teams.map((team, index) => ({
        name: team?.name || base.teams[index].name,
        players: Array.isArray(team?.players) && team.players.length === 2 ? team.players : base.teams[index].players,
      }));
    }

    if (Array.isArray(saved.points) && saved.points.length === 2) {
      next.points = [saved.points[0] || 0, saved.points[1] || 0];
    }

    if (Array.isArray(saved.sets) && saved.sets.length > 0) {
      next.sets = saved.sets.map((setItem) => ({
        games: Array.isArray(setItem?.games) && setItem.games.length === 2 ? [setItem.games[0] || 0, setItem.games[1] || 0] : [0, 0],
        tiebreak: Array.isArray(setItem?.tiebreak) && setItem.tiebreak.length === 2 ? [setItem.tiebreak[0] || 0, setItem.tiebreak[1] || 0] : null,
        superTiebreak: setItem?.superTiebreak === true,
        durationSeconds: Number.isFinite(setItem?.durationSeconds) ? setItem.durationSeconds : 0,
      }));
    }

    if (!Array.isArray(saved.feed) || saved.feed.length === 0) {
      next.feed = base.feed;
    }

    if (!Array.isArray(saved.history)) {
      next.history = [];
    }

    return next;
  } catch (error) {
    console.error("No se pudo recuperar el estado guardado de la app:", error);
    return base;
  }
}

function persistState(state) {
  if (typeof window === "undefined") {
    return;
  }

  const snapshot = {
    format: state.format,
    goldenPoint: state.goldenPoint,
    announceMode: state.announceMode,
    sideChangeMode: state.sideChangeMode,
    voiceEnabled: state.voiceEnabled,
    voiceMode: state.voiceMode,
    apiVoiceEndpoint: state.apiVoiceEndpoint,
    apiVoiceName: state.apiVoiceName,
    teams: state.teams,
    sets: state.sets,
    currentSet: state.currentSet,
    points: state.points,
    servingTeam: state.servingTeam,
    startingServer: state.startingServer,
    tiebreakFirstServer: state.tiebreakFirstServer,
    tiebreakPointsPlayed: state.tiebreakPointsPlayed,
    remoteBlueKey: state.remoteBlueKey,
    remoteWhiteKey: state.remoteWhiteKey,
    remoteUndoKey: state.remoteUndoKey,
    remoteStatusKey: state.remoteStatusKey,
    remoteBlueHid: state.remoteBlueHid,
    remoteWhiteHid: state.remoteWhiteHid,
    remoteUndoHid: state.remoteUndoHid,
    remoteStatusHid: state.remoteStatusHid,
    lastRemoteKeyCode: state.lastRemoteKeyCode,
    lastRemoteKeyLabel: state.lastRemoteKeyLabel,
    hidDeviceName: state.hidDeviceName,
    matchStarted: state.matchStarted,
    elapsedSeconds: state.elapsedSeconds,
    currentSetElapsed: state.currentSetElapsed,
    totalGamesPlayed: state.totalGamesPlayed,
    history: state.history,
    feed: state.feed,
  };

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
}

function isStandaloneApp() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIosDevice() {
  if (typeof navigator === "undefined") {
    return false;
  }

  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function describeHidReport(event) {
  const bytes = Array.from(new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength));

  if (bytes.length === 0 || bytes.every((value) => value === 0)) {
    return null;
  }

  const hexBytes = bytes.map((value) => value.toString(16).padStart(2, "0"));
  return {
    code: `hid:${event.device.vendorId}:${event.device.productId}:${event.reportId}:${hexBytes.join("")}`,
    label: `${event.device.productName || "Mando HID"} · R${event.reportId} · ${hexBytes.join(" ")}`,
  };
}

function Card({ className = "", children }) {
  return <section className={`card ${className}`.trim()}>{children}</section>;
}

function createFeedEntry(text) {
  return { time: new Date().toLocaleTimeString("es-ES"), text };
}

function describeKeyEvent(event) {
  const keyLabel = event.key && event.key !== "Unidentified" ? event.key : event.code;
  return {
    code: event.code || keyLabel || "",
    label: keyLabel || "",
  };
}

function appendFeed(state, messages) {
  if (!messages || messages.length === 0) {
    return state;
  }

  const additions = messages.map(createFeedEntry);
  return {
    ...state,
    feed: [...additions.reverse(), ...state.feed].slice(0, 20),
  };
}

async function speakText(text, state, audioRef) {
  if (!state.voiceEnabled || typeof window === "undefined") {
    return;
  }

  if (state.voiceMode === "api") {
    try {
      const response = await fetch(state.apiVoiceEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice: state.apiVoiceName }),
      });

      if (!response.ok) {
        throw new Error(`TTS API error ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      if (audioRef.current) {
        audioRef.current.pause();
      }

      const audio = new Audio(url);
      audioRef.current = audio;
      await audio.play();
      await new Promise((resolve, reject) => {
        audio.onended = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        audio.onerror = reject;
      });
      return;
    } catch (error) {
      console.error("Fallo TTS API, vuelvo a voz del navegador:", error);
    }
  }

  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "es-ES";
    utterance.rate = 1;
    await new Promise((resolve) => {
      utterance.onend = resolve;
      utterance.onerror = resolve;
      window.speechSynthesis.speak(utterance);
    });
  }
}

function getCrowdAudioContext(audioContextRef) {
  if (typeof window === "undefined") {
    return null;
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }

  if (!audioContextRef.current) {
    audioContextRef.current = new AudioCtx();
  }

  return audioContextRef.current;
}

async function unlockCrowdAudio(audioContextRef) {
  const context = getCrowdAudioContext(audioContextRef);

  if (!context) {
    return null;
  }

  if (context.state === "suspended") {
    try {
      await context.resume();
    } catch (error) {
      console.error("No se pudo reactivar el audio del publico:", error);
      return null;
    }
  }

  return context;
}

function playCrowd(kind, audioContextRef) {
  const context = getCrowdAudioContext(audioContextRef);
  if (!context || context.state !== "running") {
    return;
  }

  const burstCount = kind === "ovation" ? 40 : 20;
  const maxDuration = kind === "ovation" ? 3.1 : 1.55;
  const startAt = context.currentTime;

  for (let index = 0; index < burstCount; index += 1) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const begin = startAt + Math.random() * 0.18;
    const peak = begin + 0.02;
    const end = begin + 0.22 + Math.random() * maxDuration * 0.35;

    oscillator.type = kind === "ovation" ? "sawtooth" : "triangle";
    oscillator.frequency.value = 140 + Math.random() * 960;
    gain.gain.value = 0.0001;

    oscillator.connect(gain);
    gain.connect(context.destination);

    gain.gain.setValueAtTime(0.0001, begin);
    gain.gain.exponentialRampToValueAtTime(kind === "ovation" ? 0.04 : 0.018, peak);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.start(begin);
    oscillator.stop(end);
  }
}

function ScorePanel({
  sideIndex,
  teamId,
  state,
  currentSet,
  currentServerTeam,
  pointLabels,
  onPoint,
  disabled,
  variant = "default",
}) {
  const team = state.teams[teamId];
  const isBlueSide = sideIndex === 0;
  const isServing = currentServerTeam === teamId;
  const isTiebreakView =
    currentSet.superTiebreak ||
    currentSet.tiebreak !== null ||
    (currentSet.games[0] === 6 && currentSet.games[1] === 6);
  const tiebreakValue = currentSet.tiebreak ? currentSet.tiebreak[teamId] : 0;

  return (
    <Card className={`team-card team-card-${variant} ${isBlueSide ? "blue-side" : "white-side"} ${isServing ? "is-serving" : ""}`}>
      <div className="team-card-header">
        <div>
          <div className={`team-side-label ${isBlueSide ? "team-side-light" : "team-side-dark"}`}>
            {isBlueSide ? "Lado azul" : "Lado blanco"}
          </div>
          <h2 className="team-name">{team.name}</h2>
          <div className={`team-players ${isBlueSide ? "team-side-light" : "team-side-dark"}`}>
            <div>{team.players[0]}</div>
            <div>{team.players[1]}</div>
          </div>
        </div>

        <div className="serve-indicator">
          {isServing && (
            <>
              <span className="serve-ball" aria-hidden="true">
                <CircleDot size={28} />
              </span>
              <span className="serve-badge">Saque</span>
            </>
          )}
        </div>
      </div>

      <div className={`score-stack ${variant === "scoreboard" ? "score-stack-scoreboard" : ""}`}>
        <div className={`score-chip ${isBlueSide ? "score-chip-blue" : "score-chip-white"}`}>
          <span className="score-label">Juegos</span>
          <span className={`score-value ${variant === "scoreboard" ? "score-value-mega" : "score-value-small"}`}>
            {currentSet.games[teamId]}
          </span>
        </div>

        <div
          className={`score-chip score-chip-points ${variant === "scoreboard" ? "score-chip-secondary" : ""} ${
            isBlueSide ? "score-chip-blue" : "score-chip-white"
          }`}
        >
          <span className="score-label">{currentSet.superTiebreak ? "Super tie" : isTiebreakView ? "Tie-break" : "Puntos"}</span>
          <span className={`score-value ${variant === "scoreboard" ? "score-value-medium" : "score-value-large"}`}>
            {currentSet.superTiebreak || currentSet.tiebreak !== null || (currentSet.games[0] === 6 && currentSet.games[1] === 6)
              ? tiebreakValue
              : pointLabels[teamId]}
          </span>
        </div>
      </div>

      <button className="primary-button point-button" type="button" onClick={() => onPoint(sideIndex)} disabled={disabled}>
        + Punto {team.name}
      </button>
    </Card>
  );
}

export default function App() {
  const [state, setState] = useState(() => getStoredState());
  const [activeScreen, setActiveScreen] = useState("scoreboard");
  const [installReady, setInstallReady] = useState(false);
  const [isStandalone, setIsStandalone] = useState(() => isStandaloneApp());
  const stateRef = useRef(state);
  const audioRef = useRef(null);
  const crowdAudioRef = useRef(null);
  const remoteRef = useRef({ count: 0, timerId: null });
  const hidDeviceRef = useRef(null);
  const hidInputHandlerRef = useRef(null);
  const lastHidSignalRef = useRef({ code: "", time: 0 });
  const installPromptRef = useRef(null);
  const hidSupported = typeof navigator !== "undefined" && "hid" in navigator;
  const secureInstallContext =
    typeof window !== "undefined" && (window.isSecureContext || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  const iosDevice = isIosDevice();

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    persistState(state);
  }, [state]);

  useEffect(() => {
    if (!state.isLive) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      const next = clone(stateRef.current);
      next.elapsedSeconds += 1;
      next.currentSetElapsed += 1;
      stateRef.current = next;
      setState(next);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [state.isLive]);

  useEffect(() => {
    async function executeRemoteAction(count) {
      const current = stateRef.current;

      if (count === 1) {
        await awardPointForTeamId(0);
        return;
      }

      if (count === 2) {
        await awardPointForTeamId(1);
        return;
      }

      if (count === 3) {
        undoLastPoint();
        return;
      }

      if (count === 4) {
        await sayMatchStatus(current);
      }
    }

    function queueRemotePulse() {
      remoteRef.current.count += 1;

      if (remoteRef.current.timerId) {
        window.clearTimeout(remoteRef.current.timerId);
      }

      remoteRef.current.timerId = window.setTimeout(async () => {
        const pulseCount = remoteRef.current.count;
        remoteRef.current.count = 0;
        remoteRef.current.timerId = null;
        await executeRemoteAction(pulseCount);
      }, 420);
    }

    function onKeyDown(event) {
      const current = stateRef.current;
      const keyInfo = describeKeyEvent(event);
      const targetTag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : "";
      const isTypingContext = targetTag === "input" || targetTag === "textarea" || targetTag === "select";

      if (event.repeat) {
        return;
      }

      if (current.remoteCaptureTarget) {
        event.preventDefault();
        const next = clone(current);
        next.remoteCaptureTarget = null;
        next.lastRemoteKeyCode = keyInfo.code;
        next.lastRemoteKeyLabel = keyInfo.label;

        if (current.remoteCaptureTarget === "azul") {
          next.remoteBlueKey = keyInfo.code;
        } else if (current.remoteCaptureTarget === "blanco") {
          next.remoteWhiteKey = keyInfo.code;
        } else if (current.remoteCaptureTarget === "deshacer") {
          next.remoteUndoKey = keyInfo.code;
        } else if (current.remoteCaptureTarget === "marcador") {
          next.remoteStatusKey = keyInfo.code;
        }

        commitState(next, {
          feedMessages: [`Tecla detectada para ${current.remoteCaptureTarget}: ${keyInfo.label} (${keyInfo.code}).`],
        });
        return;
      }

      if (isTypingContext) {
        return;
      }

      if (current.remoteBlueKey && event.code === current.remoteBlueKey) {
        event.preventDefault();
        rememberRemoteKey(keyInfo);
        void awardPointForTeamId(0);
        return;
      }

      if (current.remoteWhiteKey && event.code === current.remoteWhiteKey) {
        event.preventDefault();
        rememberRemoteKey(keyInfo);
        void awardPointForTeamId(1);
        return;
      }

      if (current.remoteUndoKey && event.code === current.remoteUndoKey) {
        event.preventDefault();
        rememberRemoteKey(keyInfo);
        undoLastPoint();
        return;
      }

      if (current.remoteStatusKey && event.code === current.remoteStatusKey) {
        event.preventDefault();
        rememberRemoteKey(keyInfo);
        void sayMatchStatus(current);
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        rememberRemoteKey(keyInfo);
        queueRemotePulse();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    async function primeCrowdAudio() {
      await unlockCrowdAudio(crowdAudioRef);
    }

    window.addEventListener("pointerdown", primeCrowdAudio, { passive: true });
    window.addEventListener("touchstart", primeCrowdAudio, { passive: true });

    return () => {
      window.removeEventListener("pointerdown", primeCrowdAudio);
      window.removeEventListener("touchstart", primeCrowdAudio);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const mediaQuery = window.matchMedia("(display-mode: standalone)");
    const updateStandaloneState = () => setIsStandalone(isStandaloneApp());
    const onBeforeInstallPrompt = (event) => {
      event.preventDefault();
      installPromptRef.current = event;
      setInstallReady(true);
    };
    const onAppInstalled = () => {
      installPromptRef.current = null;
      setInstallReady(false);
      setIsStandalone(true);
    };

    updateStandaloneState();
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", updateStandaloneState);
    } else {
      mediaQuery.addListener(updateStandaloneState);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);

      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener("change", updateStandaloneState);
      } else {
        mediaQuery.removeListener(updateStandaloneState);
      }
    };
  }, []);

  useEffect(() => {
    if (!hidSupported) {
      return undefined;
    }

    let cancelled = false;

    async function restoreAuthorizedRemote() {
      try {
        const devices = await navigator.hid.getDevices();
        if (cancelled || devices.length === 0) {
          return;
        }

        await attachHidDevice(devices[0], { silent: true });
      } catch (error) {
        console.error("No se pudo recuperar el mando Bluetooth/HID autorizado:", error);
      }
    }

    function onHidDisconnect(event) {
      if (hidDeviceRef.current !== event.device) {
        return;
      }

      detachHidDevice(event.device);
      const next = clone(stateRef.current);
      next.hidDeviceConnected = false;
      commitState(next, {
        feedMessages: [`Mando desconectado: ${event.device.productName || "Bluetooth HID"}.`],
      });
    }

    navigator.hid.addEventListener("disconnect", onHidDisconnect);
    void restoreAuthorizedRemote();

    return () => {
      cancelled = true;
      navigator.hid.removeEventListener("disconnect", onHidDisconnect);
      detachHidDevice();
    };
  }, [hidSupported]);

  const currentSet = state.sets[state.currentSet];
  const currentServerTeam = getCurrentServerTeam(state);
  const pointLabels = getDisplayPoints(state.points, state.goldenPoint);
  const setsWon = useMemo(() => countSetsWon(state.sets), [state.sets]);
  const matchFinished = setsWon[0] === 2 || setsWon[1] === 2;
  const isTiebreakView =
    currentSet.superTiebreak ||
    currentSet.tiebreak !== null ||
    (currentSet.games[0] === 6 && currentSet.games[1] === 6);
  const leftTeamId = 0;
  const rightTeamId = 1;
  const leftTeam = state.teams[leftTeamId];
  const rightTeam = state.teams[rightTeamId];
  const livePointsLabel = currentSet.superTiebreak ? "Super tie" : isTiebreakView ? "Tie-break" : "Puntos";

  function getLivePoints(teamId) {
    if (isTiebreakView) {
      return currentSet.tiebreak ? currentSet.tiebreak[teamId] : 0;
    }

    return pointLabels[teamId];
  }

  const displayTime = useMemo(() => {
    const minutes = String(Math.floor(state.elapsedSeconds / 60)).padStart(2, "0");
    const seconds = String(state.elapsedSeconds % 60).padStart(2, "0");
    return `${minutes}:${seconds}`;
  }, [state.elapsedSeconds]);

  const setRows = useMemo(
    () =>
      state.sets.map((setItem, index) => {
        const isCurrent = index === state.currentSet;
        const durationText = setItem.durationSeconds
          ? formatDuration(setItem.durationSeconds)
          : isCurrent && state.matchStarted
            ? formatDuration(state.currentSetElapsed)
            : "--";

        return {
          id: `set-${index}`,
          isCurrent,
          label: setItem.superTiebreak ? "Super tie" : `Set ${index + 1}`,
          score: getSetDisplayScore(setItem),
          durationText,
        };
      }),
    [state.currentSet, state.currentSetElapsed, state.matchStarted, state.sets],
  );

  function commitState(nextState, options = {}) {
    const current = stateRef.current;
    const { feedMessages = [], trackHistory = false } = options;
    let draft = clone(nextState);

    if (trackHistory) {
      draft.history = [...current.history, snapshotState(current)];
    }

    draft = appendFeed(draft, feedMessages);
    stateRef.current = draft;
    setState(draft);
    return draft;
  }

  function detachHidDevice(device = hidDeviceRef.current) {
    if (!device) {
      return;
    }

    if (hidInputHandlerRef.current) {
      device.removeEventListener("inputreport", hidInputHandlerRef.current);
    }

    if (hidDeviceRef.current === device) {
      hidDeviceRef.current = null;
    }

    hidInputHandlerRef.current = null;
  }

  function handleHidSignal(signal) {
    if (!signal) {
      return;
    }

    const now = Date.now();
    if (lastHidSignalRef.current.code === signal.code && now - lastHidSignalRef.current.time < 250) {
      return;
    }

    lastHidSignalRef.current = { code: signal.code, time: now };
    const current = stateRef.current;

    if (current.remoteCaptureTarget) {
      const next = clone(current);
      next.remoteCaptureTarget = null;
      next.lastRemoteKeyCode = signal.code;
      next.lastRemoteKeyLabel = `Bluetooth - ${signal.label}`;

      if (current.remoteCaptureTarget === "azul") {
        next.remoteBlueHid = signal.code;
      } else if (current.remoteCaptureTarget === "blanco") {
        next.remoteWhiteHid = signal.code;
      } else if (current.remoteCaptureTarget === "deshacer") {
        next.remoteUndoHid = signal.code;
      } else if (current.remoteCaptureTarget === "marcador") {
        next.remoteStatusHid = signal.code;
      }

      commitState(next, {
        feedMessages: [`Boton Bluetooth detectado para ${current.remoteCaptureTarget}: ${signal.label}.`],
      });
      return;
    }

    rememberRemoteKey({
      code: signal.code,
      label: `Bluetooth - ${signal.label}`,
    });

    if (current.remoteBlueHid && signal.code === current.remoteBlueHid) {
      void awardPointForTeamId(0);
      return;
    }

    if (current.remoteWhiteHid && signal.code === current.remoteWhiteHid) {
      void awardPointForTeamId(1);
      return;
    }

    if (current.remoteUndoHid && signal.code === current.remoteUndoHid) {
      undoLastPoint();
      return;
    }

    if (current.remoteStatusHid && signal.code === current.remoteStatusHid) {
      void sayMatchStatus(current);
    }
  }

  async function attachHidDevice(device, options = {}) {
    const { silent = false } = options;

    if (!device) {
      return;
    }

    if (hidDeviceRef.current === device && device.opened) {
      return;
    }

    if (hidDeviceRef.current && hidDeviceRef.current !== device) {
      detachHidDevice(hidDeviceRef.current);
    }

    if (!device.opened) {
      await device.open();
    }

    const onInputReport = (event) => {
      handleHidSignal(describeHidReport(event));
    };

    device.addEventListener("inputreport", onInputReport);
    hidDeviceRef.current = device;
    hidInputHandlerRef.current = onInputReport;

    const next = clone(stateRef.current);
    next.hidDeviceName = device.productName || `Mando ${device.vendorId}:${device.productId}`;
    next.hidDeviceConnected = true;
    commitState(next, silent ? {} : { feedMessages: [`Mando conectado: ${next.hidDeviceName}.`] });
  }

  async function runEffects(effects, snapshot) {
    if (effects.crowd.length > 0) {
      await unlockCrowdAudio(crowdAudioRef);
      effects.crowd.forEach((kind) => playCrowd(kind, crowdAudioRef));
    }

    if (effects.spoken.length > 0) {
      await speakText(effects.spoken.join(" "), snapshot, audioRef);
    }
  }

  async function startMatch() {
    const current = stateRef.current;
    const currentSetsWon = countSetsWon(current.sets);

    if (current.matchStarted || currentSetsWon[0] === 2 || currentSetsWon[1] === 2) {
      return;
    }

    const next = clone(current);
    next.matchStarted = true;
    next.isLive = true;
    next.tiebreakFirstServer = next.servingTeam;
    next.tiebreakPointsPlayed = 0;

    const committed = commitState(next, {
      feedMessages: ["Empieza el partido."],
      trackHistory: true,
    });

    await speakText(`Empieza el partido. Saca ${getAnnounceName(committed, committed.servingTeam)}.`, committed, audioRef);
  }

  function toggleLive() {
    const next = clone(stateRef.current);
    next.isLive = !next.isLive;

    commitState(next, {
      feedMessages: [next.isLive ? "Marcador en directo activado." : "Marcador pausado."],
    });
  }

  function toggleVoice() {
    const next = clone(stateRef.current);
    next.voiceEnabled = !next.voiceEnabled;

    commitState(next, {
      feedMessages: [next.voiceEnabled ? "Voz activada." : "Voz desactivada."],
    });
  }

  function updateVoiceMode(mode) {
    const next = clone(stateRef.current);
    next.voiceMode = mode;

    commitState(next, {
      feedMessages: [`Modo de voz: ${mode === "api" ? "API externa" : "Navegador"}.`],
    });
  }

  function updateVoiceSetting(field, value) {
    const next = clone(stateRef.current);
    next[field] = value;
    commitState(next);
  }

  function updateTeamName(teamId, value) {
    const next = clone(stateRef.current);
    next.teams[teamId].name = value;
    commitState(next);
  }

  function updatePlayer(teamId, playerIndex, value) {
    const next = clone(stateRef.current);
    next.teams[teamId].players[playerIndex] = value;
    commitState(next);
  }

  function updateFormat(format) {
    const next = clone(stateRef.current);
    next.format = format;

    commitState(next, {
      feedMessages: [`Formato cambiado: ${MATCH_FORMATS[format].label}.`],
    });
  }

  function updateSimpleSetting(field, value) {
    const next = clone(stateRef.current);
    next[field] = value;
    commitState(next);
  }

  function updateRemoteSetting(field, value, message) {
    const next = clone(stateRef.current);
    next[field] = value;
    commitState(next, message ? { feedMessages: [message] } : {});
  }

  async function connectBluetoothRemote() {
    if (!hidSupported) {
      commitState(clone(stateRef.current), {
        feedMessages: ["Este navegador no permite enlazar mandos Bluetooth/HID desde la web."],
      });
      return;
    }

    try {
      const devices = await navigator.hid.requestDevice({ filters: [] });
      if (!devices.length) {
        return;
      }

      await attachHidDevice(devices[0]);
    } catch (error) {
      if (error?.name === "NotFoundError") {
        return;
      }

      console.error("No se pudo conectar el mando Bluetooth/HID:", error);
      commitState(clone(stateRef.current), {
        feedMessages: ["No se pudo conectar el mando Bluetooth/HID."],
      });
    }
  }

  async function disconnectBluetoothRemote() {
    const device = hidDeviceRef.current;
    if (!device) {
      return;
    }

    detachHidDevice(device);

    if (device.opened) {
      try {
        await device.close();
      } catch (error) {
        console.error("No se pudo cerrar el mando Bluetooth/HID:", error);
      }
    }

    const next = clone(stateRef.current);
    next.hidDeviceConnected = false;
    commitState(next, {
      feedMessages: [`Mando desconectado: ${next.hidDeviceName || "Bluetooth HID"}.`],
    });
  }

  async function installPwa() {
    if (!installPromptRef.current) {
      return;
    }

    try {
      await installPromptRef.current.prompt();
      await installPromptRef.current.userChoice;
    } catch (error) {
      console.error("No se pudo lanzar la instalacion de la app:", error);
    } finally {
      installPromptRef.current = null;
      setInstallReady(false);
    }
  }

  function startRemoteKeyCapture(target) {
    const next = clone(stateRef.current);
    next.remoteCaptureTarget = target;
    commitState(next, {
      feedMessages: [`Esperando una tecla para ${target}.`],
    });
  }

  function clearRemoteKey(field, label) {
    const next = clone(stateRef.current);
    next[field] = "";
    commitState(next, {
      feedMessages: [`Asignacion borrada para ${label}.`],
    });
  }

  function rememberRemoteKey(keyInfo) {
    const next = clone(stateRef.current);
    next.lastRemoteKeyCode = keyInfo.code;
    next.lastRemoteKeyLabel = keyInfo.label;
    commitState(next);
  }

  function getRemoteBindingLabel(keyCode, hidCode) {
    if (hidCode) {
      return `Bluetooth HID`;
    }

    return keyCode || "Sin asignar";
  }

  function chooseInitialServer(teamId) {
    const current = stateRef.current;
    if (current.matchStarted) {
      return;
    }

    const next = clone(current);
    next.servingTeam = teamId;
    next.startingServer = teamId;
    next.tiebreakFirstServer = teamId;

    commitState(next, {
      feedMessages: [`Saque inicial preparado para ${getAnnounceName(next, teamId)}.`],
    });
  }

  function resetMatch() {
    const current = stateRef.current;
    const fresh = createInitialState();
    fresh.teams = clone(current.teams);
    fresh.format = current.format;
    fresh.goldenPoint = current.goldenPoint;
    fresh.announceMode = current.announceMode;
    fresh.sideChangeMode = current.sideChangeMode;
    fresh.voiceEnabled = current.voiceEnabled;
    fresh.voiceMode = current.voiceMode;
    fresh.apiVoiceEndpoint = current.apiVoiceEndpoint;
    fresh.apiVoiceName = current.apiVoiceName;
    fresh.startingServer = current.startingServer;
    fresh.servingTeam = current.startingServer;
    fresh.tiebreakFirstServer = current.startingServer;
    fresh.remoteBlueKey = current.remoteBlueKey;
    fresh.remoteWhiteKey = current.remoteWhiteKey;
    fresh.remoteUndoKey = current.remoteUndoKey;
    fresh.remoteStatusKey = current.remoteStatusKey;
    fresh.remoteBlueHid = current.remoteBlueHid;
    fresh.remoteWhiteHid = current.remoteWhiteHid;
    fresh.remoteUndoHid = current.remoteUndoHid;
    fresh.remoteStatusHid = current.remoteStatusHid;
    fresh.remoteCaptureTarget = null;
    fresh.lastRemoteKeyCode = current.lastRemoteKeyCode;
    fresh.lastRemoteKeyLabel = current.lastRemoteKeyLabel;
    fresh.hidDeviceName = current.hidDeviceName;
    fresh.hidDeviceConnected = current.hidDeviceConnected;

    commitState(fresh, {
      feedMessages: ["Partido reiniciado."],
    });
  }

  function undoLastPoint() {
    const current = stateRef.current;
    if (!current.history.length) {
      return;
    }

    const previous = clone(current.history[current.history.length - 1]);
    previous.history = current.history.slice(0, -1);
    previous.feed = [createFeedEntry("Ultimo punto deshecho."), ...previous.feed].slice(0, 20);
    stateRef.current = previous;
    setState(previous);
  }

  async function sayMatchStatus(snapshot = stateRef.current) {
    const text = getMatchStatusCall(snapshot);
    await speakText(text, snapshot, audioRef);
  }

  async function awardPointForTeamId(teamId) {
    const current = stateRef.current;
    const currentSetsWon = countSetsWon(current.sets);

    if (current.sets.length === 0 || currentSetsWon[0] === 2 || currentSetsWon[1] === 2) {
      return;
    }

    const transition = applyPointToState(current, teamId);
    const committed = commitState(transition.nextState, {
      feedMessages: transition.effects.feedMessages,
      trackHistory: true,
    });

    await runEffects(transition.effects, committed);
  }

  if (activeScreen === "scoreboard") {
    return (
      <div className="page page-scoreboard">
        <div className="split-scoreboard">
          <button className="scoreboard-settings-button" type="button" onClick={() => setActiveScreen("settings")} aria-label="Abrir configuracion">
            <Settings2 size={20} />
          </button>

          <button className="split-side split-side-blue" type="button" onClick={() => awardPointForTeamId(0)} disabled={matchFinished}>
            <div className="split-score-type">{livePointsLabel}</div>

            {currentServerTeam === leftTeamId ? (
              <div className="serve-ball-marker serve-ball-left" aria-label="Saca lado azul">
                <div className="serve-ball-curve serve-ball-curve-a" />
                <div className="serve-ball-curve serve-ball-curve-b" />
              </div>
            ) : null}

            <div className="split-main-score">{getLivePoints(leftTeamId)}</div>

            <div className="split-side-bottom">
              <div className="split-side-meta">
                <h2 className="split-team-name">{leftTeam.name}</h2>
                <div className="split-team-players">
                  <span>{leftTeam.players[0]}</span>
                  <span>{leftTeam.players[1]}</span>
                </div>
              </div>
            </div>
          </button>

          <div className="split-center-panel">
            <div className="split-center-crown">
              <Trophy size={22} />
            </div>

            <div className="split-center-games">
              <span className="split-mini-label">Juegos</span>
              <div className="split-center-games-score">
                <strong>{currentSet.games[leftTeamId]}</strong>
                <span>-</span>
                <strong>{currentSet.games[rightTeamId]}</strong>
              </div>
            </div>

            <div className="split-center-status">
              <span>{currentSet.superTiebreak ? "Super tie" : `Set ${state.currentSet + 1}`}</span>
              <span>{setRows[state.currentSet]?.durationText ?? "--"}</span>
            </div>

            <div className="split-set-list">
              {setRows.map((setRow) => (
                <div key={setRow.id} className={`split-set-row ${setRow.isCurrent ? "split-set-row-current" : ""}`}>
                  <span>{setRow.label}</span>
                  <strong>{setRow.score}</strong>
                  <span>{setRow.durationText}</span>
                </div>
              ))}
            </div>
          </div>

          <button className="split-side split-side-white" type="button" onClick={() => awardPointForTeamId(1)} disabled={matchFinished}>
            <div className="split-score-type split-score-type-dark">{livePointsLabel}</div>

            {currentServerTeam === rightTeamId ? (
              <div className="serve-ball-marker serve-ball-right" aria-label="Saca lado blanco">
                <div className="serve-ball-curve serve-ball-curve-a" />
                <div className="serve-ball-curve serve-ball-curve-b" />
              </div>
            ) : null}

            <div className="split-main-score split-main-score-dark">{getLivePoints(rightTeamId)}</div>

            <div className="split-side-bottom split-side-bottom-right">
              <div className="split-side-meta split-side-meta-right">
                <h2 className="split-team-name">{rightTeam.name}</h2>
                <div className="split-team-players">
                  <span>{rightTeam.players[0]}</span>
                  <span>{rightTeam.players[1]}</span>
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page page-settings">
      <div className="screen-shell settings-shell">
        <div className="settings-topbar">
          <div>
            <div className="title-row">
              <Users size={22} />
              <h1>Configuracion</h1>
            </div>
            <p className="scoreboard-copy">Desde aqui ajustas equipos, formato, saque inicial, voz y control remoto.</p>
          </div>

          <div className="settings-topbar-actions">
            <div className="badge-row">
              <span className="badge">
                <CircleDot size={14} />
                Servidor: {state.teams[currentServerTeam].name}
              </span>
              <span className="badge">
                <TimerReset size={14} />
                {displayTime}
              </span>
            </div>

            <button className="secondary-button nav-button" type="button" onClick={() => setActiveScreen("scoreboard")}>
              <ArrowLeft size={16} />
              Volver al marcador
            </button>
          </div>
        </div>

        <div className="settings-layout">
          <div className="settings-main-column">
            <Card className="settings-screen-card">
              <div className="section-header">
                <Play size={18} />
                <h2>Controles del partido</h2>
              </div>

              <div className="toolbar">
                <button className="primary-button" type="button" onClick={startMatch} disabled={state.matchStarted || matchFinished}>
                  <Play size={16} />
                  Empezar partido
                </button>

                <button className="secondary-button" type="button" onClick={toggleLive} disabled={!state.matchStarted || matchFinished}>
                  {state.isLive ? <Pause size={16} /> : <Play size={16} />}
                  {state.isLive ? "Pausar" : "Reanudar"}
                </button>

                <button className="secondary-button" type="button" onClick={toggleVoice}>
                  <Volume2 size={16} />
                  {state.voiceEnabled ? "Desactivar voz" : "Activar voz"}
                </button>

                <button className="secondary-button" type="button" onClick={() => sayMatchStatus()}>
                  <RefreshCw size={16} />
                  Cantar marcador
                </button>

                <button className="secondary-button" type="button" onClick={undoLastPoint} disabled={!state.history.length}>
                  <Undo2 size={16} />
                  Deshacer
                </button>

                <button className="secondary-button" type="button" onClick={resetMatch}>
                  <RotateCcw size={16} />
                  Reiniciar
                </button>
              </div>
            </Card>

            <Card className="settings-screen-card">
              <div className="section-header">
                <Users size={18} />
                <h2>Configuracion del partido</h2>
              </div>

            <div className="settings-grid">
              <div className="settings-block">
                <h3>Equipos</h3>
                {[0, 1].map((teamId) => (
                  <div className="settings-panel" key={`team-settings-${teamId}`}>
                    <div className="settings-panel-title">{teamId === 0 ? "Equipo azul" : "Equipo blanco"}</div>
                    <input
                      value={state.teams[teamId].name}
                      onChange={(event) => updateTeamName(teamId, event.target.value)}
                      placeholder="Nombre del equipo"
                    />
                    <input
                      value={state.teams[teamId].players[0]}
                      onChange={(event) => updatePlayer(teamId, 0, event.target.value)}
                      placeholder="Jugador 1"
                    />
                    <input
                      value={state.teams[teamId].players[1]}
                      onChange={(event) => updatePlayer(teamId, 1, event.target.value)}
                      placeholder="Jugador 2"
                    />
                  </div>
                ))}
              </div>

              <div className="settings-block">
                <h3>Partido</h3>
                <div className="settings-panel">
                  <div className="settings-label">Formato</div>
                  <div className="choice-stack">
                    {Object.entries(MATCH_FORMATS).map(([formatKey, formatValue]) => (
                      <button
                        key={formatKey}
                        className={`choice-button ${state.format === formatKey ? "choice-button-active" : ""}`}
                        type="button"
                        onClick={() => updateFormat(formatKey)}
                      >
                        {formatValue.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="settings-panel">
                  <div className="settings-label">40 iguales</div>
                  <div className="toggle-row">
                    <button
                      className={`choice-button compact ${state.goldenPoint ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateSimpleSetting("goldenPoint", true)}
                    >
                      Punto de oro
                    </button>
                    <button
                      className={`choice-button compact ${!state.goldenPoint ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateSimpleSetting("goldenPoint", false)}
                    >
                      Ventaja
                    </button>
                  </div>
                </div>

                <div className="settings-panel">
                  <div className="settings-label">Locucion</div>
                  <div className="toggle-row">
                    <button
                      className={`choice-button compact ${state.announceMode === "team" ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateSimpleSetting("announceMode", "team")}
                    >
                      Por equipo
                    </button>
                    <button
                      className={`choice-button compact ${state.announceMode === "players" ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateSimpleSetting("announceMode", "players")}
                    >
                      Por jugadores
                    </button>
                  </div>
                </div>

                <div className="settings-panel">
                  <div className="settings-label">Cambio de lado</div>
                  <div className="toggle-row">
                    <button
                      className={`choice-button compact ${state.sideChangeMode === "set" ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateSimpleSetting("sideChangeMode", "set")}
                    >
                      Por set
                    </button>
                    <button
                      className={`choice-button compact ${state.sideChangeMode === "games" ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateSimpleSetting("sideChangeMode", "games")}
                    >
                      Juegos impares
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-block">
                <h3>Saque inicial</h3>
                <div className="settings-panel">
                  <div className="settings-label">Seleccion manual antes de empezar</div>
                  <div className="toggle-row">
                    <button
                      className={`choice-button compact ${state.startingServer === 0 ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => chooseInitialServer(0)}
                      disabled={state.matchStarted}
                    >
                      Azul: {state.teams[0].name}
                    </button>
                    <button
                      className={`choice-button compact ${state.startingServer === 1 ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => chooseInitialServer(1)}
                      disabled={state.matchStarted}
                    >
                      Blanco: {state.teams[1].name}
                    </button>
                  </div>
                </div>

                <div className="settings-panel">
                  <div className="settings-label">Motor de voz</div>
                  <div className="toggle-row">
                    <button
                      className={`choice-button compact ${state.voiceMode === "browser" ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateVoiceMode("browser")}
                    >
                      Navegador
                    </button>
                    <button
                      className={`choice-button compact ${state.voiceMode === "api" ? "choice-button-active" : ""}`}
                      type="button"
                      onClick={() => updateVoiceMode("api")}
                    >
                      API externa
                    </button>
                  </div>
                  <input
                    value={state.apiVoiceEndpoint}
                    onChange={(event) => updateVoiceSetting("apiVoiceEndpoint", event.target.value)}
                    placeholder="http://localhost:3001/api/tts"
                  />
                  <input
                    value={state.apiVoiceName}
                    onChange={(event) => updateVoiceSetting("apiVoiceName", event.target.value)}
                    placeholder="alloy"
                  />
                </div>
              </div>

              <div className="settings-block">
                <h3>Remoto y teclado</h3>
                <div className="settings-panel">
                  <div className="settings-label">Conexion Bluetooth/HID</div>
                  <div className="remote-line">
                    Si tu pulsador entra como teclado, no hace falta conectarlo aqui. Si tu mando es HID compatible, puedes enlazarlo y asignar sus botones.
                  </div>
                  <div className="rule-chip-row">
                    <span className="rule-chip">{hidSupported ? "WebHID disponible" : "WebHID no disponible"}</span>
                    <span className="rule-chip">Mando: {state.hidDeviceName || "Sin conectar"}</span>
                    <span className="rule-chip">{state.hidDeviceConnected ? "Conectado" : "Desconectado"}</span>
                  </div>
                  <div className="toggle-row">
                    <button className="choice-button" type="button" onClick={connectBluetoothRemote} disabled={!hidSupported}>
                      <Bluetooth size={16} />
                      Conectar mando Bluetooth
                    </button>
                    <button className="secondary-button" type="button" onClick={disconnectBluetoothRemote} disabled={!state.hidDeviceConnected}>
                      Desconectar mando
                    </button>
                  </div>
                  {!hidSupported ? (
                    <div className="remote-line">
                      En este navegador seguira funcionando la opcion por teclas del pulsador, pero no la conexion HID directa.
                    </div>
                  ) : null}
                </div>

                <div className="settings-panel">
                  <div className="remote-line">1 pulsacion rapida: punto para el lado azul visible.</div>
                  <div className="remote-line">2 pulsaciones rapidas: punto para el lado blanco visible.</div>
                  <div className="remote-line">3 pulsaciones rapidas: deshacer ultimo punto.</div>
                  <div className="remote-line">4 pulsaciones rapidas: cantar marcador.</div>
                  <div className="remote-line">Simulacion actual: barra espaciadora varias veces seguidas.</div>
                </div>

                <div className="settings-panel">
                  <div className="settings-label">Prueba de pulsador</div>
                  <div className="remote-line">Pulsa un boton del mando con esta pantalla abierta. Si entra como teclado o como Bluetooth HID, aqui veremos la ultima senal.</div>
                  <div className="rule-chip-row">
                    <span className="rule-chip">Ultima senal: {state.lastRemoteKeyLabel || "Sin detectar"}</span>
                    <span className="rule-chip">Codigo: {state.lastRemoteKeyCode || "--"}</span>
                  </div>
                  {state.remoteCaptureTarget ? <div className="remote-line">Esperando una pulsacion para: {state.remoteCaptureTarget}.</div> : null}
                </div>

                <div className="settings-panel">
                  <div className="settings-label">Asignacion de botones</div>
                  <div className="choice-stack">
                    <button className="choice-button" type="button" onClick={() => startRemoteKeyCapture("azul")}>
                      Azul: {getRemoteBindingLabel(state.remoteBlueKey, state.remoteBlueHid)}
                    </button>
                    <button className="choice-button" type="button" onClick={() => startRemoteKeyCapture("blanco")}>
                      Blanco: {getRemoteBindingLabel(state.remoteWhiteKey, state.remoteWhiteHid)}
                    </button>
                    <button className="choice-button" type="button" onClick={() => startRemoteKeyCapture("deshacer")}>
                      Deshacer: {getRemoteBindingLabel(state.remoteUndoKey, state.remoteUndoHid)}
                    </button>
                    <button className="choice-button" type="button" onClick={() => startRemoteKeyCapture("marcador")}>
                      Marcador: {getRemoteBindingLabel(state.remoteStatusKey, state.remoteStatusHid)}
                    </button>
                  </div>
                  <div className="rule-chip-row">
                    <span className="rule-chip">Azul HID: {state.remoteBlueHid ? "Asignado" : "No"}</span>
                    <span className="rule-chip">Blanco HID: {state.remoteWhiteHid ? "Asignado" : "No"}</span>
                    <span className="rule-chip">Deshacer HID: {state.remoteUndoHid ? "Asignado" : "No"}</span>
                    <span className="rule-chip">Marcador HID: {state.remoteStatusHid ? "Asignado" : "No"}</span>
                  </div>
                  <div className="toggle-row">
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteBlueKey", "azul")}>
                      Borrar azul
                    </button>
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteWhiteKey", "blanco")}>
                      Borrar blanco
                    </button>
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteUndoKey", "deshacer")}>
                      Borrar deshacer
                    </button>
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteStatusKey", "marcador")}>
                      Borrar marcador
                    </button>
                  </div>
                  <div className="toggle-row">
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteBlueHid", "azul Bluetooth")}>
                      Borrar azul HID
                    </button>
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteWhiteHid", "blanco Bluetooth")}>
                      Borrar blanco HID
                    </button>
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteUndoHid", "deshacer Bluetooth")}>
                      Borrar deshacer HID
                    </button>
                    <button className="secondary-button" type="button" onClick={() => clearRemoteKey("remoteStatusHid", "marcador Bluetooth")}>
                      Borrar marcador HID
                    </button>
                  </div>
                </div>

                <div className="settings-panel">
                  <div className="settings-label">Reglas activas</div>
                  <div className="rule-chip-row">
                    <span className="rule-chip">{MATCH_FORMATS[state.format].label}</span>
                    <span className="rule-chip">{state.goldenPoint ? "Punto de oro" : "Ventaja"}</span>
                    <span className="rule-chip">
                      Cambio de lado {state.sideChangeMode === "set" ? "por set" : "por juegos impares"}
                    </span>
                    <span className="rule-chip">Saque actual: {state.teams[currentServerTeam].name}</span>
                  </div>
                </div>
              </div>
            </div>
          </Card>
          </div>

          <div className="settings-side-column">
            <Card>
              <div className="section-header">
                <Download size={18} />
                <h2>Instalar app</h2>
              </div>

              <div className="settings-panel install-panel">
                <div className="remote-line">La app ya queda preparada como PWA para abrirse en pantalla completa y en horizontal.</div>
                <div className="rule-chip-row">
                  <span className="rule-chip">{isStandalone ? "App instalada" : "Modo navegador"}</span>
                  <span className="rule-chip">{secureInstallContext ? "Contexto seguro" : "Hace falta HTTPS"}</span>
                </div>

                {installReady && !isStandalone ? (
                  <button className="primary-button" type="button" onClick={installPwa}>
                    <Download size={16} />
                    Instalar ahora
                  </button>
                ) : null}

                {iosDevice && !isStandalone ? (
                  <div className="remote-line">En iPhone: abre la web en Safari y usa Compartir, luego Anadir a pantalla de inicio.</div>
                ) : null}

                {!secureInstallContext ? (
                  <div className="remote-line">Para instalarla en tu movil hace falta abrirla con HTTPS. En local con la IP del WiFi seguira funcionando, pero no saldra la instalacion.</div>
                ) : null}

                {!installReady && secureInstallContext && !iosDevice && !isStandalone ? (
                  <div className="remote-line">Cuando la abras desde una URL segura y el navegador la considere instalable, aqui aparecera el boton de instalacion.</div>
                ) : null}
              </div>
            </Card>

            <Card>
              <div className="section-header">
                <RefreshCw size={18} />
                <h2>Feed del partido</h2>
              </div>

              <div className="feed-list">
                {state.feed.map((item, index) => (
                  <div className="feed-item" key={`${item.time}-${index}`}>
                    <div className="feed-time">{item.time}</div>
                    <div>{item.text}</div>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <div className="section-header">
                <CircleDot size={18} />
                <h2>Estado actual</h2>
              </div>

              <div className="status-grid">
                <div className="status-box">
                  <span className="status-label">Servidor</span>
                  <strong>{state.teams[currentServerTeam].name}</strong>
                </div>
                <div className="status-box">
                  <span className="status-label">Sets</span>
                  <strong>
                    {setsWon[0]} - {setsWon[1]}
                  </strong>
                </div>
                <div className="status-box">
                  <span className="status-label">Juegos</span>
                  <strong>
                    {currentSet.games[0]} - {currentSet.games[1]}
                  </strong>
                </div>
                <div className="status-box">
                  <span className="status-label">Set en curso</span>
                  <strong>{currentSet.superTiebreak ? "Super tie" : `Set ${state.currentSet + 1}`}</strong>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );

}
