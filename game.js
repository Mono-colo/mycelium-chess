'use strict';
function createGame() {
  const size = 9, center = 40, nutrientStep = 8;
  function initial() {
    const cells = Array(81).fill(0);
    for (let column = 0; column < size; column++) {
      if (column !== 4) { cells[column] = 2; cells[72 + column] = 1; }
    }
    return {cells, flipped: Array(81).fill(false), turn: 1, owner: 0, sealed: false, deploying: false, winner: 0, step: 0};
  }
  function neighbors(index) {
    const result = [];
    const row = Math.floor(index / size), column = index % size;
    for (let nearRow = Math.max(0,row-1); nearRow <= Math.min(8,row+1); nearRow++) {
      for (let nearColumn = Math.max(0,column-1); nearColumn <= Math.min(8,column+1); nearColumn++) {
        const other = nearRow * size + nearColumn;
        if (other !== index) result.push(other);
      }
    }
    return result;
  }
  const adjacent = Array.from({length:81}, (_, index) => neighbors(index));
  const orthogonal = adjacent.map((near, index) => near.filter(other =>
    Math.floor(index / size) === Math.floor(other / size) || index % size === other % size));
  function occupiedSides(cells, index, side) {
    return orthogonal[index].reduce((count, other) => count + Number(cells[other] === side), 0);
  }
  function place(state, source, dest) {
    const cells = state.cells.slice();
    if (source !== null) cells[source] = 0;
    cells[dest] = state.turn;
    const changed = orthogonal[dest].filter(neighbor =>
      cells[neighbor] === 3 - state.turn && occupiedSides(cells, neighbor, state.turn) >= 3);
    for (const member of changed) cells[member] = state.turn;
    return {cells, changed};
  }
  const nutrientArea = [center, ...adjacent[center]];
  function nutrientAvailable(state) {
    return state.step >= nutrientStep && !state.sealed && !state.owner;
  }
  function movable(state, index) {
    return !state.winner && !state.deploying && state.cells[index] === state.turn && !state.flipped[index] &&
      adjacent[index].filter(other => state.cells[other] === state.turn).length >= 2;
  }
  function surroundedAfterMove(state, source, dest) {
    const enemy = 3 - state.turn;
    if (occupiedSides(state.cells, dest, enemy) < 3) return false;
    const placed = place(state, source, dest);
    return occupiedSides(placed.cells, dest, enemy) >= 3;
  }
  function supported(state, source, dest) {
    return state.cells[dest] === 0 && adjacent[dest].some(other =>
      other !== source && state.cells[other] === state.turn) && !surroundedAfterMove(state, source, dest);
  }
  function targets(state, source) {
    if (state.winner || (state.deploying ? source !== null : !movable(state, source))) return [];
    const result = [];
    for (let dest = 0; dest < state.cells.length; dest++) {
      if (supported(state, source, dest)) result.push(dest);
    }
    return result;
  }
  function play(state, source, dest) {
    if (state.winner || !Number.isInteger(dest) || !supported(state, source, dest) ||
        (state.deploying ? source !== null : !movable(state, source))) return null;
    const next = {...state, ...place(state, source, dest), flipped:[...state.flipped]};
    next.cells.forEach((side, index) => {
      if (side && !adjacent[index].some(other => next.cells[other] === side)) {
        next.flipped[index] = true;
      }
    });
    next.deploying = false;
    if ((state.turn === 1 && dest < 9) || (state.turn === 2 && dest >= 72)) next.winner = state.turn;
    if (dest === center && nutrientAvailable(state)) { next.owner = state.turn; next.deploying = true; }
    if (next.deploying) return next;
    next.step++;
    if (next.winner) return next;
    if (next.step === nutrientStep) {
      next.sealed = Boolean(next.cells[center]);
      for (const index of nutrientArea) {
        if (next.cells[index]) next.flipped[index] = true;
      }
    }
    next.turn = 3 - state.turn;
    if (!next.cells.some((side, index) => side === next.turn && targets(next, index).length > 0)) {
      next.winner = state.turn;
      next.winReason = 'noMoves';
      next.turn = state.turn;
    }
    return next;
  }
  return {initial, adjacent, orthogonal, occupiedSides, surroundedAfterMove, supported, center, nutrientArea, nutrientStep, nutrientAvailable, movable, targets, play};
}
const Game = createGame();
