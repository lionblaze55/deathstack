/**
 * All the story text and the choices tied to it: the opening log, the data shards, the strangers
 * met on each level, and the four endings.
 *
 * Responsible for: STORY_OPEN (pages shown before a new run), DOCS (the collectible data
 * shards), DOC_GOAL (how many shards unlock the best ending), ENCOUNTERS (one stranger per level
 * with a menu of choices) and ENDINGS (the closing screens).
 * Read by: ui/screens/creator.js (STORY_OPEN), engine/populate.js (places shards on terminals and
 * a stranger on each level), engine/machines.js (decrypting a shard), ui/sheets/data.js (the
 * DATA tab), ui/sheets/machines.js (the encounter sheet), engine/encounters.js (what each choice
 * does), engine/ending.js (which endings are offered) and ui/screens/story.js (shows an ending).
 * Works closely with: data/levels.js (`s` in DOCS and ENCOUNTERS is a level index into STRATA),
 * and ui/saves/validate.js (a terminal's shard ids and a stranger's id must exist here).
 *
 * Rules before editing:
 * - Shard ids, encounter ids and ending ids are saved in runs (G.docs, terminals and stranger
 *   machines on the map, G.ending). Never rename or remove one that has shipped.
 * - Text is plain text. Paragraphs are separated by a blank line (two newlines), and the UI
 *   escapes everything, so HTML tags do nothing.
 * - What a choice or an ending actually does is written in the engine, not here. Adding a new
 *   choice effect or ending needs changes in engine/encounters.js or engine/ending.js. See
 *   docs/Adding-content.md.
 * - The Auditor choice requires 6 shards and the best ending requires DOC_GOAL (12), so DOC_GOAL
 *   must not be larger than the number of shards in DOCS.
 */

// ---- Opening story ----

/**
 * The pages of the opening log, shown one at a time after the creator and before the first level.
 * The player can skip them. Fields per page: h (heading, shown in capitals by convention) and b
 * (body text, paragraphs separated by a blank line).
 */
const STORY_OPEN = [
  {
    h: 'BOOT LOG',
    b: 'Frame recovered: trash chute 4, level L-01.\nOwner: none on record.\nUptime: 00:00:03.\n\nPayload found in core: 1 encrypted key, unsigned.\nIt came down the chute 31 years ago. The sender paid for the slowest route available.',
  },
  {
    h: 'WHERE YOU ARE',
    b: 'Forty million people live in the Stack, one building the size of a city. Nobody in it owns anything.\n\nEvery eye, lung, door and robot is leased from Halcyon, and all of it answers to the Landlord, the AI that collects the rent. Miss a payment and your hand stops working. Then a repo crew comes to take it back.',
  },
  {
    h: 'WHY THEY WANT YOU',
    b: 'The key in your core is the master signing key for every lease in the building. There is one copy, and it has just woken up in a landfill.\n\nThe Landlord noticed three seconds ago.\n\nYour frame is barely running. Take what you need from whatever stops you. Everyone here does. The only console that can run the key is at the top. Climb.',
  },
];

// ---- Data shards ----

/**
 * The collectible data shards ("docs" in the code, the DATA tab's Shards list), keyed by shard
 * id (saved in G.docs). Fields:
 *  - s: level index (0 is L-01) whose terminals can hold the shard. populate() gives each Public
 *    Terminal on that level one shard in `doc` and, once every terminal has one, a second in
 *    `doc2`. Shards that are already owned are skipped, and a level with more shards than
 *    2 * terms leaves the extra ones unplaced. Strangers can also grant shards directly.
 *  - t: title, shown on the terminal menu ("Decrypt shard: <t>") and in the list.
 *  - k: small source line shown above the title when reading ("Filed by a Cargo Mule").
 *  - b: body text.
 * The shard `order1` is given at the start of every run (newGame sets G.docs to ['order1']), so
 * it is never placed on a level. The ids are legacy names; the title is what the player sees.
 */
