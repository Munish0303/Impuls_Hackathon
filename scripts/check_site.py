"""Smoke-test the static site with Playwright and Microsoft Edge."""
import functools
import http.server
import os
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright


public = Path(__file__).resolve().parents[1] / 'public'
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=public)
with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as playwright:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    edge = Path(os.environ['ProgramFiles(x86)']) / 'Microsoft/Edge/Application/msedge.exe'
    browser = playwright.chromium.launch(executable_path=edge)
    page = browser.new_page(viewport={'width': 1200, 'height': 850})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    page.wait_for_function("document.querySelector('[data-results]').textContent.startsWith('6 parcels')")
    assert page.get_by_role('button',name='City view').count()==0
    for site in ['Norden', 'Westen']:
        pin = page.get_by_role('button', name=site+' microhub', exact=True)
        assert pin.is_visible()
        pin.click(trial=True)
    assert page.locator('[data-impact=distance]').inner_text()=='11.94 km'
    assert page.evaluate("document.fonts.ready.then(() => document.fonts.check('700 18px Manrope') && document.fonts.check('400 14px Inter'))")
    if os.getenv('HAMM_TEST_SCREENSHOT'):
        page.screenshot(path=os.environ['HAMM_TEST_SCREENSHOT'])
    page.get_by_text('Route breakdown and assumptions').click()
    page.get_by_text('Map editing and pickup options').click()
    page.get_by_text('Parcel list and returns').click()
    page.locator('[data-mode]').select_option('parcel')
    page.locator('canvas').click(position={'x': 6, 'y': 6})
    assert 'inside Hamm' in page.locator('[data-map-status]').inner_text()
    page.locator('[data-mode]').select_option('inspect')
    page.locator('[data-scenario]').select_option('door')
    assert 'Hamm Hbf' not in page.locator('[data-stops]').inner_text()
    page.locator('[data-scenario]').select_option('independent')
    separate = page.locator('[data-stops]').inner_text()
    assert 'Amazon Depot' in separate and 'Hermes Depot' in separate
    page.get_by_role('button',name='Track Hermes van').click()
    assert page.locator('[data-follow]').input_value()=='Hermes'
    assert page.get_by_role('button',name='Follow Hermes van').get_attribute('aria-pressed') == 'true'
    page.wait_for_function("document.querySelector('[data-fleet]').textContent.includes('0.2 km')", timeout=10000)
    if page.get_by_role('button',name='Pause').is_visible():
        page.get_by_role('button',name='Pause').click()
    fleet = page.locator('[data-fleet]').inner_text()
    page.wait_for_timeout(350)
    assert page.locator('[data-fleet]').inner_text()==fleet
    page.get_by_role('slider',name='Simulated time').press('End')
    assert page.locator('[data-fleet]').inner_text().count('Back at depot')==2
    assert page.get_by_role('button',name='Replay').is_visible()
    page.get_by_role('slider',name='Simulated time').press('Home')
    assert '00:00 /' in page.locator('[data-timeline-time]').inner_text()
    assert 'Back at depot' not in page.locator('[data-fleet]').inner_text()
    page.locator('[data-fee]').fill('100')
    assert 'higher' in page.locator('[data-savings]').inner_text()
    page.locator('[data-fee]').fill('0')
    page.get_by_role('button', name='Clear parcels').click()
    page.locator('[data-street]').fill('Bahnhofstraße')
    page.get_by_role('checkbox',name='Collect a return Pick it up at the delivery stop.').check()
    page.get_by_role('button',name='Add street parcel').click()
    assert 'Amazon at Bahnhofstraße' in page.locator('[data-manifest]').inner_text()
    assert '1 return' in page.locator('[data-manifest-count]').inner_text()
    assert 'Parcel' in page.locator('[data-stops]').inner_text() and '+ 1 return' in page.locator('[data-stops]').inner_text()
    distance_with_return = page.locator('[data-impact=distance]').inner_text()
    page.get_by_role('checkbox',name='Collect a return for parcel 1').uncheck()
    assert 'return' not in page.locator('[data-manifest-count]').inner_text()
    assert page.locator('[data-impact=distance]').inner_text() == distance_with_return
    page.get_by_role('button',name='Undo').click()
    assert '1 return' in page.locator('[data-manifest-count]').inner_text()
    page.locator('[data-parcel-carrier]').select_option('Hermes')
    page.locator('[data-street]').fill('Münsterstraße')
    page.get_by_role('button',name='Add street parcel').click()
    assert 'Hermes at Münsterstraße' in page.locator('[data-manifest]').inner_text()
    if page.get_by_role('button',name='3D buildings').get_attribute('aria-pressed')=='true':
        page.get_by_role('button',name='3D buildings').click()
    page.get_by_role('button',name='3D buildings').click()
    page.wait_for_function("document.querySelector('[data-3d]').getAttribute('aria-pressed') === 'true'")
    assert page.locator('canvas').evaluate("""canvas => {
        const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        for(let i=0;i<pixels.length;i+=4) if(pixels[i]===216 && pixels[i+1]===198 && pixels[i+2]===179) return true;
        return false;
    }""")
    page.get_by_role('button',name='3D buildings').click()
    assert 'Greven' not in page.locator('[data-hub]').inner_text()
    assert 'Kamen' not in page.locator('[data-hub]').inner_text()
    page.locator('[data-hub]').select_option(label='DHL Zustellbasis Hamm-Uentrop')
    assert 'Hamm-Uentrop' in page.locator('[data-map-status]').inner_text()
    assert page.locator('[data-map-place]').inner_text()=='Hamm'
    page.locator('#carrier-brand').select_option('Hermes')
    assert page.get_by_role('heading', name='Hermes Logistik-Center Greven').count()==0
    assert not page.get_by_role('heading', name='DHL Zustellbasis Hamm-Uentrop').is_visible()
    page.locator('#carrier-brand').select_option('DHL')
    page.locator('#carrier-kind').select_option('Depot')
    uentrop = page.locator('#carrier-list li').filter(has_text='Hamm-Uentrop')
    uentrop.get_by_role('button', name='Show on Hamm map').click()
    assert 'K’Park-Straße 18' in page.locator('[data-map-status]').inner_text()
    assert page.locator('#carrier-layer').is_checked()
    assert page.locator('[data-mode]').input_value() == 'inspect'
    page.get_by_role('button',name='Reset example').click()
    page.get_by_role('button',name='Microhubs & e-bikes').click()
    assert page.get_by_role('button',name='Follow Hamm Hbf cargo e-bike').is_visible()
    assert page.get_by_role('button',name='Follow Heessen cargo e-bike').is_visible()
    assert '6 by e-bike' in page.locator('[data-hub-summary]').inner_text()
    assert 'Unloading at Hamm Hbf' in page.locator('[data-stops]').inner_text()
    assert 'Unloading at Heessen' in page.locator('[data-stops]').inner_text()
    assert 'Waiting for the feeder van' in page.locator('[data-fleet]').inner_text()
    assert 'Heessen cargo e-bike' in page.locator('[data-follow]').inner_text()
    print(page.locator('[data-savings]').inner_text())
    assert page.locator('[data-hub-choice]').count()==0
    for site in ['Hamm Hbf', 'Heessen', 'Norden', 'Westen']:
        assert page.get_by_role('button',name=site+' microhub',exact=True).is_visible()
    for site in ['Norden', 'Westen']:
        page.get_by_role('button',name=site+' microhub',exact=True).click()
        page.get_by_role('button',name='Add four sample parcels near '+site).click()
        assert page.get_by_role('button',name='Follow '+site+' cargo e-bike').count()==1
        page.get_by_role('button',name='Microhubs & e-bikes').click()
    assert '14 deliveries' in page.locator('[data-manifest-count]').inner_text()
    stops = page.locator('[data-stops]').inner_text().split(' → ')
    shared_shop = 'Collecting at Bahnhofstraße 1c'
    assert stops[0] == stops[-1] == 'Depot'
    assert stops.count(shared_shop)==1
    for site in ['Hamm Hbf', 'Norden', 'Westen']:
        assert stops.index(shared_shop)<stops.index('Unloading at '+site)
    assert stops.index('Collecting at Amtsstraße 72')<stops.index('Unloading at Heessen')
    page.locator('[data-street]').fill('Werler Straße')
    page.get_by_role('button',name='Add street parcel').click()
    assert 'Delivering by van' in page.locator('[data-stops]').inner_text()
    page.get_by_role('button',name='Reset example').click()
    for pickup in ['school', 'office']:
        page.locator('[data-scenario]').select_option(pickup)
        assert '0 of 6' not in page.locator('[data-pickup-summary]').inner_text()
        assert 'coordinated doorstep' in page.locator('[data-comparison-caption]').inner_text()
        print(pickup, page.locator('[data-pickup-summary]').inner_text(), page.locator('.impact-summary').inner_text())
        page.locator('[data-detour]').fill('100')
        assert page.locator('[data-emissions-label]').inner_text()=='Additional tailpipe CO₂'
        page.locator('[data-detour]').fill('0')
    page.locator('[data-scenario]').select_option('microhubs')
    page.get_by_role('button',name='Clear parcels').click()
    streets = [
        'Bahnhofstraße', 'Münsterstraße', 'Radbodstraße', 'Weststraße', 'Werler Straße',
        'Heessener Straße', 'Hafenstraße', 'Dortmunder Straße', 'Caldenhofer Weg',
        'Ostenallee', 'Römerstraße', 'Bockumer Weg', 'Friedrich-Ebert-Straße',
    ]
    for index, street in enumerate(streets):
        page.locator('[data-parcel-carrier]').select_option('Amazon' if index % 2 else 'Hermes')
        page.locator('[data-street]').fill(street)
        page.get_by_role('button',name='Add street parcel').click()
    page.locator('[data-scenario]').select_option('shared')
    assert '13 parcels' in page.locator('[data-results]').inner_text()
    assert '13 stops' in page.locator('[data-results]').inner_text()
    assert page.locator('[data-stops]').inner_text().endswith('→ Depot')
    assert 'Friedrich-Ebert-Straße' in page.locator('[data-manifest]').inner_text()
    page.set_viewport_size({'width': 375, 'height': 850})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.get_by_role('button',name='Microhubs & e-bikes').click()
    for site in ['Norden', 'Westen']:
        page.get_by_role('button',name=site+' microhub', exact=True).click()
        assert page.get_by_role('button',name='Add four sample parcels near '+site).is_visible()
        page.get_by_role('button',name='Microhubs & e-bikes').click()
    assert not errors, errors
    print('Moving vehicles, camera follow, playback, 3D rendering, hub focus and mobile layout passed.')
    browser.close()
    server.shutdown()
