// The plain resize: Catmull-Rom, one direction after the other. Colours are weighed by their opacity, so a
// see-through edge does not take on the colour hidden under it.

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, 8 bits each. */
  data: Uint8Array;
}

/** For each place along the result, the four places of the source it is made from and their weights. */
function weights(size: number, factor: number): { at: Int32Array; w: Float32Array } {
  const n = size * factor;
  const at = new Int32Array(n * 4);
  const w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / factor - 0.5;
    const from = Math.floor(x);
    const t = x - from;
    const cubic = [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2];
    for (let k = 0; k < 4; k++) {
      at[i * 4 + k] = Math.max(0, Math.min(size - 1, from - 1 + k));
      w[i * 4 + k] = cubic[k];
    }
  }
  return { at, w };
}

/** A quarter of it: 0 to 3, along the top and then the bottom. */
export function quarter(p: Pixels, at: number): Pixels {
  const [width, height] = [p.width >> 1, p.height >> 1];
  const [left, top] = [(at % 2) * (p.width - width), (at >> 1) * (p.height - height)];
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) data.set(p.data.subarray(((top + y) * p.width + left) * 4, ((top + y) * p.width + left + width) * 4), y * width * 4);
  return { width, height, data };
}

export function enlarge(p: Pixels, factor: number): Pixels {
  const [width, height] = [p.width * factor, p.height * factor];
  const across = weights(p.width, factor);
  const down = weights(p.height, factor);
  const wide = new Float32Array(width * p.height * 4);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      for (let k = 0; k < 4; k++) {
        const i = (y * p.width + across.at[x * 4 + k]) * 4;
        const alpha = p.data[i + 3];
        const w = across.w[x * 4 + k];
        const colour = (w * alpha) / 255;
        wide[o] += p.data[i] * colour;
        wide[o + 1] += p.data[i + 1] * colour;
        wide[o + 2] += p.data[i + 2] * colour;
        wide[o + 3] += alpha * w;
      }
    }
  }
  const data = new Uint8Array(width * height * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b, a] = [0, 0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const i = (down.at[y * 4 + k] * width + x) * 4;
        const w = down.w[y * 4 + k];
        r += wide[i] * w;
        g += wide[i + 1] * w;
        b += wide[i + 2] * w;
        a += wide[i + 3] * w;
      }
      const o = (y * width + x) * 4;
      const whole = a > 0 ? 255 / a : 0;
      data[o] = byte(r * whole);
      data[o + 1] = byte(g * whole);
      data[o + 2] = byte(b * whole);
      data[o + 3] = byte(a);
    }
  }
  return { width, height, data };
}

/** Makes one with nothing clear in it smaller, so its longest side is at most so long: each new pixel is the mean of what it covers. */
export function shrink(p: Pixels, longest: number): Pixels {
  const by = longest / Math.max(p.width, p.height);
  if (by >= 1) return p;
  const [width, height] = [p.width, p.height].map((n) => Math.max(1, Math.round(n * by)));
  /** One direction: `at` gives the place of a pixel's first byte, `along` the pixels in this direction, `across` in the other. */
  const squeeze = (from: Float32Array | Uint8Array, along: number, to: number, across: number, at: (i: number, j: number) => number, put: (i: number, j: number) => number): Float32Array => {
    const out = new Float32Array(to * across * 4);
    const step = along / to;
    for (let i = 0; i < to; i++) {
      const [start, end] = [i * step, Math.min(along, (i + 1) * step)];
      for (let k = Math.floor(start); k < Math.ceil(end); k++) {
        const w = (Math.min(end, k + 1) - Math.max(start, k)) / (end - start);
        for (let j = 0; j < across; j++) {
          const [f, o] = [at(k, j), put(i, j)];
          for (let c = 0; c < 4; c++) out[o + c] += from[f + c] * w;
        }
      }
    }
    return out;
  };
  const narrow = squeeze(p.data, p.width, width, p.height, (x, y) => (y * p.width + x) * 4, (x, y) => (y * width + x) * 4);
  const both = squeeze(narrow, p.height, height, width, (y, x) => (y * width + x) * 4, (y, x) => (y * width + x) * 4);
  return { width, height, data: Uint8Array.from(both, (v) => Math.round(v)) };
}
