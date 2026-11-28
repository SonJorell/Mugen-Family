// Runs in the packer's browser. Work on the full painting before dividing it into
// actions: a hand, head or sandal can extend beyond the nominal grid line.
export async function packRegisteredPoses({ source, sheet }) {
  const image = new Image();
  image.src = 'data:image/png;base64,' + source;
  await image.decode();
  const canvas = document.createElement('canvas');
  const width = canvas.width = image.width, height = canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const owner = new Int32Array(width * height), queue = new Int32Array(owner.length);
  const bodies = [];
  let label = 0;
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] || pixels[i * 4 + 3] <= 32) continue;
    let head = 0, size = 1, left = width, right = -1, top = height, bottom = -1;
    queue[0] = i;
    owner[i] = ++label;
    while (head < size) {
      const at = queue[head++], x = at % width, y = Math.floor(at / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + 1); xx++) {
          const n = yy * width + xx;
          if (!owner[n] && pixels[n * 4 + 3] > 32) { owner[n] = label; queue[size++] = n; }
        }
      }
    }
    if (size > 500) bodies.push({ label, left, right, top, bottom, count: size, height: bottom - top + 1,
      cx: (left + right) / 2, cy: (top + bottom) / 2 });
  }
  if (bodies.length !== sheet.rows * sheet.columns) {
    throw new Error(`${sheet.sheet}: expected ${sheet.rows * sheet.columns} separate figures, found ${bodies.length}`);
  }

  // Keep antialiased edge pixels with their own figure, including where the
  // bounding rectangles of a raised hand and the next row's shoe overlap.
  function belongsTo(index, bodyLabel) {
    if (owner[index] === bodyLabel) return true;
    if (pixels[index * 4 + 3] === 0 || pixels[index * 4 + 3] > 32) return false;
    const x = index % width, y = Math.floor(index / width);
    for (let yy = Math.max(0, y - 2); yy <= Math.min(height - 1, y + 2); yy++) {
      for (let xx = Math.max(0, x - 2); xx <= Math.min(width - 1, x + 2); xx++) {
        if (owner[yy * width + xx] === bodyLabel) return true;
      }
    }
    return false;
  }

  bodies.sort((a, b) => a.cy - b.cy);
  const cells = [], layouts = [], images = [];
  const rowsPerAnimation = sheet.rows / sheet.names.length;
  for (const name of sheet.names) {
    const frames = [];
    for (let row = 0; row < rowsPerAnimation; row++) {
      const line = bodies.splice(0, sheet.columns).sort((a, b) => a.cx - b.cx);
      const first = line[0], last = line[line.length - 1];
      const floor = Math.max(...line.map(f => f.bottom)) + 1;
      line.forEach((f, col) => {
        const progress = col / (line.length - 1);
        // Compensate the sheet's column spacing without cancelling the artist's
        // punch reach or weight shift. Idle has a stationary root on every frame.
        f.anchor = name === 'IDLE' ? f.cx : first.cx + (last.cx - first.cx) * progress;
        f.floor = name === 'BACK_DASH' ? Math.max(f.bottom + 1,
          first.bottom + 1 + (last.bottom - first.bottom) * progress) : floor;
        const root = sheet.roots?.[cells.length + frames.length];
        if (root) [f.anchor, f.floor] = root;
        frames.push(f);
      });
    }
    const half = Math.ceil(Math.max(...frames.map(f => Math.max(f.anchor - f.left, f.right - f.anchor)))) + 5;
    const groundY = Math.ceil(Math.max(...frames.map(f => f.floor - f.top))) + 5;
    const belowFloor = Math.max(0, ...frames.map(f => f.bottom + 1 - f.floor));
    const cellWidth = half * 2, cellHeight = groundY + Math.ceil(belowFloor) + 5;
    const output = document.createElement('canvas');
    output.width = sheet.columns * cellWidth; output.height = rowsPerAnimation * cellHeight;
    const context = output.getContext('2d', { willReadFrequently: true });
    frames.forEach((f, i) => {
      const x0 = Math.max(0, f.left - 2), x1 = Math.min(width, f.right + 3);
      const y0 = Math.max(0, f.top - 2), y1 = Math.min(height, f.bottom + 3);
      const crop = context.createImageData(x1 - x0, y1 - y0);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const index = y * width + x;
        if (belongsTo(index, f.label)) {
          const dest = ((y - y0) * crop.width + x - x0) * 4;
          const src = index * 4;
          crop.data[dest] = pixels[src]; crop.data[dest + 1] = pixels[src + 1];
          crop.data[dest + 2] = pixels[src + 2]; crop.data[dest + 3] = pixels[src + 3];
        }
      }
      context.putImageData(crop, i % sheet.columns * cellWidth + Math.round(half + x0 - f.anchor),
        Math.floor(i / sheet.columns) * cellHeight + Math.round(groundY + y0 - f.floor));
      const x = i % sheet.columns * cellWidth, y = Math.floor(i / sheet.columns) * cellHeight;
      const corners = [[x, y], [x + cellWidth - 1, y], [x, y + cellHeight - 1], [x + cellWidth - 1, y + cellHeight - 1]];
      const corner = Math.max(...corners.map(([xx, yy]) => context.getImageData(xx, yy, 1, 1).data[3]));
      cells.push({ height: f.height, count: f.count, corner, top: f.top, bottom: f.bottom, left: f.left, right: f.right });
    });
    layouts.push({ sourceAnchorX: half, groundY });
    images.push(output.toDataURL('image/webp', 0.95).split(',')[1]);
  }
  return { images, cells, layouts, rowsPerAnimation };
}
