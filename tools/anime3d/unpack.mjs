// Mesh2Motion packs its clips; the Python tool reads plain ones. This writes each file again as a
// plain one, keeping the skeleton and its motion and leaving the shapes out.
//
// node tools/anime3d/unpack.mjs <packed.glb>... <folder for the plain files>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../../', import.meta.url);
const three = createRequire(new URL('apps/web/package.json', root)).resolve(
  'three/examples/jsm/libs/meshopt_decoder.module.js',
);
const { MeshoptDecoder } = await import(pathToFileURL(three));
await MeshoptDecoder.ready;

const WIDTH = { SCALAR: 1, VEC3: 3, VEC4: 4 };
const FLOAT = 5126;
/** How a number of each kind is stored: its size, and how to read it as a plain number. */
const KINDS = {
  5126: [4, (view, at) => view.getFloat32(at, true)],
  5122: [2, (view, at) => Math.max(-1, view.getInt16(at, true) / 32767)],
  5120: [1, (view, at) => Math.max(-1, view.getInt8(at) / 127)],
};

const packed = (view) => view.extensions?.EXT_meshopt_compression;

function opened(view, bin) {
  const pack = packed(view);
  const from = (pack ?? view).byteOffset ?? 0;
  const bytes = bin.subarray(from, from + (pack ?? view).byteLength);
  if (!pack) return bytes;
  const out = new Uint8Array(pack.count * pack.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, pack.count, pack.byteStride, bytes, pack.mode, pack.filter);
  return out;
}

function plain(accessor, view, bytes) {
  const width = WIDTH[accessor.type];
  const [size, read] = KINDS[accessor.componentType];
  const tight = width * size;
  const packedStride = accessor.type === 'SCALAR' ? 0 : (packed(view)?.byteStride ?? 0);
  const stride = view.byteStride ?? Math.max(packedStride, tight);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(accessor.count * width);
  for (let row = 0; row < accessor.count; row++)
    for (let i = 0; i < width; i++)
      out[row * width + i] = read(data, (accessor.byteOffset ?? 0) + row * stride + i * size);
  return Buffer.from(out.buffer);
}

function unpacked(file) {
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + jsonLength));
  const bin = file.subarray(28 + jsonLength);
  const played = new Set(
    gltf.animations.flatMap((clip) => clip.samplers.flatMap((s) => [s.input, s.output])),
  );
  const parts = [];
  const bufferViews = [];
  let length = 0;
  /** Where each number list that is played ends up; those of the shapes are left out with them. */
  const moved = new Map();
  const accessors = gltf.accessors.flatMap((accessor, i) => {
    if (!played.has(i)) return [];
    moved.set(i, moved.size);
    const view = gltf.bufferViews[accessor.bufferView];
    const part = plain(accessor, view, opened(view, bin));
    parts.push(part);
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: part.length });
    length += part.length;
    const { type, count, min, max } = accessor;
    return [{ type, count, min, max, componentType: FLOAT, bufferView: bufferViews.length - 1 }];
  });
  const animations = gltf.animations.map((clip) => ({
    ...clip,
    samplers: clip.samplers.map((s) => ({ ...s, input: moved.get(s.input), output: moved.get(s.output) })),
  }));
  const nodes = gltf.nodes.map((node) => ({ ...node, mesh: undefined, skin: undefined }));
  const text = JSON.stringify({
    asset: { version: '2.0' },
    nodes,
    scenes: gltf.scenes,
    scene: gltf.scene,
    animations,
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  });
  const json = Buffer.from(text.padEnd(text.length + ((4 - (Buffer.byteLength(text) % 4)) % 4)));
  const head = Buffer.alloc(20);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + json.length + length, 8);
  head.writeUInt32LE(json.length, 12);
  head.write('JSON', 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(length);
  binHead.write('BIN\0', 4);
  return Buffer.concat([head, json, binHead, ...parts]);
}

const files = process.argv.slice(2);
const folder = files.pop();
if (!folder || !files.length) throw new Error('Usage: unpack.mjs <packed.glb>... <folder>');
mkdirSync(folder, { recursive: true });
for (const file of files) writeFileSync(join(folder, basename(file)), unpacked(readFileSync(file)));
