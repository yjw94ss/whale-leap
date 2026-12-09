"""鲸群庆典验收：主鲸跃出时鲸群一起跃出，落水后出现彩虹。

用法：python tests/celebrate.py [输出目录]     （默认 /tmp/whale-shots，需先起本地服务）
"""

import os
import sys
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8765/index.html"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/whale-shots"
ARGS = ["--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]

POD_AIR = "() => window.__whale.groups.filter((g) => g.pod).some((g) => g.members.some((m) => m.y > 1.5))"
POD_Y = "() => window.__whale.groups.filter((g) => g.pod).map((g) => g.members.map((m) => +m.y.toFixed(1)))"


def main():
    os.makedirs(OUT, exist_ok=True)
    ok = True
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        page = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append("console.error: " + m.text) if m.type == "error" else None)
        page.goto(URL)
        page.wait_for_function("() => window.__whale && window.__whale.frames > 20")
        page.click("#btnStart")
        page.evaluate(
            """() => { const W = window.__whale; const p = W.findBiome('open', -70, -45) || {x: 300, z: -200};
                      W.teleport(p.x, -8, p.z, 0.8); }"""
        )
        page.wait_for_function("() => window.__whale.frames > 60")
        page.evaluate("() => window.__whale.discoverAll()")
        page.wait_for_function("() => window.__whale.mode === 'celebrate'", timeout=60000)
        page.wait_for_function("() => window.__whale.w.airborne", timeout=120000)

        try:
            page.wait_for_function(POD_AIR, timeout=60000)
            page.screenshot(path=f"{OUT}/c1-pod-leap.png")
            print("通过 鲸群跟着跃出水面", page.evaluate(POD_Y), flush=True)
        except Exception as e:  # noqa: BLE001
            ok = False
            print("失败 鲸群没有跃出水面", e, page.evaluate(POD_Y), flush=True)

        try:
            page.wait_for_function("() => !window.__whale.w.airborne && window.__whale.fx.rainbowMesh.visible", timeout=60000)
            f0 = page.evaluate("() => window.__whale.frames")
            page.wait_for_function(f"(window.__whale.frames - {f0}) >= 25")
            page.screenshot(path=f"{OUT}/c2-rainbow.png")
            print("通过 落水后出现彩虹", flush=True)
        except Exception as e:  # noqa: BLE001
            ok = False
            print("失败 彩虹没有出现", e, flush=True)

        print("脚本报错：", errors if errors else "无")
        if errors:
            ok = False
        browser.close()
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
