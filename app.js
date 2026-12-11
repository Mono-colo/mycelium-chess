'use strict';
const byId = id => document.getElementById(id);
const names = ['', '青菌方', '赤菌方'];
const coord = index => String.fromCharCode(65 + index % 9) + (9 - Math.floor(index / 9));
const icons = {
  sound:'M4 10h4l5-4v16l-5-4H4z M17 10l5 7m0-7-5 7',
  volume:'M4 10h4l5-4v16l-5-4H4z M17 9q5 5 0 10m3-13q8 8 0 16',
  book:'M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1z M12 6v15',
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
const playbackActions = {ready:'开始对弈', playing:'暂停对弈', paused:'继续对弈'};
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
const squares = Array.from({length:81}, (_,index) => {
  const square = document.createElement('button');
  if (Game.nutrientArea.includes(index)) {
    square.dataset.nutrientZone = index === Game.center ? 'center' : 'ring';
  }
  square.onclick = () => clickSquare(index);
  byId('board').append(square);
  return square;
});
function nutrientStatus() {
  if (state.sealed) return 'E5 已永久封闭';
  if (state.step < Game.nutrientStep) return state.winner ? '首投前终局' : '第 5 回合青菌走完后出现';
  if (state.variant !== 'double') return state.owner ? names[state.owner]+'已领取' : '待争夺';
  const first = state.owner ? '首枚归'+names[state.owner] : '首枚待争夺';
  if (state.secondOwner === 0) return first+' · 第二枚待争夺';
  if (state.secondOwner) return first+' · 第二枚归'+names[state.secondOwner];
  if (state.step >= Game.secondNutrientStep) return first+' · 本局未补投';
  return state.winner ? first : first+' · 第 10 回合末可补投';
}
function nutrientEvent(before, after) {
  if (after.pulse) {
    const event = after.step === Game.nutrientStep ? 'E5 首投' : 'E5 补投';
    const notes = [event];
    if (after.pulse.killed) notes.push('翻面 '+after.pulse.killed+' 枚');
    if (after.pulse.removed) notes.push('清除 '+after.pulse.removed+' 枚');
    if (after.sealed) notes.push('中心封闭');
    return notes.join(' · ');
  }
  if (after.deploying) return before.owner ? '领取第二枚营养点' : '领取首枚营养点';
  if (after.variant === 'double' && !after.sealed && !after.winner &&
      after.step === Game.secondNutrientStep && before.step < after.step) {
    return after.owner ? 'E5 有子，跳过补投' : '首枚尚在，跳过补投';
  }
  return '';
}
function render(feedback) {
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
    const zoneLabel = zone === 'center' ? ' 营养区中心' : zone ? ' 营养区' : '';
    square.innerHTML = side ? piece(side,state.flipped[index]) : nutrient ? '<span class="seed"></span>' : '';
    square.setAttribute('aria-label',coord(index)+' '+(names[side] || '空格')+(state.flipped[index]?' 死子':'')+zoneLabel+(nutrient?' 营养点可领取':'')+(options.includes(index)?' 可落子':''));
    square.setAttribute('aria-pressed',String(index===selected));
  });
  byId('turn').classList.toggle('redturn',state.turn===2);
  Ink.renderArt(state.turn);
  byId('turnlabel').textContent = state.winner ? '对局结束' : watching ? 'AI 对弈' :
    matchMode ? (computerTurn() ? '电脑回合' : '你的回合') : '当前回合';
  byId('current').textContent = names[state.turn]+(state.winner?'获胜':state.deploying?'部署':'行动');
  const resultText = state.winReason === 'noMoves' ? names[3 - state.winner]+'无子可动，判负。' : '已抵达对方底线。';
  byId('prompt').textContent = feedback || (state.winner?resultText:state.deploying?'获得一枚奖励棋子，请选择部署位置。':selected!==null?'点击标记的空格完成移动。':'请选择一枚可移动的己方棋子。');
  byId('round').textContent = '第 '+(1+Math.floor((state.step-(state.winner?1:0))/2))+' 回合';
  if (playbackState === 'ready') {
    byId('current').textContent = '青菌方先行';
    byId('prompt').textContent = '选好营养点规则后，点击「开始对弈」。';
  } else if (computerTurn()) {
    byId('prompt').textContent = playbackState === 'paused' ? '对弈已暂停。' : state.deploying ? '电脑正在部署奖励棋子…' : '电脑正在思考…';
  }
  byId('players').innerHTML = [1,2].map(side => '<div class="player '+(state.turn===side?'active ':'')+(side===2?'rp':'')+'"><div>'+piece(side)+'<b>'+names[side]+'</b>'+(matchMode ? '<span class="controller">'+(isComputerSide(side)?'电脑':'你')+'</span>' : '')+'</div><span class="count">'+state.cells.filter(value=>value===side).length+'<small>枚</small></span></div>').join('');
  byId('claim').textContent = nutrientStatus();
  byId('moves').textContent = history.length+' 条';
  byId('log').innerHTML = history.length ? history.map((entry,index) => '<div class="entry"><time>'+String(index+1).padStart(2,'0')+'</time><b class="dot '+(entry.before.turn===2?'red':'')+'"></b><span>'+names[entry.before.turn]+(entry.source===null?'部署':'移动')+(entry.converted?' · 同化 '+entry.converted+' 枚':'')+(entry.nutrientNote?'<small class="entry-note">'+entry.nutrientNote+'</small>':'')+'</span><strong>'+(entry.source===null?'＋':coord(entry.source)+' → ')+coord(entry.dest)+'</strong></div>').reverse().join('') : '<div class="empty"><i>'+icon('sprout')+'</i>等待第一步落子</div>';
  byId('undo').hidden = watching;
  byId('undo').disabled = watching || !history.some(entry => !isComputerSide(entry.before.turn));
  const playback = byId('playback');
  playback.hidden = !watching;
  playback.disabled = Boolean(state.winner);
  playback.textContent = playbackActions[playbackState];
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
      ? '死子仍可支援己子。营养点投放时，中心九格内已有的死子会被清除。'
      : '这枚死子永久占格，仍计入同色棋子的邻接数。');
    return;
  }
  if (!state.deploying && state.cells[index]===state.turn) {
    if (!Game.movable(state,index)) { render('这枚棋子周围需要至少两枚己方棋子。'); return; }
    selected = selected === index ? null : index;
    render(); return;
  }
  if (selected===null && !state.deploying) { render('请先选择周围有两枚己子的己方棋子。'); return; }
  const next = Game.play(state,selected,index);
  if (!next) {
    render(!state.cells[index] && Game.surroundedAfterMove(state, selected, index)
      ? '同化后落子仍被三面围住，请选择其他位置。'
      : '请选择标记的空格，与己方棋子相邻。');
    return;
  }
  commitMove(selected, index, next);
}
function commitMove(source, dest, next) {
  history.push({before:state, source, dest, converted:next.changed.length, nutrientNote:nutrientEvent(state, next)});
  state = next; selected = null; tone(); render();
  if (state.winner) {
    const winner = names[state.winner];
    byId('result').classList.toggle('red-result', state.winner === 2);
    byId('resultPiece').innerHTML = piece(state.winner);
    byId('resultLabel').textContent = '对局结束 · ' + byId('round').textContent;
    byId('resultTitle').textContent = matchMode && matchMode !== selfPlayMode
      ? (isComputerSide(state.winner) ? '电脑获胜' : '你赢了')
      : winner + '获胜';
    byId('resultReason').textContent = state.winReason === 'noMoves'
      ? names[3 - state.winner] + '已无合法走法，' + winner + '获胜。'
      : winner + '落子 ' + coord(dest) + '，率先抵达对方底线。';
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
byId('sound').onclick = () => {
  sound = !sound;
  byId('sound').innerHTML = '<i>'+icon(sound?'volume':'sound')+'</i><span>音效'+(sound?'开':'关')+'</span>';
  byId('sound').setAttribute('aria-pressed',String(sound)); byId('sound').title = sound?'关闭音效':'开启音效'; tone();
};
function dialog(title,html,action,onConfirm) {
  cancelComputer();
  byId('dialogTitle').textContent=title; byId('dialogText').innerHTML=html;
  byId('confirm').textContent=action; byId('cancel').hidden=!onConfirm; byId('cancel').textContent='取消';
  byId('confirm').onclick=()=>{byId('modal').close(); if(onConfirm) onConfirm();};
  byId('modal').showModal();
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
  dialog('切换对局设置？','<p>切换后将清空当前棋局和行动记录。</p>','确认切换',()=>newGame(mode, variant));
}
byId('mode').onchange = changeSettings;
byId('variant').onchange = changeSettings;
byId('modal').addEventListener('close', scheduleComputer);
byId('restart').onclick = () => dialog('重新开始对弈？','<p>当前棋局和行动记录将清空，青菌方重新先行。</p>','重新开始',()=>newGame(matchMode));
byId('rules').onclick = () => {
  const double = state.variant === 'double';
  const isolation = '<p><b>孤子翻面</b>　每次落子后，双方八邻格内没有同色棋子的活子同时翻面。'
    +(double ? '死子在被清除前仍占格。' : '死子永久占格。')+'死子仍算作己子，可支持选子、落点和部署。</p>';
  const release = double
    ? '每次实际投放时，E5 及周围八格内的活子翻面留在原格，原有的死子清除。失去最后一枚邻接己子的活子也会翻面。'
    : '投放时，E5 及周围八格内的双方棋子全部翻面，原有的死子保留。';
  const nutrient = '<p><b>营养点</b>　第五回合青菌方走完后首投。'+release
    +'首投结算后，若 E5 仍有棋子，营养点永久封闭。若 E5 为空，率先抵达的一方获得一枚奖励棋子，按落子规则部署后轮到对方。</p>';
  const refill = double ? '<p><b>第二次投放</b>　第十回合赤菌方完成行动（含奖励部署）后，若首枚已领取且 E5 为空，就在 E5 补投一次。双方都可以领取，包括拿过首枚的一方。条件未满足则跳过，本局不再补投。</p>' : '';
  dialog('游戏规则 · '+(double ? '双投' : '经典单投'),
    '<p><b>开局</b>　双方各有八枚棋子，分列两端底线，青菌方先行。</p><p><b>移动</b>　选取八邻格内至少有两枚己子的棋子，移至任意空格。移开后，落点的八邻格内须仍有至少一枚其他己子。</p><p><b>三气同化</b>　移动或部署后，逐枚检查落点上下左右的敌子。某枚敌子自身的四邻格中有至少三格被己子占据，就只同化这一枚。若多枚同时满足，则同时变色。移动和部署都先试算同化：若落子自身仍被至少三面敌子包围，该步无效；若反包围后敌子只占两面或更少，则可落子。抵达底线也须通过这一判定。边线不计数，死子参与计数且变色后仍保持翻面。</p>'+isolation+nutrient+refill+'<p><b>获胜</b>　率先将己方棋子移至或部署至对方底线，即获胜。轮到一方行动时，若没有任何合法走法，该方自动判负。</p>','知道了');
};
byId('modal').setAttribute('aria-labelledby','dialogTitle');
newGame(0, 'single');
