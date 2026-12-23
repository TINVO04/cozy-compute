"""Makes a VRM light enough for the web: smaller WebP textures, no thumbnail. Refuses files that do not say CC0.

usage: pack.py <in.vrm> <out.vrm> [#shorts colour]
Every outfit with a skirt must be given shorts: skirts swing when the character runs or sits.
"""
import copy, io, json, struct, sys
import numpy as np
from PIL import Image


def join(g, body):
    """Hair arrives as dozens of tiny pieces of one material; drawing them as one keeps slow machines happy."""
    extra = {}
    for mesh in g['meshes']:
        groups = {}
        for p in mesh['primitives']: groups.setdefault(json.dumps([p.get('material'), p['attributes'], p.get('targets')], sort_keys=True), []).append(p)
        keep = []
        for same in groups.values():
            keep.append(same[0])
            if len(same) == 1: continue
            data = b''; count = 0
            for p in same:
                a = g['accessors'][p['indices']]; v = g['bufferViews'][a['bufferView']]; assert a['componentType'] == 5125
                at = v.get('byteOffset', 0) + a.get('byteOffset', 0); data += body[at:at + a['count'] * 4]; count += a['count']
            extra[len(g['bufferViews'])] = data; g['bufferViews'].append({'buffer': 0, 'byteLength': len(data), 'target': 34963})
            g['accessors'].append({'bufferView': len(g['bufferViews']) - 1, 'componentType': 5125, 'count': count, 'type': 'SCALAR'})
            same[0]['indices'] = len(g['accessors']) - 1
        mesh['primitives'] = keep
    return extra


def add_shorts(g, body, extra, colour):
    """Turns the skin from the waist to a third of the way down the thigh into plain shorts."""
    vrm = g['extensions']['VRM']; parent = {c: i for i, x in enumerate(g['nodes']) for c in x.get('children', [])}
    bone = {b['bone']: b['node'] for b in vrm['humanoid']['humanBones']}
    def height(i):
        y = 0
        while i is not None: y += g['nodes'][i].get('translation', [0, 0, 0])[1]; i = parent.get(i)
        return y
    hip, thigh, knee = (height(bone[b]) for b in ('hips', 'leftUpperLeg', 'leftLowerLeg')); top = hip + .07; low = thigh - .36 * (thigh - knee)
    rgb = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]; made = {}; total = 0
    def material(k):
        if k not in made:
            m = copy.deepcopy(g['materials'][k]); q = copy.deepcopy(vrm['materialProperties'][k]); m['name'] = q['name'] = 'Shorts_CLOTH'
            m['pbrMetallicRoughness'] = {'baseColorFactor': [c ** 2.2 for c in rgb] + [1], 'metallicFactor': 0, 'roughnessFactor': 1}
            for x in ('normalTexture', 'emissiveTexture'): m.pop(x, None)
            q['textureProperties'] = {}; q['vectorProperties'].update({'_Color': rgb + [1], '_ShadeColor': [c * .72 for c in rgb] + [1]})
            g['materials'].append(m); vrm['materialProperties'].append(q); made[k] = len(g['materials']) - 1
        return made[k]
    def view(i): v = g['bufferViews'][i]; return extra[i] if i in extra else body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
    for mesh in g['meshes']:
        for p in list(mesh['primitives']):
            name = g['materials'][p['material']]['name']
            if 'Body' not in name or 'SKIN' not in name: continue
            a = g['accessors'][p['attributes']['POSITION']]; v = g['bufferViews'][a['bufferView']]; step = v.get('byteStride', 12) // 4
            y = np.frombuffer(view(a['bufferView']), '<f4', offset=a.get('byteOffset', 0))[1::step][:a['count']]
            q = g['accessors'][p['indices']]; assert q['componentType'] == 5125
            tri = np.frombuffer(view(q['bufferView']), '<u4', q['count'], q.get('byteOffset', 0)).reshape(-1, 3); mid = y[tri].mean(1); on = (mid < top) & (mid > low)
            if not on.any(): continue
            for part, new in ((tri[~on], False), (tri[on], True)):
                if not len(part): mesh['primitives'].remove(p); continue
                extra[len(g['bufferViews'])] = part.tobytes(); g['bufferViews'].append({'buffer': 0, 'byteLength': part.nbytes, 'target': 34963})
                g['accessors'].append({'bufferView': len(g['bufferViews']) - 1, 'componentType': 5125, 'count': part.size, 'type': 'SCALAR'})
                if new: mesh['primitives'].append({**copy.deepcopy(p), 'indices': len(g['accessors']) - 1, 'material': material(p['material'])}); total += len(part)
                else: p['indices'] = len(g['accessors']) - 1
    if not total: raise SystemExit('no skin found to turn into shorts')


def main(src, dst, shorts=None):
    with open(src, 'rb') as f: data = f.read()
    n = struct.unpack('<I', data[12:16])[0]; g = json.loads(data[20:20 + n]); body = data[28 + n:]; meta = g['extensions']['VRM']['meta']
    if meta.get('licenseName') != 'CC0': raise SystemExit(f'{src}: licence is {meta.get("licenseName")!r}, not CC0')
    images = {im['bufferView']: im for im in g['images']}; thumb = meta.get('texture', -1); thumb = g['textures'][thumb]['source'] if thumb >= 0 else -1
    extra = join(g, body)
    if shorts: add_shorts(g, body, extra, shorts)
    out = bytearray()
    for i, v in enumerate(g['bufferViews']):
        b = extra[i] if i in extra else body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        if i in images:
            im = images[i]; pic = Image.open(io.BytesIO(b)); name = im.get('name', '')
            limit = 16 if g['images'].index(im) == thumb else 512 if name.endswith(('_nml', '_spe', '_out')) or 'Matcap' in name else 1024
            pic = pic.convert('RGBA' if pic.mode in ('RGBA', 'LA', 'P') else 'RGB'); pic.thumbnail((limit, limit), Image.LANCZOS)
            buf = io.BytesIO(); pic.save(buf, 'WEBP', quality=88, method=6, exact=True); b = buf.getvalue(); im['mimeType'] = 'image/webp'
        out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(b); out += b
    out += b'\0' * (-len(out) % 4); g['buffers'] = [{'byteLength': len(out)}]
    j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(out)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + out)
    print(dst, f'{len(data) / 1e6:.1f} -> {(28 + len(j) + len(out)) / 1e6:.1f} MB')


if __name__ == '__main__': main(*sys.argv[1:4])
