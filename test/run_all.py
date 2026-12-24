#!/usr/bin/env python3
"""Builds the game and runs every test that gives a pass or fail. See docs/Building-and-testing.md.

Usage: run_all.py [--fast]    --fast skips the whole-game simulation.
"""
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENGINE = [
    ['node', 'test/engine/kb_table.js'],
    ['node', 'test/engine/migrate.js'],
    ['node', 'tools/wiki_tables.js', '--check'],
]
SLOW = [['node', 'test/engine/sim.js', '6']]
BROWSER = ['checks', 'ui_all', 'gest', 'bench_ui', 'gutwalk', 'rogue', 'swap', 'intro', 'audio_save']


def run(command):
    """Runs one test. Fails on a non-zero exit, a printed `errors [...]` list that is not empty,
    or a bad save file that was accepted (printed as `*** ACCEPTED ***`).
    """
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
    output = result.stdout + result.stderr
    page_errors = re.findall(r'^errors (\[.+\])$', output, re.M)
    failed = (
        result.returncode != 0
        or any(found != '[]' for found in page_errors)
        or '*** ACCEPTED ***' in output
    )
    print(('FAIL ' if failed else 'ok   ') + ' '.join(command[1:]))
    if failed:
        print(output[-2000:])
    return not failed


def main():
    subprocess.run([sys.executable, 'build.py'], cwd=ROOT, check=True)
    commands = ENGINE + ([] if '--fast' in sys.argv else SLOW)
    commands += [[sys.executable, f'test/browser/{name}.py'] for name in BROWSER]
    results = [run(command) for command in commands]
    print(f'{sum(results)} of {len(results)} passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
