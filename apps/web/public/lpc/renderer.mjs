export const CELL = 64;
export const DIRECTIONS = ['up', 'left', 'down', 'right'];
export const LAYERS = ['body', 'pants', 'shirt', 'sleeves', 'head'];
export const ACTIONS = ['idle', 'walk', 'sit'];

export function frameRect(action, direction, step = 0) {
  if (!ACTIONS.includes(action) || !DIRECTIONS.includes(direction)) throw new Error('Invalid LPC pose');
  const frame = ((Math.floor(Number.isFinite(step) ? step : 0) % 8) + 8) % 8;
  // LPC walk: standing pose in column 0, actual walk loop in columns 1..8.
  // LPC sit: column 0 is seated; other columns are alternate poses, not a loop.
  return {
    sheet: action === 'sit' ? 'sit' : 'walk',
    x: action === 'walk' ? (frame + 1) * CELL : 0,
    y: DIRECTIONS.indexOf(direction) * CELL,
    width: CELL,
    height: CELL,
  };
}

export async function loadLayers() {
  const entries = await Promise.all(
    LAYERS.flatMap((layer) =>
      ['walk', 'sit'].map(async (action) => {
        const image = new Image();
        image.src = `/lpc/${layer}-${action}.png`;
        await image.decode();
        if (image.naturalWidth !== (action === 'walk' ? 576 : 192) || image.naturalHeight !== 256)
          throw new Error(`Kích thước ảnh không khớp: ${layer}`);
        return [`${layer}-${action}`, image];
      }),
    ),
  );
  return Object.fromEntries(entries);
}

/** Recolor only the neutral cloth pixels. Outline and transparency remain unchanged. */
export function tintCloth(image, tint) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < data.data.length; i += 4) {
    if (!data.data[i + 3]) continue;
    const r = data.data[i],
      g = data.data[i + 1],
      b = data.data[i + 2];
    const luminance = (r + g + b) / 3;
    if (luminance < 60) continue;
    const value = luminance / 255;
    data.data[i] = Math.round(tint[0] * value);
    data.data[i + 1] = Math.round(tint[1] * value);
    data.data[i + 2] = Math.round(tint[2] * value);
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/** Proportion study: insert whole pixel rows in the torso/legs, never resize the head.
 * All layers share this mapping; original PNGs and the foot baseline are untouched.
 * Sitting uses only two torso rows, not the standing leg extension.
 */
export function heightBands(action, build = 'original') {
  if (!ACTIONS.includes(action) || !['original', 'tall', 'slim'].includes(build))
    throw new Error('Invalid LPC build');
  const rows = build === 'original' ? [] : action === 'sit' ? [47, 49] : [36, 39, 46, 48, 50, 52, 54, 55];
  const bands = [];
  let start = 0,
    added = 0;
  for (const row of rows) {
    bands.push({ sourceY: start, height: row + 1 - start, targetY: start + added - rows.length });
    added++;
    bands.push({ sourceY: row, height: 1, targetY: row + added - rows.length });
    start = row + 1;
  }
  bands.push({ sourceY: start, height: CELL - start, targetY: start + added - rows.length });
  return bands;
}

/** Sample whole source columns onto a narrower integer grid. Keep head size and center. */
export function widthColumns(layer, build) {
  if (build !== 'slim' || layer === 'head') return [{ sourceX: 0, targetX: 0, width: CELL }];
  const width = 54;
  return Array.from({ length: width }, (_, x) => ({
    sourceX: Math.floor(((x + 0.5) * CELL) / width),
    targetX: x + (CELL - width) / 2,
    width: 1,
  }));
}

export function drawLpc(
  ctx,
  layers,
  {
    action = 'idle',
    direction = 'down',
    frame = 0,
    outfit = true,
    scale = 2,
    x = 0,
    y = 0,
    build = 'original',
  },
) {
  if (![1, 2, 3].includes(scale)) throw new Error('Use integer scale 1, 2 or 3');
  const rect = frameRect(action, direction, frame);
  const bands = heightBands(action, build);
  ctx.imageSmoothingEnabled = false;
  for (const layer of LAYERS) {
    if (!outfit && layer !== 'body' && layer !== 'head') continue;
    const columns = widthColumns(layer, build);
    for (const band of bands)
      for (const column of columns)
        ctx.drawImage(
          layers[`${layer}-${rect.sheet}`],
          rect.x + column.sourceX,
          rect.y + band.sourceY,
          column.width,
          band.height,
          Math.round(x) + column.targetX * scale,
          Math.round(y) + band.targetY * scale,
          column.width * scale,
          band.height * scale,
        );
  }
}
