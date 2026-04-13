export const POINTS = ["0", "15", "30", "40"];

export const MATCH_FORMATS = {
  standard: {
    label: "3 sets con tercer set normal",
    superTieOnFinalSet: false,
  },
  supertie: {
    label: "3 sets con super tie a 10 si van 1-1",
    superTieOnFinalSet: true,
  },
};

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function opponent(teamId) {
  return teamId === 0 ? 1 : 0;
}

export function createEmptySet(options = {}) {
  const superTiebreak = options.superTiebreak === true;

  return {
    games: [0, 0],
    tiebreak: superTiebreak ? [0, 0] : null,
    superTiebreak,
    durationSeconds: 0,
  };
}

export function createInitialState() {
  return {
    format: "supertie",
    goldenPoint: true,
    announceMode: "team",
    sideChangeMode: "set",
    voiceEnabled: true,
    voiceMode: "browser",
    apiVoiceEndpoint: "http://localhost:3001/api/tts",
    apiVoiceName: "alloy",
    teams: [
      { name: "Azules", players: ["Jugador 1", "Jugador 2"] },
      { name: "Blancos", players: ["Jugador 1", "Jugador 2"] },
    ],
    sides: [0, 1],
    sets: [createEmptySet()],
    currentSet: 0,
    points: [0, 0],
    servingTeam: 0,
    startingServer: 0,
    tiebreakFirstServer: 0,
    tiebreakPointsPlayed: 0,
    remoteBlueKey: "",
    remoteWhiteKey: "",
    remoteUndoKey: "",
    remoteStatusKey: "",
    remoteBlueHid: "",
    remoteWhiteHid: "",
    remoteUndoHid: "",
    remoteStatusHid: "",
    remoteCaptureTarget: null,
    lastRemoteKeyCode: "",
    lastRemoteKeyLabel: "Sin detectar",
    hidDeviceName: "",
    hidDeviceConnected: false,
    matchStarted: false,
    isLive: false,
    elapsedSeconds: 0,
    currentSetElapsed: 0,
    totalGamesPlayed: 0,
    history: [],
    feed: [{ time: new Date().toLocaleTimeString("es-ES"), text: "Panel listo para empezar." }],
  };
}

export function snapshotState(state) {
  const snap = clone(state);
  snap.history = [];
  return snap;
}

export function formatDuration(seconds) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return `${minutes}'`;
}

export function getVisibleTeamId(state, sideIndex) {
  return state.sides[sideIndex];
}

export function getDisplayPoints(points, goldenPoint) {
  const [left, right] = points;

  if (left >= 3 && right >= 3) {
    if (left === right) {
      return ["40", "40"];
    }

    if (!goldenPoint) {
      if (left === right + 1) {
        return ["AD", "-"];
      }

      if (right === left + 1) {
        return ["-", "AD"];
      }
    }
  }

  return [POINTS[left] ?? "40", POINTS[right] ?? "40"];
}

export function hasWonGame(points, teamId, goldenPoint) {
  const own = points[teamId];
  const rival = points[opponent(teamId)];

  if (goldenPoint && own >= 4 && rival >= 3) {
    return own === rival + 1;
  }

  return own >= 4 && own - rival >= 2;
}

export function isTiebreakScore(games) {
  return games[0] === 6 && games[1] === 6;
}

export function isTiebreakActive(setData) {
  return setData.superTiebreak || setData.tiebreak !== null || isTiebreakScore(setData.games);
}

export function hasWonTiebreak(tiebreakPoints, teamId, target = 7) {
  const own = tiebreakPoints[teamId];
  const rival = tiebreakPoints[opponent(teamId)];
  return own >= target && own - rival >= 2;
}

export function hasWonSet(games, teamId) {
  const own = games[teamId];
  const rival = games[opponent(teamId)];

  if (own >= 6 && own - rival >= 2) {
    return true;
  }

  return own === 7 && rival >= 5;
}

export function getTiebreakServer(firstServer, pointsPlayed) {
  if (pointsPlayed === 0) {
    return firstServer;
  }

  const block = Math.floor((pointsPlayed - 1) / 2);
  return block % 2 === 0 ? opponent(firstServer) : firstServer;
}

export function countSetsWon(sets) {
  const won = [0, 0];

  sets.forEach((setItem) => {
    if (setItem.superTiebreak) {
      if (setItem.tiebreak && hasWonTiebreak(setItem.tiebreak, 0, 10)) {
        won[0] += 1;
      } else if (setItem.tiebreak && hasWonTiebreak(setItem.tiebreak, 1, 10)) {
        won[1] += 1;
      }
      return;
    }

    if (hasWonSet(setItem.games, 0)) {
      won[0] += 1;
    } else if (hasWonSet(setItem.games, 1)) {
      won[1] += 1;
    }
  });

  return won;
}

