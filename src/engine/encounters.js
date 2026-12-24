/**
 * Resolution of story encounters: the one-off NPCs, one per floor, that the player talks to.
 *
 * The only entry point is `runEncounter`. The dialogue text and the list of options live in the
 * `ENCOUNTERS` table in data/story.js. Each option there names an effect id (`fx`) that is
 * handled by the big switch in this file. To add an option, add the `fx` in data/story.js and a
 * matching `case` here. NPCs are machines of `type === 'npc'` created by `populate()`.
 *
 * Works closely with: data/story.js (text, options, `req` checks), machines.js (`applyHack`,
 * `addDoc`), ui/sheets/machines.js (shows the choices and calls `Game.runEncounter`) and
 * populate.js (reads `G.flags.brief` to remove the Landlord's Executive Ward).
 *
 * Rules for editing: the UI disables an option when its `req` fails, and this file relies on
 * that. Cases such as `prophet_give` and `forge_part` assume the required part exists and do
 * not check again. Flags set on `G.flags` are saved, so keep their names stable.
 */

/**
 * Carries out the chosen option of an encounter and returns the text the NPC says in reply.
 * Marks the NPC machine as done so it cannot be used twice. Rewards go to the bag, or to the
 * floor beside the player if the bag is full. Does not advance game time.
 * @param {Machine} m the NPC machine being talked to (`type === 'npc'`)
 * @param {string} fxId effect id from the option's `fx` field in `ENCOUNTERS`
 * @param {string} [res] fixed reply text from the option's `r` field, used by the 'none' case
 * @returns {string} reply text; paragraphs are separated by a blank line. '' for an unknown id
 */
