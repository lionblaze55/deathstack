#!/usr/bin/env python3
"""Checks with a clear pass or fail. Each prints its name, and any failure fails the script.

Covers the body slots and where hits land, saves from the old version, the Android updater and
Back button, offline fonts, and bugs that were fixed and shouldn't come back. Build first
(python3 build.py), then run it from anywhere: python3 test/browser/checks.py
"""
import asyncio
import json
import sys

from common import *
from playwright.async_api import async_playwright

START = """beginGame(Object.assign({},NEW,{seed:'FIX1',chassis:'bailiff',doctrine:'%s'}));
closeSheet();Training.active=false;Training.hide();CFG.hints=false;clearScreen();refreshNow();"""

# Clears a space around the player, so only the map's edge could block a keypress.
OPEN_AREA = """(()=>{const p=player();for(let y=p.y-2;y<=p.y+2;y++)for(let x=p.x-2;x<=p.x+2;x++)
 {G.map.t[idx(x,y)]=T.FLOOR;const o=botAt(x,y);if(o&&!o.isP)killBot(o,p);}
 G.map.mach=G.map.mach.filter(k=>Math.abs(k.x-p.x)>2||Math.abs(k.y-p.y)>2);
 G.map.items=[];computeFOV();})()"""

# Where 4000 hits land on a Repo Officer (torso: generator and plate, two legs, one weapon).
WHERE = """(aim)=>{const p=player();const t=spawnBot('bail2',p.x+1,p.y);const n={core:0,head:0,torso:0,arms:0,legs:0};
 for(let i=0;i<4000;i++){const q=pickHitPart(t,{aim});n[q?q.slot:'core']++;}
 OCC.delete(idx(t.x,t.y));G.bots.splice(G.bots.indexOf(t),1);for(const k in n)n[k]/=4000;return n;}"""

EXPLOSIVE = """(()=>{const p=player();const c=[];
 for(let y=p.y-5;y<=p.y+5;y++)for(let x=p.x-5;x<=p.x+5;x++)
  if(Game.isOpen(x,y)&&!botAt(x,y)&&cheb(x,y,p.x,p.y)>=2)c.push([x,y]);
 const t=spawnBot('bail2',c[0][0],c[0][1]);
 const hit=(res,shield)=>{t.st.res={EX:res};t.st.shield=shield;t.core=t.coreMax=1e6;
  t.parts.forEach(q=>{q.integ=q.max=1e6;});const sum=()=>t.parts.reduce((s,q)=>s+q.integ,0)+t.core;
  const before=sum();damageBot(t,300,'EX',null,null,{});return before-sum();};
 const plain=hit(0,0),res=hit(.5,0),robotShield=hit(0,.5);
 p.st.res={EX:0};p.st.shield=.5;p.energy=1000;p.st.eCap=1000;p.core=p.coreMax=1e6;
 p.parts.forEach(q=>{q.integ=q.max=1e6;});G.graceUntil=0;
 const e0=p.energy;damageBot(p,300,'EX',null,null,{});
 return {plain,res,robotShield,cost:e0-p.energy};})()"""


