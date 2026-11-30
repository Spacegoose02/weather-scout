import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { decodeGrib2, maxNear, maxIn, hailWord, hailText, rotationText, overlayPng, gridBounds, mrmsUrl } from '../src/mrms.js';
import { decodePng } from '../src/channel/png.js';
import { testApp, mockFetch } from './helpers.js';

// 16-bit greyscale PNG of integer values (for GRIB2 template 5.41).
function grayPng16(width, height, ints) {
  const raw = Buffer.alloc((width * 2 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 2 + 1)] = y % 2 ? 2 : 0; // mix in the "up" filter
    for (let x = 0; x < width; x++) {
      const v = ints[y * width + x];
      const prev = y > 0 && y % 2 ? ints[(y - 1) * width + x] : 0;
      // filter 2 stores the byte difference from the row above
      const hi = ((v >> 8) - (prev >> 8)) & 0xff;
      const lo = ((v & 0xff) - (prev & 0xff)) & 0xff;
      raw[y * (width * 2 + 1) + 1 + x * 2] = hi;
      raw[y * (width * 2 + 1) + 2 + x * 2] = lo;
    }
  }
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    return Buffer.concat([len, Buffer.from(type), body, Buffer.alloc(4)]); // CRC is not checked by the reader
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 16;
  ihdr[9] = 0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const sm32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n < 0 ? (0x80000000 | -n) >>> 0 : n);
  return b;
};

// A tiny GRIB2 message on a 0.01° grid whose top-left cell centre is (la1, lo1 in 0-360).
function grib({ ni, nj, la1, lo1, ints, tmpl = 41, r = 0, e = 0, d = 1, bits = 16, when = Date.UTC(2026, 10, 30, 18, 2) }) {
  const sec = (num, body) => {
    const len = Buffer.alloc(5);
    len.writeUInt32BE(body.length + 5);
    len[4] = num;
    return Buffer.concat([len, body]);
  };
  const t = new Date(when);
  const s1 = Buffer.alloc(16);
  s1.writeUInt16BE(t.getUTCFullYear(), 7);
  s1[9] = t.getUTCMonth() + 1;
  s1[10] = t.getUTCDate();
  s1[11] = t.getUTCHours();
  s1[12] = t.getUTCMinutes();
  s1[13] = 0;
  const s3 = Buffer.alloc(72 - 5);
  s3.writeUInt16BE(0, 12 - 5);
  s3.writeUInt32BE(ni, 30 - 5);
  s3.writeUInt32BE(nj, 34 - 5);
  sm32(Math.round(la1 * 1e6)).copy(s3, 46 - 5);
  sm32(Math.round(lo1 * 1e6)).copy(s3, 50 - 5);
  sm32(Math.round((la1 - (nj - 1) * 0.01) * 1e6)).copy(s3, 55 - 5);
  sm32(Math.round((lo1 + (ni - 1) * 0.01) * 1e6)).copy(s3, 59 - 5);
  s3.writeUInt32BE(10000, 63 - 5);
  s3.writeUInt32BE(10000, 67 - 5);
  s3[71 - 5] = 0;
  const s5 = Buffer.alloc(21 - 5);
  s5.writeUInt32BE(ni * nj, 0);
  s5.writeUInt16BE(tmpl, 9 - 5);
  s5.writeFloatBE(r, 11 - 5);
  s5.writeUInt16BE(e < 0 ? 0x8000 | -e : e, 15 - 5);
  s5.writeUInt16BE(d < 0 ? 0x8000 | -d : d, 17 - 5);
  s5[19 - 5] = bits;
  let data;
  if (tmpl === 41) data = grayPng16(ni, nj, ints);
  else {
    const out = Buffer.alloc(Math.ceil((ni * nj * bits) / 8));
    let bit = 0;
    for (const v of ints) for (let k = bits - 1; k >= 0; k--, bit++) if ((v >> k) & 1) out[bit >> 3] |= 1 << (7 - (bit & 7));
    data = out;
  }
  const body = Buffer.concat([sec(1, s1), sec(3, s3), sec(5, s5), sec(6, Buffer.from([255])), sec(7, data), Buffer.from('7777')]);
  const s0 = Buffer.alloc(16);
  s0.write('GRIB', 0);
  s0[7] = 2;
  s0.writeUInt32BE(16 + body.length, 12);
  return Buffer.concat([s0, body]);
}

