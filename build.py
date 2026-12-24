#!/usr/bin/env python3
"""Builds the game: every source file goes into one self-contained page.

    python3 build.py                  # dist/index.html and dist/web/
    python3 build.py --app FOLDER     # also puts index.html in FOLDER, for the Android app

It reads the file lists in src/manifest.json and writes:

  dist/index.html   the whole game in one file, to open, host or send to a friend
  dist/web/         the same game plus what a website needs to install it and play offline

Scripts are joined in manifest order into a single <script>, so they all share one global
scope. Order matters only for top-level statements; docs/Architecture.md explains the rule.
The version comes from package.json.
"""
import base64
import json
import pathlib
import re
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / 'src'
DIST = ROOT / 'dist'

# Family, weight and file (in src/fonts) of each font the styles use.
FONTS = [
    ('Chakra Petch', 700, 'chakra-petch-700.woff2'),
    ('IBM Plex Mono', 400, 'ibm-plex-mono-400.woff2'),
    ('IBM Plex Mono', 600, 'ibm-plex-mono-600.woff2'),
    ('Share Tech Mono', 400, 'share-tech-mono-400.woff2'),
]


def join(files):
    """Reads source files, given relative to src/, and joins them with newlines."""
    return '\n'.join((SRC / name).read_text() for name in files)


def replace_once(text, old, new):
    """Replaces a placeholder that has to be there exactly once."""
    assert text.count(old) == 1, f'expected exactly one {old!r}'
    return text.replace(old, new)


def font_faces():
    """The @font-face rules, with the fonts themselves inside, so the game works offline."""
    rules = []
    for family, weight, name in FONTS:
        data = base64.b64encode((SRC / 'fonts' / name).read_bytes()).decode()
        rules.append(
            f"@font-face {{ font-family: '{family}'; font-weight: {weight}; font-display: swap; "
            f"src: url(data:font/woff2;base64,{data}) format('woff2'); }}"
        )
    return '\n'.join(rules)


def build_page(version, extra_head=''):
    """Returns the finished page. `extra_head` is added to the top of it."""
    manifest = json.loads((SRC / 'manifest.json').read_text())
    script = join(manifest['engine'] + manifest['client'])
    script = replace_once(script, "'0.0.0-dev'", f"'{version}'")
    # engine/api.js exports for the Node tests. In the browser `module` is undefined anyway;
    # disabling the line makes that explicit.
    script, found = re.subn(
        r"if \(typeof module !== 'undefined'\)\s*module\.exports", 'if (false) module.exports', script
    )
    assert found == 1, 'expected exactly one module.exports line in the engine'
    # A literal closing script tag inside a string would end the <script> early.
    script = script.replace('</script', '<\\/script')

    body = (SRC / 'shell.html').read_text()
    body = replace_once(body, '/*__CSS__*/', font_faces() + '\n' + join(manifest['styles']))
    body = replace_once(body, '/*__JS__*/', script)
    return '<!doctype html><html lang="en"><head></head><body>' + extra_head + body + '</body></html>'


def build_web(version):
    """dist/web: the page, its app manifest, icons and the service worker for offline play."""
    web = DIST / 'web'
    shutil.rmtree(web, ignore_errors=True)
    web.mkdir(parents=True)
    links = '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png">'
    (web / 'index.html').write_text(build_page(version, links))
    worker = (SRC / 'web' / 'sw.js').read_text()
    (web / 'sw.js').write_text(replace_once(worker, 'deathstack-dev', f'deathstack-{version}'))
    for size in (192, 512):
        shutil.copy(SRC / 'icons' / f'icon-{size}.png', web)
    app = {
        'name': 'Deathstack',
        'short_name': 'Deathstack',
        'start_url': './',
        'scope': './',
        'display': 'standalone',
        'background_color': '#08060f',
        'theme_color': '#08060f',
        'icons': [
            {'src': f'icon-{n}.png', 'sizes': f'{n}x{n}', 'type': 'image/png', 'purpose': 'any maskable'}
            for n in (192, 512)
        ],
    }
    (web / 'manifest.webmanifest').write_text(json.dumps(app, indent=2))


def main():
    version = json.loads((ROOT / 'package.json').read_text())['version']
    page = build_page(version)
    DIST.mkdir(exist_ok=True)
    (DIST / 'index.html').write_text(page)
    build_web(version)
    if '--app' in sys.argv:
        folder = pathlib.Path(sys.argv[sys.argv.index('--app') + 1])
        folder.mkdir(parents=True, exist_ok=True)
        (folder / 'index.html').write_text(page)
    print(f'built Deathstack {version}: dist/index.html, {len(page) // 1024} KB')


if __name__ == '__main__':
    main()