async def main():
    results = []
    errors = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('ok   ' if ok else 'FAIL ') + name, detail if not ok else '')

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={'width': 1000, 'height': 800})
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        requests = []
        page.on('request', lambda r: requests.append(r.url))
        await setup(page)
        ev = page.evaluate

        # ---- Offline ----
        fonts = await ev(
            "document.fonts.ready.then(()=>[...document.fonts].filter(f=>f.status==='loaded').length)"
        )
        check('fonts are built in', fonts >= 3, fonts)
        outside = [u for u in requests if u.startswith('http')]
        check('nothing is loaded from the internet', not outside, outside)
        check('Cogmind is credited on the title', 'Cogmind' in await ev("$('screen').innerText"))

        # ---- Body slots ----
        check(
            'every part has a slot and a kind',
            await ev('Object.values(PART_DEFS).every(d=>SLOT_INFO[d.slot]&&KIND_INFO[d.kind])'),
        )
        fits = await ev(
            """Object.entries(CHASSIS).filter(([k,c])=>Object.keys(SLOT_INFO).some(s=>
            c.parts.filter(i=>PART_DEFS[i].slot===s).length>c.slots[s])).map(e=>e[0])"""
        )
        check('starting parts fit every frame', fits == [], fits)
        await ev(START % 'steady')
        hits = await ev(WHERE, 'any')
        check('torso and core take most hits', 0.55 < hits['torso'] + hits['core'] < 0.75, hits)
        check('an empty head is never hit', hits['head'] == 0, hits)
        arms = await ev(WHERE, 'arms')
        check('aiming at arms hits arms', arms['arms'] > 0.8, arms)
        core = await ev(WHERE, 'core')
        check('aiming at the core hits it more', core['core'] > hits['core'] * 1.8, (hits, core))
        head = await ev(WHERE, 'head')
        check('aiming at nothing counts as uncalled', abs(head['core'] - hits['core']) < 0.05, head)
        cover = await ev(
            """(()=>{const p=player();const share=()=>{let n=0;for(let i=0;i<6000;i++)if(!pickHitPart(p,{}))n++;return n/6000;};
            const bare=share();p.parts.push(makePart('lg_skirt',{}));const legs=share();p.parts.pop();
            p.parts.push(makePart('pl_steel',{}));const torso=share();p.parts.pop();return {bare,legs,torso};})()"""
        )
        check('leg armor does not cover the core', abs(cover['legs'] - cover['bare']) < 0.03, cover)
        check('torso armor does', cover['torso'] < cover['bare'] * 0.6, cover)
        aims = await ev(
            """(()=>{const p=player();const c=[];for(let y=p.y-5;y<=p.y+5;y++)for(let x=p.x-5;x<=p.x+5;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&!botAt(x,y))c.push([x,y]);
            const t=spawnBot('bail1',c[0][0],c[0][1]);V.lock=t.id;G.aim='any';const seen=[];for(let i=0;i<6;i++){ACT.aim();seen.push(G.aim);}G.aim='any';return seen;})()"""
        )
        check('called shots skip empty slots', 'head' not in aims and 'legs' in aims, aims)
        nose = await ev(
            """(()=>{const run=keep=>{const base=saveState();let closer=0;const far=[];
            for(let y=1;y<MH-1;y++)for(let x=1;x<MW-1;x++)if(Game.isOpen(x,y)&&DM[idx(x,y)]>30&&!VIS[idx(x,y)])far.push([x,y]);
            for(let k=0;k<20;k++){loadState(base);const p=player();G.bots=[p];OCC=new Map([[idx(p.x,p.y),p]]);G.scrutiny=60;R();
              const s=far[Math.floor(k*far.length/20)];const t=spawnBot('serv1',s[0],s[1]);t.hunter=1;
              if(!keep){t.parts=t.parts.filter(q=>q.slot!=='head');derive(t);}
              const d0=DM[idx(t.x,t.y)];for(let i=0;i<12;i++)botAct(t);closer+=d0-DM[idx(t.x,t.y)];}
            loadState(base);return closer/20;};return [run(true),run(false)];})()"""
        )
        check('a Bloodhound without its sniffer loses the trail', nose[0] > 10 and nose[1] < 7, nose)

        # ---- Saves from version 4, when the game was called Deadstack ----
        old = json.loads((ROOT / 'test' / 'fixtures' / 'saves-v4.json').read_text())
        for name, state in old.items():
            file = json.dumps({'format': 'deadstack-save', 'formatVersion': 1, 'kind': 'run', 'state': state})
            out = await ev(
                "t=>{try{const r=parseImport(t);return [r.state.v,Object.values(r.state.bots[0].slots).join()]}catch(e){return String(e.message)}}",
                file,
            )
            check(f'old save imports: {name}', out[0] == 5, out)
        await ev('s=>{G=null;localStorage.clear();localStorage.setItem("deadstack.save",s)}', json.dumps(old['v4-mid']))
        await page.reload()
        await page.wait_for_timeout(200)
        await page.click('[data-a="continue"]')
        await page.wait_for_timeout(200)
        check('an old autosave continues', await ev('!!G&&G.v===5&&G.depth===3'))
        await ev('localStorage.clear()')

        # ---- Android: updater and Back ----
        await page.add_init_script(
            "window.AndroidUpdate={calls:[],check(m){this.calls.push('check '+m)},install(){this.calls.push('install')}}"
        )
        await page.reload()
        await page.wait_for_timeout(250)
        calls = await ev('AndroidUpdate.calls')
        check('checks for updates on launch', calls == ['check false'], calls)
        await ev("Updates.onChecked({version:'9.0.0',notes:'• New <b>thing</b>',size:3145728},false)")
        text = await ev("$('sheet').innerText")
        check('update popup shows the notes', '9.0.0' in text and '<b>thing</b>' in text, text)
        await page.click('[data-a="updateGo"]')
        await ev('Updates.onProgress(40)')
        check('download progress shows', '40%' in await ev("$('sheet').innerText"))
        await ev('Updates.onInstallFailed()')
        check('a failed download can be retried', await page.locator('[data-a="updateGo"]').is_enabled())
        await page.click('[data-a="updateNever"]')
        check('updates can be turned off', await ev('CFG.updates') is False)
        await page.reload()
        await page.wait_for_timeout(250)
        check('and stay off', await ev('AndroidUpdate.calls') == [])
        await page.click('[data-a="settingsScreen"]')
        check('settings can check now', await page.locator('[data-a="updateCheck"]').count() == 1)
        check('Back leaves settings', await ev('__back()') and await page.locator('.logo').count() == 1)
        check('Back on the title does nothing', await ev('__back()') is False)
        await ev(START % 'steady')
        await ev('openRack()')
        check('Back closes a sheet', await ev('__back()') and await ev('!SHEET'))
        await ev("localStorage.clear();CFG.updates=true")

        # ---- Fixed bugs ----
        for key, dx, dy in [('n', 1, 1), ('l', 1, 0)]:
            await ev(OPEN_AREA)
            before = await ev('[player().x,player().y]')
            await page.keyboard.press(key)
            after = await ev('[player().x,player().y]')
            check(f'{key} key moves', after == [before[0] + dx, before[1] + dy], (before, after))
        music = await ev('CFG.music')
        await page.keyboard.press('v')
        check('v key toggles music', await ev('CFG.music') != music)

        firmware = await ev(
            "Object.keys(FIRMWARE).filter(k=>FIRMWARE[k].doctrine&&k!=='steady')[0]"
        )
        await ev(START % firmware)
        await ev(
            "NEW.doctrine='steady';ACT.retrySeed();closeSheet();Training.active=false;Training.hide();clearScreen();"
        )
        check('retry keeps the starting firmware', await ev('G.fw[0]') == firmware)

        reason = await ev(
            """(()=>{const p=player();const w=makePart('rivet',{});w.e=10;w.m=0;w.range=20;p.parts=[w];derive(p);
            p.energy=10;const l=volleyPlan(p.x+1,p.y).list[0];return [l.can,l.why];})()"""
        )
        check('a weapon that can fire gives no reason not to', reason == [True, ''], reason)

        await ev('applyCfg();resizeCanvas();')
        await page.mouse.move(500, 200)
        await page.mouse.wheel(0, -100)
        await page.wait_for_timeout(50)
        tile = await ev('CFG.tile')
        saved = await ev("JSON.parse(store.get('cfg')||'{}').tile")
        check('wheel zoom is saved', saved == tile, (saved, tile))

        ratio = await ev(
            """(()=>{const out={};for(const a of ['tuned','proto','heirloom']){const b=makePart('rail',{}),q=makePart('rail',{affix:a});
            out[a]=[Math.round((q.dmg[1]/b.dmg[1]-1)*100),AFFIXES[a].note];}return out;})()"""
        )
        for name, (real, note) in ratio.items():
            shown = int(note.split('% output')[0].split('+')[-1])
            check(f'{name} note matches its numbers', abs(real - shown) <= 2, (real, note))

        # Browsers call a sort's comparator different numbers of times. One extra call must not
        # change a level.
        layout = """(()=>{Game.newGame({seed:'%s',chassis:'bailiff',difficulty:'standard',mode:'reboot',density:'normal',name:'X',doctrine:'steady'});
          return JSON.stringify([G.map.mach.map(k=>[k.type,k.x,k.y]),G.bots.map(b=>[b.kind,b.x,b.y]),G.rs])+G.map.t.join('');})()"""
        extra_call = """(()=>{const real=Array.prototype.sort;
            Array.prototype.sort=function(f){if(f&&this.length>1)f(this[0],this[1]);return real.call(this,f);};
            try{return %s;}finally{Array.prototype.sort=real;}})()"""
        same = 0
        for i in range(12):
            level = layout % f'SORT{i}'
            same += await ev(level) == await ev(extra_call % level)
        check('a seed gives the same level in every browser', same == 12, same)

        await ev(START % 'steady')
        ex = await ev(EXPLOSIVE)
        check('explosive resistance applies once', 0.45 <= ex['res'] / ex['plain'] <= 0.55, ex)
        check('robot shields apply once', 0.45 <= ex['robotShield'] / ex['plain'] <= 0.55, ex)
        check('your shield charges once', ex['cost'] == 75, ex)

        await ev(START % 'steady')
        bad = await ev(
            """(()=>{const fails=[];const test=w=>{try{checkState(JSON.parse(saveState()));}catch(e){fails.push(w+': '+e.message);}};
            test('new');for(let i=0;i<150&&!G.over;i++){const d=DIRS[i%8];Game.playerMove(d[0],d[1]);if(i%10==0)test('step '+i);}
            takedown({name:'X',tag:''},'KI');test('takedown');ACT.downOk();test('after');return fails;})()"""
        )
        check('every autosave passes its own checks', bad == [], bad)
        await ev('saveNow()')
        good = await ev("store.get('save')")
        await ev(
            "(()=>{const s=JSON.parse(store.get('save'));s.bots[0].name='<img>';store.set('save',JSON.stringify(s));G=null;ACT.continue();})()"
        )
        check('a damaged autosave is refused', await ev('G===null'))
        check('and kept', (await ev("store.get('save')")) is not None)
        await ev("s=>{store.set('save',s);ACT.continue();}", good)
        check('a good autosave loads', await ev('G!==null&&!G.over'))

        await browser.close()
    print('errors', errors)
    print(f'{sum(results)} of {len(results)} checks passed')
    sys.exit(0 if all(results) and not errors else 1)


asyncio.run(main())