// 30 x 30 cells over Richmond, VA (37.70..37.41 N, -77.60..-77.31 E), hail of 25.4 mm
// (one inch, stored as 254 with D=1) in one cell, -1 (no coverage) elsewhere (stored as 0 with r=-1? no: 0).
function hailGrid(tmpl = 41) {
  const ni = 30;
  const nj = 30;
  const ints = new Array(ni * nj).fill(0);
  ints[15 * ni + 16] = 254; // row 15 => lat 37.70 - 0.15 = 37.55, col 16 => lon -77.60 + 0.16 = -77.44
  ints[2 * ni + 2] = 90; // 9 mm, small hail
  return grib({ ni, nj, la1: 37.70, lo1: 360 - 77.60, ints, tmpl, bits: tmpl === 41 ? 16 : 9 });
}

test('decodes PNG-packed and simple-packed GRIB2 and pools it', () => {
  for (const tmpl of [41, 0]) {
    const g = decodeGrib2(hailGrid(tmpl), { pool: 3 });
    assert.equal(g.cols, 10);
    assert.equal(g.rows, 10);
    assert.ok(Math.abs(g.north - 37.705) < 1e-6);
    assert.ok(Math.abs(g.west - -77.605) < 1e-6);
    assert.equal(g.validTime, Date.UTC(2026, 10, 30, 18, 2));
    assert.ok(Math.abs(maxNear(g, { lat: 37.55, lon: -77.44 }, 2) - 25.4) < 0.01, `tmpl ${tmpl}`);
    assert.equal(maxNear(g, { lat: 37.45, lon: -77.33 }, 1), 0);
    const top = maxIn(g, gridBounds(g));
    assert.ok(Math.abs(top.lat - 37.55) < 0.03 && Math.abs(top.lon - -77.44) < 0.03);
  }
});

test('hail and rotation words', () => {
  assert.equal(hailWord(1), 'quarter');
  assert.equal(hailWord(1.75), 'golf ball');
  assert.equal(hailWord(0.1), null);
  assert.match(hailText(25.4, 2, 24), /about 1 inch \(quarter size\) within 2 miles in the last 24 hours/);
  assert.match(hailText(0, 2, 1), /No hail .* last hour/);
  assert.match(rotationText(0.012, 2, 24), /strong rotation track/);
  assert.match(rotationText(0.001, 2, 24), /No strong rotation/);
});

test('overlay is a Mercator PNG with colour where the hail fell', () => {
  const g = decodeGrib2(hailGrid(), { pool: 1 });
  const png = overlayPng(g, 'hail');
  const img = decodePng(png);
  assert.equal(img.width, 30);
  assert.ok(Math.abs(img.height - 30) <= 2);
  let coloured = 0;
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 0) coloured++;
  assert.ok(coloured >= 2 && coloured <= 4, `coloured ${coloured}`);
});

test('MRMS endpoints: info, overlay and "did hail hit here?"', async () => {
  const gz = zlib.gzipSync(hailGrid());
  const fetchImpl = mockFetch({ 'mrms.ncep.noaa.gov': () => new Response(gz) });
  const { app } = await testApp({ fetchImpl });
  const info = (await app.inject({ url: '/api/mrms/hail24/info' })).json();
  assert.equal(info.kind, 'hail');
  assert.equal(info.image, '/api/mrms/hail24/overlay.png');
  assert.ok(info.legend.length > 4);
  const png = await app.inject({ url: '/api/mrms/hail24/overlay.png' });
  assert.equal(png.headers['content-type'], 'image/png');
  const near = (await app.inject({ url: '/api/mrms/near?lat=37.55&lon=-77.44' })).json();
  assert.equal(near.hail.word, 'quarter');
  assert.match(near.hail.text, /quarter size/);
  assert.ok(near.rotation);
  assert.equal((await app.inject({ url: '/api/mrms/nope/info' })).statusCode, 404);
  assert.match(mrmsUrl('rotation24'), /RotationTrack1440min\/MRMS_RotationTrack1440min\.latest\.grib2\.gz$/);
  await app.close();
});
