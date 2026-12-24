"""Takes a screenshot of a gallery of every robot portrait and machine icon.

Not pass or fail: look at test/out/g.png. Prints the page errors it caught. Build first
(python3 build.py), then run from the project root:

    python3 test/browser/gallery.py
"""
import asyncio, sys
from common import *
from playwright.async_api import async_playwright


async def main():
    """Draw the gallery over the title screen and screenshot it."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1000, 'height': 760})
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await setup(page)
        # Fill the screen element with a grid: all robot kinds, moods, hurt and stripped
        # variants of one robot, then the machine and part icons.
        await page.evaluate("""()=>{
          const scr=document.getElementById('screen');scr.hidden=false;
          const kinds=Object.keys(BOTS);
          let h='<div style="display:grid;grid-template-columns:repeat(9,1fr);gap:6px;padding:8px;background:#1a1228;color:#fff;font:10px monospace">';
          for(const k of kinds){const s=kindSpec(k);h+=`<div>${portraitHTML(specURL(s),96,'')}${BOTS[k].name}</div>`;}
          const st=kindSpec('bail2');for(const m of ['sleep','angry','stun','civil']){h+=`<div>${portraitHTML(specURL({...st,mood:m}),96,'')}mood ${m}</div>`;}
          h+=`<div>${portraitHTML(specURL({...st,hurt:true}),96,'')}hurt</div>`;
          h+=`<div>${portraitHTML(specURL({...st,rig:{...st.rig,drive:'none',arms:[]}}),96,'')}stripped</div>`;
          for(const ic of ['terminal','fab','repair','scrap','coolant','cap','lectern','lamp','power','legs','treads','wheels','hover','flight','armor','chip','ballistic','energy','launcher','melee'])h+=`<div>${portraitHTML(canvasURL(iconCanvas(ic,'#27e6ff','#ff2e88')),72,'')}${ic}</div>`;
          scr.innerHTML=h+'</div>';}""")
        await page.wait_for_timeout(100)
        await page.screenshot(path=SP + 'g.png')
        print(errs)
        await b.close()


asyncio.run(main())
