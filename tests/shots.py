#!/usr/bin/env python3
"""鲸跃之海 截图验收：桌面、手机、平板三种视口，检查控制台报错、帧率和画面。

用法：~/venvs/video-pipeline/bin/python tests/shots.py [输出目录]
需要先在项目根目录起一个本地服务：python3 -m http.server 8765 --bind 127.0.0.1

注意：headless 是软件渲染，帧率只有个位数到二十，而游戏每帧最多推进 0.05 秒，
所以这里的等待一律用 wait_for_function 等游戏状态，不靠固定的 sleep。
"""
import json
import math
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8765/index.html"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/whale-shots")
OUT.mkdir(parents=True, exist_ok=True)

errors = []


def watch(page, tag):
    page.on("console", lambda m: errors.append(f"[{tag}] console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("shot", name, flush=True)


def stats(page):
    return page.evaluate("() => window.__whale.stats()")


def until(page, expr, timeout=90000):
    page.wait_for_function(expr, timeout=timeout)


def go(page, expr):
    """执行一段页面内脚本并等它跑完"""
    return page.evaluate(expr)


def settle(page, n=12):
    """等游戏再跑若干帧"""
    f0 = page.evaluate("() => window.__whale.frames")
    until(page, f"(window.__whale.frames - {f0}) >= {n}")


def leap_and_shoot(page, name):
    """把鲸鱼放到深水、蓄满力、起跳，抓空中和落水两个瞬间"""
    go(page, """() => { const W = window.__whale; const p = W.findBiome('open', -70, -45) || {x: 300, z: -200};
              W.teleport(p.x, -55, p.z, 0.8); W.w.charge = 1; }""")
    settle(page, 4)
    page.keyboard.press("Space")
    until(page, "() => window.__whale.w.airborne")
    settle(page, 6)
    shot(page, f"{name}-air")
    until(page, "() => !window.__whale.w.airborne")
    settle(page, 5)
    shot(page, f"{name}-splash")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])

        # ---------- 桌面 ----------
        ctx = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = ctx.new_page()
        watch(page, "desktop")
        page.goto(URL)
        until(page, "() => window.__whale && window.__whale.frames > 20")
        settle(page, 20)
        shot(page, "d01-title")
        until(page, "() => window.__whale.w.airborne")
        settle(page, 8)
        shot(page, "d01b-title-leap")

        page.click("#btnStart")
        settle(page, 20)
        shot(page, "d02-start")

        # 水面：从水上看鲸鱼的背
        go(page, "() => { const W = window.__whale; W.teleport(W.w.x, -0.8, W.w.z, 0.4); }")
        settle(page, 40)
        shot(page, "d03-surface")

        # 珊瑚礁
        reef = go(page, "() => window.__whale.findBiome('reef', -16, -7)")
        print("reef at", reef, flush=True)
        go(page, f"() => {{ const W = window.__whale; W.teleport({reef['x']}, {reef['h'] + 3.2}, {reef['z']}, 0.9); }}")
        settle(page, 40)
        shot(page, "d04-reef")
        print("reef", json.dumps(stats(page)), flush=True)

        # 海带森林
        kelp = go(page, "() => window.__whale.findBiome('kelp', -30, -12)")
        print("kelp at", kelp, flush=True)
        go(page, f"() => {{ const W = window.__whale; W.teleport({kelp['x']}, {kelp['h'] + 7}, {kelp['z']}, 2.2); }}")
        settle(page, 40)
        shot(page, "d05-kelp")
        print("kelp", json.dumps(stats(page)), flush=True)

        # 深海海沟
        deep = go(page, "() => window.__whale.findBiome('deep', -150, -95)")
        print("deep at", deep, flush=True)
        go(page, f"() => {{ const W = window.__whale; W.teleport({deep['x']}, -100, {deep['z']}, 1.4); }}")
        settle(page, 40)
        shot(page, "d06-deep")
        print("deep", json.dumps(stats(page)), flush=True)

        # 小岛：站在岛边的水里，面向小岛
        isl = go(page, "() => window.__whale.findBiome('island', 2, 30)")
        print("island at", isl, flush=True)
        sea = go(page, f"() => window.__whale.findBiome('open', -30, -8, {isl['x']}, {isl['z']}) || {{x: {isl['x'] - 40}, z: {isl['z']}}}")
        print("sea at", sea, flush=True)
        yaw = math.atan2(isl["x"] - sea["x"], isl["z"] - sea["z"])
        go(page, f"() => {{ const W = window.__whale; W.teleport({sea['x']}, -1.0, {sea['z']}, {yaw}); }}")
        settle(page, 40)
        shot(page, "d07-island")

        leap_and_shoot(page, "d08-leap")

        # 图鉴（先解锁 10 种）
        go(page, """() => { const W = window.__whale;
                  for (const id of ['clownfish','turtle','manta','octopus','humpback','orca','anglerfish','giantjelly','seal','sardine']) W.codex().found[id] = true;
                  W.ui.setCodex(10, 34); }""")
        page.keyboard.press("KeyC")
        settle(page, 6)
        shot(page, "d09-codex")
        page.keyboard.press("KeyC")
        settle(page, 3)

        # 34 个模型的缩略图总览：直接盖在游戏页面上截图（另开页面截图会报 Unable to capture screenshot）
        thumbs = go(page, "() => window.__whale.ui.thumbs")
        cells = go(page, "() => Array.from(document.querySelectorAll('#grid .cell')).length")
        page.evaluate(
            """(thumbs) => {
              const el = document.createElement('div');
              el.id = 'sheet';
              el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#dff1f6;display:grid;'
                + 'grid-template-columns:repeat(9,1fr);gap:6px;padding:8px;font:13px/1.2 -apple-system,sans-serif';
              el.innerHTML = Object.keys(thumbs).map((k) =>
                '<figure style="margin:0;background:#f6fbfd;border-radius:10px;text-align:center;padding:4px">'
                + '<img src="' + thumbs[k] + '" style="width:100%;aspect-ratio:1;display:block">'
                + '<figcaption style="font-size:11px;color:#345">' + k + '</figcaption></figure>').join('');
              document.body.appendChild(el);
            }""",
            thumbs,
        )
        page.wait_for_function("() => Array.from(document.querySelectorAll('#sheet img')).every((i) => i.complete)")
        shot(page, "d10-models")
        print("shot d10-models", len(thumbs), "thumbs;", cells, "codex cells", flush=True)
        page.evaluate("() => document.getElementById('sheet').remove()")

        # 集齐 → 庆典
        go(page, "() => window.__whale.discoverAll()")
        until(page, "() => window.__whale.mode === 'celebrate'")
        settle(page, 30)
        shot(page, "d11-celebrate")
        print("desktop", json.dumps(stats(page)), flush=True)
        ctx.close()

        # ---------- 手机（竖屏，触屏） ----------
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        )
        page = ctx.new_page()
        watch(page, "mobile")
        page.goto(URL)
        until(page, "() => window.__whale && window.__whale.frames > 20")
        settle(page, 20)
        shot(page, "m01-title")
        page.tap("#btnStart")
        settle(page, 20)
        shot(page, "m02-start")

        # 触屏摇杆：往左上推
        cdp = ctx.new_cdp_session(page)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 120, "y": 640, "id": 1}]})
        for step in range(8):
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 120 + step * 5, "y": 640 - step * 8, "id": 1}]})
            time.sleep(0.05)
        settle(page, 25)
        shot(page, "m03-stick")
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

        reef = go(page, "() => window.__whale.findBiome('reef', -16, -7)")
        go(page, f"() => {{ const W = window.__whale; W.teleport({reef['x']}, {reef['h'] + 3.2}, {reef['z']}, 0.9); }}")
        settle(page, 40)
        shot(page, "m04-reef")

        # 手机上蓄力跃起
        go(page, """() => { const W = window.__whale; const p = W.findBiome('open', -70, -45) || {x: 300, z: -200};
                  W.teleport(p.x, -55, p.z, 0.8); W.w.charge = 1; }""")
        settle(page, 4)
        page.tap("#btnLeap")
        until(page, "() => window.__whale.w.airborne")
        settle(page, 6)
        shot(page, "m05-leap-air")

        page.tap("#btnCodex")
        settle(page, 6)
        shot(page, "m06-codex")
        print("mobile", json.dumps(stats(page)), flush=True)
        ctx.close()

        # ---------- 平板（横屏，触屏） ----------
        ctx = browser.new_context(viewport={"width": 1024, "height": 768}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = ctx.new_page()
        watch(page, "tablet")
        page.goto(URL)
        until(page, "() => window.__whale && window.__whale.frames > 20")
        page.tap("#btnStart")
        settle(page, 15)
        reef = go(page, "() => window.__whale.findBiome('reef', -16, -7)")
        go(page, f"() => {{ const W = window.__whale; W.teleport({reef['x']}, {reef['h'] + 3.2}, {reef['z']}, 0.9); }}")
        settle(page, 40)
        shot(page, "t01-reef")
        print("tablet", json.dumps(stats(page)), flush=True)
        ctx.close()

        browser.close()

    print("--- 报错 ---")
    if errors:
        for e in errors[:40]:
            print(e)
    else:
        print("无")
    print("输出目录", OUT)


if __name__ == "__main__":
    main()
