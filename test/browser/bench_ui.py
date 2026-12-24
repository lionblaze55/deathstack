"""Checks the bench screens: strip, kitbash and repair.

Scenarios (numbered in the comments below): stripping a part with a full bag, the scrap cap,
kitbashing through the real UI, every kitbash outcome rendering, the repair tab (weld, patch,
donor parts), the patch floor, save round trip of part wear, and the recycler. Finally the
title-to-game flow is opened on a small phone and a landscape phone to look for tab overflow.

Prints what it saw, then `errors [...]` for page errors. Build first (python3 build.py), then
run from the project root:

    python3 test/browser/bench_ui.py

Screenshots go to test/out/ (b_*.png).
"""
import asyncio, sys, json
from common import *
from playwright.async_api import async_playwright


async def main():
    """Play the bench scenarios on an iPhone 13, then check tab overflow on two other screens."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        pg = await ctx.new_page()
        errs = []
        # Collect uncaught page errors; they are printed at the end
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await setup(pg)
        await pg.click('[data-a="newRun"]')
        await pg.click('[data-a="ncGo"]')
        await pg.click('[data-a="storySkip"]')
        await pg.wait_for_timeout(400)
        await pg.click('[data-a="walkSkip"]')
        ev = pg.evaluate
        print(
            'tabs',
            await ev(
                "[...document.querySelectorAll('#tabs button')].map(b=>b.textContent.trim())"
            ),
        )
        # Set up: clear nearby items, fill the bag with rivets and drop a worn slug under the player
        await ev(
            """(()=>{const p=player();G.map.items=G.map.items.filter(i=>cheb(i.x,i.y,p.x,p.y)>1);
          while(p.inv.length<p.st.inv)p.inv.push(makePart('rivet',{frac:.5,prov:'Taken from Repo Officer-204'}));
          G.map.items.push({x:p.x,y:p.y,part:makePart('slug',{affix:'worn',frac:.4,prov:'Lost'})});p.scrap=20;derive(p);refreshNow();})()"""
        )
        # 1. Full bag, standing on a part: strip it
        v0 = await ev(
            "[player().scrap,player().inv.length,G.map.items.filter(i=>i.part&&i.x==player().x&&i.y==player().y).length]"
        )
        await ev("openItem(itemAt(player().x,player().y))")
        await pg.wait_for_timeout(80)
        await pg.screenshot(path=SP + 'b_item.png')
        await pg.click('[data-a="itStrip"]')
        await pg.wait_for_timeout(100)
        print(
            'strip full bag',
            v0,
            '->',
            await ev(
                "[player().scrap,player().inv.length,G.map.items.filter(i=>i.part&&i.x==player().x&&i.y==player().y).length,!!SHEET]"
            ),
        )
        # 2. Scrap cap refuses without eating the part
        await ev(
            """(()=>{const p=player();p.scrap=p.st.scrapCap;G.map.items.push({x:p.x,y:p.y,part:makePart('slug',{})});refreshNow();openItem(itemAt(p.x,p.y));})()"""
        )
        await pg.wait_for_timeout(60)
        print('scrap full disabled', await pg.locator('[data-a="itStrip"]').is_disabled())
        await ev("closeSheet();player().scrap=60;refreshNow()")
        # 3. Kitbash through the real UI
        await pg.click('#tabs [data-a="tab:bench"]')
        await pg.wait_for_timeout(80)
        await pg.screenshot(path=SP + 'b_kit0.png')
        rows = pg.locator('[data-a^="benchPick"]')
        print('kit rows', await rows.count())
        for i in range(3):
            await pg.locator('[data-a^="benchPick"]').nth(i).click()
        await pg.wait_for_timeout(80)
        await pg.screenshot(path=SP + 'b_kit1.png', full_page=False)
        await pg.evaluate("document.querySelector('.sheet-b').scrollTop=9999")
        await pg.wait_for_timeout(50)
        await pg.screenshot(path=SP + 'b_kit2.png')
        await pg.click('[data-a="benchBoost:1"]')
        m0 = await ev("player().scrap")
        n0 = await ev("player().inv.length")
        await pg.click('[data-a="benchGo"]')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=SP + 'b_result.png')
        print(
            'kitbash',
            await ev(
                "benchResult&&[benchResult.outcome,benchResult.roll,benchResult.chance,benchResult.part&&partName(benchResult.part)]"
            ),
            'scrap',
            m0,
            '->',
            await ev("player().scrap"),
            'bag',
            n0,
            '->',
            await ev("player().inv.length"),
        )
        # 4. Every outcome renders
        for o in ['jackpot', 'success', 'side', 'refund', 'burn']:
            await ev(
                f"""(()=>{{benchTab='kit';benchResult={{outcome:'{o}',roll:42,chance:50,scrap:9,where:'bag',part:'{o}'==='refund'||'{o}'==='burn'?null:makePart('slug',{{affix:'proto',prov:'Kitbashed from A, B'}})}};drawSheet();}})()"""
            )
            await pg.wait_for_timeout(30)
            if o == 'jackpot':
                await pg.screenshot(path=SP + 'b_jackpot.png')
        await ev("benchResult=null;drawSheet()")
        # 5. Repair tab
        await ev(
            """(()=>{const p=player();p.parts.forEach(q=>q.integ=Math.max(1,Math.round(q.max*.3)));p.core=Math.round(p.coreMax*.3);p.scrap=80;p.inv.push(makePart(p.parts[0].id,{frac:.8}));derive(p);refreshNow();drawSheet();})()"""
        )
        await pg.click('[data-a="benchTab:fix"]')
        await pg.wait_for_timeout(60)
        await pg.screenshot(path=SP + 'b_fix.png')
        c0 = await ev("player().core")
        await pg.click('[data-a="benchWeld"]')
        await pg.wait_for_timeout(60)
        print('weld', c0, '->', await ev("player().core"), await ev("G.map.coreWelded"))
        q = await ev("(()=>{const q=player().parts[0];return [q.uid,q.integ,q.max]})()")
        await pg.click(f'[data-a="benchPatch:{q[0]}"]')
        await pg.wait_for_timeout(60)
        q2 = await ev(f"(()=>{{const q=findPart({q[0]});return [q.integ,q.max,q.baseMax]}})()")
        print('patch', q, '->', q2)
        await pg.click(f'[data-a="benchDonors:{q[0]}"]')
        await pg.wait_for_timeout(50)
        await pg.screenshot(path=SP + 'b_donors.png')
        await pg.locator(f'[data-a^="benchUse:{q[0]}:"]').first.click()
        await pg.wait_for_timeout(60)
        print(
            'donor',
            await ev(f"(()=>{{const q=findPart({q[0]});return [q.integ,q.max,q.baseMax]}})()"),
        )
        # 6. Worn-out patch floor never goes negative and never heals past max
        print(
            'patch floor',
            await ev(
                """(()=>{const p=player();const q=p.parts[1];let n=0;p.scrap=9999;for(let i=0;i<60;i++){q.integ=1;if(Game.patchPart(q))n++;else break;}return [n,q.integ,q.max,q.baseMax,q.integ<=q.max&&q.max>=Math.round(q.baseMax*.4)]})()"""
            ),
        )
        # 7. Strip tab, and save round trip keeps wear
        await pg.click('[data-a="benchTab:strip"]')
        await pg.wait_for_timeout(50)
        await pg.screenshot(path=SP + 'b_strip.png')
        await ev("closeSheet()")
        print(
            'roundtrip',
            await ev(
                """(()=>{const a=parseImport(makeRunFile(G));const q=a.state.bots[0].parts[1];return [q.max,q.baseMax,a.kind]})()"""
            ),
        )
        bad = await ev(
            """(()=>{const o=JSON.parse(makeRunFile(G));o.state.bots[0].parts[1].baseMax='x';try{parseImport(JSON.stringify(o));return 'ACCEPTED'}catch(e){return e.message}})()"""
        )
        print('bad baseMax', bad)
        # 8. Recycler pays full and takes floor parts
        print(
            'recycler',
            await ev(
                """(()=>{const p=player();p.scrap=0;const s=openAround(p.x,p.y,2,2);const k=addMachine(G.map,'scrap',s[0][0],s[0][1],{name:'R'});const f=makePart('slug',{});G.map.items.push({x:s[1][0],y:s[1][1],part:f});const field=Game.stripValue(f,false),mach=Game.stripValue(f);const near=cheb(s[1][0],s[1][1],p.x,p.y)<=1;openMachine(k);return [field,mach,near]})()"""
            ),
        )
        await pg.wait_for_timeout(60)
        await pg.screenshot(path=SP + 'b_recycler.png')
        await ev("closeSheet()")
        print('errors', errs)
        await ctx.close()
        # Smaller screens: start a run on each and check the tab bar does not overflow
        for name, o in [
            ('small', p.devices['iPhone SE']),
            ('land', p.devices['iPhone 13 landscape']),
        ]:
            c = await b.new_context(**o)
            g = await c.new_page()
            await setup(g)
            await g.click('[data-a="newRun"]')
            await g.click('[data-a="ncGo"]')
            await g.click('[data-a="storySkip"]')
            await g.wait_for_timeout(400)
            await g.click('[data-a="walkSkip"]')
            await g.wait_for_timeout(80)
            await g.screenshot(path=SP + f'b_{name}.png')
            print(
                name,
                'overflow tabs',
                await g.evaluate(
                    "[...document.querySelectorAll('#tabs button')].some(b=>b.scrollWidth>b.clientWidth+1)"
                ),
            )
            await c.close()
        await b.close()


asyncio.run(main())
