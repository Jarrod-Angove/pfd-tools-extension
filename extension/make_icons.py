#!/usr/bin/env python3
"""Renders the extension icons from the SVGs in this folder with headless Chrome.

    python3 extension/make_icons.py

Writes extension/icons/icon<size>.png. The 128 px icon keeps Chrome's 16 px transparent margin
(icon.svg); 32 and 48 px use the same artwork without it (icon-tight.svg); 16 px has its own
simpler drawing (icon-16.svg). Commit the PNGs: build_extension.py copies them, so building
doesn't need Chrome.
"""
import os
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
SIZES = {16: 'icon-16.svg', 32: 'icon-tight.svg', 48: 'icon-tight.svg', 128: 'icon.svg'}


def render(svg_path, size, out_path, tmp):
    with open(svg_path, encoding='utf-8') as f:
        svg = f.read()
    page = os.path.join(tmp, 'icon%d.html' % size)
    with open(page, 'w', encoding='utf-8') as f:
        f.write('<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:%dpx;height:%dpx}'
                '</style></head><body>%s</body></html>' % (size, size, svg))
    subprocess.run([CHROME, '--headless=new', '--user-data-dir=' + os.path.join(tmp, 'profile'), '--hide-scrollbars',
                    '--force-device-scale-factor=1', '--default-background-color=00000000',
                    '--window-size=%d,%d' % (size, size), '--screenshot=' + out_path, 'file://' + page],
                   check=True, capture_output=True)


def main():
    out = os.path.join(HERE, 'icons')
    os.makedirs(out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for size, name in SIZES.items():
            path = os.path.join(out, 'icon%d.png' % size)
            render(os.path.join(HERE, name), size, path, tmp)
            print('Wrote', os.path.relpath(path, os.path.dirname(HERE)))


if __name__ == '__main__':
    main()
