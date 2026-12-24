"""Checks music, sound effects, settings, saves, imports and exports.

Scenarios, in order:
  1. Offline render of every music track (note data checks, loudness) and every sound effect.
  2. Live music on the title screen and in a level, then music and sound toggles in settings.
  3. Determinism: a run loaded from a saved file plays on exactly like the original.
  4. File export through a real browser download, and the three save slots.
  5. A list of corrupt or hostile import files, each of which must be rejected.
  6. Importing a good file, and a full backup restored on a fresh browser context.
  7. Saves surviving death, and the export fallbacks when downloads are unavailable.

Prints what it saw, then `errors [...]` for page errors. Bad files that get in print
`*** ACCEPTED ***`. Build first (python3 build.py), then run from the project root:

    python3 test/browser/audio_save.py

Screenshots and temporary files go to test/out/.
"""
import asyncio, sys, json, os, tempfile
from common import *
from playwright.async_api import async_playwright

# Scratch folder for exported and generated import files.
TMP = SP + 'iotest/'
os.makedirs(TMP, exist_ok=True)
# Runs inside the page: validates every track's note data, renders each track offline in calm
# and intense mode to measure loudness, and renders every sound effect to find silent ones.
AUDIO_JS = r"""
async () => {
  const out={tracks:{},sfx:{},problems:[]};
  for (const [id,tr] of Object.entries(TRACKS)) {
    for (const k of ['ba','ar','k','s','h']) if (tr[k].length && tr[k].length!==16) out.problems.push(id+'.'+k+' len '+tr[k].length);
    let strong=0,tone=0,notes=0;
    for (const sn of new Set(tr.form)) { const sec=tr[sn];
      if (sec.ch.length!==4||sec.le.length!==4) out.problems.push(id+' sec size');
      sec.le.forEach((bar,bi)=>{ if(bar.length!==16) out.problems.push(id+' '+sn+bi+' len '+bar.length);
        if(/[^a-gA-G.\-]/.test(bar)) out.problems.push(id+' chars');
        const root=sec.ch[bi]-1;
        const chord=[root,root+2,root+4].map(d=>d%7);
        [...bar].forEach((c,i)=>{ if(c==='.'||c==='-')return; notes++; if(i%4===0){strong++; if(chord.includes('abcdefg'.indexOf(c.toLowerCase())))tone++;} });
      }); }
    const render=async(intense)=>{
      const sd=60/tr.bpm/4, steps=16*16, dur=steps*sd+1.5;
      const oc=new OfflineAudioContext(1,Math.ceil(dur*22050),22050);
      const g=oc.createGain(); g.gain.value=0.55*0.75; g.connect(oc.destination);
      const c=new Chip(oc,g);
      for(let i=0;i<steps;i++) musicStep(c,tr,i,i*sd+0.01,intense);
      const b=await oc.startRendering(); const d=b.getChannelData(0);
      let peak=0,sum=0; for(let i=0;i<d.length;i++){const v=Math.abs(d[i]); if(v>peak)peak=v; sum+=v*v;}
      return {peak:+peak.toFixed(2),rms:+Math.sqrt(sum/d.length).toFixed(3),sec:+(steps*sd).toFixed(1)};
    };
    const calm=await render(false), hot=await render(true);
    out.tracks[id]={name:tr.name,notes,chordToneOnBeat:strong?Math.round(100*tone/strong):0,calm,hot};
  }
  for (const name of Object.keys(SFX)) {
    const oc=new OfflineAudioContext(1,22050*3,22050); const c=new Chip(oc,oc.destination);
    SFX[name](c,0.01); const d=(await oc.startRendering()).getChannelData(0);
    let peak=0,last=0; for(let i=0;i<d.length;i++){const v=Math.abs(d[i]); if(v>peak)peak=v; if(v>0.002)last=i;}
    out.sfx[name]={peak:+peak.toFixed(2),ms:Math.round(last/22.05)};
  }
  return out;
}"""


async def live_level(page):
    """Return the peak music level heard on the music bus over about 0.9 seconds."""
    return await page.evaluate(
        """async()=>{const a=AC.createAnalyser();a.fftSize=2048;BUS_MUS.connect(a);const d=new Float32Array(2048);let m=0;const t=performance.now();while(performance.now()-t<900){a.getFloatTimeDomainData(d);for(const v of d)m=Math.max(m,Math.abs(v));await new Promise(r=>setTimeout(r,40));}try{BUS_MUS.disconnect(a)}catch(e){}return +m.toFixed(3)}"""
    )


