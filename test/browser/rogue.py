"""Checks lost fights, reboots and Permadeath.

Scenarios: the creator's patrol density; disabling a robot through the real controls; walking to
it and gutting it (parts keep their wear, a disabled robot never reboots); a powered robot that
reboots and a boss that cannot be disabled; a takedown (the player loses a fight), including
thieves carrying stolen parts, the grace period, a reload on the takedown screen and getting the
parts back; rejection of bad mode, density and fire-mode fields in a save; five takedowns in a
row not softlocking; and Permadeath ending the run in Permadeath mode.

Prints what it saw, then `errors [...]` for page errors. Build first (python3 build.py), then
run from the project root:

    python3 test/browser/rogue.py

Screenshots go to test/out/ (r_*.png).
"""
import asyncio, sys
from common import *
from playwright.async_api import async_playwright


async def main():
    """Play the scenarios on an iPhone 13, then start a Permadeath run on a fresh context."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.set_default_timeout(5000)
        await setup(pg)
        ev = pg.evaluate
        await pg.click('[data-a="newRun"]')
        await pg.wait_for_timeout(60)
        await pg.click('[data-a="ncDens:light"]')
        await pg.wait_for_timeout(30)
        # Scenario: creator density choice
        print('creator', await ev("[NEW.density,NEW.mode]"))
        await ev("document.querySelector('[data-a=\"ncDens:light\"]').scrollIntoView()")
        await pg.wait_for_timeout(50)
        await pg.screenshot(path=SP + 'r_creator.png')
        await pg.click('[data-a="ncDens:normal"]')
        await pg.click('[data-a="ncGo"]')
        await pg.click('[data-a="storySkip"]')
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="walkSkip"]')
        await pg.wait_for_timeout(300)
        await ev("Training.active=false;Training.hide();refreshNow()")
        print(
            'patrol bots L1',
            await ev("G.bots.filter(b=>b.fac==='estate').length"),
            await ev("[G.mode,G.density]"),
        )
        # Spawn a target beside us, switch to disable, shoot it through the real controls
        await ev(
            """(()=>{const p=player();const c=[];for(let y=p.y-3;y<=p.y+3;y++)for(let x=p.x-3;x<=p.x+3;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)===2)c.push([x,y]);const t=spawnBot('bail2',c[0][0],c[0][1]);t.aware=30;t.core=1;window.TG=t;computeFOV();refreshNow();})()"""
        )
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="fireMode"]')
        await pg.wait_for_timeout(60)
        await pg.screenshot(path=SP + 'r_mode.png')
        print(
            'mode',
            await ev("[G.fireMode,document.querySelector('.seal-t').textContent]"),
            'hit rows',
            await ev(
                "Game.hitCalc(player(),TG,player().parts.find(q=>q.kind==='weapon'),{}).rows.filter(r=>r[0]==='Holding back')"
            ),
        )
        sb = await pg.locator('#seal').bounding_box()
        for i in range(12):
            if await ev("!!TG.disabled||!!TG.dead"):
                break
            await pg.touchscreen.tap(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2)
            await pg.wait_for_timeout(180)
        print(
            'disabled',
            await ev(
                "[TG.disabled,TG.dead,TG.core,V.lock,targetsInView().includes(TG),Game.hostile(TG,player())]"
            ),
        )
        await ev("player().core=player().coreMax;refreshNow()")
        await pg.wait_for_timeout(350)
        await pg.screenshot(path=SP + 'r_offline.png')
        # Walk to it by tapping it (the gut sheet then offers a walk button)
        mb = await pg.locator('#map').bounding_box()
        pos = await ev("tileToScreen(TG.x+.5,TG.y+.5)")
        await pg.touchscreen.tap(mb['x'] + pos[0], mb['y'] + pos[1])
        await pg.wait_for_timeout(120)
        await pg.screenshot(path=SP + 'r_gut1.png')
        if await pg.locator('[data-a^="gutWalk"]').count():
            await pg.click('[data-a^="gutWalk"]')
            await pg.wait_for_timeout(700)
        print(
            'adjacent sheet',
            await ev("[cheb(player().x,player().y,TG.x,TG.y),!!SHEET,hubInfo().t]"),
        )
        await pg.screenshot(path=SP + 'r_gut2.png')
        # Pull everything including power, confirm no reboot
        print('pull', await ev("TG.parts.map(q=>q.id)"))
        q0 = await ev("TG.parts.find(q=>q.kind==='power').integ")
        n0 = await ev("player().inv.length")
        print(
            'STATE',
            await ev(
                """JSON.stringify({d:cheb(player().x,player().y,TG.x,TG.y),p:[player().x,player().y],t:[TG.x,TG.y],sheet:!!SHEET,dis:TG.disabled,dead:!!TG.dead,core:player().core,parts:TG.parts.length,pull:document.querySelectorAll('[data-a^=gutPull]').length,disabledBtn:[...document.querySelectorAll('[data-a^=gutPull]')].filter(b=>b.disabled).length,foes:targetsInView().map(b=>b.name),toast:document.getElementById('toast').textContent,screen:!document.getElementById('screen').hidden,down:!!G.pendingDown,log:G.log.slice(-4).map(l=>l.text)})"""
            ),
        )
        await pg.locator('[data-a^="gutPull"]').first.click()
        await pg.wait_for_timeout(100)
        print(
            'after pull',
            await ev("[TG.parts.length,player().inv.length,TG.parts.some(q=>q.kind==='power')]"),
            'was',
            n0,
            'integ kept',
            q0,
            await ev("player().inv[player().inv.length-1].integ"),
        )
        print(
            'never reboots',
            await ev(
                "(()=>{TG.rebootAt=G.clock;for(let i=0;i<3;i++)Game.playerWait();return TG.disabled})()"
            ),
        )
        await ev("closeSheet()")
        # A powered one reboots; finish and push work
        # (then check that a boss cannot be disabled)
        print(
            'reboot',
            await ev(
                """(()=>{const p=player();const s=openAround(p.x,p.y,1,2)[0];const u=spawnBot('bail1',s[0],s[1]);u.core=1;damageBot(u,50,'KI',p,null,{});const d=u.disabled;u.rebootAt=G.clock;Game.playerWait();Game.playerWait();const r=[d,u.disabled,u.core,Game.hostile(u,p)];u.core=1;damageBot(u,50,'KI',p,null,{});const d2=u.disabled;Game.shovePast(u);const pushed=cheb(p.x,p.y,u.x,u.y)===1&&u.disabled;Game.finishBot(u);return r.concat([d2,pushed,!!u.dead])})()"""
            ),
        )
        print(
            'boss immune',
            await ev(
                """(()=>{const f=G.flags.magistrateDead;const s=spawnBot('magistrate',2,2);s.parts=[];derive(s);s.core=1;damageBot(s,500,'KI',player(),null,{});const a=[!!s.disabled,!!s.dead];G.flags.magistrateDead=f;return a})()"""
            ),
        )
        await ev("closeSheet()")
        await pg.wait_for_timeout(600)
        await ev("closeSheet();G.fireMode='kill'")
        # Scenario: takedown. The player is knocked out by a robot and loses things.
        await ev(
            """(()=>{const p=player();for(const id of ['slug','pl_steel','hk_stamp','tg_scope'])p.inv.push(makePart(id,{}));p.scrap=30;derive(p);refreshNow();})()"""
        )
        before = await ev(
            "[player().x,player().y,player().parts.length,player().inv.length,player().coreMax,G.bots.filter(b=>b.thief).length]"
        )
        await ev(
            """(()=>{const p=player();const c=[];const s=openAround(p.x,p.y,1,2)[0];const k=spawnBot('bail1',s[0],s[1]);k.aware=30;window.K=k;p.core=0;playerDeath(k,'KI');})()"""
        )
        await pg.wait_for_timeout(150)
        await pg.screenshot(path=SP + 'r_down.png')
        print(
            'down',
            before,
            '->',
            await ev(
                "[player().x,player().y,player().parts.length,player().inv.length,player().core,player().coreMax,player().scrap,G.over,!!G.pendingDown,G.scrutiny]"
            ),
        )
        print(
            'thieves',
            await ev(
                "G.bots.filter(b=>b.thief).map(b=>[b.name,b.parts.filter(q=>q.stolen).map(q=>q.name),b.core])"
            ),
        )
        print(
            'grace',
            await ev(
                "(()=>{const p=player();const c=p.core;damageBot(p,50,'KI',{name:'x',st:{}},null,{});return c===p.core})()"
            ),
        )
        # Reload while the takedown screen is up
        await ev("saveNow()")
        await pg.reload()
        await pg.wait_for_timeout(300)
        await pg.click('[data-a="continue"]')
        await pg.wait_for_timeout(200)
        print('screen after reload', await pg.locator('[data-a="downOk"]').count())
        await pg.click('[data-a="downOk"]')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=SP + 'r_after.png')
        print(
            'thief visible on scan',
            await ev("SCAN.filter(b=>b.thief).length"),
            'hub',
            await ev("hubInfo().t"),
            'can act',
            await ev("(()=>{const t=G.turns;Game.playerWait();return G.turns>t})()"),
        )
        # Get parts back: kill a thief
        got = await ev(
            """(()=>{const t=G.bots.find(b=>b.thief);if(!t)return 'no thief';const names=t.parts.filter(q=>q.stolen).map(q=>q.name);const x=t.x,y=t.y;killBot(t,player(),'KI');const dropped=G.map.items.filter(i=>i.part&&cheb(i.x,i.y,x,y)<=4).map(i=>i.part.name);return [names,names.every(n=>dropped.includes(n))]})()"""
        )
        print('recover', got)
        await pg.click('#tabs [data-a="tab:map"]')
        await pg.wait_for_timeout(80)
        await pg.screenshot(path=SP + 'r_map.png')
        await ev("closeSheet()")
        # Bad save fields rejected, good one passes
        print('save ok', await ev("(()=>{const a=parseImport(makeRunFile(G));return a.kind})()"))
        for k, v in [('mode', '"x"'), ('density', '"x"'), ('fireMode', '"x"')]:
            print(
                'bad',
                k,
                await ev(
                    f"""(()=>{{const o=JSON.parse(makeRunFile(G));o.state.{k}={v};try{{parseImport(JSON.stringify(o));return 'ACCEPTED'}}catch(e){{return e.message}}}})()"""
                ),
            )
        # Repeated takedowns never softlock; permadeath still ends the run
        print(
            '5 downs',
            await ev(
                """(()=>{const p=player();const out=[];for(let i=0;i<5;i++){takedown(null,'KI');Game.clearDown();clearScreen();const sl=q=>p.parts.filter(x=>x.kind===q).length;Game.playerWait();out.push([p.core,p.coreMax,sl('power')>0,sl('drive')>0,sl('weapon')>0,p.parts.length,G.bots.filter(b=>b.thief).length]);}return out})()"""
            ),
        )
        print('errors', errs)
        await ctx.close()
        # Scenario: Permadeath mode on a fresh context; dying ends the run
        ctx = await b.new_context(**p.devices['iPhone 13'])
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('iron ' + str(e)))
        await setup(pg)
        await pg.click('[data-a="newRun"]')
        await pg.click('[data-a="ncMode:iron"]')
        await pg.click('[data-a="ncGo"]')
        await pg.click('[data-a="storySkip"]')
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="walkSkip"]')
        await pg.wait_for_timeout(100)
        await pg.evaluate(
            "(()=>{const p=player();p.core=0;playerDeath({name:'x',tag:''},'KI');})()"
        )
        await pg.wait_for_timeout(1300)
        print(
            'iron',
            await pg.evaluate("[G.mode,!!G.over,!!G.pendingDown]"),
            await pg.locator('[data-a="newRun"]').count(),
        )
        print('errors', errs)
        await b.close()


asyncio.run(main())
