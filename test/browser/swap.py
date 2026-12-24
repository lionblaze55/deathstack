"""Checks the swap comparison shown when a part is picked up or opened from the bag.

Scenarios (numbered in the comments): previewing a swap changes nothing; the predicted stats
match the real result for every slot and option; verdicts in real situations; the phone layout
for a floor part in every slot (card count and overflow); the details and swap button; the bag
flow; and the preview when a slot is free.

Prints what it saw, then `errors [...]` for page errors. Build first (python3 build.py), then
run from the project root:

    python3 test/browser/swap.py

Screenshots go to test/out/ (s_*.png).
"""
import asyncio, sys, json
from common import *
from playwright.async_api import async_playwright

# Gives the player a fixed rig (parts in every slot, empty bag, no firmware), clears the floor
# under the player and refills energy, so each scenario starts from the same loadout.
SETUP = """(()=>{const p=player();p.slots={head:1,torso:4,arms:3,legs:2};p.parts=[];p.inv=[];G.fw=[];
 for(const [id,o] of [['gen_clerk',{}],['cell_dead',{}],['leg_bail',{}],['leg_bail',{}],['tg_scope',{}],['pl_tin',{}],['hs_vent',{}],['rivet',{}],['carbine',{frac:.4}],['hammer',{orig:true}]]) p.parts.push(makePart(id,o));
 G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));derive(p);p.energy=p.st.eCap;refreshNow();})()"""