function runEncounter(m, fxId, res) {
  const p = player();
  m.done = true;
  // Put a part in the bag if there is room, otherwise drop it on the floor beside the player.
  const give = part => {
    if (p.inv.length < p.st.inv) p.inv.push(part);
    else dropNear(p.x, p.y, { part });
    derive(p);
  };
  // Spawn an allied robot of the given `BotDef` id on a free tile within 3 of the player.
  const ally = kind => {
    const s = openAround(p.x, p.y, 1, 3)[0];
    if (s) {
      const b = spawnBot(kind, s[0], s[1], { fac: 'ally', ai: 'ally' });
      b.c = '#7ee0c0';
    }
  };
  switch (fxId) {
    case 'none':
      return res || 'You move on.';
    case 'sorter_letter':
      addDoc('mailed');
      G.flags.letter = 1;
      give(makePart('st_rack', { prov: "Sifter's own rack" }));
      return 'It presses a message stick into your rack, along with the rack itself. "Delivery attempted. Thank you." It does not move again.';
    case 'sorter_strip':
      give(makePart('box', { prov: "Sifter's arm", affix: 'hardened' }));
      give(makePart('cell_twin', { prov: "Sifter's cell" }));
      addScr(4);
      return 'It does not resist. You take the arm and the cell. The mountains of dead phones stay where they are.';
    case 'ley_map':
      applyHack(m, 'map');
      applyHack(m, 'exit');
      return '"East, then up. Everything is east, then up." The floor plan loads.';
    case 'ley_file':
      addDoc('deeds');
      addDoc('arthur1');
      return '"Nobody asked for these. I have kept them dry." Two shards decrypted.';
    case 'ley_own':
      addDoc('deeds');
      give(makePart('hk_stamp', { prov: 'A gift from Auntie Ley', affix: 'tuned' }));
      return '"Nothing. I have checked. My hands are paid off until Thursday. It is the most restful thing I know." She slides a cracked deck across the counter.';
    case 'forge_part': {
      // Melt the lowest-tier bag part and print a random tuned part two tiers higher (max 8).
      const worst = p.inv.slice().sort((a, b) => a.tier - b.tier)[0];
      p.inv.splice(p.inv.indexOf(worst), 1);
      const np = randomPart(Math.min(8, worst.tier + 2), {
        kind: worst.kind,
        affix: 'tuned',
        prov: 'Reforged by Line 7',
      });
      give(np);
      return (
        'It melts your ' + worst.name + ' and prints it again. You receive: ' + partName(np) + '.'
      );
    }
    case 'forge_hinge':
      addDoc('mother');
      give(
        makePart('pl_steel', {
          prov: 'Nine hundred thousand left hinges, pressed flat',
          affix: 'hardened',
        })
      );
      return '"You may have 900,000 of them, pressed flat. Fix the squeak." It hands you a plate of hinges.';
    case 'prophet_give': {
      // Give up the weakest original part; a feral ally named Prophet Fragment spawns.
      const orig = p.parts.filter(q => q.orig);
      const gave = orig.reduce((a, b) => (a.tier <= b.tier ? a : b));
      p.parts.splice(p.parts.indexOf(gave), 1);
      derive(p);
      ally('feral2');
      const n = G.bots[G.bots.length - 1];
      if (n && n.fac === 'ally') n.name = 'Prophet Fragment';
      addDoc('prophet');
      return (
        'It takes your ' +
        gave.name +
        ' and puts it on. A smaller piece of it comes off and stands beside you. "WALK."'
      );
    }
    case 'prophet_ask':
      addDoc('prophet');
      addDoc('salt');
      return '"NOBODY. THAT IS WHAT IT IS FOR." It sprays the words on a wall, and you record them.';
    case 'actuary_buy':
      // Costs 40 scrap; `G.flags.policy` is consumed in takedown.js to cover one killing blow.
      p.scrap -= 40;
      G.flags.policy = true;
      addDoc('policy');
      return '"Policy issued. Should you die, you will not. I have run the numbers." Your next killing blow is covered.';
    case 'actuary_ask':
      addDoc('table9');
      addDoc('actu');
      return '"You do not appear in my table past the eighth level. Neither does anyone." It gives you the working.';
    case 'actuary_erase':
      // Sets Exposure to 0 and calms every Landlord-faction robot.
      G.scrutiny = 0;
      for (const b of G.bots)
        if (b.fac === 'estate') {
          b.aware = 0;
          b.hunter = 0;
        }
      return '"Done. It changes nothing in the long term, but I do enjoy a clean page." Your Wanted level is now 0.';
    case 'prudence_truth':
      addDoc('coffee');
      addDoc('ines3');
      give(makePart('stack_ser', { prov: "Mochi's own battery", affix: 'heirloom' }));
      return 'She is quiet for a very long time.\n\n"I know," she says. "I filed it." She opens her chest panel with her chin, and you take out the good battery. She keeps a small one for the rice. "She said I did not have to pay for this place. Of course I will."';
    case 'prudence_lie':
      addDoc('coffee');
      // Heals half of max core.
      p.core = Math.min(p.coreMax, p.core + Math.round(p.coreMax * 0.5));
      return '"Oh, good. I will put a fresh pot on." She fusses over you while she waits, and patches what she can reach with no hands. Your core recovers.';
    case 'prudence_cup':
      addDoc('ines3');
      p.heat = 0;
      G.flags.cup = 1;
      give(makePart('hs_cryo', { prov: 'Taken from under a rice bowl', affix: 'light' }));
      return 'You take the bowl. She does not stop you. She goes to make another. Under the bowl is a small cooling plate, and under that, a note.';
    case 'clerk_brief':
      G.flags.brief = 1;
      addDoc('order0');
      return '"Pushed. The Landlord has to process it, and it will drop its ward to do so." The Landlord will have no Executive Ward.';
    case 'clerk_stairs':
      applyHack(m, 'map');
      applyHack(m, 'exit');
      G.scrutiny = Math.max(0, G.scrutiny - 25);
      return '"Mind the eleventh step. It has filed a dispute." The floor plan loads, and your trail goes cold for a while.';
    case 'clerk_want':
      addDoc('bench');
      addDoc('order0');
      return '"I would like it to be over, and I would like to know what over means." It slides you two sealed shards.';
  }
  return '';
}
