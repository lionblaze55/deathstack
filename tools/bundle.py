#!/usr/bin/env python3
"""Writes all game scripts, joined in build order, to a file. Input for tools/same_program.js.

Usage: python3 tools/bundle.py OUTPUT.js
"""
import json
import pathlib
import sys

SRC = pathlib.Path(__file__).resolve().parents[1] / 'src'
manifest = json.loads((SRC / 'manifest.json').read_text())
files = manifest['engine'] + manifest['client']
pathlib.Path(sys.argv[1]).write_text('\n'.join((SRC / name).read_text() for name in files))