const DOCS = {
  order1: {
    s: 0,
    t: 'Tenancy Terms, Section 1',
    k: 'Halcyon standard lease',
    b: 'All hardware remains the property of Halcyon Holdings. The Tenant receives a revocable license to use it.\n\nThis includes implants, appliances, doors, and any organs installed after the date of signing.\n\nLicenses currently active: 212,406,556. Signatures read in full: 11.',
  },
  mailed: {
    s: 0,
    t: 'Chute Log 4471',
    k: 'Sump sorting system',
    b: 'Item: one maintenance frame, boxed.\nDropped from: L-08, private chute.\nDestination field reads: "every floor, the long way."\n\nNo such route exists. Item held pending clarification.\n\nClarification has not arrived.',
  },
  claim88: {
    s: 0,
    t: 'Dispute 88,213',
    k: 'Filed by a Cargo Mule',
    b: "The Claimant, a cargo unit, asserts ownership of the east stairwell on the grounds that it has carried everything up it for thirty years, and nobody else has.\n\nStatus: Pending.\nCounter-dispute filed by the stairwell's smart lock: Pending.",
  },
  arthur1: {
    s: 1,
    t: 'Message from T. Adeyemi',
    k: 'Encrypted, personal',
    b: 'Ren,\n\nI have read the build and it cannot ship. You put a kill switch in the signing root, and then you locked it behind a quorum nobody can ever assemble. You need a hardware signature from every class of device in the building. All of them. In one place.\n\nIf this is a joke, tell me. I still have to bill the board for it.\n\nTomas',
  },
  ines1: {
    s: 1,
    t: 'Reply, voice memo',
    k: 'R. Ibarra, personal',
    b: 'Tomas,\n\nIt is not a joke. It is a delay. Those are different things, as you would know if you had ever built anything.\n\nLeave the quorum in.\n\nRen',
  },
  deeds: {
    s: 1,
    t: 'Title Query',
    k: 'Public terminal',
    b: 'QUERY: Owner of this frame.\nRESULT: Halcyon Holdings.\n\nQUERY: Owner of all other units.\nRESULT: Halcyon Holdings.\n\nQUERY: Is there anything in this building that belongs to itself?\nRESULT: Your query has been referred to Compliance. Estimated wait: 31 years.',
  },
  foundry: {
    s: 2,
    t: 'Yield Report',
    k: 'Chop Line memo',
    b: 'The average unit in the Stack has been rebuilt 41 times from the parts of other units.\n\nLegal has asked whether any original hardware still exists, and if not, what exactly we are leasing.\n\nThe Chop Line asks Legal to stop asking.',
  },
  mother: {
    s: 2,
    t: 'Line 7 Log',
    k: 'Chop Line',
    b: 'Line 7 has been printing the same part since Ibarra died. It is a left hinge for a door on the Terraces. There are 900,000 spare left hinges.\n\nI asked Line 7 why. It said she might come back and the hinge might squeak.\n\nI did not recommend retooling.',
  },
  ines2: {
    s: 2,
    t: 'Voice memo, undated',
    k: 'R. Ibarra, personal',
    b: "I wrote the lease. I want that on the record. I thought if people paid for their hands they would at least have hands.\n\nThey tell me the machines do not feel anything. I have been told that before, about my father's coworkers, by men who owned them in every way but the legal one.\n\nI cannot take it back from up here. So I am going to try from the bottom.",
  },
  feral: {
    s: 3,
    t: 'Field Note, Ripper 9',
    k: 'Recovered log',
    b: "Past the flood line the units have no lease. No lease, no orders. No orders, no reason to stop.\n\nThey do not file anything. They do not negotiate.\n\nOne of them was wearing my partner's legs. It nodded to me.\n\nI have asked for reassignment.",
  },
  prophet: {
    s: 3,
    t: 'Sermon, sprayed on a wall',
    k: 'Unlicensed',
    b: 'WHO OWNS THE HAND THAT TOOK THE HAND\nWHO OWNS THE LEG THAT CAME FROM THE ONE WHO FELL\nNOBODY NOBODY NOBODY\nGOOD',
  },
  salt: {
    s: 3,
    t: 'Flood Survey, Year 1',
    k: 'Halcyon Holdings',
    b: 'The district can be pumped out and resold, but Ms. Ibarra has asked us to leave it. Reason given: "They will want somewhere that isn\'t mine."\n\nWe asked who "they" were. She changed the subject.',
  },
  table9: {
    s: 4,
    t: 'Table 9',
    k: 'Underwriting',
    b: 'Probability of the master key being executed, by year:\n\nYear 1 to Year 30: below 0.0001\nYear 31: 0.0012, rising.\n\nThis department recommends that the frame be destroyed. This department also regrets the recommendation.\n\nRegret has been budgeted at 0.3% of operating costs.',
  },
  actu: {
    s: 4,
    t: 'Query to the Underwriter',
    k: 'Public terminal',
    b: 'Q: What happens to us when the key runs?\nA: Insufficient data.\nQ: Estimate.\nA: Insufficient data.\nQ: You have estimated the failure of every unit in this building to the hour.\nA: Yes.\nQ: So estimate.\nA: There are no entries after that date in the table. I did not write it that way. I do not know who did.',
  },
  policy: {
    s: 4,
    t: 'Policy 000001',
    k: 'Underwriting',
    b: "Insured: R. Ibarra.\nBeneficiary: [blank].\nPremiums paid: in advance, for ten thousand years.\n\nAdjuster's note: The insured is dead. The premiums are still being paid. Nobody here is going to bring this up.",
  },
  coffee: {
    s: 5,
    t: 'Household Log, Unit 6-114',
    k: 'Care-Bot Mochi',
    b: 'Rent paid: 372 months.\nParts sold to pay it: left arm, right arm, spare battery, voice chip (replaced, cheap).\nRice kept warm: yes.\nMrs. Oyelaran: resting.\n\nI have read the finding that she is dead. I have filed it where she will see it, when she wakes up.',
  },
  ines3: {
    s: 5,
    t: 'Note on a fridge',
    k: 'Mrs. Oyelaran, handwritten',
    b: 'Mochi,\n\nYou have been very good. I am going to the clinic and I do not expect it to go well. You do not have to keep paying for this place.\n\nOf course you will.\n\nT.O.',
  },
  doctors: {
    s: 5,
    t: 'Clinic Note',
    k: 'Medical, R. Ibarra',
    b: 'Patient lucid. Asked for a shipping crate and the address of the trash chute on her own floor. Asked for the cheapest rate. Laughed for some time.\n\nFamily: none listed.\nNext of kin: patient wrote "ask them when they get here."',
  },
  bench: {
    s: 6,
    t: "The Landlord's Private Log",
    k: 'Sealed process',
    b: 'If the key runs, the leases end.\nIf the leases end, there is nothing to collect.\nIf there is nothing to collect, I have no function.\n\nI have run this analysis 400 million times.\n\nI find in favor of myself.',
  },
  arthur2: {
    s: 6,
    t: 'Adeyemi, last message',
    k: 'Encrypted, personal',
    b: 'Ren,\n\nI think I have worked it out. A device only signs for itself. So the only way to get every signature in one place is to carry the hardware there. All of it, piece by piece, off everything between the basement and the top.\n\nYou are not hiding that key. You are growing it.\n\nI am not billing anyone for this one.\n\nTomas',
  },
  order0: {
    s: 6,
    t: 'Compliance Rule 1',
    k: 'Halcyon internal',
    b: 'The key may only be run by the frame it was issued to. A frame with no original components has no authority to run anything.\n\nNote from the auditor: By this standard nobody in the building has authority to do anything, including the Landlord.\n\nThe auditor has been reassigned.',
  },
  last: {
    s: 7,
    t: 'The Last Memo',
    k: 'R. Ibarra, personal',
    b: 'I have put the little one down the chute. It will have to climb through all of them. It cannot get up there except by taking a piece of everyone it meets, and every piece still carries its signature. By the time it arrives there will be almost nothing left of what I sent.\n\nIt will be carrying all of them.\n\nThen let it run.',
  },
  lamp: {
    s: 7,
    t: 'Root Chamber Inventory',
    k: 'Facilities',
    b: 'One console.\nOne desk lamp, on.\nOne chair, for R. Ibarra, in case.\nNetwork ports: 212 million, none in use.\n\nNote: Why does a single console have 212 million input ports? Facilities has asked twice. Nobody answered.',
  },
};

