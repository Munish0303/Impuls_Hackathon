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
    root = f'http://127.0.0.1:{server.server_port}'
    page.goto(root + '/demo/')
    page.wait_for_function("document.querySelector('[data-results]').textContent.startsWith('6 parcels')")
    assert page.get_by_role('button',name='City view').count()==0
    assert page.locator('#carriers, a[href="#carriers"]').count()==0
    assert page.locator('[data-scenario] option[value="door"]').count()==0
    for site in ['Norden', 'Westen']:
        pin = page.get_by_role('button', name=site+' microhub', exact=True)
        assert not pin.is_visible()
    assert page.locator('[data-impact=distance]').inner_text()=='31.57 km'
    assert page.evaluate("document.fonts.ready.then(() => document.fonts.check('700 18px Archivo') && document.fonts.check('400 14px Inter'))")
    if os.getenv('HAMM_TEST_SCREENSHOT'):
        page.screenshot(path=os.environ['HAMM_TEST_SCREENSHOT'])
    page.get_by_text('Route breakdown and assumptions').click()
    page.get_by_text('Map editing and pickup options').click()
    page.get_by_text('Parcel list and returns').click()
    page.locator('[data-mode]').select_option('parcel')
    page.locator('canvas').click(position={'x': 6, 'y': 6})
    assert 'inside Hamm' in page.locator('[data-map-status]').inner_text()
    page.locator('[data-mode]').select_option('inspect')
    assert page.get_by_role('button',name='Pick on map').get_attribute('aria-pressed')=='false'
    page.get_by_role('button',name='Add parcel',exact=True).click()
    assert page.get_by_role('button',name='Stop picking').get_attribute('aria-pressed')=='true'
    assert page.locator('[data-mode]').input_value()=='parcel'
    box = page.locator('canvas').bounding_box()
    page.locator('canvas').click(position={'x': box['width']*.55, 'y': box['height']*.55})
    assert '7 deliveries' in page.locator('[data-manifest-count]').inner_text()
    # Clicking a parcel marker removes it from the route; find the snapped
    # marker by hovering around the picked point.
    paused = page.locator('[data-play]').inner_text() == 'Pause'
    if paused:
        page.locator('[data-play]').click()
    cx, cy = box['x'] + box['width']*.55, box['y'] + box['height']*.55
    found = None
    for radius in range(0, 90, 3):
        for dx, dy in [(radius, 0), (-radius, 0), (0, radius), (0, -radius), (radius, radius), (-radius, -radius), (radius, -radius), (-radius, radius)]:
            page.mouse.move(cx + dx, cy + dy)
            if 'parcel 7' in (page.locator('canvas').get_attribute('title') or ''):
                found = (cx + dx, cy + dy)
                break
        if found:
            break
    assert found, 'parcel 7 marker not found'
    assert 'over-parcel' in page.locator('canvas').get_attribute('class')
    page.mouse.click(*found)
    assert '6 deliveries' in page.locator('[data-manifest-count]').inner_text()
    assert 'Removed parcel 7' in page.locator('[data-parcel-status]').inner_text()
    page.get_by_role('button',name='Undo removal').click()
    assert '7 deliveries' in page.locator('[data-manifest-count]').inner_text()
    page.get_by_role('button',name='Remove parcel 7 from the route').click()
    assert '6 deliveries' in page.locator('[data-manifest-count]').inner_text()
    page.get_by_role('button',name='Undo',exact=True).click()
    assert '7 deliveries' in page.locator('[data-manifest-count]').inner_text()
    if paused:
        page.locator('[data-play]').click()
    page.keyboard.press('Escape')
    assert page.locator('[data-mode]').input_value()=='inspect'
    page.get_by_role('button',name='Undo',exact=True).click()
    assert '6 deliveries' in page.locator('[data-manifest-count]').inner_text()
    assert 'Hamm Hbf' not in page.locator('[data-stops]').inner_text()
    page.locator('[data-scenario]').select_option('independent')
    separate = page.locator('[data-stops]').inner_text()
    assert all(brand+' Depot' in separate for brand in ['Amazon', 'Hermes', 'GLS', 'DPD'])
    page.get_by_role('button',name='Track Hermes van').click()
    assert page.get_by_role('button',name='Follow Hermes van').get_attribute('aria-pressed') == 'true'
    page.wait_for_function("document.querySelector('[data-fleet]').textContent.includes('0.2 km')", timeout=10000)
    if page.get_by_role('button',name='Pause').is_visible():
        page.get_by_role('button',name='Pause').click()
    fleet = page.locator('[data-fleet]').inner_text()
    page.wait_for_timeout(350)
    assert page.locator('[data-fleet]').inner_text()==fleet
    page.get_by_role('slider',name='Simulated time').press('End')
    assert page.locator('[data-fleet]').inner_text().count('Back at depot')==4
    assert page.get_by_role('button',name='Replay').is_visible()
    page.get_by_role('slider',name='Simulated time').press('Home')
    assert '00:00 /' in page.locator('[data-timeline-time]').inner_text()
    assert 'Back at depot' not in page.locator('[data-fleet]').inner_text()
    page.locator('[data-fee]').fill('100')
    assert 'higher' in page.locator('[data-savings]').inner_text()
    page.locator('[data-fee]').fill('0')
    page.get_by_role('button', name='Clear parcels').click()
    page.locator('[data-street]').fill('Bahnhofstraße')
    page.get_by_role('checkbox',name='Collect a return',exact=True).check()
    page.get_by_role('button',name='Add parcel',exact=True).click()
    assert 'Amazon at Bahnhofstraße' in page.locator('[data-manifest]').inner_text()
    assert '1 return' in page.locator('[data-manifest-count]').inner_text()
    assert 'Parcel' in page.locator('[data-stops]').inner_text() and '+ 1 return' in page.locator('[data-stops]').inner_text()
    distance_with_return = page.locator('[data-impact=distance]').inner_text()
    page.get_by_role('checkbox',name='Collect a return for parcel 1').uncheck()
    assert 'return' not in page.locator('[data-manifest-count]').inner_text()
    assert page.locator('[data-impact=distance]').inner_text() == distance_with_return
    page.get_by_role('button',name='Undo',exact=True).click()
    assert '1 return' in page.locator('[data-manifest-count]').inner_text()
    for brand, street in [('Hermes','Münsterstraße'), ('GLS','Werler Straße'), ('DPD','Weststraße')]:
        page.locator('[data-parcel-carrier]').select_option(brand)
        page.locator('[data-street]').fill(street)
        page.get_by_role('button',name='Add parcel',exact=True).click()
        assert f'{brand} at {street}' in page.locator('[data-manifest]').inner_text()
        assert page.get_by_role('button',name='Track '+brand+' van').is_visible()
    assert page.locator('[data-comparison]').get_by_role('rowheader',name='GLS alone').count()==1
    assert page.locator('[data-comparison]').get_by_role('rowheader',name='DPD alone').count()==1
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
    assert page.locator('[data-mode]').input_value() == 'inspect'
    page.get_by_role('button',name='Reset example').click()
    page.get_by_role('button',name='Microhubs & e-bikes').click()
    assert page.get_by_role('button',name='Follow Hamm Hbf cargo e-bike').is_visible()
    assert page.get_by_role('button',name='Follow Heessen cargo e-bike').is_visible()
    assert '6 by e-bike' in page.locator('[data-hub-summary]').inner_text()
    assert 'Unloading at Hamm Hbf' in page.locator('[data-stops]').inner_text()
    assert 'Unloading at Heessen' in page.locator('[data-stops]').inner_text()
    assert 'Waiting for the feeder van' in page.locator('[data-fleet]').inner_text()
    assert page.get_by_role('button',name='Track Heessen cargo e-bike').is_visible()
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
    page.get_by_role('button',name='Add parcel',exact=True).click()
    assert 'Delivering by van' in page.locator('[data-stops]').inner_text()
    page.get_by_role('button',name='Reset example').click()
    for pickup in ['school', 'office']:
        page.locator('[data-scenario]').select_option(pickup)
        assert '0 of 6' not in page.locator('[data-pickup-summary]').inner_text()
        assert 'coordinated doorstep' in page.locator('[data-comparison-caption]').inner_text()
        page.locator('[data-detour]').fill('100')
        assert page.locator('[data-emissions-label]').inner_text()=='Additional tailpipe CO₂'
        page.locator('[data-detour]').fill('0')
    page.locator('[data-scenario]').select_option('office')
    assert page.get_by_role('button',name='Follow Recipient · parcel 1').count()==1
    page.get_by_role('slider',name='Simulated time').press('End')
    assert 'Parcel collected' in page.locator('[data-fleet]').inner_text()
    for station_view in ['station', 'combined']:
        page.locator('[data-scenario]').select_option(station_view)
        assert 'coordinated doorstep' in page.locator('[data-comparison-caption]').inner_text()
        assert page.locator('[data-impact=distance]').inner_text()!='31.57 km'
    page.locator('[data-scenario]').select_option('paketstation')
    assert '2 after a missed delivery' in page.locator('[data-pickup-summary]').inner_text()
    assert 'Parcel 2 · not home' in page.locator('[data-stops]').inner_text()
    stops = page.locator('[data-stops]').inner_text().split(' → ')
    locker = next(i for i, stop in enumerate(stops) if stop.startswith('Hbf Paketstation'))
    assert all(stops.index(f'Parcel {n} · not home') < locker for n in [2, 4])
    assert page.locator('[data-impact=distance]').inner_text()=='6.54 km'
    page.locator('[data-retry]').select_option('dedicated')
    assert page.locator('[data-impact=distance]').inner_text()=='12.48 km'
    page.locator('[data-retry]').select_option('next')
    page.locator('[data-detour]').fill('3')
    assert page.locator('[data-distance-label]').inner_text()=='Additional total distance'
    page.locator('[data-detour]').fill('0')
    page.get_by_role('checkbox',name='Recipient not home for parcel 2').uncheck()
    assert '1 after a missed delivery' in page.locator('[data-pickup-summary]').inner_text()
    page.get_by_role('button',name='Undo',exact=True).click()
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
        page.get_by_role('button',name='Add parcel',exact=True).click()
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

    value = browser.new_page(viewport={'width': 1280, 'height': 800})
    value.on('pageerror', lambda error: errors.append(str(error)))
    page.get_by_role('link', name='Benefits').click()
    page.wait_for_url(root + '/')
    value.goto(root + '/demo')
    assert value.url == root + '/demo/'
    value.goto(root + '/')
    assert value.locator('[data-hero="cut"]').inner_text() == '−50%'
    assert value.locator('[data-hero="euro"]').inner_text() == '€21,500'
    assert value.locator('[data-hero="co2"]').inner_text() == '13.7 t'
    assert value.locator('[data-split-saving]').inner_text() == '56%'
    assert value.locator('[data-split-total] td').last.inner_text() == '€18.19'
    assert value.locator('[data-env="km"]').inner_text() == '33,118 km'
    assert value.locator('[data-env="co2-km"]').inner_text() == '8.0 t'
    assert value.locator('[data-env="co2-ev"]').inner_text() == '+5.7 t'
    assert value.locator('[data-env="city"]').inner_text() == '140 t'
    assert value.locator('[data-env="share"]').inner_text() == '1.1%'
    assert value.locator('[data-out="km"]').inner_text() == '33,118 km'
    assert value.locator('[data-out="euro"]').inner_text() == '€21,527'
    assert value.locator('[data-out="co2"]').inner_text() == '13.7 t'
    assert value.locator('[data-out="hours"]').inner_text() == '1,035 h'
    value.locator('[data-calc] [name=electric]').uncheck()
    assert value.locator('[data-out="co2"]').inner_text() == '8.0 t'
    value.locator('[data-calc] [name=electric]').check()
    value.locator('[data-calc] [name=scope]').select_option('city')
    assert value.locator('[data-out="euro"]').inner_text() == '€219,986'
    assert '1.13% of the transport saving' in value.locator('[data-out="note"]').inner_text()
    value.locator('[data-calc] [name=carriers]').fill('2')
    assert value.locator('[data-calc] output[name=carriersOut]').inner_text() == '2'
    assert '(−29%)' in value.locator('[data-out="note"]').inner_text()
    value.set_viewport_size({'width': 375, 'height': 812})
    assert value.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert value.evaluate("(w => w.scrollWidth <= w.clientWidth)(document.querySelector('.table-wrap'))")
    value.get_by_role('link', name='Live demo').first.click()
    value.wait_for_url(root + '/demo/')
    assert not errors, errors
    print('Moving vehicles, camera follow, playback, 3D rendering, hub focus, mobile layout and benefits page passed.')
    browser.close()
    server.shutdown()
