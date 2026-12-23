'use strict';
const byId = id => document.getElementById(id);
let text = translations['zh-CN'];
const sideName = (side, copy = text) => side === 1 ? copy.green : copy.red;
const coord = index => String.fromCharCode(65 + index % 9) + (9 - Math.floor(index / 9));
const icons = {
  sound:'M4 10h4l5-4v16l-5-4H4z M17 10l5 7m0-7-5 7',
  volume:'M4 10h4l5-4v16l-5-4H4z M17 9q5 5 0 10m3-13q8 8 0 16',
  book:'M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1z M12 6v15',
  globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M3 12h18 M12 3c5 5 5 13 0 18-5-5-5-13 0-18z',
  grid:'M3 3h18v18H3z M9 3v18m6-18v18M3 9h18M3 15h18',
  undo:'M9 4 3 10l6 5M4 10h10q7 0 6 9',
  reset:'M4 4v6h6M5 9a8 8 0 1 1 0 7',
  players:'M13 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM3 20v-2a7 7 0 0 1 14 0v2M17 5q5 2 1 6m1 3q3 1 3 5',
  list:'M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1',
  sprout:'M12 21v-8M12 16Q3 16 3 7q9 0 9 9zM12 13q0-9 9-9 0 9-9 9z'
};
function icon(name) { return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="'+icons[name]+'"/></svg>'; }
document.querySelectorAll('[data-icon]').forEach(element => element.innerHTML = icon(element.dataset.icon));
Ink.emblem(byId('logo'), '#2f513d');
const stamp = document.createElement('canvas');
stamp.width = stamp.height = 80;
Ink.emblem(stamp, '#f2ebcd');
document.documentElement.style.setProperty('--symbol','url('+stamp.toDataURL()+')');
document.querySelector('.letters').innerHTML = [...'ABCDEFGHI'].map(label=>'<span>'+label+'</span>').join('');
document.querySelector('.numbers').innerHTML = [...'987654321'].map(label=>'<span>'+label+'</span>').join('');
const piece = (side, flipped = false) => '<span class="piece '+(side === 2 ? 'red' : '')+(flipped ? ' flipped' : '')+'" aria-hidden="true"></span>';
let state = Game.initial();
const selfPlayMode = 3;
let matchMode = 0, playbackState = 'playing', computerTimer = null;
let searchWorker = null, workerURL = null;
function cancelComputer() {
  clearTimeout(computerTimer);
  if (searchWorker) searchWorker.terminate();
  searchWorker = null;
}
function isComputerSide(side) { return matchMode === selfPlayMode || matchMode === side; }
function computerTurn() { return !state.winner && isComputerSide(state.turn); }
function shouldComputerMove() { return computerTurn() && playbackState === 'playing' && !byId('modal').open; }
function scheduleComputer() {
  cancelComputer();
  if (!shouldComputerMove()) return;
  computerTimer = setTimeout(() => {
    const position = state;
    function finish(move) {
      if (state !== position || !shouldComputerMove() || !move) return;
      const next = Game.play(state, move.source, move.dest);
      if (next) commitMove(move.source, move.dest, next);
    }
    try {
      if (!workerURL) {
        const script = [createGame.toString(), createComputer.toString(),
          'const engine = createComputer(createGame());',
          'onmessage = event => { const move = engine.choose(event.data); postMessage({source:move.source,dest:move.dest}); };'
        ].join('\n');
        workerURL = URL.createObjectURL(new Blob([script], {type:'text/javascript'}));
      }
      const worker = new Worker(workerURL);
      searchWorker = worker;
      worker.onmessage = event => {
        if (searchWorker !== worker) return;
        cancelComputer();
        finish(event.data);
      };
      worker.onerror = () => {
        if (searchWorker !== worker) return;
        cancelComputer();
        finish(Computer.choose(position, 320));
      };
      worker.postMessage(position);
    } catch {
      cancelComputer();
      finish(Computer.choose(position, 320));
    }
  }, 280);
}
let history = [], selected = null, sound = false, audio = null;
let feedbackKey = null;
const squares = Array.from({length:81}, (_,index) => {
  const square = document.createElement('button');
  if (Game.nutrientArea.includes(index)) {
    square.dataset.nutrientZone = index === Game.center ? 'center' : 'ring';
  }
  square.onclick = () => clickSquare(index);
  byId('board').append(square);
  return square;
});
function nutrientStatus(copy) {
  if (state.sealed) return copy.firstBlocked;
  const untilFirst = Game.nutrientStep - state.step;
  if (state.winner && (untilFirst > 0 || (untilFirst === 0 && !state.pulse))) return copy.endedBeforeDrop;
  if (untilFirst > 0) return copy.dropTiming(untilFirst / 2);
  const owner = sideName(state.owner, copy);
  if (state.variant !== 'double') return state.owner ? copy.claimed(owner) : copy.available;
  const first = state.firstBlocked ? copy.firstBlocked : state.owner ? copy.firstClaimed(owner) : copy.firstAvailable;
  if (state.secondOwner === 0) return first+' · '+copy.secondAvailable;
  if (state.secondOwner) return first+' · '+copy.secondClaimed(sideName(state.secondOwner, copy));
  if (state.secondBlocked) return first+' · '+copy.secondBlocked;
  if (state.step >= Game.secondNutrientStep) return first+' · '+copy.noRefill;
  const untilRefill = Game.secondNutrientStep - state.step;
  return state.winner ? first : first+' · '+copy.refillTiming(untilRefill / 2);
}
function turnTitle(copy) {
  if (playbackState === 'ready') return copy.greenFirst;
  const side = sideName(state.turn, copy);
  if (state.winner) return copy.wins(side);
  return state.deploying ? copy.toDeploy(side) : copy.toMove(side);
}
function turnPrompt(copy) {
  if (playbackState === 'ready') return copy.readyPrompt;
  if (computerTurn()) {
    if (playbackState === 'paused') return copy.pausedPrompt;
    return state.deploying ? copy.deployingPrompt : copy.thinkingPrompt;
  }
  if (feedbackKey) return copy[feedbackKey];
  if (state.winner) return state.winReason === 'noMoves' ? copy.noMoves(sideName(3 - state.winner, copy)) : copy.reachedRank;
  if (state.deploying) return copy.deployBonus;
  return selected !== null ? copy.chooseTarget : copy.choosePiece;
}
function renderBilingualText(id, format) {
  const element = byId(id);
  const label = document.createElement('span');
  label.textContent = format(text);
  element.replaceChildren(label);
  element.dataset.alternate = format(translations[languageButton.lang]);
}
function nutrientEvent(before, after) {
  if (after.pulse) {
    const notes = [after.step === Game.nutrientStep ? text.firstDrop : text.secondDrop];
    if (after.pulse.killed) notes.push(text.flipCount(after.pulse.killed));
    if (after.pulse.removed) notes.push(text.clearCount(after.pulse.removed));
    if (after.cells[Game.center]) notes.push(text.dropBlocked);
    return notes.join(' · ');
  }
  if (after.deploying) return before.secondOwner === 0 ? text.tookSecond : text.tookFirst;
  if (after.variant === 'double' && !after.winner &&
      after.step === Game.secondNutrientStep && before.step < after.step) {
    return text.skippedUnclaimed;
  }
  return '';
}
function renderEntry(entry, index) {
  const {before, after, source, dest} = entry;
  const side = sideName(before.turn);
  const action = source === null ? text.deployed(side) : text.moved(side);
  const converted = after.changed.length ? ' · '+text.converted(after.changed.length) : '';
  const note = nutrientEvent(before, after);
  const path = (source === null ? '＋' : coord(source)+' → ')+coord(dest);
  return '<div class="entry"><time>'+String(index+1).padStart(2,'0')+'</time><b class="dot '+(before.turn===2?'red':'')+'"></b><span>'+action+converted+(note?'<small class="entry-note">'+note+'</small>':'')+'</span><strong>'+path+'</strong></div>';
}
function render(feedback = null) {
  feedbackKey = feedback;
  const watching = matchMode === selfPlayMode;
  const options = !watching && (selected !== null || state.deploying) ? Game.targets(state, selected) : [];
  const last = history[history.length - 1];
  squares.forEach((square, index) => {
    const side = state.cells[index];
    square.disabled = watching;
    square.className = ['cell',index % 2 ? 'alt' : '',index === selected ? 'chosen' : '',
      options.includes(index) ? 'legal' : '',last?.dest === index ? 'last' : ''].join(' ');
    const nutrient = index === Game.center && Game.nutrientAvailable(state);
    const zone = square.dataset.nutrientZone;
    const labels = [coord(index), side ? sideName(side) : text.emptySquare];
    if (state.flipped[index]) labels.push(text.flipped);
    if (zone) labels.push(zone === 'center' ? text.zoneCenter : text.zoneRing);
    if (nutrient) labels.push(text.availableHere);
    if (options.includes(index)) labels.push(text.legalTarget);
    square.innerHTML = side ? piece(side,state.flipped[index]) : nutrient ? '<span class="seed"></span>' : '';
    square.setAttribute('aria-label',labels.join(' '));
    square.setAttribute('aria-pressed',String(index===selected));
  });
  byId('turn').classList.toggle('redturn',state.turn===2);
  Ink.renderArt(state.turn);
  byId('turnlabel').textContent = state.winner ? text.gameOver : watching ? text.aiMatch :
    matchMode ? (computerTurn() ? text.computerTurn : text.yourTurn) : text.currentTurn;
  renderBilingualText('current', turnTitle);
  renderBilingualText('prompt', turnPrompt);
  byId('round').textContent = text.round(1+Math.floor((state.step-(state.winner?1:0))/2));
  byId('players').innerHTML = [1,2].map(player => {
    const count = state.cells.filter(value => value === player).length;
    const controller = matchMode ? '<span class="controller">'+(isComputerSide(player)?text.computer:text.you)+'</span>' : '';
    return '<div class="player '+(state.turn===player?'active ':'')+(player===2?'rp':'')+'"><div>'+piece(player)+'<b>'+sideName(player)+'</b>'+controller+'</div><span class="count">'+count+'<small>'+text.pieceUnit(count)+'</small></span></div>';
  }).join('');
  renderBilingualText('claim', nutrientStatus);
  byId('moves').textContent = text.entries(history.length);
  byId('log').innerHTML = history.length ? history.map(renderEntry).reverse().join('') : '<div class="empty"><i>'+icon('sprout')+'</i>'+text.emptyLog+'</div>';
  byId('undo').hidden = watching;
  byId('undo').disabled = watching || !history.some(entry => !isComputerSide(entry.before.turn));
  const playback = byId('playback');
  playback.hidden = !watching;
  playback.disabled = Boolean(state.winner);
  playback.textContent = text.playback[playbackState];
  if (state.winner) renderResult(last.dest);
}
function tone() {
  if (!sound) return;
  try {
    audio ||= new AudioContext();
    void audio.resume().catch(()=>{});
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.setValueAtTime(510,audio.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180,audio.currentTime+.09);
    gain.gain.setValueAtTime(.12,audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.13);
    osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(audio.currentTime+.14);
  } catch {}
}
function clickSquare(index) {
  if (state.winner || computerTurn()) return;
  if (state.flipped[index]) {
    render(state.variant === 'double' && Game.nutrientArea.includes(index)
      ? 'flippedInZone' : 'flippedSupport');
    return;
  }
  if (!state.deploying && state.cells[index]===state.turn) {
    if (!Game.movable(state,index)) { render('needsTwo'); return; }
    selected = selected === index ? null : index;
    render(); return;
  }
  if (selected===null && !state.deploying) { render('selectFirst'); return; }
  const next = Game.play(state,selected,index);
  if (!next) {
    render(!state.cells[index] && Game.surroundedAfterMove(state, selected, index)
      ? 'surrounded' : 'unsupported');
    return;
  }
  commitMove(selected, index, next);
}
function renderResult(dest) {
  const winner = sideName(state.winner);
  byId('result').classList.toggle('red-result', state.winner === 2);
  byId('resultPiece').innerHTML = piece(state.winner);
  byId('resultLabel').textContent = text.gameOver+' · '+byId('round').textContent;
  byId('resultTitle').textContent = matchMode && matchMode !== selfPlayMode
    ? (isComputerSide(state.winner) ? text.computerWins : text.youWin) : text.wins(winner);
  byId('resultReason').textContent = state.winReason === 'noMoves'
    ? text.noMovesResult(sideName(3 - state.winner), winner) : text.rankResult(winner, coord(dest));
}
function commitMove(source, dest, next) {
  history.push({before:state, after:next, source, dest});
  state = next; selected = null; tone(); render();
  if (state.winner) {
    byId('result').showModal();
    return;
  }
  scheduleComputer();
}
byId('review').onclick = () => byId('result').close();
byId('rematch').onclick = () => {
  byId('result').close();
  newGame(matchMode, state.variant, 'playing');
};
byId('playback').onclick = () => {
  playbackState = playbackState === 'playing' ? 'paused' : 'playing';
  render(); scheduleComputer();
};
byId('undo').onclick = () => {
  while (history.length) {
    state = history.pop().before;
    if (!isComputerSide(state.turn)) break;
  }
  selected = null; render(); scheduleComputer();
};
function renderSound() {
  const button = byId('sound');
  const label = sound ? text.soundOn : text.soundOff;
  button.querySelector('i').innerHTML = icon(sound ? 'volume' : 'sound');
  button.querySelector('span').textContent = label;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(sound));
  button.title = sound ? text.disableSound : text.enableSound;
}
byId('sound').onclick = () => { sound = !sound; renderSound(); tone(); };
function renderDialog(kind) {
  if (kind === 'rules') {
    const double = state.variant === 'double';
    const book = text.rulebook;
    const sections = [book.setup, book.move, book.convert, book.isolation(double), book.drop(double)];
    if (double) sections.push(book.refill);
    sections.push(book.win);
    byId('dialogTitle').textContent = text.rules+' · '+text[state.variant];
    byId('dialogText').innerHTML = sections.map(([heading, body]) => '<p><b>'+heading+'</b> '+body+'</p>').join('');
    byId('confirm').textContent = text.gotIt;
  } else {
    const copy = text[kind];
    byId('dialogTitle').textContent = copy.title;
    byId('dialogText').innerHTML = '<p>'+copy.body+'</p>';
    byId('confirm').textContent = copy.action;
  }
}
function dialog(kind, onConfirm) {
  cancelComputer();
  renderDialog(kind);
  byId('cancel').hidden = !onConfirm;
  byId('cancel').autofocus = Boolean(onConfirm);
  byId('dialogTitle').autofocus = kind === 'rules';
  byId('confirm').onclick=()=>{byId('modal').close(); if(onConfirm) onConfirm();};
  byId('modal').showModal();
  byId('modal').scrollTop = 0;
}
byId('cancel').onclick = () => byId('modal').close();
function newGame(mode, variant = state.variant, selfPlayStart = 'ready') {
  matchMode = mode;
  playbackState = mode === selfPlayMode ? selfPlayStart : 'playing';
  byId('mode').value = String(mode);
  byId('variant').value = variant;
  state = Game.initial(variant); history = []; selected = null;
  render(); scheduleComputer();
}
function changeSettings() {
  const mode = Number(byId('mode').value);
  const variant = byId('variant').value;
  const beforeStart = matchMode === selfPlayMode ? playbackState === 'ready' : !history.length;
  if (beforeStart || state.winner) { newGame(mode, variant); return; }
  byId('mode').value = String(matchMode);
  byId('variant').value = state.variant;
  dialog('settingsDialog',()=>newGame(mode, variant));
}
byId('mode').onchange = changeSettings;
byId('variant').onchange = changeSettings;
byId('modal').addEventListener('close', scheduleComputer);
byId('restart').onclick = () => dialog('restartDialog',()=>newGame(matchMode));
byId('rules').onclick = () => dialog('rules');

