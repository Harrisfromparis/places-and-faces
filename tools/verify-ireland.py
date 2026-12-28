"""End-to-end check of ireland.html. Serve the repo root on :8765 first: python3 -m http.server 8765"""
import sys
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8765/ireland.html'
res = []
def ok(name, cond, info=''): res.append((name, bool(cond), info)); print(('PASS' if cond else 'FAIL'), '|', name, '|', info)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'openfreemap' not in m.text and 'ERR_' not in m.text and m.text != 'Error' else None)
    pg.goto(BASE); pg.wait_for_function('window.__irl && document.querySelectorAll(".irl-svg .region").length === 32', timeout=15000)
    ok('32 county shapes drawn in SVG', pg.locator('.irl-svg .region').count() == 32)
    ok('SVG renderer needs no map library', pg.evaluate('!window.maplibregl'))
    pg.click('button[data-county="waterford"]'); pg.wait_for_timeout(800)
    t = pg.inner_text('#irlDetail')
    ok('county detail shows Census 2022 population', '127,363' in t and 'Port Láirge' in t, t[:90].replace('\n', ' '))
    ok('selected county highlighted on the map', pg.locator('.irl-svg .region.selected[data-id="waterford"]').count() == 1)
    ok('URL keeps the selection', 'county=waterford' in pg.url)
    pg.screenshot(path='/tmp/gd/v-county.png')
    pg.click('button[data-county="antrim"]'); pg.wait_for_timeout(600)
    ok('NI county explains census source', 'council area' in pg.inner_text('#irlDetail'))
    # keyboard on map
    pg.locator('.irl-svg .region[tabindex="0"]').focus(); pg.keyboard.press('ArrowRight'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
    ok('keyboard can move between counties on the map', pg.evaluate('__irl.county') not in (None, 'antrim'), pg.evaluate('__irl.county'))
    # provinces
    pg.click('[data-mode="provinces"]'); pg.wait_for_timeout(500)
    ok('provinces mode draws 4 regions', pg.locator('.irl-svg .region').count() == 4)
    pg.locator('.irl-svg .region[data-id="Munster"]').click(); pg.wait_for_timeout(500)
    ok('province detail', 'Munster' in pg.inner_text('#irlDetail'))
    # stats
    pg.click('[data-mode="stats"]'); pg.wait_for_timeout(500)
    ok('statistics legend shown', pg.is_visible('#irlLegend') and 'Census 2022' in pg.inner_text('#irlLegend'))
    ok('choropleth fills counties', pg.evaluate('[...document.querySelectorAll(".irl-svg .region")].filter(p=>p.style.fill).length') == 32)
    pg.select_option('#irlMetric', 'density'); pg.wait_for_timeout(300)
    ok('density metric', 'per km²' in pg.inner_text('#irlLegend'))
    pg.screenshot(path='/tmp/gd/v-stats.png')
    # culture
    pg.click('[data-mode="culture"]'); pg.wait_for_timeout(1000)
    ok('Gaeltacht overlay drawn', pg.locator('.irl-svg .ov-gaeltacht').count() >= 7)
    pg.select_option('#irlLayer', 'nuts3'); pg.wait_for_timeout(800)
    ok('NUTS 3 overlay has 8 regions', pg.locator('.irl-svg .ov-nuts3').count() == 8)
    pg.screenshot(path='/tmp/gd/v-culture.png')
    # search
    pg.click('[data-mode="counties"]'); pg.wait_for_timeout(300)
    pg.fill('#irlSearch', 'tralee'); pg.wait_for_timeout(200)
    ok('town search finds Census 2022 towns', 'Tralee' in pg.inner_text('#irlResults') and '26,079' in pg.inner_text('#irlResults'))
    pg.fill('#irlSearch', 'Port Lá'); pg.wait_for_timeout(200)
    ok('Irish-name search', 'Waterford' in pg.inner_text('#irlResults'))
    pg.fill('#irlSearch', 'X91 W5TX'); pg.wait_for_timeout(200)
    ok('Eircode explained honestly', 'Find X91 W5TX on the map' in pg.inner_text('#irlResults') and 'may show the area' in pg.inner_text('#irlResults'))
    pg.fill('#irlSearch', 'cork'); pg.keyboard.press('Enter'); pg.wait_for_timeout(600)
    ok('search selects a county', pg.evaluate('__irl.county') == 'cork')
    # themes and language
    pg.click('summary:has-text("Display")')
    pg.click('[data-theme-btn="dark"]'); ok('dark theme', pg.evaluate('document.body.dataset.mapTheme') == 'dark')
    pg.click('[data-theme-btn="sensory"]'); ok('sensory theme', pg.evaluate('document.body.dataset.mapTheme') == 'sensory')
    pg.check('#irlGa'); pg.wait_for_timeout(300)
    ok('Irish names on map labels', 'Corcaigh' in pg.evaluate('document.querySelector(".irl-svg .labels").textContent'))
    pg.uncheck('#irlGa'); pg.click('[data-theme-btn="standard"]')
    # filters
    pg.click('[data-cat="education"]'); pg.wait_for_timeout(300)
    ok('category filter hides non-matching guides', pg.evaluate('document.querySelectorAll(".irl-svg .pin").length') == 0)
    pg.click('[data-cat="education"]'); pg.wait_for_timeout(300)
    ok('guide pin back without filter', pg.evaluate('document.querySelectorAll(".irl-svg .pin").length') == 1)
    pg.locator('.irl-svg .pin').first.dispatch_event('click'); pg.wait_for_timeout(300)
    ok('place card shows unverified accessibility honestly', 'not verified' in pg.inner_text('#irlPop'))
    # exports
    pg.click('summary:has-text("Share, export")')
    with pg.expect_download() as d: pg.click('#irlGeo')
    ok('GeoJSON export', d.value.suggested_filename.endswith('.geojson'), d.value.suggested_filename)
    with pg.expect_download() as d: pg.click('#irlSvgOut')
    ok('SVG export', d.value.suggested_filename.endswith('.svg'))
    # import
    pg.set_input_files('#irlImport', files=[{'name': 'p.csv', 'mimeType': 'text/csv', 'buffer': b'name,lat,lon,address\nTest Library,53.35,-6.26,Dublin\n'}]); pg.wait_for_timeout(500)
    ok('CSV import adds a place', pg.evaluate('__irl.places.length') == 2, pg.inner_text('#irlToolMsg'))
    # embed + mobile
    pg.goto(BASE + '?embed=1#county=kerry&mode=stats'); pg.wait_for_function('window.__irl && __irl.county==="kerry"', timeout=15000)
    ok('embed mode hides site header and restores state from link', not pg.is_visible('.site-header') and pg.evaluate('__irl.mode') == 'stats')
    m = b.new_page(viewport={'width': 390, 'height': 844}); m.goto(BASE); m.wait_for_timeout(2500)
    ok('mobile: map shown above the panel', m.locator('.irl-map-wrap').bounding_box()['y'] < m.locator('.irl-panel').bounding_box()['y'])
    m.screenshot(path='/tmp/gd/v-mobile.png')
    ok('no page errors', not errs, errs[:3])
    b.close()
fails = [r for r in res if not r[1]]
print('\nFAILURES:', [f[0] for f in fails] or 'none')
sys.exit(1 if fails else 0)
