"""A tour of every sheet and screen, plus overflow at phone and desktop sizes.

Walks one run: a combat scene, the robot and item sheets, every machine, each tab, a document,
the lift and ratify screens, levels 3 to 8, the boss meeting and death, the ending choice and
ending, and the death screen. It then starts a run on a landscape phone, a desktop window and
a small phone and checks for horizontal overflow.

Prints a few numbers, then `errors [...]` for page errors. Build first (python3 build.py), then
run from the project root:

    python3 test/browser/ui_all.py

Screenshots go to test/out/ (numbered by scenario, 10_ to 81_).
"""
import asyncio, sys, json
from common import *
from playwright.async_api import async_playwright

OUT = SP


async def main():
    """Tour the screens on an iPhone 13, then check layout on three other screen sizes."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)))
        await setup(page)
        await page.click('[data-a="newRun"]')
        await page.click('[data-a="ncCh:furnace"]')
        await page.click('[data-a="ncGo"]')
        await page.click('[data-a="storySkip"]')
        await page.wait_for_timeout(500)
        await page.click('[data-a="walkSkip"]')
        ev = page.evaluate
        # Combat scene: bring two hostiles close
        await ev(
            """(()=>{const p=player();const sp=openAround(p.x,p.y-4<3?p.y+4:p.y-4,2,3);sp.forEach((s,i)=>{const b=spawnBot(i?'bail2':'bail1',s[0],s[1]);b.aware=50;});computeFOV();refreshNow();})()"""
        )
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + '10_lock.png')
        for i in range(3):
            box = await page.locator('#seal').bounding_box()
            await page.touchscreen.tap(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
            await page.wait_for_timeout(180)
        await page.screenshot(path=OUT + '11_fire.png')
        await page.wait_for_timeout(700)
        # hold seal for solution
        await ev("(()=>{const b=currentLock()||targetsInView()[0]; if(b) openBot(b);})()")
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '12_bot.png')
        await ev("closeSheet()")
        # floor item sheet
        await ev(
            """(()=>{const p=player();G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));G.map.items.push({x:p.x,y:p.y,part:makePart('slug',{prov:'Taken from Bailiff-204',affix:'tuned'})});p.parts.push(makePart('hook',{prov:'x'}));derive(p);refreshNow();openItem(itemAt(p.x,p.y));})()"""
        )
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '13_item.png')
        await ev("closeSheet()")
        # Every machine sheet
        for t in ['terminal', 'fab', 'repair', 'scrap', 'coolant', 'npc']:
            await ev(
                f"""(()=>{{let k=G.map.mach.find(m=>m.type=='{t}'); if(!k) k=addMachine(G.map,'{t}',1,1,{{name:'{t}',tier:1,trace:0,used:{{}},charges:30,coreCharges:30,enc:'sorter'}}); openMachine(k);}})()"""
            )
            await page.wait_for_timeout(80)
            await page.screenshot(path=OUT + f'20_{t}.png')
            if t == 'terminal':
                await page.click('[data-a="hack:map"]')
                await page.wait_for_timeout(120)
                await page.screenshot(path=OUT + '21_hack.png')
            if t == 'fab':
                await page.click('[data-a="fabTab:refit"]')
                await page.wait_for_timeout(60)
                await page.screenshot(path=OUT + '22_refit.png')
                await page.click('[data-a="fabTab:build"]')
            if t == 'npc':
                await page.click('[data-a="enc:0"]')
                await page.wait_for_timeout(60)
            await ev("closeSheet()")
        for tab in ['bag', 'map', 'file', 'log', 'menu']:
            await page.click(f'#tabs [data-a="tab:{tab}"]')
            await page.wait_for_timeout(80)
            await page.screenshot(path=OUT + f'30_{tab}.png')
            await ev("closeSheet()")
        # Doc view
        await page.click('#tabs [data-a="tab:file"]')
        await page.click('[data-a="docOpen:order1"]')
        await page.wait_for_timeout(60)
        await page.screenshot(path=OUT + '31_doc.png')
        await page.click('[data-a="codexTab:manual"]')
        await page.click('[data-a="codexTab:stats"]')
        await page.click('[data-a="codexTab:bots"]')
        await ev("closeSheet()")
        # Ascend + ratify
        await ev(
            """(()=>{const p=player();moveBot(p,G.map.ux,G.map.uy);computeFOV();refreshNow();})()"""
        )
        await page.wait_for_timeout(60)
        hub = await page.locator('#helm').bounding_box()
        await page.touchscreen.tap(hub['x'] + hub['width'] / 2, hub['y'] + hub['height'] / 2)
        await page.wait_for_timeout(120)
        await page.screenshot(path=OUT + '40_ascend.png')
        await page.click('[data-a="goUp"]')
        await page.wait_for_timeout(120)
        await page.screenshot(path=OUT + '41_ratify.png')
        await page.click('[data-a="ratSlot:arms"]')
        await page.click('[data-a="ratSlot:torso"]')
        await page.click('.optlist [data-a^="ratFw"]')
        await page.wait_for_timeout(50)
        await page.click('[data-a="ratDone"]')
        await page.wait_for_timeout(300)
        await page.screenshot(path=OUT + '42_s2.png')
        # Save/load
        saved = await ev("(saveNow(), (localStorage.getItem('deathstack.save')||'').length)")
        print('save bytes', saved)
        await ev("(()=>{loadState(saveState());enterPlay();})()")
        # Reach the top: ascend through the remaining levels, ratifying each time
        for d in range(2, 8):
            await ev("""(()=>{const p=player();moveBot(p,G.map.ux,G.map.uy);Game.ascend();})()""")
            await page.wait_for_timeout(40)
            await ev(
                """(()=>{while(G.pending.slots>0)Game.ratifySlot('torso');while(G.pending.fwChoices.length)Game.ratifyFirm(G.pending.fwChoices[0]);Game.finishRatify();clearScreen();refreshNow();})()"""
            )
            await page.wait_for_timeout(120)
            await page.screenshot(path=OUT + f'50_s{d+1}.png')
        info = await ev(
            "JSON.stringify({d:G.depth,boss:G.bots.filter(b=>b.boss).map(b=>[b.x,b.y]),x:player().x,y:player().y})"
        )
        print(info)
        # Boss meeting
        await ev(
            """(()=>{const p=player();const s=openAround(32,15,1,3)[0];moveBot(p,s[0],s[1]);computeDM();computeFOV();Game.playerWait();Game.playerWait();refreshNow();})()"""
        )
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + '60_boss.png')
        await ev("closeSheet()")
        await ev(
            """(()=>{const b=G.bots.find(b=>b.boss);killBot(b,player(),'KI');refreshNow();})()"""
        )
        await page.wait_for_timeout(800)
        await page.screenshot(path=OUT + '61_bossdead.png')
        await ev("closeSheet()")
        await ev(
            """(()=>{G.docs=Object.keys(DOCS);G.seals=3;const p=player();moveBot(p,32,9);computeFOV();refreshNow();openMachine(machAt(32,8));})()"""
        )
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '62_choice.png')
        await page.click('[data-a="endPick:residuary"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '63_ending.png', full_page=False)
        await page.click('[data-a="toTitle"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '64_title2.png')
        # Death: a new run, then the player is killed
        await page.click('[data-a="newRun"]')
        await page.click('[data-a="ncGo"]')
        await page.click('[data-a="storySkip"]')
        await page.wait_for_timeout(100)
        await ev(
            """(()=>{const p=player();p.core=1;killBot(p,{name:'Bailiff',tag:'-204'},'KI');})()"""
        )
        await page.wait_for_timeout(1300)
        await page.screenshot(path=OUT + '70_death.png')
        print('errors', errs)
        await ctx.close()
        # Landscape and desktop views
        for name, opts in [
            ('land', {**p.devices['iPhone 13 landscape']}),
            ('desk', {'viewport': {'width': 1280, 'height': 800}}),
            ('small', {**p.devices['iPhone SE']}),
        ]:
            ctx = await b.new_context(**opts)
            page = await ctx.new_page()
            page.on('pageerror', lambda e: errs.append(name + ' PAGEERR ' + str(e)))
            await setup(page)
            await page.click('[data-a="newRun"]')
            await page.click('[data-a="ncGo"]')
            await page.click('[data-a="storySkip"]')
            await page.wait_for_timeout(500)
            await page.click('[data-a="walkSkip"]')
            await page.evaluate(
                """(()=>{const p=player();const sp=openAround(p.x,p.y-3<3?p.y+3:p.y-3,1,3);sp.forEach(s=>{spawnBot('bail1',s[0],s[1]).aware=50;});computeFOV();refreshNow();})()"""
            )
            await page.wait_for_timeout(300)
            await page.screenshot(path=OUT + f'80_{name}.png')
            await page.click('#tabs [data-a="tab:rack"]')
            await page.wait_for_timeout(80)
            await page.screenshot(path=OUT + f'81_{name}_rack.png')
            ov = await page.evaluate("document.documentElement.scrollWidth > innerWidth")
            print(name, 'overflow', ov)
            await ctx.close()
        print('errors', errs)
        await b.close()


asyncio.run(main())