async def main():
    """Run the swap scenarios on an iPhone 13."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await setup(pg)
        ev = pg.evaluate
        await pg.click('[data-a="newRun"]')
        await pg.click('[data-a="ncGo"]')
        await pg.click('[data-a="storySkip"]')
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="walkSkip"]')
        await pg.wait_for_timeout(200)
        await ev("Training.active=false;Training.hide()")
        await ev(SETUP)
        # 1. Preview changes nothing and uses no randomness
        print(
            'pure',
            await ev(
                """(()=>{const q=makePart('slug',{});const a=saveState();Game.previewSwap(q,player().parts[7].uid);Game.previewSwap(q,null);swapOptionsHTML(q,o=>'x:'+o.uid);attachPreviewHTML(q);return [saveState()===a]})()"""
            ),
        )
        # 2. Prediction matches reality, for every slot and every option
        print(
            'accuracy',
            await ev(
                """(()=>{const out={ok:0,bad:[]};const base=saveState();const ids=['slug','plasma_c','rocket','hammer','drum_fiss','ion_led','tr_hauler','hv_lift','fl_rotor','leg_bail','pl_comp','sh_def','tg_comp','hs_sink','st_rack','sc_deep'];
          for(const id of ids){ for(let k=0;k<3;k++){ loadState(base); const p=player(); const part=makePart(id,{}); p.inv.push(part); derive(p); const same=p.parts.filter(q=>q.slot===part.slot); const o=same[k%same.length]; const v=Game.previewSwap(part,o.uid); const before=JSON.stringify(v.after);
            const cap=p.slots[part.slot]; G.bots=[p]; Game.attachPart(part,o.uid); const real=Game.loadoutStats(p.parts,p.inv); const pa=JSON.parse(before); const diff=Object.keys(pa).filter(x=>x!=='armor'&&pa[x]!==real[x]); if(diff.length) out.bad.push([id,o.id,diff.map(x=>x+':'+pa[x]+'/'+real[x])]); else out.ok++; } }
          loadState(base); return out})()"""
            ),
        )
        await ev("enterPlay();Training.active=false;Training.hide()")
        # 3. Verdicts in real situations
        print(
            'verdicts',
            json.dumps(
                await ev(
                    """(()=>{const t={};const P=(id,o)=>makePart(id,o||{});const p=player();const v=(q,u)=>{const r=Game.previewSwap(q,p.parts.find(x=>x.id===u).uid);return [r.verdict,r.score,r.gains.map(g=>g.label),r.losses.map(g=>g.label),r.warn.length]};
          t.gun_up=v(P('slug'),'rivet');t.gun_down=v(P('staple'),'rivet');t.same_copy=v(P('rivet'),'rivet');t.worn_same=v(P('rivet',{frac:.2}),'rivet');t.lose_power=v(P('batt_file'),'gen_clerk');t.wheels=v(P('wh_cart'),'leg_bail');t.heavy=v(P('pl_vault'),'tg_scope');t.diff_job=v(P('sc_scan'),'hs_vent');t.gen_up=v(P('drum_fiss'),'cell_dead');return t})()"""
                ),
                indent=0,
            ).replace('\n', ' '),
        )
        # 4. Real phone flow: floor part, every slot
        for name, idp in [
            ('arms', 'slug'),
            ('torso', 'batt_file'),
            ('legs', 'wh_cart'),
            ('head', 'sc_scan'),
        ]:
            await ev(
                f"""(()=>{{const p=player();G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));G.map.items.push({{x:p.x,y:p.y,part:makePart('{idp}',{{}})}});refreshNow();openItem(itemAt(p.x,p.y));}})()"""
            )
            await pg.wait_for_timeout(70)
            await ev(
                "document.querySelector('.sheet-b').scrollTop=document.querySelector('.swapcard')?document.querySelector('.swapcard').offsetTop-260:0"
            )
            await pg.wait_for_timeout(40)
            await pg.screenshot(path=SP + f's_{name}.png')
            print(
                name,
                'cards',
                await pg.locator('.swapcard').count(),
                'overflow',
                await ev(
                    "[...document.querySelectorAll('.swapcard')].some(c=>c.scrollWidth>c.clientWidth+1)"
                ),
            )
            if name != 'arms':
                await ev("closeSheet()")
        # 5. Details open, then the swap button works
        await ev(
            """(()=>{const p=player();G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));G.map.items.push({x:p.x,y:p.y,part:makePart('slug',{})});openItem(itemAt(p.x,p.y));})()"""
        )
        await pg.wait_for_timeout(60)
        await pg.locator('.swapmore summary').first.click()
        await pg.wait_for_timeout(50)
        await pg.screenshot(path=SP + 's_more.png')
        n = await ev("player().parts.filter(q=>q.kind==='weapon').map(q=>q.id).join()")
        old = await pg.locator('.swapcard [data-a^="itSwap"]').first.get_attribute('data-a')
        await pg.locator('.swapcard [data-a^="itSwap"]').first.click()
        await pg.wait_for_timeout(100)
        print(
            'floor swap',
            n,
            '->',
            await ev("player().parts.filter(q=>q.kind==='weapon').map(q=>q.id).join()"),
            'bag',
            await ev("player().inv.map(q=>q.id).join()"),
            'sheet',
            await ev("!!SHEET"),
        )
        # 6. Bag flow and free-slot preview
        await ev(SETUP)
        await ev(
            "(()=>{const p=player();p.inv=[makePart('slug',{})];derive(p);bagOpen=p.inv[0].uid;openSheet(renderBag);})()"
        )
        await pg.wait_for_timeout(60)
        await pg.screenshot(path=SP + 's_bag.png')
        await pg.locator('.swapcard [data-a^="bagSwap"]').first.click()
        await pg.wait_for_timeout(100)
        print(
            'bag swap',
            await ev("[player().parts.some(q=>q.id==='slug'),player().inv.map(q=>q.id).join()]"),
        )
        await ev("closeSheet()")
        await ev(
            "(()=>{const p=player();p.slots.arms=9;const q=makePart('tect',{});G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));G.map.items.push({x:p.x,y:p.y,part:q});openItem(itemAt(p.x,p.y));})()"
        )
        await pg.wait_for_timeout(60)
        await pg.screenshot(path=SP + 's_free.png')
        print(
            'free preview',
            await pg.locator('.swapcard').count(),
            await ev("Game.previewSwap(itemAt(player().x,player().y).part,null).warn"),
        )
        await ev("closeSheet()")
        print('errors', errs)
        await b.close()


asyncio.run(main())