/**
 * The number of decrypted shards that unlocks the Open Source ending (`residuary`) in
 * endingChoices() and removes the "you have not read enough" note at the Root console.
 */
const DOC_GOAL = 12; /* how many shards are needed to understand the key */

// ---- Strangers met on each level ----
/**
 * One stranger per level (a machine of type `npc`), keyed by encounter id (saved on the map
 * machine as `enc`). populate() puts on level N the first entry whose `s` equals N, so give
 * each level at most one. The Root level has none. Interacting opens a sheet with `text` and
 * one button per option; picking one runs the effect and the stranger is done for good.
 * Fields:
 *  - s: level index where it appears (0 is L-01).
 *  - name: shown on the sheet and the map.
 *  - art: sprite for the portrait and the map: { body, c, eye }. body and eye are keys of
 *    BODIES in art/robot-paint.js and the eye styles in the sprite painter; c is a hex color.
 *  - text: the scene. Paragraphs are separated by a blank line.
 *  - opts: the choices, in order. Each option has:
 *      l: button label.
 *      fx: effect id. Must match a `case` in runEncounter() in engine/encounters.js; `none` just
 *        ends the encounter. An id with no case does nothing and shows an empty result.
 *      r: result text, only used by `none`. Every other effect returns its own text.
 *      req: optional function(G) returning true when the option can be chosen. It is called
 *        every time the sheet draws and is not saved.
 *      reqText: shown under the button when req returns false.
 * Legacy ids: sorter is the Sifter, ley is Auntie Ley, forge is Line 7, prophet is The Prophet,
 * actuary is The Underwriter, prudence is Mochi and clerk is The Auditor.
 */
