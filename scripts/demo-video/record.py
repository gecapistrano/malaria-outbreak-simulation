"""Record a silent 1080p demo video of the live website (for presentations and the portfolio).

What it does
    Opens present.html (a dark "presentation frame" with chapter titles on the left) in a
    headless Chromium browser, loads the live site inside it, and clicks through every page
    while Playwright records the screen. The raw .webm video is saved in _raw/ (git-ignored).

Usage
    pip install playwright && playwright install chromium
    python scripts/demo-video/record.py

To change the video, edit the chapter steps in main() (wait times are in milliseconds) and
the chapter titles in present.html. SITE below is the address that gets recorded.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
SITE = "https://malaria-outbreak-simulation.vercel.app"
RAW = ROOT / "_raw"
RAW.mkdir(exist_ok=True)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1920, "height": 1080},
            record_video_dir=str(RAW),
            record_video_size={"width": 1920, "height": 1080},
            device_scale_factor=1,
        )
        page = context.new_page()
        page.goto(ROOT.joinpath("present.html").as_uri())
        page.wait_for_timeout(600)

        # Helpers: chapter(n) switches the title card in present.html, go(path) loads a page
        # of the site in the frame, and site() is used to click things inside that frame.
        def chapter(n):
            page.evaluate("(n) => showChapter(n)", n)

        def go(path):
            page.evaluate(
                "(u) => { const f = document.getElementById('app'); f.src = u; }",
                SITE + path,
            )
            page.frame_locator("#app").locator("body").wait_for(timeout=30000)
            page.wait_for_timeout(900)

        def site():
            return page.frame_locator("#app")

        # 01 welcome — newspaper front page
        go("/")
        page.wait_for_timeout(7000)

        # 02 two hundred days
        chapter(1)
        go("/?skiphero=1&preset=base200")
        site().get_by_role("button", name="Play").click(timeout=20000)
        page.wait_for_timeout(11000)

        # 03 four years, then hold the peak
        chapter(2)
        go("/?skiphero=1&preset=base1500")
        speed = site().get_by_role("combobox", name="Playback speed")
        speed.select_option("320")
        site().get_by_role("button", name="Play").click()
        page.wait_for_timeout(5500)
        site().get_by_role("slider", name="Day of the simulation").fill("247")
        page.wait_for_timeout(4500)

        # 04 bed nets
        chapter(3)
        site().get_by_role("button", name="Bed nets for 6 in 10").click()
        page.wait_for_timeout(1200)
        site().get_by_role("button", name="Play").click()
        page.wait_for_timeout(5000)
        site().get_by_role("slider", name="Day of the simulation").fill("591")
        page.wait_for_timeout(4000)

        # 05 how it works
        chapter(4)
        go("/model")
        page.wait_for_timeout(4500)
        site().locator("body").evaluate("el => el.ownerDocument.scrollingElement.scrollBy({top: 520, behavior: 'smooth'})")
        page.wait_for_timeout(4000)

        # 06 findings — first question, then the next ones
        chapter(5)
        go("/findings")
        page.wait_for_timeout(5000)
        site().locator("body").evaluate("el => el.ownerDocument.scrollingElement.scrollBy({top: 720, behavior: 'smooth'})")
        page.wait_for_timeout(4000)
        site().locator("body").evaluate("el => el.ownerDocument.scrollingElement.scrollBy({top: 720, behavior: 'smooth'})")
        page.wait_for_timeout(4000)

        # 07 verification
        chapter(6)
        go("/verify")
        page.wait_for_timeout(8000)

        # 08 about
        chapter(7)
        go("/about")
        page.wait_for_timeout(7000)

        video = page.video
        context.close()
        browser.close()
        src = Path(video.path())
        print("RAW", src)


if __name__ == "__main__":
    main()
