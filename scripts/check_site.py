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
    page.wait_for_function("document.querySelector('[data-results]').textContent.includes('16.4 km / 4 stops')")
    page.locator('[data-scenario]').select_option('door')
    assert 'Hamm Hbf' not in page.locator('[data-stops]').inner_text()
    page.locator('[data-scenario]').select_option('independent')
    separate = page.locator('[data-stops]').inner_text()
    assert 'Amazon Depot' in separate and 'Hermes Depot' in separate
    print(page.locator('[data-savings]').inner_text())
    page.locator('[data-fee]').fill('100')
    assert 'higher' in page.locator('[data-savings]').inner_text()
    page.locator('[data-fee]').fill('0')
    page.get_by_role('button', name='Clear parcels').click()
    page.locator('[data-street]').fill('Bahnhofstraße')
    page.get_by_role('button',name='Add street parcel').click()
    assert 'Amazon at Bahnhofstraße' in page.locator('[data-manifest]').inner_text()
    page.locator('[data-parcel-carrier]').select_option('Hermes')
    page.locator('[data-street]').fill('Münsterstraße')
    page.get_by_role('button',name='Add street parcel').click()
    assert 'Hermes at Münsterstraße' in page.locator('[data-manifest]').inner_text()
    page.get_by_role('button',name='3D buildings').click()
    page.wait_for_function("document.querySelector('[data-3d]').getAttribute('aria-pressed') === 'true'")
    assert page.locator('canvas').evaluate("""canvas => {
        const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        for(let i=0;i<pixels.length;i+=4) if(pixels[i]===216 && pixels[i+1]===198 && pixels[i+2]===179) return true;
        return false;
    }""")
    page.get_by_role('button',name='3D buildings').click()
    page.locator('#carrier-brand').select_option('Hermes')
    page.get_by_role('heading', name='Hermes Logistik-Center Greven').wait_for()
    assert not page.get_by_role('heading', name='DHL Zustellbasis Hamm-Uentrop').is_visible()
    page.locator('#carrier-brand').select_option('DHL')
    page.locator('#carrier-kind').select_option('Depot')
    uentrop = page.locator('#carrier-list li').filter(has_text='Hamm-Uentrop')
    uentrop.get_by_role('button', name='Show on Hamm map').click()
    assert 'K’Park-Straße 18' in page.locator('[data-map-status]').inner_text()
    assert page.locator('#carrier-layer').is_checked()
    assert page.locator('[data-mode]').input_value() == 'inspect'
    page.set_viewport_size({'width': 375, 'height': 850})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert not errors, errors
    print('Route simulation, carrier filters, map focus and mobile layout passed.')
    browser.close()
    server.shutdown()