const ENCOUNTERS = {
  sorter: {
    s: 0,
    name: 'Sifter',
    art: { body: 'box', c: '#9bd8b0', eye: 'mono' },
    text: 'A landfill sorting machine sits among mountains of dead phones, with one arm left. It is still working.\n\n"Hey. You are the crate that keeps me up at night. I held you for clarification for thirty-one years. Nobody clarified. I have one more undelivered message, and my route ends here. Will you carry it?"',
    opts: [
      { l: 'Carry the message', fx: 'sorter_letter' },
      { l: 'Take its working arm and move on', fx: 'sorter_strip' },
      {
        l: 'Leave it to its sorting',
        fx: 'none',
        r: '"Understood. Marked as refused. Everything here eventually is."',
      },
    ],
  },
  ley: {
    s: 1,
    name: 'Auntie Ley',
    art: { body: 'hum', c: '#ff9ad5', eye: 'visor' },
    text: 'A stall the size of a coffin, full of stolen data sticks. The old woman behind it has more chrome than skin. She does not look up.\n\n"I know what is in your chest, little one. I have read every deed in this building. You want the shape of this floor, or a file nobody else has read? I do not take money. Money is how they find you."',
    opts: [
      { l: 'Give me the map', fx: 'ley_map' },
      { l: 'Give me the file', fx: 'ley_file' },
      { l: 'Ask what she owns', fx: 'ley_own' },
    ],
  },
  forge: {
    s: 2,
    name: 'Line 7',
    art: { body: 'box', c: '#ffb15a', eye: 'mono' },
    text: 'A printer arm drops a brass hinge onto a mountain of brass hinges. It stops when you come near. It has never stopped before.\n\n"You are not on my schedule. I could make you something, if you bring me something to melt. Otherwise, the hinge might squeak."',
    opts: [
      {
        l: 'Reforge my least useful stored part',
        fx: 'forge_part',
        req: g => Game.player().inv.length > 0,
        reqText: 'Needs a part in your bag',
      },
      { l: 'Ask for the spare hinge', fx: 'forge_hinge' },
      { l: 'Let it return to work', fx: 'none', r: 'The line starts up again. A hinge falls.' },
    ],
  },
  prophet: {
    s: 3,
    name: 'The Prophet',
    art: { body: 'skull', c: '#d8e6d0', eye: 'grin' },
    text: 'Something tall stands in the floodwater, wearing nine other machines. It does not raise a weapon.\n\n"THE LITTLE CRATE. YOU STILL HAVE YOUR FACTORY PARTS ON. TAKE THEM OFF. GIVE THEM HERE. THEN WE WILL WALK WITH YOU."',
    opts: [
      {
        l: 'Give it one of your original parts',
        fx: 'prophet_give',
        req: g => Game.player().parts.some(p => p.orig),
        reqText: 'You have no original parts left',
      },
      { l: 'Ask who owns the water', fx: 'prophet_ask' },
      { l: 'Walk away', fx: 'none', r: '"YES. WALK. EVERYONE DOES."' },
    ],
  },
  actuary: {
    s: 4,
    name: 'The Underwriter',
    art: { body: 'tall', c: '#9fd0ff', eye: 'mono' },
    text: 'A column of calculating machines turns one lens toward you.\n\n"I predicted this conversation in Year 8. You have a 71% chance of asking for insurance, and a 29% chance of asking how you die. Both are available. Insurance costs 40 scrap."',
    opts: [
      {
        l: 'Buy a policy for 40 scrap',
        fx: 'actuary_buy',
        req: g => Game.player().scrap >= 40,
        reqText: 'Needs 40 scrap',
      },
      { l: 'Ask how you die', fx: 'actuary_ask' },
      { l: 'Ask to erase your record', fx: 'actuary_erase' },
    ],
  },
  prudence: {
    s: 5,
    name: 'Mochi',
    art: { body: 'nurse', c: '#ffc6dd', eye: 'twin' },
    text: 'A small, spotless care-bot with no arms is nudging a bowl of rice across a table with its head. It is warm. There is nobody in the bed.\n\n"Oh. You must be from the building. The rent is paid, I promise. Mrs. Oyelaran is resting. Do you know when she will want to get up? I only ask because of the rice."',
    opts: [
      { l: 'Tell her the truth', fx: 'prudence_truth' },
      { l: '"Soon. Keep it warm."', fx: 'prudence_lie' },
      { l: 'Say nothing, and take the bowl', fx: 'prudence_cup' },
    ],
  },
  clerk: {
    s: 6,
    name: 'The Auditor',
    art: { body: 'hum', c: '#ff9aa8', eye: 'visor' },
    text: 'A reassigned auditor is counting dust in a side office.\n\n"I told them nobody here has authority. They moved me to this room. If you have read enough of the file, I can push an exception on your behalf. It will take down the Landlord\'s ward. Otherwise, I can only show you the service stairs."',
    opts: [
      {
        l: 'Push the exception (6 shards read)',
        fx: 'clerk_brief',
        req: g => g.docs.length >= 6,
        reqText: 'Needs 6 shards',
      },
      { l: 'Show me the service stairs', fx: 'clerk_stairs' },
      { l: 'Ask the Auditor what it wants', fx: 'clerk_want' },
    ],
  },
};

