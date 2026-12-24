"""Screenshot of a crowd of robots, plus a check of how rigs and moods are drawn.

Not pass or fail: look at test/out/z_final.png. Prints the rig descriptions before and after
parts are removed or added, and the mood of a robot when calm, alert and stunned, then the
page errors. Build first (python3 build.py), then run from the project root:

    python3 test/browser/live.py
"""
import asyncio, sys
from common import *
from playwright.async_api import async_playwright


async def main():
    """Start a run, print rig and mood data, then screenshot a group of robots."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await setup(page)
        await page.click('[data-a="newRun"]')
        await page.click('[data-a="ncGo"]')
        await page.click('[data-a="storySkip"]')
        await page.wait_for_timeout(500)
        await page.click('[data-a="walkSkip"]')
        ev = page.evaluate
        # Rig strings with the prop removed and with new parts added; moods calm, alert, stunned
        r = await ev(
            """()=>{const p=player();const s=()=>JSON.stringify(rigFrom(p.parts));const a=s();
          p.parts=p.parts.filter(q=>q.kind!=='drive');derive(p);const b1=s();
          p.parts.push(makePart('tr_hauler',{}),makePart('rocket',{}),makePart('pl_steel',{}));derive(p);const c=s();
          const u=spawnBot('bail2',p.x,p.y);const m0=botMood(u);u.aware=9;const m1=botMood(u);u.stun=2;const m2=botMood(u);OCC.delete(idx(u.x,u.y));OCC.set(idx(p.x,p.y),p);G.bots.pop();
          return {a,b1,c,moods:[m0,m1,m2]}}"""
        )
        print(r)
        # Spawn five robot kinds on visible tiles, the first three alert, for the screenshot
        await ev(
            """()=>{const p=player();const c=[];for(let y=p.y-5;y<=p.y+5;y++)for(let x=p.x-5;x<=p.x+5;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)>=2)c.push([x,y]);['bail2','serv1','repo1','lien','docket'].forEach((k,i)=>{const s=c[(i*7)%c.length];if(!botAt(s[0],s[1])){const b=spawnBot(k,s[0],s[1]);if(i<3)b.aware=40;}});computeFOV();refreshNow();}"""
        )
        await page.wait_for_timeout(400)
        await page.screenshot(path=SP + 'z_final.png')
        print('errors', errs)
        await b.close()


asyncio.run(main())