export function getAnnounceName(state, teamId) {
  const team = state.teams[teamId];

  if (state.announceMode === "players") {
    return `${team.players[0]} y ${team.players[1]}`;
  }

  return `equipo ${team.name}`;
}

function orderByServer(state, values) {
  const serverTeam = getCurrentServerTeam(state);
  return serverTeam === 0 ? values : [values[1], values[0]];
}

function formatOrderedScore(state, values) {
  const ordered = orderByServer(state, values);
  return `${ordered[0]}-${ordered[1]}`;
}

function orderByWinner(values, winnerTeam) {
  return winnerTeam === 0 ? values : [values[1], values[0]];
}

function formatWinnerFirstScore(values, winnerTeam) {
  const ordered = orderByWinner(values, winnerTeam);
  return `${ordered[0]}-${ordered[1]}`;
}

export function formatPointCall(state, points) {
  const [left, right] = points;
  const leftName = getAnnounceName(state, 0);
  const rightName = getAnnounceName(state, 1);

  if (left >= 3 && right >= 3) {
    if (left === right && state.goldenPoint) {
      return "40 iguales. Punto de oro.";
    }

    if (left === right) {
      return "40 iguales.";
    }

    if (!state.goldenPoint) {
      if (left === right + 1) {
        return `Ventaja ${leftName}.`;
      }

      if (right === left + 1) {
        return `Ventaja ${rightName}.`;
      }
    }
  }

  const labels = getDisplayPoints(points, state.goldenPoint);
  const orderedLabels = orderByServer(state, labels);

  if (orderedLabels[0] === orderedLabels[1]) {
    return `${orderedLabels[0]} iguales.`;
  }

  return `${orderedLabels[0]}-${orderedLabels[1]}.`;
}

export function formatGamesCall(state, games, winnerTeam) {
  return `Juego para ${getAnnounceName(state, winnerTeam)}. ${formatWinnerFirstScore(games, winnerTeam)}.`;
}

export function formatSetCall(state, setItem, winnerTeam) {
  return `Set para ${getAnnounceName(state, winnerTeam)}. ${formatWinnerFirstScore(setItem.games, winnerTeam)}.`;
}

export function formatSuperTieCall(state, setItem, winnerTeam) {
  return `Super tie para ${getAnnounceName(state, winnerTeam)}. ${formatWinnerFirstScore(setItem.tiebreak, winnerTeam)}.`;
}

export function formatMatchCall(state, winnerTeam) {
  return `Partido finalizado. Ganan ${getAnnounceName(state, winnerTeam)}.`;
}

export function getCurrentServerTeam(state) {
  const currentSet = state.sets[state.currentSet];

  if (!currentSet) {
    return state.servingTeam;
  }

  if (isTiebreakActive(currentSet)) {
    return getTiebreakServer(state.tiebreakFirstServer, state.tiebreakPointsPlayed);
  }

  return state.servingTeam;
}

export function getSetDisplayScore(setItem) {
  if (setItem.superTiebreak) {
    const left = setItem.tiebreak ? setItem.tiebreak[0] : 0;
    const right = setItem.tiebreak ? setItem.tiebreak[1] : 0;
    return `${left}-${right}`;
  }

  return `${setItem.games[0]}-${setItem.games[1]}`;
}

export function getMatchStatusCall(state) {
  const currentSet = state.sets[state.currentSet];
  const setsWon = countSetsWon(state.sets);
  const serverName = getAnnounceName(state, getCurrentServerTeam(state));
  const orderedSets = formatOrderedScore(state, setsWon);
  const orderedGames = formatOrderedScore(state, currentSet.games);

  if (currentSet.superTiebreak) {
    const tiebreakPoints = currentSet.tiebreak || [0, 0];
    return `Marcador actual. Sets ${orderedSets}. Super tie ${formatOrderedScore(state, tiebreakPoints)}. Saca ${serverName}.`;
  }

  if (isTiebreakActive(currentSet)) {
    const tiebreakPoints = currentSet.tiebreak || [0, 0];
    return `Marcador actual. Sets ${orderedSets}. Juegos ${orderedGames}. Tie-break ${formatOrderedScore(state, tiebreakPoints)}. Saca ${serverName}.`;
  }

  return `Marcador actual. Sets ${orderedSets}. Juegos ${orderedGames}. Puntos ${formatPointCall(state, state.points)} Saca ${serverName}.`;
}

function swapSides(nextState) {
  nextState.sides = [nextState.sides[1], nextState.sides[0]];
}

