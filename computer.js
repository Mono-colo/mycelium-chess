'use strict';
function createComputer(Game) {
  const winScore = 10000;
  function scorePosition(state, side, projected = false) {
    const scores = [0, 0, 0], mobile = [0, 0, 0], front = [0, 0, 0];
    const support = [null, new Uint8Array(81), new Uint8Array(81)];
    const canMove = new Uint8Array(81);
    const sources = [[], [], []];
    const distanceToCenter = [4, 4, 4];
    const beforeNutrient = state.step < Game.nutrientStep;
    for (let pos = 0; pos < 81; pos++) {
      const owner = state.cells[pos];
      if (owner) for (const neighbor of Game.adjacent[pos]) support[owner][neighbor]++;
    }
    for (let pos = 0; pos < 81; pos++) {
      const owner = state.cells[pos];
      if (!owner) continue;
      const row = Math.floor(pos / 9), advance = owner === 1 ? 8 - row : row;
      front[owner] = Math.max(front[owner], advance);
      scores[owner] += 7 + advance * .8 + (state.flipped[pos] ? 0 : 5);
      const distance = Math.max(Math.abs(row - 4), Math.abs(pos % 9 - 4));
      distanceToCenter[owner] = Math.min(distanceToCenter[owner], distance);
      if (!state.flipped[pos] && support[owner][pos] >= 2) {
        mobile[owner]++;
        canMove[pos] = 1;
        sources[owner].push(pos);
      }
      if (beforeNutrient && state.variant !== 'double' && !state.flipped[pos] && Game.nutrientArea.includes(pos)) {
        const exposure = canMove[pos] ? 2 : 1;
        scores[owner] -= exposure * state.step / 2;
      }
    }
    for (const owner of [1, 2]) {
      const attack = owner === state.turn ? state : {...state, turn:owner};
      const attackers = state.deploying && owner === state.turn ? [null] : sources[owner];
      let bestCapture = 0;
      for (let target = 0; target < 81; target++) {
        if (state.cells[target] !== 3 - owner) continue;
        const neighbors = Game.orthogonal[target];
        const occupied = Game.occupiedSides(state.cells, target, owner);
        if (occupied < 2 || neighbors.length < 3) continue;
        const canCapture = neighbors.some(dest => !state.cells[dest] && support[owner][dest] &&
          attackers.some(source => (occupied > 2 || !neighbors.includes(source)) && Game.supported(attack, source, dest)));
        if (canCapture) {
          const value = canMove[target] ? 12 : state.flipped[target] ? 4 : 7;
          bestCapture = Math.max(bestCapture, value);
        }
      }
      scores[owner] += bestCapture * (state.turn === owner ? 1 : .45);
      if (beforeNutrient || Game.nutrientAvailable(state)) {
        scores[owner] += 3 * (4 - distanceToCenter[owner]);
      }
      const goal = owner === 1 ? 0 : 72;
      let threats = 0;
      for (let pos = goal; pos < goal + 9; pos++) {
        const allies = support[owner][pos];
        if (!allies) continue;
        if (state.cells[pos]) {
          scores[owner] += 3;
          continue;
        }
        const encircled = Game.occupiedSides(state.cells, pos, 3 - owner) >= 3;
        if (!encircled) scores[owner] += 3;
        const soleSource = mobile[owner] === 1 && allies === 1 &&
          Game.adjacent[pos].some(other => canMove[other] && state.cells[other] === owner);
        if (state.deploying && state.turn === owner) {
          if (Game.supported(state, null, pos)) threats++;
        } else if (mobile[owner] && !soleSource) {
          if (sources[owner].some(source => Game.supported(attack, source, pos))) threats++;
        }
      }
      scores[owner] += 6 * front[owner] + 3 * mobile[owner] + 12 * threats;
      if (front[owner] >= 5) scores[owner] += Math.min(mobile[owner], 3) * (front[owner] - 4);
      scores[owner] += 7 * Math.min(3, mobile[owner]);
      if (!mobile[owner]) scores[owner] -= 65;
      if (state.owner === owner) scores[owner] += 22;
      if (state.secondOwner === owner) scores[owner] += 22;
      if (Game.nutrientAvailable(state) && support[owner][Game.center] &&
          attackers.some(source => Game.supported(attack, source, Game.center))) {
        scores[owner] += state.turn === owner ? 12 : 5;
      }
      if (!projected && threats && state.turn === owner) return owner === side ? winScore - 100 : 100 - winScore;
    }
    return scores[side] - scores[3 - side];
  }

  function evaluate(state, side) {
    if (state.winner) return state.winner === side ? winScore : -winScore;
    const current = scorePosition(state, side);
    if (state.variant !== 'double' || Math.abs(current) >= winScore - 100) return current;
    const dropStep = Game.nextNutrientStep(state);
    if (dropStep === null) return current;
    const remaining = dropStep - state.step;
    if (remaining > 5) return current;
    const preview = Game.previewNutrient(state, dropStep);
    const afterDrop = scorePosition(preview, side, true);
    const weight = (6 - remaining) / 8;
    return current + (afterDrop - current) * weight;
  }

  function choose(state, budget = 1500) {
    const deadline = performance.now() + budget;
    const lastNutrientStep = state.variant === 'double' ? Game.secondNutrientStep : Game.nutrientStep;
    const ranked = new Map();
    function candidates(position) {
      const key = String.fromCharCode(position.turn, position.owner, +position.sealed, +position.firstBlocked,
        +position.secondBlocked, +position.deploying, position.secondOwner ?? 3, Math.min(position.step, lastNutrientStep),
        ...position.cells.map((owner, index) => owner + 3 * position.flipped[index]));
      if (ranked.has(key)) return ranked.get(key);
      const list = [];
      for (const source of position.deploying ? [null] : position.cells.keys()) {
        for (const dest of Game.targets(position, source)) {
          const next = Game.play(position, source, dest);
          const score = evaluate(next, position.turn);
          list.push({source, dest, next, score});
          if (next.winner === position.turn) {
            const win = [list[list.length - 1]];
            ranked.set(key, win);
            return win;
          }
        }
      }
      list.sort((left, right) => right.score - left.score);
      const limit = position === state ? 12 : 6;
      const best = list.slice(0, Math.ceil(limit / 2));
      if (position.variant === 'double' && (Game.nutrientAvailable(position) || Game.nextNutrientStep(position) !== null)) {
        const centerMove = list.find(move => move.dest === Game.center || move.source === Game.center);
        if (centerMove && !best.includes(centerMove)) best.push(centerMove);
      }
      const breakout = list.find(move => move.next.changed.length &&
        Game.occupiedSides(position.cells, move.dest, 3 - position.turn) >= 3);
      if (breakout && !best.includes(breakout)) best.push(breakout);
      const destinations = new Set(best.map(move => move.dest));
      for (const move of list) {
        if (best.length >= limit || move.score < list[0].score - 12) break;
        if (!destinations.has(move.dest)) {
          best.push(move);
          destinations.add(move.dest);
        }
      }
      for (const move of list) {
        if (best.length >= limit) break;
        if (!best.includes(move)) best.push(move);
      }
      best.sort((left, right) => right.score - left.score);
      ranked.set(key, best);
      return best;
    }
    const timeout = Symbol();
    const analyses = new WeakMap();
    function search(position, depth, alpha, beta, ply) {
      if (performance.now() >= deadline) throw timeout;
      const moves = candidates(position);
      const prior = analyses.get(moves);
      if (prior && prior.depth === depth && prior.ply === ply) {
        if (prior.score <= alpha && prior.bound === 'upper') return prior.score;
        if (prior.score >= beta && prior.bound === 'lower') return prior.score;
        if (prior.bound === 'exact') return prior.score;
      }
      const initialAlpha = alpha;
      let best = -Infinity;
      let preferred = null;
      const ordered = prior ? [prior.move, ...moves.filter(move => move !== prior.move)] : moves;
      for (const move of ordered) {
        let score = move.score;
        if (move.next.winner) score = winScore - ply;
        else if (move.next.deploying) score = search(move.next, depth, alpha, beta, ply);
        else if (depth > 1) score = -search(move.next, depth - 1, -beta, -alpha, ply + 1);
        if (score > best) {
          best = score;
          preferred = move;
        }
        alpha = Math.max(alpha, score);
        if (alpha >= beta) break;
      }
      const bound = best <= initialAlpha ? 'upper' : best >= beta ? 'lower' : 'exact';
      analyses.set(moves, {depth, ply, score:best, move:preferred, bound});
      return best;
    }
    const roots = candidates(state);
    let best = roots[0];
    if (!best || best.next.winner) return best;
    try {
      for (let depth = 2; depth <= 10; depth++) {
        let high = -Infinity, choice = best;
        for (const move of roots) {
          const score = move.next.deploying
            ? search(move.next, depth, high, Infinity, 0)
            : -search(move.next, depth - 1, -Infinity, -high, 1);
          if (score > high) { high = score; choice = move; }
        }
        best = choice;
        if (high > winScore - 20) break;
        roots.splice(roots.indexOf(best), 1);
        roots.unshift(best);
      }
    } catch (error) {
      if (error !== timeout) throw error;
    }
    return best;
  }
  return {choose};
}
const Computer = createComputer(Game);
