#!/usr/bin/env python3
"""Compares two outputs of fingerprint_screens.py and lists each screen that differs.

Usage: compare_fingerprints.py BEFORE.json AFTER.json
Exits with status 1 if any screen differs or the second run hit a page error.
"""
import json
import sys


def main():
    before = json.load(open(sys.argv[1]))
    after = json.load(open(sys.argv[2]))
    a, b = before['screens'], after['screens']
    changed = [name for name in sorted(set(a) | set(b)) if a.get(name) != b.get(name)]

    for name in changed:
        if name in a and name in b:
            fields = [field for field in a[name] if a[name][field] != b[name][field]]
            print(f'{name}: {", ".join(fields)} changed')
        else:
            print(f'{name}: exists in only one run')

    print(f'{len(a)} screens before, {len(b)} after, {len(changed)} changed')
    if after['errors']:
        print('page errors:', after['errors'][:5])
    print('SAME' if not changed and not after['errors'] else 'DIFFERENT')
    sys.exit(1 if changed or after['errors'] else 0)


if __name__ == '__main__':
    main()