async def main():
    """Run all scenarios in one headless Chromium and print the results."""
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(
            viewport={'width': 390, 'height': 780}, has_touch=True, accept_downloads=True
        )
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await setup(page)
        ev = page.evaluate
        # Scenario 1: offline audio render of all tracks and effects
        r = await ev(AUDIO_JS)
        print('PROBLEMS', r['problems'])
        for k, v in r['tracks'].items():
            print(
                k,
                v['name'],
                'notes',
                v['notes'],
                'beat-chord%',
                v['chordToneOnBeat'],
                'calm',
                v['calm'],
                'hot',
                v['hot'],
            )
        print(
            'silent sfx',
            [k for k, v in r['sfx'].items() if v['peak'] < 0.02],
            'loudest',
            sorted(r['sfx'].items(), key=lambda x: -x[1]['peak'])[:4],
            'longest',
            sorted(r['sfx'].items(), key=lambda x: -x[1]['ms'])[:3],
        )
        # Scenario 2: live music after a tap (browsers block audio before a gesture)
        print('before gesture AC', await ev("AC===null"))
        await page.click('[data-a="howto"]')
        await page.click('[data-a="walkSkip"]')
        await page.wait_for_timeout(500)
        print('title track', await ev("[AC.state,Music.id]"), 'level', await live_level(page))
        await page.click('[data-a="newRun"]')
        await page.click('[data-a="ncCh:bailiff"]')
        await page.fill('#seedInput', 'ROUND1')
        await page.click('[data-a="ncGo"]')
        await page.click('[data-a="storySkip"]')
        await page.wait_for_timeout(500)
        await page.wait_for_timeout(2600)
        print('level track', await ev("[Music.id,Music.now()]"), 'level', await live_level(page))
        # Music off via the settings UI
        await page.click('#tabs [data-a="tab:menu"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=SP + 's_settings.png')
        await page.click('[data-a="cfg:music:false"]')
        await page.wait_for_timeout(300)
        print('music off', await ev("[CFG.music,BUS_MUS.gain.value,Music.id]"))
        await page.click('[data-a="cfg:music:true"]')
        await page.wait_for_timeout(1800)
        print('music on', await ev("[CFG.music,BUS_MUS.gain.value,Music.id]"))
        await page.click('[data-a="cfg:sound:false"]')
        before = await ev("Object.keys(lastSfx).length+':'+(lastSfx.toggle||0)")
        await ev("sfx('toggle')")
        print(
            'sfx off blocked',
            before == await ev("Object.keys(lastSfx).length+':'+(lastSfx.toggle||0)"),
        )
        await page.click('[data-a="cfg:sound:true"]')
        # persistence of settings
        await page.click('[data-a="cfg:music:false"]')
        print(
            'stored music', json.loads(await ev("localStorage.getItem('deathstack.cfg')"))['music']
        )
        await page.click('[data-a="cfg:music:true"]')
        await ev("closeSheet()")
        # Music switches to the fight mix when an alert hostile is in view, then back
        print(
            'fight',
            await ev(
                """(()=>{const p=player();const s=openAround(p.x,p.y,1,4)[0];const b=spawnBot('bail1',s[0],s[1]);b.aware=30;computeFOV();const f=Music.fighting();OCC.delete(idx(b.x,b.y));OCC.set(idx(p.x,p.y),p);G.bots.pop();computeFOV();return [f,Music.fighting()]})()"""
            ),
        )
        # Scenario 3: DETERMINISM: a loaded file continues exactly like the original.
        # The page script plays a fixed 'bot' for 60 turns, saves, then plays 200 more turns
        # twice (from the loaded state and from the parsed file) and compares the saves.
        d = await ev("""()=>{
          const script=(n)=>{for(let i=0;i<n&&!G.over;i++){const p=player();const dir=DIRS[(i*3+G.turns)%8];if(G.bots.some(b=>!b.isP&&VIS[idx(b.x,b.y)]&&Game.hostile(b,p))){const t=G.bots.find(b=>!b.isP&&VIS[idx(b.x,b.y)]&&Game.hostile(b,p));if(!Game.fireVolley(t.x,t.y))Game.playerWait();}else if(!Game.playerMove(dir[0],dir[1]))Game.playerWait();}};
          const keep=Hook.machine;Hook.machine=()=>{};const kd=Hook.death;Hook.death=()=>{};const keptG=G;
          loadState(JSON.parse(saveState()));script(60);
          const mid=makeRunFile(G);
          const stripped=s=>{const o=JSON.parse(s);delete o.savedAt;return JSON.stringify(o)};
          loadState(JSON.parse(JSON.parse(mid).state?JSON.stringify(JSON.parse(mid).state):mid));script(200);const a=stripped(saveState());
          const imp=parseImport(mid);loadState(JSON.parse(JSON.stringify(imp.state)));script(200);const b2=stripped(saveState());
          const res={same:a===b2,len:a.length,turns:G.turns};
          G=keptG;loadState(G);Hook.machine=keep;Hook.death=kd;refreshNow();return res}""")
        print('determinism', d)
        # Scenario 4: real file export through a browser download
        await ev("for(let i=0;i<3;i++)Game.playerWait()")
        await page.click('#tabs [data-a="tab:menu"]')
        await page.click('[data-a="openSaves"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=SP + 's_saves.png')
        async with page.expect_download() as dl:
            await page.click('[data-a="exportCurrent"]')
        f = await dl.value
        fn = TMP + 'run.json'
        await f.save_as(fn)
        print('exported', f.suggested_filename, os.path.getsize(fn))
        j = json.load(open(fn))
        print('keys', list(j.keys()), j['summary'])
        t0 = await ev("G.turns")
        # Save slots: save, play on, then overwrite-confirm, cancel and load back
        await page.click('[data-a="slotSave:slot1"]')
        await page.wait_for_timeout(60)
        print('slot1', await ev("!!localStorage.getItem('deathstack.slot1')"))
        await ev("closeSheet()")
        await ev("for(let i=0;i<5;i++)Game.playerWait()")
        t1 = await ev("G.turns")
        await page.click('#tabs [data-a="tab:menu"]')
        await page.click('[data-a="openSaves"]')
        await page.click('[data-a="slotSave:slot1"]')
        await page.wait_for_timeout(50)
        await page.screenshot(path=SP + 's_confirm.png')
        await page.click('[data-a="saveCancel"]')
        await page.click('[data-a="slotLoad:slot1"]')
        await page.click('[data-a="slotLoad2:slot1"]')
        await page.wait_for_timeout(150)
        print('slot load turns', t1, '->', await ev("G.turns"), 'expected', t0)
        # Scenario 5: bad files. v() copies the good export, applies a change and returns
        # the JSON text. s() builds a change that sets one nested field inside the state.
        good = json.load(open(fn))

        def v(fnc):
            """Return the good export as JSON text after fnc(copy) has changed it."""
            o = json.loads(json.dumps(good))
            fnc(o)
            return json.dumps(o)

        def s(path, val):
            """Return a change function that sets state[path...] = val."""

            def f(o):
                c = o['state']
                for k in path[:-1]:
                    c = c[k]
                c[path[-1]] = val

            return f

        bads = {
            'not json': '{oops',
            'array': '[1,2]',
            'other json': json.dumps({'hello': 1}),
            'empty': '',
            'newer format': v(lambda o: o.update(formatVersion=99)),
            'newer state': v(s(['v'], 9)),
            'old state': v(s(['v'], 3)),
            'html name': v(s(['name'], '<img src=x onerror=window.PWNED=1>')),
            'html color': v(s(['color'], 'red" onload="x')),
            'truncated map': v(lambda o: o['state']['map'].update(t=[2, 2, 2])),
            'bad part': v(lambda o: o['state']['bots'][0]['parts'][0].update(id='nope')),
            'off map': v(s(['bots', 0, 'x'], 9999)),
            'uid attr injection': v(
                lambda o: o['state']['bots'][0]['parts'][0].update(
                    uid='1" onmouseover="window.PWNED=1'
                )
            ),
            'uid no quote': v(lambda o: o['state']['bots'][0]['parts'][0].update(uid='abc')),
            'quote in prov': v(
                lambda o: o['state']['bots'][0]['parts'][0].update(
                    prov='x" onclick="window.PWNED=1'
                )
            ),
            'bad dmg type': v(lambda o: o['state']['bots'][0]['parts'][-1].update(dt='ZZ')),
            'bad affix': v(lambda o: o['state']['bots'][0]['parts'][0].update(affix='nope')),
            'bad machine': v(lambda o: o['state']['map']['mach'][0].update(type='nope')),
            'bad encounter': v(
                lambda o: [
                    k.update(enc='nope') for k in o['state']['map']['mach'] if k['type'] == 'npc'
                ]
            ),
            'bad aim': v(s(['aim'], 'zzz')),
            'bad pending': v(s(['pending'], {'slots': 'x', 'fwChoices': []})),
            'proto key': v(lambda o: o['state'].update({'constructor': {'x': 1}})),
            'no player': v(lambda o: o['state'].update(bots=[])),
            'finished': v(s(['ending'], 'sole')),
            'nan core': v(s(['bots', 0, 'core'], 'lots')),
            'proto': json.dumps(good).replace('"flags": {', '"flags": {"__proto__":{"x":1},', 1),
        }
        # Every bad file must be rejected without touching the current run.
        snap = await ev(
            "(()=>{const o=JSON.parse(saveState());delete o.savedAt;return JSON.stringify(o)})()"
        )
        await ev("closeSheet()")
        await page.click('#tabs [data-a="tab:menu"]')
        await page.click('[data-a="openSaves"]')
        for name, txt in bads.items():
            path = TMP + 'bad.json'
            open(path, 'w').write(txt)
            await page.set_input_files('#importFile', path)
            await page.wait_for_timeout(70)
            msg = await ev("importError")
            view = await ev("!!importView")
            print(
                'BAD',
                name,
                '-> rejected' if msg and not view else '-> *** ACCEPTED ***',
                (msg or '')[35:95],
            )
            if view:
                await ev("importView=null")
        print(
            'run untouched',
            snap
            == await ev(
                "(()=>{const o=JSON.parse(saveState());delete o.savedAt;return JSON.stringify(o)})()"
            ),
            'pwned',
            await ev("window.PWNED||0"),
        )
        # Scenario 6: a good file previews, imports into a slot, loads and plays
        await page.set_input_files('#importFile', fn)
        await page.wait_for_timeout(120)
        await page.screenshot(path=SP + 's_import.png')
        print('preview', await ev("importView&&importView.meta"))
        await page.click('[data-a="impSlot:slot2"]')
        await page.wait_for_timeout(50)
        print('slot2', await ev("!!localStorage.getItem('deathstack.slot2')"))
        await page.set_input_files('#importFile', fn)
        await page.wait_for_timeout(100)
        await page.click('[data-a="impLoad"]')
        await page.click('[data-a="impLoad2"]')
        await page.wait_for_timeout(200)
        print(
            'imported at turn',
            await ev("G.turns"),
            'file',
            good['state']['turns'],
            'sheet',
            await ev("!!SHEET"),
        )
        await ev("Game.playerWait();refreshNow()")
        print('playable', await ev("G.turns"))
        # Full backup (all saves) restored in a second, empty browser context
        await page.click('#tabs [data-a="tab:menu"]')
        await page.click('[data-a="openSaves"]')
        async with page.expect_download() as dl:
            await page.click('[data-a="exportAll"]')
        f = await dl.value
        bk = TMP + 'backup.json'
        await f.save_as(bk)
        print('backup', f.suggested_filename, os.path.getsize(bk))
        await ev("CFG.hand='left';saveCfg()")
        ctx2 = await b.new_context(viewport={'width': 390, 'height': 780}, accept_downloads=True)
        p2 = await ctx2.new_page()
        p2.on('pageerror', lambda e: errs.append('2:' + str(e)))
        await setup(p2)
        print('fresh continue', await p2.locator('[data-a="continue"]').count())
        await p2.click('[data-a="openSaves"]')
        await p2.wait_for_timeout(60)
        await p2.screenshot(path=SP + 's_title_saves.png')
        await p2.set_input_files('#importFile', bk)
        await p2.wait_for_timeout(200)
        await p2.screenshot(path=SP + 's_backup.png')
        await p2.click('[data-a="impRestore"]')
        await p2.wait_for_timeout(200)
        print(
            'restored',
            await p2.evaluate(
                "['save','slot1','slot2','slot3'].map(k=>!!localStorage.getItem('deathstack.'+k))"
            ),
            'continue',
            await p2.locator('[data-a="continue"]').count(),
        )
        await p2.click('[data-a="continue"]')
        await p2.wait_for_timeout(200)
        print('restored run turn', await p2.evaluate("G.turns"), await p2.evaluate("G.seed"))
        # Scenario 7: Permadeath removes the autosave but the slot save survives
        await p2.evaluate(
            "(()=>{const p=player();p.core=1;G.mode='iron';killBot(p,{name:'X',tag:''},'KI')})()"
        )
        await p2.wait_for_timeout(1400)
        print(
            'after death',
            await p2.evaluate(
                "[!!localStorage.getItem('deathstack.save'),!!localStorage.getItem('deathstack.slot1')]"
            ),
        )
        # In the Android app an export goes to the reserved prompt() message; a browser that blocks
        # downloads gets a text box to copy from.
        await p2.click('[data-a="toTitle"]')
        await p2.click('[data-a="openSaves"]')
        await p2.evaluate(
            "window.AndroidUpdate={};window._p=null;window.prompt=(m,t)=>{window._p=[m,t.length];return null};0"
        )
        await p2.click('[data-a="slotExport:slot1"]')
        print('app export', await p2.evaluate('window._p'))
        await p2.evaluate(
            "delete window.AndroidUpdate;URL.createObjectURL=()=>{throw new Error('blocked')};0"
        )
        await p2.click('[data-a="slotExport:slot1"]')
        await p2.wait_for_timeout(100)
        print(
            'fallback box',
            await p2.locator('#exportText').count(),
            (await p2.locator('#exportText').input_value())[:40].replace('\n', ' '),
        )
        print('errors', errs)
        await b.close()


asyncio.run(main())
