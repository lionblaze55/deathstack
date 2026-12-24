#!/usr/bin/env python3
"""Fingerprints every screen of a built page, so two builds can be compared.

Usage: fingerprint_screens.py PAGE.html OUTPUT.json
For each screen and screen size it records the page structure and the computed
style of every element. Randomness, time and animation are frozen first.
"""

import asyncio, json, sys
from playwright.async_api import async_playwright

# Runs before the page loads. Freezes everything that varies between runs: Math.random becomes
# a fixed-seed generator, Date and performance.now return constants, and vibration is a no-op.
FREEZE = """
(() => {
  let s = 12345;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const D = Date, fixed = 1790000000000;
  Date = class extends D { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  performance.now = () => 1000;
  navigator.vibrate = () => true;
})();
"""
# Runs in the page after each screen is shown. Hashes the #app markup (comments and blank text
# removed, toast emptied), the computed style of every element, and the visible text of the
# sheet and screen. Returns {dom, styles, n (element count), text}.
FINGERPRINT = """
(() => {
  const hash = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const root = document.getElementById('app');
  const dom = root.cloneNode(true);
  const strip = n => { for (const c of [...n.childNodes]) { if (c.nodeType === 8) c.remove(); else if (c.nodeType === 3) { if (!c.textContent.trim()) c.remove(); else c.textContent = c.textContent.trim().replace(/\\s+/g, ' '); } else strip(c); } };
  dom.querySelector('#toast') && (dom.querySelector('#toast').innerHTML = '');
  strip(dom);
  const els = [root, ...root.querySelectorAll('*')].filter(e => !e.closest('#toast'));
  let styles = '';
  const props = [...getComputedStyle(root)].sort();
  for (const e of els) { const c = getComputedStyle(e); let line = ''; for (const p of props) line += c.getPropertyValue(p) + ';'; styles = hash(styles + line); }
  const text = document.getElementById('sheet').innerText + '|' + document.getElementById('screen').innerText;
  return { dom: hash(dom.outerHTML), styles, n: els.length, text: hash(text) };
})()
"""
# Gives the player a fixed rig (parts in each slot), a fixed bag of three parts, 80 scrap and
# full energy, and clears items from the tiles around the player, so rig and bag screens match.
RACK = """(()=>{const p=player();p.slots={head:1,torso:4,arms:3,legs:2};p.parts=[];p.inv=[];
 for(const [id,o] of [['gen_clerk',{}],['cell_dead',{frac:.5}],['leg_bail',{}],['leg_bail',{}],['tg_scope',{}],['pl_tin',{}],['hs_vent',{}],['rivet',{}],['carbine',{frac:.4}],['hammer',{orig:true}]]) p.parts.push(makePart(id,o));
 p.inv=[makePart('slug',{affix:'tuned',prov:'x'}),makePart('rivet',{frac:.5,prov:'y'}),makePart('rivet',{frac:.9,prov:'z'})];
 G.map.items=G.map.items.filter(i=>Math.max(Math.abs(i.x-p.x),Math.abs(i.y-p.y))>1);p.scrap=80;derive(p);p.energy=p.st.eCap;refreshNow();})()"""
# Spawns a stunned 'bail2' robot on a visible open tile at least 2 tiles away and keeps it in
# window.FOE for the later robot, lock, disable and gut screens.
FOE = """(()=>{const p=player();const c=[];for(let y=p.y-6;y<=p.y+6;y++)for(let x=p.x-6;x<=p.x+6;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)>=2)c.push([x,y]);
 const t=spawnBot('bail2',c[0][0],c[0][1]);t.stun=99;window.FOE=t;computeFOV();refreshNow();})()"""
# A function taking a machine type: opens the first machine of that type on the level, or adds
# one at tile (1,1) with fixed charges and the 'sorter' encounter, then opens its sheet.
MACH = """(t)=>{const p=player();let k=G.map.mach.find(m=>m.type===t);if(!k)k=addMachine(G.map,t,1,1,{name:t,tier:1,trace:0,used:{},charges:30,coreCharges:30,enc:'sorter'});openMachine(k);}"""