function finishSet(nextState, winnerTeam, effects) {
  const currentSet = nextState.sets[nextState.currentSet];
  currentSet.durationSeconds = nextState.currentSetElapsed;
  nextState.currentSetElapsed = 0;

  if (currentSet.superTiebreak) {
    effects.feedMessages.push(
      `Super tie para ${getAnnounceName(nextState, winnerTeam)} (${currentSet.tiebreak[0]}-${currentSet.tiebreak[1]}).`,
    );
    effects.spoken.push(formatSuperTieCall(nextState, currentSet, winnerTeam));
  } else {
    effects.feedMessages.push(
      `Set para ${getAnnounceName(nextState, winnerTeam)} (${currentSet.games[0]}-${currentSet.games[1]}).`,
    );
    effects.spoken.push(formatSetCall(nextState, currentSet, winnerTeam));
  }

  effects.crowd.push("clap");

  const wonSets = countSetsWon(nextState.sets);
  const matchFinished = wonSets[0] === 2 || wonSets[1] === 2;

  if (matchFinished) {
    nextState.isLive = false;
    effects.feedMessages.push(formatMatchCall(nextState, winnerTeam));
    effects.spoken.push(formatMatchCall(nextState, winnerTeam));
    effects.crowd.push("ovation");
    return;
  }

  const needsSuperTie = nextState.format === "supertie" && wonSets[0] === 1 && wonSets[1] === 1 && nextState.currentSet === 1;
  const nextSet = createEmptySet({ superTiebreak: needsSuperTie });

  nextState.sets.push(nextSet);
  nextState.currentSet += 1;
  nextState.points = [0, 0];
  nextState.tiebreakPointsPlayed = 0;
  nextState.tiebreakFirstServer = nextState.servingTeam;

  if (nextState.sideChangeMode === "set") {
    swapSides(nextState);
  }

  if (needsSuperTie) {
    effects.feedMessages.push("Empieza el super tie a 10.");
    effects.spoken.push("Empieza el super tie a 10.");
    return;
  }

  effects.feedMessages.push(`Empieza el set ${nextState.currentSet + 1}.`);
}

export function applyPointToState(state, teamId) {
  const nextState = clone(state);
  const effects = {
    feedMessages: [],
    spoken: [],
    crowd: [],
  };

  nextState.matchStarted = true;
  const currentSet = nextState.sets[nextState.currentSet];
  const inTiebreak = isTiebreakActive(currentSet);

  if (inTiebreak) {
    if (currentSet.tiebreak === null) {
      currentSet.tiebreak = [0, 0];
      nextState.tiebreakFirstServer = nextState.servingTeam;
      nextState.tiebreakPointsPlayed = 0;
    }

    currentSet.tiebreak[teamId] += 1;
    nextState.tiebreakPointsPlayed = currentSet.tiebreak[0] + currentSet.tiebreak[1];
    effects.feedMessages.push(
      `Punto de ${getAnnounceName(nextState, teamId)} en ${currentSet.superTiebreak ? "super tie" : "tie-break"}.`,
    );

    const target = currentSet.superTiebreak ? 10 : 7;
    if (!hasWonTiebreak(currentSet.tiebreak, teamId, target)) {
      effects.spoken.push(`${formatOrderedScore(nextState, currentSet.tiebreak)}.`);
      return { nextState, effects };
    }

    if (!currentSet.superTiebreak) {
      currentSet.games[teamId] += 1;
      nextState.servingTeam = opponent(nextState.tiebreakFirstServer);
      nextState.tiebreakPointsPlayed = 0;
    }

    finishSet(nextState, teamId, effects);
    return { nextState, effects };
  }

  nextState.points[teamId] += 1;

  if (!hasWonGame(nextState.points, teamId, nextState.goldenPoint)) {
    effects.feedMessages.push(`Punto de ${getAnnounceName(nextState, teamId)}.`);
    effects.spoken.push(formatPointCall(nextState, nextState.points));
    return { nextState, effects };
  }

  currentSet.games[teamId] += 1;
  nextState.points = [0, 0];
  nextState.totalGamesPlayed += 1;
  nextState.servingTeam = opponent(nextState.servingTeam);

  if (nextState.sideChangeMode === "games" && nextState.totalGamesPlayed % 2 === 1) {
    swapSides(nextState);
  }

  effects.feedMessages.push(
    `Juego para ${getAnnounceName(nextState, teamId)} (${currentSet.games[0]}-${currentSet.games[1]}).`,
  );

  if (hasWonSet(currentSet.games, teamId)) {
    finishSet(nextState, teamId, effects);
    return { nextState, effects };
  }

  effects.spoken.push(formatGamesCall(nextState, currentSet.games, teamId));

  if (isTiebreakScore(currentSet.games)) {
    nextState.tiebreakFirstServer = nextState.servingTeam;
    nextState.tiebreakPointsPlayed = 0;
    effects.feedMessages.push("Empieza el tie-break.");
    effects.spoken.push("Empieza el tie-break.");
    return { nextState, effects };
  }

  effects.spoken.push(`Saca ${getAnnounceName(nextState, nextState.servingTeam)}.`);
  return { nextState, effects };
}
