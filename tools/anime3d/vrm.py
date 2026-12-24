"""Reads, edits and writes the VRoid flavour of VRM 0: every bone rests unrotated and shares one skeleton."""
import io, json, struct
import numpy as np
from PIL import Image

KIND = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Vrm:
    def __init__(self, path):
        self.path = path
        with open(path, 'rb') as f: data = f.read()
        n = struct.unpack('<I', data[12:16])[0]; self.g = json.loads(data[20:20 + n]); body = data[28 + n:]
        self.views = [body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in self.g['bufferViews']]
        self.vrm = self.g['extensions']['VRM']; self.nodes = self.g['nodes']
        if self.vrm['meta'].get('licenseName') != 'CC0': raise SystemExit(f"{path}: licence is {self.vrm['meta'].get('licenseName')!r}, not CC0")
        self.parent = {c: i for i, x in enumerate(self.nodes) for c in x.get('children', [])}
        self.id = {x['name']: i for i, x in enumerate(self.nodes)}
        assert not any(any(abs(a) > 1e-4 for a in x.get('rotation', [0])[:3]) for x in self.nodes), 'expected unrotated bones'

    def bones(self): return {b['bone']: b['node'] for b in self.vrm['humanoid']['humanBones']}

    def place(self, i):
        p = np.zeros(3)
        while i is not None: p += self.nodes[i].get('translation', [0, 0, 0]); i = self.parent.get(i)
        return p

    def read(self, i):
        a = self.g['accessors'][i]; w = WIDE[a['type']]; t = np.dtype(KIND[a['componentType']]); step = self.g['bufferViews'][a['bufferView']].get('byteStride', 0) or w * t.itemsize
        raw = np.frombuffer(self.views[a['bufferView']], 'u1', offset=a.get('byteOffset', 0))
        rows = np.lib.stride_tricks.as_strided(raw, (a['count'], w * t.itemsize), (step, 1)).copy()
        return rows.reshape(-1).view(t).reshape(-1, w)

    def write(self, a, kind, target=None):
        a = np.ascontiguousarray(a); self.views.append(a.tobytes()); v = {'buffer': 0}
        if target: v['target'] = target
        self.g['bufferViews'].append(v); code = next(k for k, t in KIND.items() if np.dtype(t) == a.dtype)
        acc = {'bufferView': len(self.views) - 1, 'componentType': code, 'count': len(a), 'type': kind}
        if a.dtype.kind == 'f' and kind != 'MAT4': acc.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        self.g['accessors'].append(acc); return len(self.g['accessors']) - 1

    def keep(self, wanted):
        """Leaves only the pieces `wanted(material name, points of its triangles)` agrees to, one mesh piece per material."""
        for mi, mesh in enumerate(self.g['meshes']):
            groups = {}
            for p in mesh['primitives']:
                if 'material' not in p: continue  # a placeholder of a file that was packed before
                name = self.g['materials'][p['material']]['name']; tri = self.read(p['indices']).reshape(-1, 3).astype('<u4')
                if wanted(name, self.read(p['attributes']['POSITION'])[tri]): groups.setdefault(p['material'], []).append((p, tri))
            mesh['primitives'] = []
            for same in groups.values():
                # Pieces of one material may only be joined when they count in the same list of points, as VRoid writes them.
                if any(q['attributes'] != same[0][0]['attributes'] or q.get('targets') != same[0][0].get('targets') for q, _ in same): raise SystemExit(f"{mesh.get('name', mi)}: pieces of one material with points of their own cannot be joined")
                p, tri = same[0][0], np.vstack([t for _, t in same]); used, new = np.unique(tri, return_inverse=True)
                for d in [p['attributes'], *p.get('targets', [])]:
                    for k, i in list(d.items()): d[k] = self.write(self.read(i)[used], self.g['accessors'][i]['type'], 34962)
                p['indices'] = self.write(new.reshape(-1, 1).astype('<u4'), 'SCALAR', 34963); mesh['primitives'].append(p)
            if not mesh['primitives']:
                for x in self.nodes:
                    if x.get('mesh') == mi: x.pop('mesh'); x.pop('skin', None)
                mesh['primitives'] = [{'attributes': {}}]  # keeps the numbering; nothing points at it any more

    def pieces(self):
        for x in self.nodes:
            if 'mesh' in x:
                for p in self.g['meshes'][x['mesh']]['primitives']: yield x, p

    def picture(self, texture):
        im = self.g['images'][self.g['textures'][texture]['source']]; return im, Image.open(io.BytesIO(self.views[im['bufferView']]))

    def repaint(self, im, pic):
        b = io.BytesIO(); pic.save(b, 'PNG'); self.views[im['bufferView']] = b.getvalue()

    def save(self, path):
        g = self.g; used = {x['mesh'] for x in self.nodes if 'mesh' in x}; mats = {p['material'] for _, p in self.pieces()}
        for i, m in enumerate(g['materials']):
            if i not in mats: g['materials'][i] = {'name': 'unused'}; q = self.vrm['materialProperties'][i]; q.update(name='unused', textureProperties={}, vectorProperties={}, floatProperties={}, keywordMap={}, shader='VRM_USE_GLTFSHADER')
        shown = set()
        for i in mats:
            shown |= set(self.vrm['materialProperties'][i]['textureProperties'].values())
            for v in json_walk(g['materials'][i]): shown |= {v['index']} if 'index' in v else set()
        images = {g['textures'][i]['source'] for i in shown}; live = set()
        self.vrm['meta'].pop('texture', None)
        for i in used:
            for p in g['meshes'][i]['primitives']:
                live |= {g['accessors'][k]['bufferView'] for d in [p['attributes'], *p.get('targets', []), {'i': p['indices']}] for k in d.values()}
        live |= {g['accessors'][s['inverseBindMatrices']]['bufferView'] for s in g['skins']}; out = bytearray(); holder = {im['bufferView']: (k, im) for k, im in enumerate(g['images'])}
        for i, v in enumerate(g['bufferViews']):
            b = self.views[i] if i in live else b''
            if i in holder:
                k, im = holder[i]; name = im.get('name', ''); pic = Image.open(io.BytesIO(self.views[i])) if k in images else Image.new('RGB', (1, 1))
                limit = 512 if name.endswith(('_nml', '_spe', '_out')) or 'Matcap' in name else 1024
                pic = pic.convert('RGBA' if pic.mode in ('RGBA', 'LA', 'P') else 'RGB'); pic.thumbnail((limit, limit), Image.LANCZOS)
                buf = io.BytesIO(); exact = name.endswith(('_nml', '_out'))  # directions and line widths, not colours
                pic.save(buf, 'WEBP', lossless=exact, quality=88, method=6, exact=True); b = buf.getvalue(); im['mimeType'] = 'image/webp'
            out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(b); out += b
        out += b'\0' * (-len(out) % 4); g['buffers'] = [{'byteLength': len(out)}]; j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(out)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + out)
        tris = sum(g['accessors'][p['indices']]['count'] // 3 for _, p in self.pieces()); print(f'{path.split("/")[-1]:22} {(28 + len(j) + len(out)) / 1e6:.2f} MB, {tris} triangles, {sum(1 for _ in self.pieces())} pieces')


def json_walk(x):
    if isinstance(x, dict):
        yield x
        for v in x.values(): yield from json_walk(v)
    elif isinstance(x, list):
        for v in x: yield from json_walk(v)
