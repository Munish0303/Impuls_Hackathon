"""Smoke-test the static site with Playwright and Microsoft Edge."""
import functools
import http.server
import os
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright


public = Path(__file__).resolve().parents[1] / 'public'
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=public)


def set_rate(page, name, value):
    """Move a rate slider the way a user would: set it and fire input."""
    page.locator(f'[data-rate="{name}"]').evaluate(
        "(input, value) => { input.value = value; input.dispatchEvent(new Event('input', {bubbles: true})); }", str(value))


def count(page, selector='[data-manifest-count]'):
    return page.locator(selector).inner_text()


def stop_index(stops, text):
    return next(i for i, stop in enumerate(stops) if text in stop)


with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as playwright:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    edge = Path(os.environ['ProgramFiles(x86)']) / 'Microsoft/Edge/Application/msedge.exe'
    browser = playwright.chromium.launch(executable_path=edge)
    context = browser.new_context(viewport={'width': 1200, 'height': 850})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    root = f'http://127.0.0.1:{server.server_port}'

    # ---- German default and in-place switching across both pages ----
    page.goto(root + '/vorteile/')
    assert page.locator('html').get_attribute('lang') == 'de'
    assert page.locator('h1').inner_text() == 'HAMM.Loop Logistics – das neutrale Bündelungs-Netzwerk für die letzte Meile in Hamm.'
    assert 'DHL' in page.locator('.hero .lede').inner_text()
    assert page.locator('[data-volume="city"]').inner_text() == '≈ 25.000'
    assert page.locator('[data-volume="mitte"]').inner_text() == '≈ 5.000'
    assert page.locator('[data-hbf-out="total"]').inner_text() == '≈ 54'
    assert page.locator('[data-hbf-out="planned"]').inner_text() == '≈ 20'
    assert page.locator('[data-hbf-out="redirected"]').inner_text() == '≈ 34'
    assert page.locator('[data-hbf-retry="next"]').inner_text() == '≈ 2,0 km · 15 min'
    assert page.locator('[data-hbf-retry="dedicated"]').inner_text() == '≈ 17,7 km · 44 min'
    assert '43 Sendungen' in page.locator('[data-hbf-out="comparison"]').inner_text()
    page.get_by_role('slider', name='Anteil der Sendungen im Hbf-Einzugsbereich').fill('20')
    assert page.locator('[data-hbf-out="total"]').inner_text() == '≈ 107'
    page.set_viewport_size({'width': 375, 'height': 850})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    benefits = page.locator('#carrier-benefits')
    assert benefits.locator('h3').all_text_contents() == [
        'Gebündelte Zustellung', 'Innenstadtzugang', 'Weniger Fehlzustellungen',
        'Fahrermangel', 'Skalierbarkeit', 'Markenreputation',
        'Neutralität – Datensicherheit und Markenidentität',
    ]
    assert benefits.get_by_role('link', name='So funktioniert die neutrale Zustellung').get_attribute('href') == '#neutrality'
    neutrality = page.locator('#neutrality')
    assert neutrality.locator('h4').all_text_contents() == [
        'Datenschutz und Vertraulichkeit', 'Markenidentität und Sichtbarkeit', 'Kundenvertrauen und Markenkontinuität',
    ]
    photos = neutrality.locator('img')
    assert photos.count() == 2
    photos.evaluate_all("(images) => images.forEach(image => { image.loading = 'eager'; })")
    page.wait_for_function("Array.from(document.querySelectorAll('#neutrality img')).every(image => image.naturalWidth === 1280)")
    stakeholders = page.locator('#partners > .wrap > .stakeholder-benefits')
    assert stakeholders.locator('h4').all_text_contents() == [
        'Betreiber', 'Stadt und Umwelt', 'Empfänger und lokale Arbeitskräfte',
    ]
    assert 'Schätzung für Hamm-Mitte' in page.locator('.hero-note').inner_text()
    assert 'Die Schätzung umfasst Fahrten im Zustellgebiet.' in page.locator('#calculator .fineprint').inner_text()
    page.locator('[data-calc] [name=carriers]').fill('2')
    assert '2 Paketdienste' in page.locator('[data-out="note"]').inner_text()
    page.get_by_role('button', name='English', exact=True).click()
    assert page.locator('html').get_attribute('lang') == 'en'
    assert page.get_by_role('button', name='English', exact=True).get_attribute('aria-pressed') == 'true'
    assert page.locator('h1').inner_text() == 'HAMM.Loop Logistics – the neutral consolidation network for last-mile delivery in Hamm.'
    assert '19 DHL' in page.locator('.scenario-links a[href="/demo/?scenario=ebikes"]').inner_text()
    assert page.locator('[data-volume="city"]').inner_text() == '≈ 25,000'
    assert page.locator('[data-hbf-out="total"]').inner_text() == '≈ 107'
    assert page.locator('[data-hbf-retry="next"]').inner_text() == '≈ 4.0 km · 30 min'
    assert '86 shipments' in page.locator('[data-hbf-out="comparison"]').inner_text()
    assert '2018 stop volumes' in page.locator('[data-out="volume-change"]').inner_text()
    page.get_by_role('slider', name='Unsuccessful first doorstep attempt').fill('0')
    assert page.locator('[data-hbf-out="redirected"]').inner_text() == '≈ 0'
    assert page.locator('[data-hbf-out="total"]').inner_text() == '≈ 40'
    assert page.locator('[data-hbf-retry="dedicated"]').inner_text() == '≈ 0.0 km · 0 min'
    assert benefits.locator('h3').all_text_contents() == [
        'Consolidated delivery', 'City-centre access', 'Fewer failed deliveries',
        'Driver shortages', 'Scalability', 'Brand reputation', 'Neutrality – data security and brand identity',
    ]
    assert neutrality.locator('h4').all_text_contents() == [
        'Data protection and confidentiality', 'Brand identity and visibility', 'Customer trust and brand continuity',
    ]
    assert photos.first.get_attribute('alt').startswith('White HAMM.Loop delivery van')
    assert neutrality.get_by_role('link', name='See an example in customer tracking').get_attribute('href') == '/tracking/'
    assert stakeholders.locator('h4').all_text_contents() == [
        'Operator', 'City and environment', 'Recipients and local workers',
    ]
    assert 'Planned online options' in stakeholders.inner_text()
    assert 'Estimate for Hamm-Mitte' in page.locator('.hero-note').inner_text()
    assert 'these figures are estimates' in page.locator('#calculator .fineprint').inner_text()
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert page.locator('[data-calc] [name=carriers]').input_value() == '2'
    assert '2 carriers' in page.locator('[data-out="note"]').inner_text()
    page.locator('.scenario-links a[href="/demo/?scenario=office"]').click()
    page.wait_for_function("document.querySelector('[data-manifest-count]').textContent.startsWith('48 deliveries')")
    assert page.locator('html').get_attribute('lang') == 'en'
    assert page.locator('[data-preset="office"]').get_attribute('aria-pressed') == 'true'
    page.locator('[data-timeline]').press('End')
    time = page.locator('[data-timeline]').input_value()
    page.get_by_role('button', name='Deutsch', exact=True).click()
    assert page.locator('html').get_attribute('lang') == 'de'
    assert page.locator('[data-manifest-count]').inner_text().startswith('48 Zustellungen')
    assert 'Abholungen im Büro' in page.locator('[data-pickup-summary]').inner_text()
    assert ',' in page.locator('[data-impact="distance"]').inner_text()
    assert page.locator('[data-timeline]').input_value() == time
    assert page.locator('[data-preset="office"]').get_attribute('aria-pressed') == 'true'
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.reload()
    page.wait_for_function("document.querySelector('[data-manifest-count]').textContent.startsWith('48 Zustellungen')")
    page.get_by_role('button', name='English', exact=True).click()
    page.set_viewport_size({'width': 1200, 'height': 850})

    # ---- Base case: 48 sampled addresses, feeder van and cargo e-bikes ----
    page.goto(root + '/demo/')
    page.wait_for_function("document.querySelector('[data-manifest-count]').textContent.startsWith('48 deliveries')")
    assert page.locator('[data-scenario]').input_value() == 'microhubs'
    assert page.locator('[data-parcel-carrier] option').all_text_contents() == ['DHL', 'Hermes', 'GLS', 'DPD']
    assert page.locator('[data-preset="ebikes"]').get_attribute('aria-pressed') == 'true'
    assert page.locator('[data-story="ebikes"]').is_visible()
    assert not page.locator('[data-story="office"]').is_visible()
    assert page.get_by_role('button',name='City view').count()==0
    assert page.locator('#carriers, a[href="#carriers"]').count()==0
    assert page.locator('[data-scenario] option[value="door"]').count()==0
    assert page.locator('[data-scenario] option').evaluate_all('(options) => options.map(option => option.value)') == [
        'shared', 'independent', 'microhubs', 'microhubs-pickup', 'microhubs-office', 'microhubs-hbf', 'paketstation', 'station', 'office',
    ]
    assert page.locator('[data-mode] option').evaluate_all('(options) => options.map(option => option.value)') == [
        'inspect', 'parcel', 'office', 'depot',
    ]
    for site in ['Hamm Hbf', 'Heessen', 'Norden', 'Westen']:
        assert page.get_by_role('button', name=site+' microhub', exact=True).is_visible()
    assert page.locator('[data-impact=distance]').inner_text()=='135.45 km'
    assert '44 by e-bike' in page.locator('[data-hub-summary]').inner_text()
    assert page.locator('[data-bar="base"] .bar-label').inner_text()=='Separate carrier vans'
    assert 'e-bike' in page.locator('[data-bar="next"] .bar-value').inner_text()
    assert page.get_by_role('button',name='Follow Hamm Hbf cargo e-bike').is_visible()
    assert 'Waiting for the feeder van' in page.locator('[data-fleet]').inner_text()
    assert page.evaluate("document.fonts.ready.then(() => document.fonts.check('700 18px Archivo') && document.fonts.check('400 14px Inter'))")
    # Building footprints and aerial photos are no longer downloaded.
    assert page.evaluate(r"performance.getEntriesByType('resource').every(r => !/buildings\.json|imagery\//.test(r.name))")
    if os.getenv('HAMM_TEST_SCREENSHOT'):
        page.screenshot(path=os.environ['HAMM_TEST_SCREENSHOT'])
    page.get_by_text('Route breakdown and assumptions').click()
    page.get_by_text('Map editing and pickup options').click()
    page.get_by_text('Parcel list and returns').click()

    # ---- Consolidated office + Hbf pickups on the microhub/e-bike network ----
    page.locator('[data-preset="ebikes-pickup"]').click()
    page.wait_for_url('**/demo/?scenario=ebikes-pickup')
    assert page.locator('[data-scenario]').input_value() == 'microhubs-pickup'
    assert count(page).startswith('48 deliveries')
    assert page.locator('[data-pickup-summary]').inner_text().startswith('10 office pickups · 3 Hamm Hbf pickups')
    assert page.locator('[data-rate="office"]').is_visible()
    assert page.locator('[data-rate="station"]').is_visible()
    assert page.locator('[data-rate="away"]').is_hidden()
    assert page.get_by_role('rowheader', name='Microhubs + doorstep delivery', exact=True).count() == 1
    assert page.get_by_role('rowheader', name='Microhubs + office and Hbf pickup', exact=True).count() == 1
    stops = page.locator('[data-stops]').inner_text().split(' → ')
    for pickup in ['Office pickup at the Technisches Rathaus', 'Hamm Hbf pickup handoff']:
        assert stops.count(pickup) == 1
        assert stops.index('Collecting at Bahnhofstraße 1c') < stops.index(pickup)
    page.get_by_role('slider', name='Simulated time').press('Home')
    assert 'Waiting for the van at Hamm Hbf' in page.locator('[data-fleet]').inner_text()
    assert 'Waiting for the van at the office' in page.locator('[data-fleet]').inner_text()
    page.get_by_role('slider', name='Simulated time').press('End')
    assert 'Parcel collected' in page.locator('[data-fleet]').inner_text()
    page.locator('[data-detour]').fill('2')
    assert '26.0 extra recipient car km' in page.locator('[data-pickup-summary]').inner_text()
    assert '26.00 car' in page.get_by_role('row', name='Microhubs + office and Hbf pickup').inner_text()
    page.set_viewport_size({'width': 375, 'height': 850})
    page.get_by_role('button', name='Deutsch', exact=True).click()
    assert page.locator('[data-pickup-summary]').inner_text().startswith('10 Abholungen im Büro · 3 Abholungen am Hbf')
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.get_by_role('button', name='English', exact=True).click()
    page.set_viewport_size({'width': 1200, 'height': 850})
    page.locator('[data-detour]').fill('0')
    set_rate(page, 'office', 60)
    set_rate(page, 'station', 30)
    assert page.locator('[data-pickup-summary]').inner_text().startswith('22 office pickups · 15 Hamm Hbf pickups')
    set_rate(page, 'station', 0)
    assert page.locator('[data-pickup-summary]').inner_text().startswith('31 office pickups · 0 Hamm Hbf pickups')
    set_rate(page, 'office', 0)
    assert page.locator('[data-impact=distance]').inner_text() == '0.00 km'
    set_rate(page, 'office', 20)
    set_rate(page, 'station', 4)

    # ---- Office drop ----
    page.locator('[data-preset="office"]').click()
    page.wait_for_url('**/demo/?scenario=office')
    assert page.locator('[data-scenario]').input_value()=='microhubs-office'
    assert page.locator('[data-pickup-summary]').inner_text().startswith('11 office pickups · 0 Hamm Hbf pickups')
    bikes = page.locator('[data-fleet] button').filter(has_text='cargo e-bike')
    assert bikes.count() == 4
    page.get_by_role('slider', name='Simulated time').press('End')
    assert all(float(row.locator('.vehicle-distance').inner_text().split()[0]) > 0
               for row in bikes.all())
    page.locator('[data-scenario]').select_option('office')
    assert page.locator('[data-pickup-summary]').inner_text().startswith('11 of 48 parcels collected at the modeled office')
    assert page.locator('[data-impact=distance]').inner_text()=='7.01 km'
    assert page.locator('[data-bar="next"] .bar-label').inner_text()=='Van with office drop'
    set_rate(page, 'office', 40)
    assert page.locator('[data-rate-out="office"]').inner_text()=='40%'
    assert int(page.locator('[data-pickup-summary]').inner_text().split(' of ')[0]) > 11
    set_rate(page, 'office', 20)
    assert page.locator('[data-pickup-summary]').inner_text().startswith('11 of 48')
    assert page.get_by_role('button',name='Follow Recipient · parcel 9',exact=True).count()==1

    # ---- Hamm Hbf Paketstation ----
    page.locator('[data-preset="hbf"]').click()
    page.wait_for_url('**/demo/?scenario=hbf')
    assert page.locator('[data-scenario]').input_value()=='microhubs-hbf'
    assert page.locator('[data-pickup-summary]').inner_text().startswith('0 office pickups · 3 Hamm Hbf pickups')
    bikes = page.locator('[data-fleet] button').filter(has_text='cargo e-bike')
    assert bikes.count() == 4
    page.get_by_role('slider', name='Simulated time').press('End')
    assert all(float(row.locator('.vehicle-distance').inner_text().split()[0]) > 0
               for row in bikes.all())
    page.locator('[data-scenario]').select_option('paketstation')
    summary = page.locator('[data-pickup-summary]').inner_text()
    assert summary.startswith('7 of 48') and '4 after a missed delivery' in summary, summary
    assert page.locator('[data-impact=distance]').inner_text()=='6.06 km'
    stops = page.locator('[data-stops]').inner_text().split(' → ')
    locker = next(i for i, stop in enumerate(stops) if stop.startswith('Hbf Paketstation'))
    assert all(stop_index(stops, f'Parcel {n} · not home') < locker for n in [3, 12, 29, 41])
    page.locator('[data-retry]').select_option('dedicated')
    assert page.locator('[data-impact=distance]').inner_text()=='16.10 km'
    page.locator('[data-retry]').select_option('next')
    page.locator('[data-detour]').fill('3')
    assert page.locator('[data-distance-label]').inner_text()=='Additional total distance'
    page.locator('[data-detour]').fill('0')
    page.get_by_role('checkbox',name='Recipient not home for parcel 3',exact=True).uncheck()
    assert '3 after a missed delivery' in page.locator('[data-pickup-summary]').inner_text()
    page.get_by_role('button',name='Undo',exact=True).click()
    assert '4 after a missed delivery' in page.locator('[data-pickup-summary]').inner_text()
    set_rate(page, 'away', 0)
    assert '(0 after a missed delivery' in page.locator('[data-pickup-summary]').inner_text()
    set_rate(page, 'away', 7)

    # ---- Today: separate carrier vans, tracking and playback ----
    page.locator('[data-preset="today"]').click()
    page.wait_for_url('**/demo/?scenario=today')
    separate = page.locator('[data-stops]').inner_text()
    assert all(brand+' Depot' in separate for brand in ['DHL', 'Hermes', 'GLS', 'DPD'])
    assert page.locator('[data-impact=distance]').inner_text()=='68.79 km'
    if page.get_by_role('button',name='Play',exact=True).is_visible():
        page.get_by_role('button',name='Play',exact=True).click()
    page.get_by_role('button',name='Track Hermes van').click()
    assert page.get_by_role('button',name='Follow Hermes van').get_attribute('aria-pressed') == 'true'
    page.wait_for_function(
        "() => [...document.querySelectorAll('[data-fleet] .vehicle-distance')].some(item => parseFloat(item.textContent) > 0)",
        timeout=10000)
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

    # ---- Deep link ----
    page.goto(root + '/demo/?scenario=hbf')
    page.wait_for_function("document.querySelector('[data-manifest-count]').textContent.startsWith('48 deliveries')")
    assert page.locator('[data-scenario]').input_value()=='microhubs-hbf'
    assert page.locator('[data-preset="hbf"]').get_attribute('aria-pressed')=='true'
    page.locator('[data-scenario]').select_option('station')
    assert page.locator('[data-story="other"]').is_visible()
    assert page.locator('[data-preset][aria-pressed="true"]').count()==0
    page.get_by_text('Route breakdown and assumptions').click()
    page.get_by_text('Map editing and pickup options').click()
    page.get_by_text('Parcel list and returns').click()

    # ---- Your own route: map clicks add and remove parcels ----
    page.locator('[data-preset="custom"]').click()
    assert count(page).startswith('0 deliveries')
    assert page.locator('[data-mode]').input_value()=='parcel'
    for _ in range(3):
        page.get_by_role('button',name='Zoom out').click()
    page.locator('canvas').click(position={'x': 6, 'y': 6})
    assert 'inside Hamm' in page.locator('[data-map-status]').inner_text()
    page.locator('[data-mode]').select_option('inspect')
    assert page.get_by_role('button',name='Pick on map').get_attribute('aria-pressed')=='false'
    page.get_by_role('button',name='Add parcel',exact=True).click()
    assert page.get_by_role('button',name='Stop picking').get_attribute('aria-pressed')=='true'
    assert page.locator('[data-mode]').input_value()=='parcel'
    box = page.locator('canvas').bounding_box()
    page.locator('canvas').click(position={'x': box['width']*.55, 'y': box['height']*.55})
    assert count(page).startswith('1 delivery')
    assert page.locator('[data-results]').inner_text().startswith('1 parcel ·')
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
            if 'parcel 1 ' in (page.locator('canvas').get_attribute('title') or ''):
                found = (cx + dx, cy + dy)
                break
        if found:
            break
    assert found, 'parcel 1 marker not found'
    assert 'over-parcel' in page.locator('canvas').get_attribute('class')
    page.mouse.click(*found)
    assert count(page).startswith('0 deliveries')
    assert 'Removed parcel 1' in page.locator('[data-parcel-status]').inner_text()
    page.get_by_role('button',name='Undo removal').click()
    assert count(page).startswith('1 delivery')
    page.get_by_role('button',name='Remove parcel 1 from the route').click()
    assert count(page).startswith('0 deliveries')
    page.get_by_role('button',name='Undo',exact=True).click()
    assert count(page).startswith('1 delivery')
    if paused:
        page.locator('[data-play]').click()
    page.keyboard.press('Escape')
    assert page.locator('[data-mode]').input_value()=='inspect'
    page.get_by_role('button',name='Undo',exact=True).click()
    assert count(page).startswith('0 deliveries')
    page.locator('[data-street]').fill('Bahnhofstraße')
    page.get_by_role('checkbox',name='Collect a return',exact=True).check()
    page.get_by_role('button',name='Add parcel',exact=True).click()
    assert 'DHL at Bahnhofstraße' in page.locator('[data-manifest]').inner_text()
    assert '1 return' in count(page)
    assert 'Hamm Hbf' not in page.locator('[data-stops]').inner_text()
    assert 'Parcel' in page.locator('[data-stops]').inner_text() and '+ 1 return' in page.locator('[data-stops]').inner_text()
    distance_with_return = page.locator('[data-impact=distance]').inner_text()
    page.get_by_role('checkbox',name='Collect a return for parcel 1').uncheck()
    assert 'return' not in count(page)
    assert page.locator('[data-impact=distance]').inner_text() == distance_with_return
    page.get_by_role('button',name='Undo',exact=True).click()
    assert '1 return' in count(page)
    page.locator('[data-scenario]').select_option('independent')
    for brand, street in [('Hermes','Münsterstraße'), ('GLS','Werler Straße'), ('DPD','Weststraße')]:
        page.locator('[data-parcel-carrier]').select_option(brand)
        page.locator('[data-street]').fill(street)
        page.get_by_role('button',name='Add parcel',exact=True).click()
        assert f'{brand} at {street}' in page.locator('[data-manifest]').inner_text()
        assert page.get_by_role('button',name='Track '+brand+' van').is_visible()
    assert page.locator('[data-comparison]').get_by_role('rowheader',name='GLS alone').count()==1
    assert page.locator('[data-comparison]').get_by_role('rowheader',name='DPD alone').count()==1
    # The map is a flat vector map: no aerial photos or 3D buildings.
    assert page.locator('[data-3d], [data-aerial]').count() == 0
    assert 'Greven' not in page.locator('[data-hub]').inner_text()
    assert 'Kamen' not in page.locator('[data-hub]').inner_text()
    page.locator('[data-hub]').select_option(label='DHL Zustellbasis Hamm-Uentrop')
    assert 'Hamm-Uentrop' in page.locator('[data-map-status]').inner_text()
    assert page.locator('[data-map-place]').inner_text()=='Hamm'
    assert page.locator('[data-mode]').input_value() == 'inspect'

    # ---- Microhubs: feeder order and sample parcels near a hub ----
    page.locator('[data-preset="ebikes"]').click()
    page.get_by_role('button',name='Microhubs & e-bikes').click()
    assert page.get_by_role('button',name='Follow Heessen cargo e-bike').is_visible()
    assert 'Unloading at Hamm Hbf' in page.locator('[data-stops]').inner_text()
    assert 'Unloading at Heessen' in page.locator('[data-stops]').inner_text()
    assert page.get_by_role('button',name='Track Heessen cargo e-bike').is_visible()
    assert page.locator('[data-hub-choice]').count()==0
    for site in ['Norden', 'Westen']:
        page.get_by_role('button',name=site+' microhub',exact=True).click()
        page.get_by_role('button',name='Add four sample parcels near '+site).click()
        assert page.get_by_role('button',name='Follow '+site+' cargo e-bike').count()==1
        page.get_by_role('button',name='Microhubs & e-bikes').click()
    assert count(page).startswith('56 deliveries')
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
    page.get_by_role('button',name='Reset scenario').click()
    assert count(page).startswith('48 deliveries')
    page.locator('[data-scenario]').select_option('office')
    assert '0 of 48' not in page.locator('[data-pickup-summary]').inner_text()
    assert 'coordinated doorstep' in page.locator('[data-comparison-caption]').inner_text()
    page.locator('[data-detour]').fill('100')
    assert page.locator('[data-emissions-label]').inner_text()=='Additional tailpipe CO₂'
    page.locator('[data-detour]').fill('0')
    page.get_by_role('slider',name='Simulated time').press('End')
    assert 'Parcel collected' in page.locator('[data-fleet]').inner_text()
    page.locator('[data-scenario]').select_option('station')
    assert 'coordinated doorstep' in page.locator('[data-comparison-caption]').inner_text()
    page.locator('[data-scenario]').select_option('microhubs')
    page.get_by_role('button',name='Clear parcels').click()
    streets = [
        'Bahnhofstraße', 'Münsterstraße', 'Radbodstraße', 'Weststraße', 'Werler Straße',
        'Heessener Straße', 'Hafenstraße', 'Dortmunder Straße', 'Caldenhofer Weg',
        'Ostenallee', 'Römerstraße', 'Bockumer Weg', 'Friedrich-Ebert-Straße',
    ]
    for index, street in enumerate(streets):
        page.locator('[data-parcel-carrier]').select_option('DHL' if index % 2 else 'Hermes')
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

    # ---- Home page ----
    value = context.new_page()
    value.set_viewport_size({'width': 1280, 'height': 800})
    value.on('pageerror', lambda error: errors.append(str(error)))
    page.get_by_role('link', name='Benefits').click()
    page.wait_for_url(root + '/vorteile/')
    value.goto(root + '/demo')
    assert value.url == root + '/demo/'
    value.goto(root + '/vorteile/')
    assert value.locator('[data-hero="cut"]').inner_text() == '−50%'
    assert value.locator('[data-hero="euro"]').inner_text() == '€30,500'
    assert value.locator('[data-hero="co2"]').inner_text() == '19.4 t'
    assert value.locator('[data-hero-map]').count() == 0
    assert value.locator('.day-title').inner_text() == 'One delivery day in Hamm-Mitte'
    assert value.locator('[data-day="separate"]').inner_text() == '313 km'
    assert value.locator('[data-day="shared"]').inner_text() == '157 km'
    assert value.locator('[data-day="km"]').inner_text() == '−157 km'
    assert value.locator('[data-day="co2"]').inner_text() == '−65 kg'
    assert value.locator('.day-bar.is-today i').count() == 4
    loop_share = value.evaluate("(i => i.offsetWidth / i.parentElement.offsetWidth)(document.querySelector('.day-bar.is-loop i'))")
    assert abs(loop_share - 0.5) < 0.02, loop_share
    links = value.locator('.scenario-links a')
    assert [links.nth(i).get_attribute('href') for i in range(links.count())] == [
        '/demo/?scenario=ebikes', '/demo/?scenario=office', '/demo/?scenario=hbf', '/demo/?scenario=today']
    assert value.locator('[data-split-saving]').inner_text() == '40%'
    assert value.locator('[data-split-total] td').all_text_contents() == [
        'All four', '313.31 km', '€203.65', '€122.19', '€81.46',
    ]
    assert value.locator('[data-env="km"]').inner_text() == '46,997 km'
    assert value.locator('[data-env="co2-km"]').inner_text() == '11.3 t'
    assert value.locator('[data-env="co2-ev"]').inner_text() == '+8.1 t'
    assert value.locator('[data-env="city"]').inner_text() == '199 t'
    assert value.locator('[data-env="share"]').inner_text() == '1.6%'
    assert value.locator('[data-out="km"]').inner_text() == '46,997 km'
    assert value.locator('[data-out="euro"]').inner_text() == '€30,548'
    assert value.locator('[data-out="co2"]').inner_text() == '19.4 t'
    assert value.locator('[data-out="hours"]').inner_text() == '1,469 h'
    value.locator('[data-calc] [name=electric]').uncheck()
    assert value.locator('[data-out="co2"]').inner_text() == '11.3 t'
    value.locator('[data-calc] [name=electric]').check()
    value.locator('[data-calc] [name=scope]').select_option('city')
    assert value.locator('[data-out="euro"]').inner_text() == '€312,173'
    assert '1.60% of the transport saving' in value.locator('[data-out="note"]').inner_text()
    value.locator('[data-calc] [name=carriers]').fill('2')
    assert value.locator('[data-calc] output[name=carriersOut]').inner_text() == '2'
    assert '(−29%)' in value.locator('[data-out="note"]').inner_text()
    value.locator('.scenario-links a[href="/demo/?scenario=office"]').click()
    value.wait_for_url(root + '/demo/?scenario=office')
    value.wait_for_function("document.querySelector('[data-preset=\"office\"]').getAttribute('aria-pressed') === 'true'")
    value.goto(root + '/vorteile/')
    value.set_viewport_size({'width': 375, 'height': 812})
    assert value.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert value.evaluate("(w => w.scrollWidth <= w.clientWidth)(document.querySelector('.table-wrap'))")
    value.get_by_role('link', name='Live demo').first.click()
    value.wait_for_url(root + '/demo/')
    value.wait_for_function("document.querySelector('[data-manifest-count]').textContent.startsWith('48 deliveries')")
    assert value.evaluate('document.documentElement.scrollWidth <= window.innerWidth')

    # ---- Customer tracking and missed-delivery pickup ----
    value.get_by_role('link', name='Tracking', exact=True).click()
    value.wait_for_url(root + '/tracking/')
    assert value.locator('h1').inner_text() == 'Track a parcel'
    assert value.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    tracking_status = value.locator('#tracking-status')
    pickup_notice = value.locator('[data-tracking-pickup]')
    assert tracking_status.inner_text() == 'Out for delivery in Hamm'
    assert value.locator('[data-tracking-carrier]').inner_text() == 'DHL'
    value.get_by_role('button', name='Next step').click()
    assert tracking_status.inner_text() == 'Delivery attempt missed'
    assert pickup_notice.is_hidden()
    value.get_by_role('button', name='Next step').click()
    assert tracking_status.inner_text() == 'On its way to a DHL Packstation'
    assert pickup_notice.is_hidden()
    value.get_by_role('button', name='Next step').click()
    assert tracking_status.inner_text() == 'Ready to collect'
    assert pickup_notice.is_visible()
    assert value.locator('[aria-current="step"]').inner_text() == 'Ready to collect'
    value.get_by_role('button', name='Deutsch', exact=True).click()
    assert tracking_status.inner_text() == 'Abholbereit'
    assert pickup_notice.get_by_role('heading', name='Ihre Abholbenachrichtigung').is_visible()
    value.get_by_role('button', name='Abholung simulieren').click()
    assert tracking_status.inner_text() == 'Paket abgeholt'
    assert pickup_notice.is_hidden()
    value.get_by_role('button', name='Demo neu starten').click()
    assert tracking_status.inner_text() == 'Paket beim Versanddienst'

    tracking_input = value.get_by_role('textbox', name='Demo-Sendungsnummer')
    tracking_input.fill('invalid-example')
    value.get_by_role('button', name='Suchen').click()
    assert value.get_by_role('alert').is_visible()
    assert tracking_input.get_attribute('aria-invalid') == 'true'
    tracking_input.fill(' loop-1048 ')
    value.get_by_role('button', name='Suchen').click()
    assert value.get_by_role('alert').is_hidden()
    assert value.locator('[data-tracking-carrier]').inner_text() == 'Hermes'
    for _ in range(2):
        value.get_by_role('button', name='Nächster Schritt').click()
    assert tracking_status.inner_text() == 'An der Haustür zugestellt'
    assert value.locator('[data-tracking-number]').inner_text() == 'LOOP-1048'
    assert value.locator('.live-legend [data-live-locker]').is_hidden()
    value.get_by_role('button', name='Verpasst → DHL Packstation', exact=False).click()
    assert value.locator('[data-tracking-carrier]').inner_text() == 'DHL'
    assert tracking_status.inner_text() == 'Paket beim Versanddienst'

    # Route playback moves the marker, pauses cleanly and waits for pickup.
    assert value.locator('.live-legend [data-live-locker]').is_visible()
    value.get_by_role('button', name='Nächster Schritt').click()
    marker = value.locator('[data-live-marker]')
    initial_marker = marker.get_attribute('transform')
    value.get_by_role('button', name='Route abspielen').click()
    value.wait_for_function(
        "initial => document.querySelector('[data-live-marker]').getAttribute('transform') !== initial", arg=initial_marker)
    value.get_by_role('button', name='Route pausieren').click()
    paused_marker = marker.get_attribute('transform')
    value.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    assert marker.get_attribute('transform') == paused_marker
    value.get_by_role('button', name='English', exact=True).click()
    assert marker.get_attribute('transform') == paused_marker
    value.get_by_role('button', name='Play route').click()
    value.wait_for_function("document.querySelector('#tracking-status').textContent === 'Ready to collect'")
    assert marker.get_attribute('transform') == 'translate(429.00 184.00)'
    assert pickup_notice.is_visible()
    assert value.get_by_role('button', name='Simulate pickup').is_visible()
    assert value.get_by_role('button', name='Replay route').is_visible()

    # Delivery choice: a time window skips the missed attempt; a station replaces the doorstep.
    value.get_by_role('button', name='Simulate pickup').click()
    assert value.locator('[data-prefs-save]').is_disabled()
    value.get_by_role('button', name='Restart demo').click()
    prefs = value.locator('[data-prefs]')
    assert prefs.get_by_role('heading').inner_text() == 'How would you like to receive your parcel?'
    prefs.locator('.prefs-windows label', has_text='16:00–18:00').click()
    prefs.get_by_role('button', name='Save my choice').click()
    assert value.locator('[data-prefs-confirm]').inner_text() == 'Saved: doorstep delivery, 16:00–18:00.'
    assert value.locator('.tracking-timeline li').all_text_contents() == [
        'Shipment received', 'Out for delivery in Hamm', 'Delivered to your doorstep']
    value.get_by_role('button', name='Next step').click()
    assert '16:00–18:00' in value.locator('[data-tracking-description]').inner_text()
    prefs.get_by_text('To a neutral parcel station').click()
    assert prefs.locator('[data-prefs-station]').is_visible()
    assert prefs.locator('[data-prefs-door]').is_hidden()
    prefs.locator('.prefs-stations label', has_text='Hamm-Lippstadt').click()
    prefs.get_by_role('button', name='Save my choice').click()
    assert value.locator('.tracking-timeline li').all_text_contents() == [
        'Shipment received', 'Out for delivery in Hamm', 'In your parcel station', 'Parcel collected']
    assert 'Hamm-Lippstadt University' in value.locator('[data-tracking-description]').inner_text()
    assert value.locator('.live-legend [data-live-station]').is_visible()
    assert value.locator('.live-legend [data-live-door]').is_hidden()
    assert value.locator('.live-legend [data-live-locker]').is_hidden()
    value.get_by_role('button', name='Next step').click()
    assert tracking_status.inner_text() == 'In your parcel station'
    assert '4821' in value.locator('[data-tracking-description]').inner_text()
    assert value.locator('[data-live-marker]').get_attribute('transform') == 'translate(267.00 128.00)'
    assert prefs.get_by_role('button', name='Save my choice').is_disabled()
    value.get_by_role('button', name='Deutsch', exact=True).click()
    assert tracking_status.inner_text() == 'In Ihrer Paketstation'
    assert 'Hochschule Hamm-Lippstadt' in value.locator('[data-tracking-description]').inner_text()
    value.get_by_role('button', name='Abholung simulieren').click()
    assert tracking_status.inner_text() == 'Paket abgeholt'
    value.get_by_role('button', name='English', exact=True).click()
    value.set_viewport_size({'width': 375, 'height': 812})
    assert value.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    value.set_viewport_size({'width': 1280, 'height': 800})

    # ---- City-wide network section on the demo page ----
    net = context.new_page()
    net.on('pageerror', lambda error: errors.append(str(error)))
    net.set_viewport_size({'width': 1200, 'height': 850})
    net.goto(root + '/demo/')
    net.get_by_role('button', name='Deutsch', exact=True).click()
    section = net.locator('[data-network]')
    section.locator('[data-carrier-rows] tr').first.wait_for()
    # Starter network: 2 hubs in Mitte plus up to 5 elsewhere, each with
    # at least 900 delivery stops a day in its area.
    hub_rows = section.locator('[data-hub-rows] tr')
    assert 3 <= net.locator('.net-hub').count() <= 7
    assert hub_rows.count() == net.locator('.net-hub').count()
    stops = [int(text.replace('.', '')) for text in hub_rows.locator('td:nth-child(3)').all_inner_texts()]
    assert min(stops) >= 900, stops
    assert section.locator('[data-carrier-rows] tr').count() == 5
    # Gain sharing (default): every carrier comes out ahead.
    savings = section.locator('[data-carrier-rows] tr td:last-child').all_inner_texts()
    assert all(text.startswith('+') for text in savings), savings
    # Cargo e-bikes win in the dense core around Hamm Hbf, e-vans beyond.
    hbf = hub_rows.filter(has_text='Hamm Hbf')
    assert 'E-Lastenr' in hbf.locator('td').last.inner_text()
    assert 'E-Transporter' in hbf.locator('td').last.inner_text()
    # Clicking a hub gives its area back to the carriers.
    first = section.locator('[data-pick]').first
    assert first.is_checked()
    net.locator('.net-hub').first.click()
    assert not first.is_checked()
    assert hub_rows.first.locator('td').last.inner_text() == '–'
    # Cheaper vehicles change the cut-off: with no van parking time, bikes
    # lose their edge and the bike radius shrinks or disappears.
    section.locator('[data-pick]').first.check()
    radius_before = hbf.locator('td:nth-child(4)').inner_text()
    section.locator('.network-assumptions summary').click()
    section.locator('[data-n="park"]').fill('0')
    section.locator('[data-n="park"]').dispatch_event('input')
    assert hbf.locator('td:nth-child(4)').inner_text() != radius_before
    section.locator('[data-n="park"]').fill('1.5')
    section.locator('[data-n="park"]').dispatch_event('input')
    # Cost price: switching pricing changes what the carriers pay.
    before = section.locator('[data-carrier-rows] tr').first.locator('td').nth(2).inner_text()
    section.locator('[data-n="pricing"]').select_option('cost')
    assert section.locator('[data-carrier-rows] tr').first.locator('td').nth(2).inner_text() != before
    # Turning the energy block off removes solar from the ledger.
    section.locator('[data-n="block3"]').uncheck()
    assert 'Solarstrom' not in section.locator('[data-ledger-rows]').inner_text()
    net.get_by_role('button', name='English', exact=True).click()
    assert section.locator('h2').inner_text() == 'One network for the whole city'
    net.set_viewport_size({'width': 375, 'height': 850})
    assert net.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    net.close()

    # ---- Idea and innovation page ----
    ideas = context.new_page()
    ideas.on('pageerror', lambda error: errors.append(str(error)))
    ideas.set_viewport_size({'width': 1200, 'height': 850})
    ideas.goto(root + '/vorteile/')
    ideas.get_by_role('link', name='Innovation', exact=True).first.click()
    ideas.wait_for_url(root + '/')
    ideas.get_by_role('button', name='Deutsch', exact=True).click()
    assert ideas.locator('h1').inner_text() == 'Das neutrale Bündelungs-Netzwerk für die letzte Meile in Hamm.'
    for anchor in ['kooperation', 'stadtrand', 'paketstationen', 'ladezonen', 'energie', 'studierende']:
        assert ideas.locator(f'.ideas-index a[href="#{anchor}"]').count() == 1
        assert ideas.locator(f'section#{anchor} h2').is_visible()
    hero_map = ideas.locator('[data-hero-map]')
    assert hero_map.locator('.layer-today .map-route').count() == 4
    assert hero_map.locator('#today-dhl').count() == 1
    assert hero_map.locator('.map-stops circle').count() == 48
    hero_map.get_by_role('button', name='Hamm Loop').click()
    assert hero_map.get_attribute('data-view') == 'loop'
    assert hero_map.get_by_role('button', name='Hamm Loop').get_attribute('aria-pressed') == 'true'
    figures = ideas.locator('.idea-figure img')
    assert figures.count() == 6
    for i in range(6):
        figures.nth(i).scroll_into_view_if_needed()
        ideas.wait_for_function('img => img.complete && img.naturalWidth > 0', arg=figures.nth(i).element_handle())
        assert figures.nth(i).get_attribute('alt')
    ideas.get_by_role('button', name='English', exact=True).click()
    assert ideas.locator('h1').inner_text() == 'The neutral consolidation network for the last mile in Hamm.'
    assert ideas.locator('#ladezonen h2').inner_text() == 'Curb access as the incentive.'
    assert ideas.title() == 'Idea and innovation · HAMM.Loop Logistics'
    for page_url in ['/demo/', '/tracking/', '/vorteile/']:
        ideas.goto(root + page_url)
        assert ideas.locator('.site-nav a[href="/"]').count() == 1
        assert ideas.locator('.site-nav a[href="/vorteile/"]').count() == 1
    ideas.goto(root + '/ideen/')
    ideas.wait_for_url(root + '/')
    ideas.set_viewport_size({'width': 375, 'height': 850})
    assert ideas.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    ideas.close()

    assert not errors, errors
    print('Simulator, home page, mobile layout, customer tracking, city network and innovation page passed.')
    browser.close()
    server.shutdown()