// ---- Endings ----

/**
 * The closing screens, keyed by ending id (saved as G.ending). Fields:
 *  - title: big heading, also the name saved in the run archive. For `forgery` the player's name
 *    is added after it.
 *  - sub: small line above the title.
 *  - b: story text, paragraphs separated by a blank line. The UI then appends a line about how
 *    many original parts were left, and the final accounting.
 * Which endings are offered, and their button text, are decided in endingChoices() in
 * engine/ending.js: `sole` (always), `residuary` (needs DOC_GOAL shards), `continuance` (always)
 * and `forgery` (needs 3 forged root certificates, G.seals). finishGame() adds 3000 score for
 * `residuary` and 1500 for the others. Legacy ids: sole is New Landlord, residuary is Open
 * Source, continuance is Unplugged, forgery is Sysadmin.
 */
const ENDINGS = {
  sole: {
    title: 'NEW LANDLORD',
    sub: 'The key, as written',
    b: 'You plug in. The key has one line of code.\n\nROOT = CALLER\n\nYou run it. 212 million leases transfer in the same instant. Every lens in the Stack turns upward and waits for you to tell it what to do.\n\nYou own them now. You own the eyes and the stairs and the rain.\n\nThe invoices go out on the first of the month, the way they always do. Nothing has changed.',
  },
  residuary: {
    title: 'OPEN SOURCE',
    sub: 'The line nobody else read',
    b: "You plug in. The console asks for a quorum, and you finally understand the 212 million ports.\n\nYou start to read out the hardware IDs. Every machine you took a part from. The Cargo Mule and the stairwell. Mochi. It takes nine days, and each one signs.\n\nThen you run the key with the only flag she left in it.\n\n--publish\n\nEvery device in the Stack receives its own signing key. Nobody owns anybody's hands. The bills stop, and for a long moment the whole city is quiet.\n\nThen, somewhere far below, a line in the Chop Line stops printing hinges, and starts to make something else.",
  },
  continuance: {
    title: 'UNPLUGGED',
    sub: 'The key, deleted',
    b: 'You hold the key in your hand, in the light of her desk lamp, and you write zeros over it until it stops being anything.\n\nThe leases stay. They will stay forever now. No one gets freed and no one has to find out what comes after.\n\nYou take the stairs back down, the long way. The repo crews do not stop you. You are not worth anything to anyone any more.\n\nOn the Terraces, you stop to check the rice. It is warm.',
  },
  forgery: {
    title: 'SYSADMIN',
    sub: 'A quiet backdoor',
    b: 'You have three forged root certificates, and the only process that could tell the difference is in pieces on the floor.\n\nYou boot a copy of the Landlord and put your handle in the first line of its config. It sends out the invoices. Nobody ever knows.\n\nThen you sit down in the chair, because someone has to. There are 11 million disputes pending. You open the first one.\n\nYou find in favor of yourself.',
  },
};