const languageKey = 'myceliumChess.language';
function preferredLanguage() {
  try {
    const saved = localStorage.getItem(languageKey);
    if (saved === 'en' || saved === 'zh-CN') return saved;
  } catch {}
  for (const tag of navigator.languages || [navigator.language]) {
    const language = tag.split('-')[0].toLowerCase();
    if (language === 'en') return 'en';
    if (language === 'zh') return 'zh-CN';
  }
  return 'zh-CN';
}
const languageButton = byId('language');
function applyLanguage(language) {
  text = translations[language];
  document.documentElement.lang = language;
  document.querySelectorAll('[data-i18n]').forEach(element => {
    element.textContent = text[element.dataset.i18n];
  });
  byId('board').setAttribute('aria-label', text.board);
  const otherLanguage = language === 'en' ? 'zh-CN' : 'en';
  const other = translations[otherLanguage];
  languageButton.lang = otherLanguage;
  languageButton.setAttribute('aria-label', other.switchTo);
  languageButton.title = other.switchTo;
  languageButton.querySelector('span').textContent = other.languageName;
  renderSound();
}
languageButton.onclick = () => {
  const language = languageButton.lang;
  applyLanguage(language);
  render(feedbackKey);
  try { localStorage.setItem(languageKey, language); } catch {}
};
applyLanguage(preferredLanguage());
newGame(0, 'single');