async def walk(pg, size, out):
    """Visit every screen in order, storing a fingerprint in out under 'size:name'."""
    ev = pg.evaluate

    async def snap(name):
        """Fingerprint whatever is on screen now."""
        await pg.wait_for_timeout(45)
        out[size + ':' + name] = await ev(FINGERPRINT)

    async def sheet(name, code):
        """Run code to open a sheet, fingerprint it, then close it."""
        await ev(code)
        await snap(name)
        await ev("closeSheet()")

    # Title, how-to and settings screens
    await snap('title')
    await pg.click('[data-a="howto"]')
    await snap('howto')
    await pg.click('[data-a="walkSkip"]')
    await pg.click('[data-a="settingsScreen"]')
    await snap('settings-screen')
    await pg.click('[data-a="toTitle2"]')
    # New run creator, then start a run with a fixed seed
    await pg.click('[data-a="newRun"]')
    await snap('creator')
    await pg.click('[data-a="ncCh:notary"]')
    await pg.click('[data-a="ncDens:light"]')
    await pg.click('[data-a="ncMode:iron"]')
    await snap('creator2')
    await pg.click('[data-a="ncMode:reboot"]')
    await pg.click('[data-a="ncDens:normal"]')
    await pg.click('[data-a="ncCh:bailiff"]')
    await pg.fill('#seedInput', 'SNAP7')
    await pg.click('[data-a="ncGo"]')
    await snap('story0')
    (
        await pg.click('[data-a="storySkip"]')
        if await pg.locator('[data-a="storySkip"]').count()
        else None
    )
    # Story and walkthrough pages (up to 10)
    for i in range(11):
        if await pg.locator('.walk').count() == 0:
            break
        await snap('walk%d' % i)
        await pg.click('[data-a="walkNext"]')
    await pg.wait_for_timeout(120)
    # In-game screens: map, rig, bag, items, robots, bench
    await snap('game-training')
    await ev("Training.active=false;Training.hide();CFG.hints=false;refreshNow()")
    await snap('game')
    await ev(RACK)
    await snap('game-rack')
    await ev(FOE)
    await snap('game-lock')
    await pg.click('[data-a="fireMode"]')
    await snap('mode-disable')
    await pg.click('[data-a="fireMode"]')
    await sheet('rig', "openRack()")
    await sheet('rig-open', "openRack();rackOpen=player().parts[0].uid;drawSheet()")
    await sheet('bag', "openBag()")
    await sheet('bag-swap', "bagOpen=player().inv[0].uid;openSheet(renderBag)")
    await ev(
        """(()=>{const p=player();G.map.items.push({x:p.x,y:p.y,part:makePart('rocket',{prov:'q'})});refreshNow();})()"""
    )
    await snap('hub-take')
    await sheet('item', "openItem(itemAt(player().x,player().y))")
    await ev(
        "(()=>{const p=player();G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));refreshNow();})()"
    )
    await sheet('robot', "openBot(FOE)")
    for t in ['kit', 'fix', 'strip']:
        await sheet('bench-' + t, "openBench('%s')" % t)
    await sheet(
        'bench-odds',
        "openBench('kit');benchSel=player().inv.slice(0,3).map(q=>q.uid);benchBoost=1;drawSheet()",
    )
    await sheet(
        'bench-result',
        "openBench('kit');benchResult={outcome:'jackpot',roll:3,chance:50,where:'bag',part:makePart('slug',{affix:'proto',prov:'p'})};drawSheet()",
    )
    await sheet(
        'bench-donor', "openBench('fix');benchRepairOpen=player().parts[1].uid;drawSheet()"
    )
    # Survey, log and codex sheets
    await sheet('survey', "openMapSheet()")
    await sheet('log', "openLog()")
    for t in ['rec', 'bots', 'manual', 'stats']:
        await sheet('data-' + t, "openCodex('%s')" % t)
    await sheet('doc', "openCodex('rec');docOpen=G.docs[0];drawSheet()")
    await sheet('menu', "openMenu()")
    await sheet('saves', "openSaves()")
    await ev("clearScreen&&(document.getElementById('screen').hidden||clearScreen())")
    # Machines
    for t in ['terminal', 'fab', 'repair', 'scrap', 'coolant', 'npc']:
        await ev("(%s)('%s')" % (MACH, t))
        await snap('m-' + t)
        await ev("closeSheet()")
    await sheet('fab-refit', "fabTab='refit';(%s)('fab')" % MACH)
    await ev("fabTab='build'")
    await ev(
        """(()=>{FOE.stun=0;G.fireMode='disable';FOE.core=0;disableBot(FOE);G.fireMode='kill';computeFOV();refreshNow();})()"""
    )
    await snap('offline')
    await sheet('gut', "openGut(FOE)")
    # Level change, ratify, death and ending screens
    await sheet('ascend', "openAscendConfirm()")
    await ev(
        """(()=>{const p=player();moveBot(p,G.map.ux,G.map.uy);computeFOV();refreshNow();})()"""
    )
    await snap('hub-ascend')
    await ev("""(()=>{Game.ascend();})()""")
    await snap('ratify')
    await ev(
        """(()=>{while(G.pending.slots>0)Game.ratifySlot('torso');while(G.pending.fwChoices.length)Game.ratifyFirm(G.pending.fwChoices[0]);showRatify();})()"""
    )
    await snap('ratify2')
    await ev("Game.finishRatify();clearScreen();refreshNow()")
    await snap('level2')
    await ev("takedown({name:'X',tag:''},'KI');")
    await snap('takedown')
    await ev("ACT.downOk()")
    await snap('after-takedown')
    await ev("(()=>{G.docs=Object.keys(DOCS);G.seals=3;showEndingChoice();})()")
    await snap('ending-choice')
    for e in ['residuary']:
        await ev("ACT.endPick('%s')" % e)
        await snap('ending-' + e)
    await ev("ACT.toTitle()")
    await snap('title2')
    await ev("beginGame(Object.assign({},NEW,{mode:'iron',seed:'SNAP8'}))")
    await ev("closeSheet();Training.active=false;Training.hide()")
    await ev("(()=>{const p=player();p.core=0;playerDeath({name:'X',tag:''},'KI');})()")
    await pg.wait_for_timeout(1250)
    await snap('death')


async def main():
    """Walk all screens on four screen sizes and write the fingerprints to the output file."""
    page_path, out_path = sys.argv[1], sys.argv[2]
    out = {}
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for size, o in [
            ('phone', p.devices['iPhone 13']),
            ('narrow', p.devices['iPhone SE']),
            ('land', p.devices['iPhone 13 landscape']),
            ('desk', {'viewport': {'width': 1280, 'height': 800}}),
        ]:
            o = dict(o)
            o['reduced_motion'] = 'reduce'
            ctx = await b.new_context(**o)
            pg = await ctx.new_page()
            pg.set_default_timeout(6000)
            pg.on('pageerror', lambda e, s=size: errs.append(s + ': ' + str(e)))
            await pg.add_init_script(FREEZE)
            await pg.goto('file://' + page_path)
            await pg.wait_for_timeout(250)
            await pg.add_style_tag(
                content='*,*::before,*::after{transition:none!important;animation:none!important}'
            )
            await walk(pg, size, out)
            await ctx.close()
        await b.close()
    json.dump({'screens': out, 'errors': errs}, open(out_path, 'w'), indent=0, sort_keys=True)
    print(len(out), 'screens', 'errors', errs)


asyncio.run(main())
