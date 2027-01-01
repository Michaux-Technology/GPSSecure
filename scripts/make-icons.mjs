// Dessine les icônes de position (vues de dessus, avant vers le haut) : node scripts/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 144;
const SS = 3; // suréchantillonnage pour des bords lisses

const roundRect = (x0, y0, x1, y1, r) => (x, y) => {
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && dx * dx + dy * dy <= r * r;
};
const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const capsule = (ax, ay, bx, by, r) => (x, y) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return (x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2 <= r * r;
};

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(path, layers, alphaAt = () => 1) {
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const sum = [0, 0, 0, 0];
      for (let i = 0; i < SS * SS; i++) {
        const x = px + ((i % SS) + 0.5) / SS;
        const y = py + (Math.floor(i / SS) + 0.5) / SS;
        const hit = layers.findLast(([, inside]) => inside(x, y));
        if (!hit) continue;
        for (let c = 0; c < 3; c++) sum[c] += parseInt(hit[0].slice(1 + c * 2, 3 + c * 2), 16);
        sum[3] += 1;
      }
      const o = py * (SIZE * 4 + 1) + 1 + px * 4;
      for (let c = 0; c < 3; c++) raw[o + c] = sum[3] ? Math.round(sum[c] / sum[3]) : 0;
      raw[o + 3] = Math.round((sum[3] / (SS * SS)) * alphaAt(px, py) * 255);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIZE, 0);
  head.writeUInt32BE(SIZE, 4);
  head.set([8, 6, 0, 0, 0], 8);
  writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]));
}

const car = (paint) => [
  // Roues, contour blanc, carrosserie, vitres, phares.
  ...[[32, 30], [96, 30], [32, 88], [96, 88]].map(([x, y]) => ['#111111', roundRect(x, y, x + 16, y + 28, 6)]),
  ['#FFFFFF', roundRect(36, 6, 108, 138, 30)],
  [paint, roundRect(42, 12, 102, 132, 25)],
  ['#20303F', roundRect(50, 44, 94, 62, 7)],
  ['#20303F', roundRect(52, 96, 92, 110, 6)],
  ['#20303F', roundRect(48, 66, 55, 92, 3)],
  ['#20303F', roundRect(89, 66, 96, 92, 3)],
  ['#FFF3B0', roundRect(50, 16, 62, 24, 4)],
  ['#FFF3B0', roundRect(82, 16, 94, 24, 4)],
];

png('assets/car-blue.png', car('#1565C0'));
png('assets/car-red.png', car('#D32F2F'));
png('assets/car-black.png', car('#263238'));
png('assets/car-yellow.png', car('#FBC02D'));

const figure = (color, w) => [
  [color, circle(72, 42, 13 + w)],
  [color, capsule(72, 62, 70, 90, 10 + w)],
  [color, capsule(70, 66, 52, 84, 6 + w)],
  [color, capsule(72, 66, 92, 80, 6 + w)],
  [color, capsule(70, 90, 56, 120, 7 + w)],
  [color, capsule(70, 90, 86, 120, 7 + w)],
];
png('assets/walker.png', [['#FFFFFF', circle(72, 72, 68)], ['#1565C0', circle(72, 72, 62)], ...figure('#FFFFFF', 0)]);

// Faisceau d'orientation : part du centre vers le haut et s'estompe.
const beam = (x, y) => {
  const dx = x - 72;
  const dy = 72 - y;
  return dy > 0 && Math.hypot(dx, dy) <= 70 && Math.abs(Math.atan2(dx, dy)) <= (35 * Math.PI) / 180;
};
png('assets/beam.png', [['#1E88E5', beam]], (x, y) => Math.max(0, 0.85 - Math.hypot(x - 72, y - 72) / 110));
