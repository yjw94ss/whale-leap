"""触屏功能验收：摇杆转向/浮潜、「冲」「鸣」「跃」、图鉴与暂停。

用手机视口加真实触摸事件（CDP Input.dispatchTouchEvent / tap），逐项检查鲸鱼状态有没有按预期变化。
用法：python tests/touch.py [网址]      （默认 http://127.0.0.1:8765/index.html）
"""

import sys
import time
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/index.html"
ARGS = ["--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("通过" if ok else "失败"), name, detail, flush=True)


def settle(page, n):
    """等游戏再跑 n 帧（无头浏览器帧率低，不能靠 sleep）。"""
    f0 = page.evaluate("() => window.__whale.frames")
    page.wait_for_function(f"(window.__whale.frames - {f0}) >= {n}")


def state(page):
    return page.evaluate(
        """() => { const w = window.__whale.w;
          return { yaw: w.yaw, y: w.y, speed: w.speed, charge: w.charge, songCd: w.songCd,
                   airborne: w.airborne, leaping: w.leaping, apex: w.apex, boost: w.boost,
                   mode: window.__whale.mode }; }"""
    )


def drag(cdp, x0, y0, dx, dy, hold=0.03):
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0, "id": 1}]})
    for i in range(1, 9):
        cdp.send(
            "Input.dispatchTouchEvent",
            {"type": "touchMove", "touchPoints": [{"x": x0 + dx * i / 8, "y": y0 + dy * i / 8, "id": 1}]},
        )
        time.sleep(hold)


def release(cdp):
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True
        )
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        page.wait_for_function("() => window.__whale && window.__whale.frames > 20")

        page.tap("#btnStart")
        settle(page, 10)
        check("点「开始漫游」进入游戏", state(page)["mode"] == "play")

        # 触屏布局：摇杆和三个按钮都在屏幕内（开始游戏后 HUD 才显示）
        for sel in ("#stickZone", "#btnLeap", "#btnBoost", "#btnSong"):
            box = page.locator(sel).bounding_box()
            inside = bool(box) and box["x"] >= 0 and box["y"] >= 0 and box["x"] + box["width"] <= 390 and box["y"] + box["height"] <= 844
            check(f"{sel} 在屏幕内", inside, str(box))
        check("桌面键位条在触屏上隐藏", not page.locator("#keys").is_visible())

        # 开阔海，水深够，先停稳
        page.evaluate("""() => { const W = window.__whale; const p = W.findBiome('open', -70, -45) || {x: 300, z: -200};
                              W.teleport(p.x, -8, p.z, 0.8); }""")
        settle(page, 30)
        cdp = ctx.new_cdp_session(page)

        # 1) 摇杆右推：转向 + 加速
        s0 = state(page)
        drag(cdp, 120, 640, 56, 0)
        settle(page, 25)
        s1 = state(page)
        release(cdp)
        check("摇杆右推 → 向右转", s1["yaw"] < s0["yaw"] - 0.2, f"yaw {s0['yaw']:.2f} → {s1['yaw']:.2f}")
        check("摇杆推满 → 游速上去", s1["speed"] > s0["speed"] + 2, f"speed {s0['speed']:.1f} → {s1['speed']:.1f}")

        # 2) 摇杆下推：下潜
        settle(page, 20)
        s0 = state(page)
        drag(cdp, 120, 640, 0, 56)
        settle(page, 25)
        s1 = state(page)
        release(cdp)
        check("摇杆下推 → 下潜", s1["y"] < s0["y"] - 1.0, f"y {s0['y']:.1f} → {s1['y']:.1f}")

        # 3) 按住「冲」
        settle(page, 20)
        s0 = state(page)
        box = page.locator("#btnBoost").bounding_box()
        cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": cx, "y": cy, "id": 2}]})
        settle(page, 30)
        s1 = state(page)
        release(cdp)
        check("按住「冲」→ 冲刺", s1["speed"] > 15, f"speed {s0['speed']:.1f} → {s1['speed']:.1f}")

        # 4) 点「鸣」
        s0 = state(page)
        page.tap("#btnSong")
        settle(page, 2)
        s1 = state(page)
        check("点「鸣」→ 鲸歌", s1["songCd"] > s0["songCd"], f"冷却 {s0['songCd']:.1f} → {s1['songCd']:.1f}")

        # 5) 潜深蓄力再点「跃」
        page.evaluate("""() => { const W = window.__whale; const p = W.findBiome('open', -70, -45) || {x: 300, z: -200};
                              W.teleport(p.x, -60, p.z, 0.8); }""")
        settle(page, 6)
        drag(cdp, 120, 640, 56, 0)
        ok = True
        try:
            page.wait_for_function("() => window.__whale.w.charge >= 0.99", timeout=90000)
        except Exception as e:  # noqa: BLE001
            ok = False
            print("蓄力等待超时", e)
        s_charge = state(page)
        release(cdp)
        check("潜深并游动 → 蓄满力", ok and s_charge["charge"] >= 0.99, f"charge {s_charge['charge']:.2f}，深度 {-s_charge['y']:.0f} 米")
        page.tap("#btnLeap")
        try:
            page.wait_for_function("() => window.__whale.w.airborne", timeout=60000)
            air = True
        except Exception as e:  # noqa: BLE001
            air = False
            print("起跳等待超时", e)
        settle(page, 8)
        s_air = state(page)
        check("点「跃」→ 跃出水面", air and s_air["airborne"], f"高度 {s_air['y']:.1f}")
        try:
            page.wait_for_function("() => !window.__whale.w.airborne", timeout=60000)
        except Exception as e:  # noqa: BLE001
            print("落水等待超时", e)
        check("落水后回到水面下", state(page)["y"] <= -0.5, f"y {state(page)['y']:.2f}")

        # 6) 图鉴开合、暂停与继续
        page.tap("#btnCodex")
        settle(page, 3)
        check("点图鉴 → 打开", state(page)["mode"] == "codex" and page.locator("#codex").is_visible())
        page.tap("#codexClose")
        settle(page, 3)
        check("点关闭 → 回到游戏", state(page)["mode"] == "play")
        page.tap("#btnPause")
        settle(page, 3)
        check("点暂停 → 暂停", state(page)["mode"] == "pause")
        page.tap("#btnResume")
        settle(page, 3)
        check("点继续 → 继续", state(page)["mode"] == "play")

        check("全程没有脚本报错", not errors, "; ".join(errors[:3]))
        browser.close()

    bad = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(bad)}/{len(results)} 项通过")
    if bad:
        print("失败：", "、".join(bad))
        sys.exit(1)


if __name__ == "__main__":
    main()
