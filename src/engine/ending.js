/**
 * The end of a run: which endings are on offer in the final room, the final score, and the
 * stats shown on the ending screen.
 *
 * The final-room terminal is internally called the "lectern" (the Root console), and the final
 * room is `reading`. Endings are chosen on ui/screens/story.js, which calls `endingChoices`,
 * then `finishGame`, then `finalScore` and `madeOf`. The ending text lives in the `ENDINGS`
 * table in data/story.js, keyed by the same ids used here.
 *
 * Rules for editing: ending ids ('sole', 'residuary', 'continuance', 'forgery') are saved in
 * `G.ending` and are keys in the story data, so keep them. Setting `G.ending` stops the game
 * clock (`advance` returns early), so `finishGame` is the point of no return.
 */

/**
 * Lists the endings the player may pick at the Root console. 'sole' (run the key as written) and
 * 'continuance' (delete the key) are always offered. 'residuary' (publish) needs at least
 * `DOC_GOAL` data shards. 'forgery' needs 3 forged certificates (`G.seals`).
 * @returns {{id: string, label: string, note: string}[]} choices in display order
 */
function endingChoices() {
  const out = [
    { id: 'sole', label: 'Run the key as written', note: 'Do what the key was built to do.' },
  ];
  if (G.docs.length >= DOC_GOAL)
    out.push({
      id: 'residuary',
      label: 'Read out the signatures and publish it',
      note: 'You have decrypted ' + G.docs.length + ' shards. You know what the ports are for.',
    });
  out.push({
    id: 'continuance',
    label: 'Delete the key',
    note: 'Leave the leases in place forever.',
  });
  if (G.seals >= 3)
    out.push({
      id: 'forgery',
      label: 'Put your own handle in the root',
      note: 'You hold ' + G.seals + ' forged certificates.',
    });
  return out;
}

/**
 * Counts the player's attached parts that are still original starting parts (`orig`).
 * The Landlord's speech and the ending screens comment on this number.
 * @returns {number}
 */
function originalsLeft() {
  return player().parts.filter(q => q.orig).length;
}

/**
 * Summarises where the player's attached parts came from, for the final accounting. Original
 * parts count under 'The factory'; others count under their provenance (`prov`) with the leading
 * "Taken from " and any trailing "-number" suffix removed, so parts from the same source merge.
 * @returns {Object<string, number>} source label to number of parts
 */
function madeOf() {
  const c = {};
  for (const q of player().parts) {
    const k = q.orig ? 'The factory' : q.prov.replace(/^Taken from /, '').replace(/-\d+$/, '');
    c[k] = (c[k] || 0) + 1;
  }
  return c;
}

/**
 * Records the chosen ending and adds its score bonus: 3000 for 'residuary', 1500 for the others.
 * @param {string} id the chosen ending id from `endingChoices`
 */
function finishGame(id) {
  G.ending = id;
  G.stats.score += id === 'residuary' ? 3000 : 1500;
}

/**
 * Computes the score shown on the ending screen. Starts from the run score plus 150 per depth
 * and 40 per data shard, then multiplies by the difficulty, patrol density and Permadeath
 * (mode 'iron', x1.5) factors and by the score factor of every hard term in play.
 * @returns {number} the rounded final score
 */
function finalScore() {
  let s = G.stats.score + G.depth * 150 + G.docs.length * 40;
  s *= diff().score;
  s *= densityInfo().score;
  if (G.mode === 'iron') s *= 1.5;
  for (const c of G.clauses) s *= CLAUSES[c].score;
  return Math.round(s);
}
