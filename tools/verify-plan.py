#!/usr/bin/env python3
"""End-to-end check of plan.html. Serve repo root on :8765 first: python3 -m http.server 8765"""
import json, sys, os
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8765/plan.html'
SHOTS = os.path.join(os.path.dirname(__file__), '..', 'shots')
os.makedirs(SHOTS, exist_ok=True)
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
results, problems = [], []
def ok(name, cond, extra=''):
    results.append(('PASS' if cond else 'FAIL', name, extra))
    if not cond: problems.append(name)

def enc(v):
    v = ~(v << 1) if v < 0 else v << 1
    out = ''
    while v >= 0x20: out += chr((0x20 | (v & 0x1f)) + 63); v >>= 5
    return out + chr(v + 63)
def polyline6(coords):
    s, plat, plon = '', 0, 0
    for lon, lat in coords:
        a, b = round(lat * 1e6), round(lon * 1e6); s += enc(a - plat) + enc(b - plon); plat, plon = a, b
    return s
VALHALLA = {"trip": {"summary": {"length": 0.21}, "legs": [{"shape": polyline6([(-7.1121, 52.2601), (-7.1112, 52.2600), (-7.1104, 52.2596), (-7.1101, 52.2593)]),
            "maneuvers": [{"instruction": "Walk east on The Mall."}, {"instruction": "Turn right onto Parnell Street."}, {"instruction": "Your destination is on the left."}]}]}}
STYLE = {"version": 8, "sources": {}, "layers": [{"id": "bg", "type": "background", "paint": {"background-color": "#ECE8E0"}}]}

def page(b, w, h, mock=False, reduced=False, geo=None, storage=None):
    ctx = b.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce' if reduced else 'no-preference',
                        permissions=['geolocation'] if geo else [], geolocation=geo, device_scale_factor=1)
    if storage: ctx.add_init_script(f"for (const [k,v] of Object.entries({json.dumps(storage)})) localStorage.setItem(k,v);")
    pg = ctx.new_page(); pg.errors = []; pg.external = []
    def router(r):
        u = r.request.url
        if u.startswith('http://127.0.0.1'): return r.continue_()
        if mock and 'openfreemap.org/styles' in u: return r.fulfill(status=200, content_type='application/json', body=json.dumps(STYLE))
        if mock and 'valhalla' in u: return r.fulfill(status=200, content_type='application/json', body=json.dumps(VALHALLA))
        pg.external.append(u); return r.abort()
    pg.route('**/*', router)
    pg.on('console', lambda m: pg.errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: pg.errors.append('PAGEERROR ' + str(e)))
    pg.on('response', lambda r: pg.errors.append(f'HTTP {r.status} {r.url}') if r.url.startswith('http://127.0.0.1') and r.status >= 400 else None)
    return ctx, pg
