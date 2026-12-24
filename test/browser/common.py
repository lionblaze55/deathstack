"""Shared helpers for the browser tests. See docs/Building-and-testing.md."""
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
HTML = str(ROOT / 'dist' / 'index.html')
SP = str(ROOT / 'test' / 'out') + '/'  # screenshots and other test output
pathlib.Path(SP).mkdir(exist_ok=True)


async def setup(page):
    """Opens the built game in a fresh page."""
    await page.goto('file://' + HTML)
    await page.wait_for_timeout(250)
