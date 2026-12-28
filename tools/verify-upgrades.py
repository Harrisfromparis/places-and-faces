#!/usr/bin/env python3
"""Browser check of the whole-guide controls, worldwide address search and open-data download.
Serve the repo root first: python3 -m http.server 8765"""
import json, os, sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8765/'
SHOTS = os.path.join(os.path.dirname(__file__), '..', 'shots'); os.makedirs(SHOTS, exist_ok=True)
PHOTON = {"features": [{"geometry": {"coordinates": [2.2945, 48.8584]}, "properties": {"name": "Tour Eiffel", "street": "Avenue Anatole France", "housenumber": "5", "city": "Paris", "postcode": "75007", "country": "France", "countrycode": "FR", "osm_value": "attraction"}}]}
STYLE = {"version": 8, "glyphs": "http://127.0.0.1:8765/none/{fontstack}/{range}.pbf", "sources": {}, "layers": [{"id": "bg", "type": "background", "paint": {"background-color": "#ECE8E0"}}]}
res, bad = [], []
def ok(name, cond, extra=''):
    res.append(('PASS' if cond else 'FAIL', name, str(extra)[:160]))
    if not cond: bad.append(name)
def ctx_page(b, w, h):
    ctx = b.new_context(viewport={'width': w, 'height': h}, accept_downloads=True)
    pg = ctx.new_page(); pg.errors = []; pg.asked = []
    def router(r):
        u = r.request.url
        if u.startswith('http://127.0.0.1'): return r.continue_()
        if 'photon.komoot.io' in u: pg.asked.append(u); return r.fulfill(status=200, content_type='application/json', body=json.dumps(PHOTON))
        if 'openfreemap.org/styles' in u: return r.fulfill(status=200, content_type='application/json', body=json.dumps(STYLE))
        return r.abort()
    pg.route('**/*', router)
    pg.on('console', lambda m: pg.errors.append(m.text) if m.type == 'error' and 'net::ERR' not in m.text and '404' not in m.text else None)
    pg.on('pageerror', lambda e: pg.errors.append(str(e)))
    return pg
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    # planner, phone size
    pg = ctx_page(b, 390, 844); pg.goto(BASE + 'plan.html'); pg.wait_for_selector('#btnPreview:not([disabled])', timeout=15000)
    pg.click('#btnPreview'); pg.wait_for_selector('#stagePreview:not([hidden])')
    pg.locator('#pvWhole').scroll_into_view_if_needed()
    ok('whole-guide controls are shown in the preview', pg.is_visible('#pvWhole') and pg.is_visible('#pvSave'))
    box = pg.locator('#pvWhole').bounding_box(); ok('listen button is a comfortable touch target', box and box['height'] >= 44, box)
    with pg.expect_download() as d: pg.click('#pvSave')
    path = d.value.path(); text = open(path, encoding='utf-8').read()
    ok('guide saves as a text file', d.value.suggested_filename.endswith('.txt') and 'Step 1 of' in text and 'What to expect' in text, d.value.suggested_filename)
    ok('saved guide names the venue without the demo label', 'Harbour GP Practice' in text.splitlines()[0] and 'illustrative' not in text.splitlines()[0], text.splitlines()[0])
    has_speech = pg.evaluate("'speechSynthesis' in window")
    pg.click('#pvWhole'); pg.wait_for_timeout(400)
    if has_speech:
        ok('listening starts and can be stopped', pg.get_attribute('#pvWhole', 'aria-pressed') == 'true' and 'Stop' in pg.inner_text('#pvWhole'))
        pg.click('#pvWhole'); pg.wait_for_timeout(200)
        ok('stopping resets the button', pg.get_attribute('#pvWhole', 'aria-pressed') == 'false' and pg.inner_text('#pvWholeNote') == 'Stopped.', pg.inner_text('#pvWholeNote'))
    else:
        ok('without speech support the page says so', 'save the guide as text' in pg.inner_text('#pvWholeNote'))
    pg.click('#pvWhole'); pg.wait_for_timeout(200); pg.click('#pvNext'); pg.wait_for_timeout(200)
    ok('moving a step by hand stops the whole guide', pg.get_attribute('#pvWhole', 'aria-pressed') == 'false')
    pg.locator('#pvWhole').scroll_into_view_if_needed(); pg.screenshot(path=os.path.join(SHOTS, 'upgrade-plan-phone.png'))
    ok('planner has no script errors', not pg.errors, pg.errors[:2])
    # map, desktop size
    pg = ctx_page(b, 1280, 860); pg.goto(BASE + 'ireland.html'); pg.wait_for_selector('#irlSearch'); pg.wait_for_timeout(1200)
    pg.fill('#irlSearch', 'Eiffel Tower Paris'); pg.wait_for_selector('#irlResults li.address')
    ok('any text offers an address search', 'Find the address' in pg.inner_text('#irlResults li.address'))
    pg.click('#irlResults li.address'); pg.wait_for_function("document.getElementById('irlToolMsg').textContent.includes('Tour Eiffel')", timeout=15000)
    msg = pg.inner_text('#irlToolMsg')
    ok('an address abroad is found and described honestly', 'Found Tour Eiffel' in msg and 'outside the island of Ireland' in msg, msg)
    ok('one request, with no personal data in it', len(pg.asked) == 1 and 'q=Eiffel+Tower+Paris' in pg.asked[0], pg.asked)
    pg.fill('#irlSearch', 'X91 PK31'); pg.wait_for_selector('#irlResults li.address')
    first = pg.inner_text('#irlResults li >> nth=0')
    ok('an Eircode is offered first, with a plain note on precision', 'Find X91 PK31' in first and 'may show the area' in first, first)
    pg.fill('#irlSearch', 'Waterford'); pg.wait_for_selector('#irlResults li.county')
    ok('local results still come first for place names', 'County Waterford' in pg.inner_text('#irlResults li >> nth=0'))
    pg.keyboard.press('Escape'); pg.fill('#irlSearch', '')
    pg.click('text=Share, export and offline')
    with pg.expect_download() as d: pg.click('#irlA11y')
    data = json.load(open(d.value.path(), encoding='utf-8')); f = data['features'][0]['properties']
    ok('accessibility data downloads with computed facts', data['type'] == 'FeatureCollection' and f['facesAndPlaces']['facts']['accessibleToilets'] == 1 and f['accessibility']['entrances'] == [{'isLevel': False}])
    ok('the demo venue is labelled illustrative in the data', f['facesAndPlaces']['illustrative'] is True)
    pg.screenshot(path=os.path.join(SHOTS, 'upgrade-map.png'))
    ok('map has no script errors', not pg.errors, pg.errors[:2])
    b.close()
for r in res: print(*r)
print(f"\n{len(res) - len(bad)}/{len(res)} passed"); sys.exit(1 if bad else 0)