def real_errors(pg): return [e for e in pg.errors if 'net::ERR_FAILED' not in e]
def tl(pg): return pg.eval_on_selector_all('#timeline .tl-title', 'els => els.map(e => e.textContent)')
def shot(pg, name): pg.screenshot(path=os.path.join(SHOTS, name))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)

    # ── Desktop: core planning flow
    ctx, pg = page(b, 1440, 900)
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    ok('default destination is Consultation 4 via lift', pg.evaluate('__pf.dest') == 'consult4' and 'lift1' in pg.evaluate('__pf.path'))
    ok('fonts self-hosted (Inter Tight 700 loaded)', pg.evaluate("document.fonts.load('700 16px \"Inter Tight\"').then(f => f.length > 0)"))
    shot(pg, 'desktop-plan.png')
    # search
    pg.fill('#destInput', 'seat 6'); pg.wait_for_timeout(100)
    ok('search filters instantly', pg.locator('#destList li[role=option]').count() == 1)
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
    ok('search picks Waiting seat 6', pg.evaluate('__pf.dest') == 'seat6')
    ok('arrival describes the seat', 'number 6' in pg.inner_text('#stagePlan'))
    # chip with single result
    pg.click('#cats [data-cat=reception]'); pg.wait_for_timeout(100)
    ok('Reception chip sets destination', pg.evaluate('__pf.dest') == 'reception')
    base_path = pg.evaluate('__pf.path')
    # quieter
    pg.click('.need[data-key=quiet]'); pg.wait_for_timeout(150)
    qp = pg.evaluate('__pf.path')
    ok('Quieter reroutes reception via rear corridor', 'rear' in qp and 'rear' not in base_path, f'{base_path} -> {qp}')
    ok('announcement says route updated', 'Route updated' in pg.inner_text('#announcer'), pg.inner_text('#announcer'))
    pg.click('.need[data-key=quiet]')
    # chip with list
    pg.click('#cats [data-cat=seats]'); pg.wait_for_timeout(150)
    ok('Waiting seats chip opens a list of seats', pg.locator('#destList li[role=option]').count() == 6)
    pg.click('#destList li:has-text("Waiting seat 2")'); pg.wait_for_timeout(100)
    ok('pick seat 2 from chip list', pg.evaluate('__pf.dest') == 'seat2')
    seat_default = pg.evaluate('__pf.path')
    ok('waiting-room route already uses the quiet rear corridor by default', 'rear' in seat_default, str(seat_default))
    # every need toggles and recomputes
    pg.fill('#destInput', 'consultation 4'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    for key in ['stepFree', 'quiet', 'uncrowded', 'dim', 'avoidLift', 'avoidStairs', 'rest', 'simple']:
        before = pg.evaluate('__pf.path')
        pg.click(f'.need[data-key={key}]'); pg.wait_for_timeout(120)
        ann = pg.inner_text('#announcer'); after = pg.evaluate('__pf.path')
        ok(f'need {key} toggles and announces', pg.get_attribute(f'.need[data-key={key}]', 'aria-pressed') == 'true' and len(ann) > 5, f'{ann[:90]} | {"changed" if before != after else "same"} path={after}')
        pg.click(f'.need[data-key={key}]'); pg.wait_for_timeout(80)
    pg.click('.need[data-key=avoidLift]'); pg.wait_for_timeout(100)
    ok('Avoid lifts uses the stairs', 'stair1' in pg.evaluate('__pf.path'))
    pg.click('.need[data-key=avoidLift]')
    pg.click('.need[data-key=stepFree]'); pg.wait_for_timeout(100)
    ok('Step-free uses the lift', 'lift1' in pg.evaluate('__pf.path'))
    pg.click('.need[data-key=avoidLift]'); pg.wait_for_timeout(150)
    ok('conflict card shown for step-free + avoid lifts', pg.is_visible('#conflict') and 'lift' in pg.inner_text('#conflict'), pg.inner_text('#conflict')[:200])
    pg.locator('#conflict').scroll_into_view_if_needed(); shot(pg, 'desktop-conflict.png')
    pg.click('#conflict button:has-text("Use the lift")'); pg.wait_for_timeout(150)
    ok('one-tap alternative resolves conflict', pg.evaluate('__pf.path') is not None and not pg.is_visible('#conflict'))
    pg.click('.need[data-key=stepFree]')
    pg.evaluate("document.getElementById('panelScroll').scrollTop = 700"); pg.wait_for_timeout(100); shot(pg, 'desktop-journey.png')
    pg.evaluate("document.getElementById('panelScroll').scrollTop = 99999"); pg.wait_for_timeout(100); shot(pg, 'desktop-timeline.png')
    # floor plan tap to set destination
    pg.evaluate("document.getElementById('panelScroll').scrollTop = 0")
    pg.click('.fp-room.tone-quiet'); pg.wait_for_timeout(150)
    ok('tapping a room on the plan sets destination', pg.evaluate('__pf.dest') == 'quiet')
    pg.fill('#destInput', 'consultation 4'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    # floor switch
    pg.click('#floorbar button:has-text("First floor")'); pg.wait_for_timeout(100); shot(pg, 'desktop-plan-first-floor.png')
    ok('floor switcher shows first floor', pg.locator('.fp-label:has-text("Consultation 4")').count() == 1)
    pg.click('.tools button[aria-label="Zoom in"]'); pg.mouse.move(900, 450); pg.mouse.wheel(0, -300); pg.wait_for_timeout(100)
    pg.click('.tools button[aria-label="Fit the whole floor"]')
    # 3D
    pg.click('#tab3d'); pg.wait_for_timeout(2500)
    ok('3D view renders a WebGL canvas', pg.locator('#view3d canvas').count() == 1 and not pg.is_visible('#viewMsg'))
    pg.click('.tools button[aria-label="Rotate left"]'); pg.wait_for_timeout(200)
    shot(pg, 'desktop-3d.png')
    pg.click('#floorbar button:has-text("First floor")'); pg.wait_for_timeout(400); shot(pg, 'desktop-3d-isolate.png')
    # street (offline): graceful message
    pg.click('#tabMap'); pg.wait_for_timeout(10500)
    ok('3D disposed when leaving', pg.locator('#view3d canvas').count() == 0)
    ok('street map degrades gracefully offline', pg.is_visible('#viewMsg') and 'can’t load' in pg.inner_text('#viewMsg'), pg.inner_text('#viewMsg')[:80])
    shot(pg, 'desktop-street-offline.png')
    pg.click('#viewMsg button:has-text("Use the floor plan")'); pg.wait_for_timeout(200)
    ok('back to floor plan from map message', pg.evaluate('__pf.view') == 'plan')
    # preview autoplay to the end
    pg.click('#btnPreview'); pg.wait_for_timeout(400)
    ok('preview opens', pg.evaluate('__pf.stage') == 'preview')
    pg.click('#pvNext'); pg.click('#pvNext'); pg.wait_for_timeout(500)
    shot(pg, 'desktop-preview.png')
    pg.select_option('#pvSpeed', '3500'); pg.click('#pvPlay')
    pg.wait_for_function("document.getElementById('pvPlay').getAttribute('aria-pressed') === 'false'", timeout=40000)
    ok('autoplay reaches the last step', pg.inner_text('#pvCount').startswith('Step 6 of 6'), pg.inner_text('#pvCount'))
    ok('arrival step shows Consultation 4 illustration', 'consult4.svg' in pg.get_attribute('#pvImg', 'src'))
    shot(pg, 'desktop-preview-end.png')
    pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(100)
    ok('arrow keys move in preview', pg.inner_text('#pvCount').startswith('Step 5'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    ok('Escape closes preview', pg.evaluate('__pf.stage') == 'plan')
    ok('no console errors (desktop)', not real_errors(pg), str(real_errors(pg)))
    ext = sorted(set(u.split('/')[2] for u in pg.external)); results.append(('INFO', 'blocked external hosts', ', '.join(ext)))
    ctx.close()

    # ── Street map with a stand-in style + mocked Valhalla + geolocation near the practice
    ctx, pg = page(b, 1440, 900, mock=True, geo={'latitude': 52.2601, 'longitude': -7.1121, 'accuracy': 8})
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    pg.click('#btnGo'); pg.wait_for_timeout(200)
    ok('Go stage opens with pre-permission choice', pg.is_visible('#goLocate') and pg.is_visible('#goAtDoor'))
    pg.click('#goLocate'); pg.wait_for_timeout(3500)
    ok('route consent asked before contacting Valhalla', pg.is_visible('#goRouteAsk'))
    pg.click('#goRouteYes'); pg.wait_for_timeout(1500)
    ok('outdoor route drawn with steps', pg.locator('#goSteps li').count() == 3, pg.inner_text('#goOut')[:120])
    ok('confidence chip Good for 8 m accuracy', pg.inner_text('#goConf') == 'Good')
    shot(pg, 'desktop-go-street.png')
    ctx.set_geolocation({'latitude': 52.25932, 'longitude': -7.11012, 'accuracy': 6}); pg.wait_for_timeout(1500)
    ok('geofence prompts arrival at entrance', pg.is_visible('#goArrive'))
    pg.click('#goArriveYes'); pg.wait_for_timeout(300)
    ok('indoor guide starts at step 1', pg.is_visible('#goIndoor') and 'step 1 of 5' in pg.inner_text('#goStepCount').lower())
    shot(pg, 'desktop-go-indoor.png')
    for _ in range(5): pg.click('#goHere'); pg.wait_for_timeout(120)
    ok('indoor guide reaches destination', pg.is_visible('#goDone'), pg.inner_text('#goDone')[:80])
    ok('no console errors (go)', not real_errors(pg), str(real_errors(pg)))
    ctx.close()

    # ── Location denied
    ctx, pg = page(b, 1440, 900)
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    pg.click('#btnGo'); pg.click('#goLocate'); pg.wait_for_timeout(300)
    if pg.is_visible('#goAsk'): pg.click('#goAskYes')
    pg.wait_for_timeout(1500)
    ok('denied location shows settings help', pg.is_visible('#goDenied'))
    shot(pg, 'desktop-go-denied.png'); ctx.close()

    # ── Keyboard-only flow
    ctx, pg = page(b, 1440, 900)
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    pg.keyboard.press('Tab'); ok('skip link is first', pg.evaluate('document.activeElement.className') == 'skip')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    for _ in range(12):
        pg.keyboard.press('Tab')
        if pg.evaluate('document.activeElement.id') == 'destInput': break
    ok('keyboard reaches search', pg.evaluate('document.activeElement.id') == 'destInput')
    pg.keyboard.type('quiet'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    ok('keyboard chooses Quiet room', pg.evaluate('__pf.dest') == 'quiet')
    for _ in range(20):
        pg.keyboard.press('Tab')
        if 'need' in (pg.evaluate('document.activeElement.className') or ''): break
    pg.keyboard.press('Space'); pg.wait_for_timeout(100)
    ok('keyboard toggles a need', pg.evaluate("document.activeElement.getAttribute('aria-pressed')") == 'true')
    shot(pg, 'desktop-keyboard-focus.png')
    pg.keyboard.press('Space')
    pg.focus('#btnPreview'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    pg.keyboard.press('ArrowRight'); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(100)
    ok('keyboard steps through preview', pg.inner_text('#pvCount').startswith('Step 3'))
    pg.keyboard.press('Escape')
    pg.focus('.fp'); pg.keyboard.press('+'); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('0')
    pg.focus('.fp-seat[data-node=seat4]'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    ok('keyboard picks a seat on the plan', pg.evaluate('__pf.dest') == 'seat4')
    pg.focus('#tabPlan'); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(1500)
    ok('arrow keys move between view tabs', pg.evaluate('__pf.view') == '3d')
    ok('no console errors (keyboard)', not real_errors(pg), str(real_errors(pg)))
    ctx.close()

    # ── Mobile
    ctx, pg = page(b, 390, 844)
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path'); pg.wait_for_timeout(300)
    shot(pg, 'mobile-plan.png')
    pg.click('#sheetHandle'); pg.wait_for_timeout(450); shot(pg, 'mobile-sheet-expanded.png')
    ok('sheet expands', 'expanded' in pg.get_attribute('#panel', 'class'))
    pg.click('#btnPreview'); pg.wait_for_timeout(500); shot(pg, 'mobile-preview.png')
    ok('mobile preview open', pg.is_visible('#pvTitle'))
    small = pg.evaluate("""[...document.querySelectorAll('button:not([hidden]), a, input, select')].filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width && r.height && s.visibility !== 'hidden' && e.offsetParent && (Math.max(r.height, e.closest('label') ? e.closest('label').getBoundingClientRect().height : 0) < 44 || r.width < 24) && !e.closest('.foot') && !e.closest('.pv-dots') && e.type !== 'radio' && e.type !== 'checkbox'; }).map(e => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().height))""")
    results.append(('INFO', 'visible controls under 44px tall on mobile preview (footer/dots excluded)', ', '.join(small) or 'none'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok('no console errors (mobile)', not real_errors(pg), str(real_errors(pg)))
    ctx.close()

    # ── 200% zoom equivalent (720 x 450 CSS px)
    ctx, pg = page(b, 720, 450)
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path'); pg.wait_for_timeout(300)
    hs = pg.evaluate('document.documentElement.scrollWidth > innerWidth')
    ok('no horizontal scroll at 200% zoom', not hs)
    shot(pg, 'zoom200-plan.png'); ctx.close()

    # ── Reduced motion + high contrast + calm
    ctx, pg = page(b, 1440, 900, reduced=True)
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    ok('reduced motion hides the route flow', pg.eval_on_selector('.fp-route-flow', 'e => getComputedStyle(e).display') == 'none')
    pg.click('#comfortBtn'); pg.wait_for_timeout(150); shot(pg, 'desktop-comfort.png')
    pg.check('input[name=theme][value=contrast]', force=True); pg.check('input[name=text][value="2"]', force=True); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok('high contrast + large text applied', pg.evaluate('document.documentElement.dataset.theme') == 'contrast' and pg.evaluate('document.documentElement.dataset.text') == '2')
    shot(pg, 'desktop-high-contrast.png')
    pg.click('#comfortBtn'); pg.check('input[name=theme][value=calm]', force=True); pg.check('input[name=text][value="0"]', force=True); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    shot(pg, 'desktop-calm.png')
    ok('no console errors (themes)', not real_errors(pg), str(real_errors(pg)))
    ctx.close()

    # ── In-app reduce-motion toggle (OS setting off)
    ctx, pg = page(b, 1440, 900, storage={'pf-settings': json.dumps({'reduceMotion': True})})
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    ok('in-app reduce motion stops route animation', pg.eval_on_selector('.fp-route-flow', 'e => getComputedStyle(e).display') == 'none')
    ctx.close()

    # ── QR deep link
    ctx, pg = page(b, 1440, 900)
    pg.goto(BASE + '?building=demo-gp&checkpoint=reception'); pg.wait_for_function('window.__pf && window.__pf.path')
    ok('QR deep link starts from reception', pg.evaluate('__pf.start') == 'reception' and pg.evaluate('__pf.path')[0] == 'reception')
    ok('QR start explained', 'QR code' in pg.inner_text('#venueStart'))
    shot(pg, 'desktop-qr-reception.png'); ctx.close()

    # ── Published building from the studio (same device) wins over demo.json
    demo = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'data', 'demo.json')))
    demo['name'] = 'Harbour GP Practice (venue edit) — illustrative, not surveyed'
    ctx, pg = page(b, 1440, 900, storage={'places-v03:demo-gp:published': json.dumps(demo)})
    pg.goto(BASE); pg.wait_for_function('window.__pf && window.__pf.path')
    ok('published building used when present', 'venue edit' in pg.inner_text('#venueName') and pg.is_visible('#venueSource'))
    ctx.close()
    b.close()

for r in results: print(*r, sep=' | ')
print('\nFAILURES:', problems if problems else 'none')
