"""Extract named DHL and Hermes locations from a local OpenStreetMap XML snapshot."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


features = {}
for file in Path(sys.argv[1]).glob('*.osm'):
    root = ET.parse(file).getroot()
    nodes = {
        node.get('id'): (float(node.get('lon')), float(node.get('lat')))
        for node in root.iterfind('node')
    }
    for kind in ('node', 'way'):
        for item in root.iterfind(kind):
            tags = {tag.get('k'): tag.get('v') for tag in item.iterfind('tag')}
            identity = ' '.join(tags.get(key, '') for key in ('name', 'brand', 'operator', 'network'))
            if re.search(r'\bDHL\b', identity, re.I):
                carrier = 'DHL'
            elif re.search(r'\bHermes\b', identity, re.I):
                carrier = 'Hermes'
            else:
                continue
            refs = [item.get('id')] if kind == 'node' else [n.get('ref') for n in item.iterfind('nd')]
            points = [nodes[ref] for ref in dict.fromkeys(refs) if ref in nodes]
            if not points:
                continue
            position = [round(sum(axis) / len(points), 5) for axis in zip(*points)]
            category = 'Depot' if tags.get('amenity') == 'sorting_office' or 'Zustellbasis' in identity else (
                'Locker' if tags.get('amenity') == 'parcel_locker' or 'Packstation' in identity else
                'Pickup shop' if tags.get('shop') or tags.get('amenity') in ('post_office','parcel_pickup') or 'PaketShop' in identity else 'Other')
            if category == 'Other':
                continue
            address = ' '.join(filter(None, (tags.get('addr:street'), tags.get('addr:housenumber'))))
            code = tags.get('ref')
            name = tags.get('name') or f'{carrier} {category}'
            if code and code not in name:
                name += f' {code}'
            features[(kind, item.get('id'))] = {
                'brand': carrier, 'category': category, 'name': name, 'address': address,
                'position': position, 'source': f'https://www.openstreetmap.org/{kind}/{item.get("id")}',
            }

result = sorted(features.values(), key=lambda row: (row['brand'], row['category'], row['name']))
Path(sys.argv[2]).write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print({carrier: sum(row['brand'] == carrier for row in result) for carrier in ('DHL', 'Hermes')})
