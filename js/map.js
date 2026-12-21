// Vector world map on an equirectangular projection.
// Raster tiles cannot load here, so the land outlines ship with the page as a
// single pre-projected SVG path (see data/worldmap.js). Markers and great-circle
// arcs use the same projection, so everything lines up without a mapping library.

import { MAP_W, MAP_H, LAND_PATH } from '../data/worldmap.js';

const SVGNS = 'http://www.w3.org/2000/svg';

export const project = (lon, lat) => [
  (lon + 180) / 360 * MAP_W,
  (90 - lat) / 180 * MAP_H
];

const el = (name, attrs) => {
  const n = document.createElementNS(SVGNS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
};

const rad = Math.PI / 180;

/** Great-circle path between two points, as SVG path data.
 *  Split wherever it crosses the antimeridian, so the line wraps instead of
 *  streaking back across the whole map. */
function arcPath(from, to, samples = 72) {
  const la1 = from.lat * rad, lo1 = from.lon * rad;
  const la2 = to.lat * rad,   lo2 = to.lon * rad;

  const d = 2 * Math.asin(Math.sqrt(
    Math.sin((la2 - la1) / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2
  ));
  if (!d) return '';

  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const a = Math.sin((1 - f) * d) / Math.sin(d);
    const b = Math.sin(f * d) / Math.sin(d);
    const x = a * Math.cos(la1) * Math.cos(lo1) + b * Math.cos(la2) * Math.cos(lo2);
    const y = a * Math.cos(la1) * Math.sin(lo1) + b * Math.cos(la2) * Math.sin(lo2);
    const z = a * Math.sin(la1) + b * Math.sin(la2);
    pts.push([
      Math.atan2(y, x) / rad,
      Math.atan2(z, Math.hypot(x, y)) / rad
    ]);
  }

  let out = '', prevLon = null, open = false;
  for (const [lon, lat] of pts) {
    const jump = prevLon !== null && Math.abs(lon - prevLon) > 180;
    const [x, y] = project(lon, lat);
    out += (jump || !open ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    open = true;
    prevLon = lon;
  }
  return out;
}

export class WorldMap {
  /**
   * @param {HTMLElement} box      positioned container
   * @param {object} opts  { hub, onSelect, onHover }
   */
  constructor(box, opts) {
    this.box = box;
    this.opts = opts;
    this.hub = opts.hub;
    this.pins = new Map();        // airport code -> { g, circle, label, dest }
    this.selected = null;

    // Set before any marker is drawn: the label-density pass reads it.
    this.view = { x: 0, y: 0, w: MAP_W, h: MAP_H };

    const svg = el('svg', {
      id: 'map',
      viewBox: `0 0 ${MAP_W} ${MAP_H}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'World map of Spontaneous Escapes destinations'
    });
    this.svg = svg;

    const root = el('g', {});
    this.root = root;
    svg.appendChild(root);

    root.appendChild(el('path', { class: 'land', d: LAND_PATH }));

    this.arcLayer = el('g', {});
    this.pinLayer = el('g', {});
    this.hubLayer = el('g', {});
    root.append(this.arcLayer, this.pinLayer, this.hubLayer);

    // Singapore sits in its own counter-scaled group, like the pins, so it
    // stays a fixed size on screen instead of swelling as you zoom.
    const [hx, hy] = project(this.hub.lon, this.hub.lat);
    this.hubGroup = el('g', {});
    this.hubGroup.appendChild(el('circle', { class: 'hub', cx: 0, cy: 0, r: 4 }));
    const hl = el('text', { class: 'hublabel', x: 0, y: 14, 'text-anchor': 'middle' });
    hl.textContent = 'SIN';
    this.hubGroup.appendChild(hl);
    this.hubLayer.appendChild(this.hubGroup);
    this.hubAt = [hx, hy];

    box.appendChild(svg);

    this.tip = document.createElement('div');
    this.tip.className = 'tip';
    box.appendChild(this.tip);

    this.#controls();
    this.#panZoom();
  }

  /**
   * Draw one marker per destination.
   *
   * Each pin is a group translated to its map position and counter-scaled by
   * the current zoom, with its circle and label drawn at the origin in screen
   * units. Sizing the circle in map units instead would make it balloon as
   * you zoom in, since the viewBox shrinks around it.
   */
  setDestinations(dests) {
    this.pinLayer.textContent = '';
    this.pins.clear();

    for (const dest of dests) {
      const [x, y] = project(dest.lon, dest.lat);
      const g = el('g', { class: 'pin', tabindex: '0', role: 'button' });

      const c = el('circle', { cx: 0, cy: 0, r: 4 });
      const t = el('text', { class: 'pinlabel', x: 0, y: -8, 'text-anchor': 'middle' });
      t.textContent = dest.code;
      g.append(c, t);

      const pin = { g, circle: c, label: t, dest, x, y, r: 4, tip: dest.city };

      g.addEventListener('pointerenter', () => this.#showTip(x, y, pin.tip));
      g.addEventListener('pointerleave', () => this.tip.classList.remove('on'));
      g.addEventListener('click', e => { e.stopPropagation(); this.select(dest.code); });
      g.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.select(dest.code); }
      });

      this.pins.set(dest.code, pin);
      this.pinLayer.appendChild(g);
    }

    this.#rescale(true);
  }

  /**
   * Show only the destinations in `groups`, styled from the routes that
   * survived the filter rather than from every route the destination has —
   * otherwise a Business-only filter would still colour a city by an Economy
   * fare you had just filtered out.
   *
   * @param {Map<string, Array>} groups  airport code -> matching routes
   * @param {(routes: Array) => {cabin: string, r: number, tip: string}} info
   */
  update(groups, info) {
    const live = [];

    for (const [code, pin] of this.pins) {
      const routes = groups.get(code);
      if (!routes || !routes.length) {
        pin.g.classList.add('hidden');
        continue;
      }
      const meta = info(routes);
      pin.g.classList.remove('hidden');
      pin.g.setAttribute('class', 'pin cab-' + meta.cabin
        + (code === this.selected ? ' sel' : ''));
      pin.g.setAttribute('aria-label', meta.tip);
      pin.r = meta.r;
      pin.tip = meta.tip;
      pin.circle.setAttribute('r', String(meta.r));
      pin.label.setAttribute('y', String(-meta.r - 4));
      live.push(pin);
    }

    // Bigger markers first in document order, so smaller ones draw on top and
    // stay clickable where they overlap.
    live.sort((a, b) => b.r - a.r);
    for (const pin of live) this.pinLayer.appendChild(pin.g);

    this.liveCount = live.length;
    this.#rescale(true);
  }

  select(code) {
    this.selected = code;
    for (const [c, pin] of this.pins) pin.g.classList.toggle('sel', c === code);
    this.opts.onSelect?.(code);
    this.#rescale();
  }

  clearSelection() {
    this.selected = null;
    for (const pin of this.pins.values()) pin.g.classList.remove('sel');
    this.drawArcs([]);
    this.#rescale();
  }

  /** @param {Array<{from,to,dir}>} legs */
  drawArcs(legs) {
    this.arcLayer.textContent = '';
    for (const leg of legs) {
      const d = arcPath(leg.from, leg.to);
      if (d) this.arcLayer.appendChild(el('path', { class: 'arc ' + leg.dir, d }));
    }
  }

  /**
   * Keep every marker the same size on screen whatever the zoom, and show
   * airport codes only when there is room for them.
   *
   * Runs on each view change but does nothing unless the zoom actually moved,
   * so panning does not touch a hundred transforms per frame.
   */
  #rescale(force = false) {
    if (!this.view) return;

    const k = this.scale;
    const zoomChanged = force || this.lastScale === undefined
      || Math.abs(k - this.lastScale) > 0.001;
    this.lastScale = k;

    if (zoomChanged && this.hubGroup) {
      this.hubGroup.setAttribute('transform',
        `translate(${this.hubAt[0].toFixed(2)} ${this.hubAt[1].toFixed(2)}) scale(${(1 / k).toFixed(4)})`);
    }

    const roomy = k >= 1.9 || (this.liveCount ?? this.pins.size) <= 16;

    for (const pin of this.pins.values()) {
      if (zoomChanged) {
        pin.g.setAttribute('transform',
          `translate(${pin.x.toFixed(2)} ${pin.y.toFixed(2)}) scale(${(1 / k).toFixed(4)})`);
      }
      const show = !pin.g.classList.contains('hidden')
        && (roomy || pin.g.classList.contains('sel'));
      pin.label.style.display = show ? '' : 'none';
    }
  }

  #showTip(x, y, text) {
    const r = this.svg.getBoundingClientRect();
    const vb = this.view;
    const px = (x - vb.x) / vb.w, py = (y - vb.y) / vb.h;
    // account for xMidYMid meet letterboxing
    const sc = Math.min(r.width / vb.w, r.height / vb.h);
    const dw = vb.w * sc, dh = vb.h * sc;
    const ox = (r.width - dw) / 2, oy = (r.height - dh) / 2;
    this.tip.textContent = text;
    this.tip.style.left = (ox + px * dw) + 'px';
    this.tip.style.top = (oy + py * dh) + 'px';
    this.tip.classList.add('on');
  }

  // ---- view -------------------------------------------------------------

  get scale() { return MAP_W / this.view.w; }

  setView(x, y, w, h) {
    const r = this.svg.getBoundingClientRect();
    const aspect = (r.width && r.height) ? r.width / r.height : 2.4;
    // Widen or heighten the box so nothing is cropped by `meet`, growing it
    // about its centre so the fitted content stays centred in the frame.
    if (w / h < aspect) { const nw = h * aspect; x -= (nw - w) / 2; w = nw; }
    else                { const nh = w / aspect; y -= (nh - h) / 2; h = nh; }
    this.view = { x, y, w, h };
    this.svg.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
    this.#rescale();
  }

  /** Fit a lon/lat bounding box, with padding in degrees. */
  fit(points, padDeg = 9) {
    if (!points.length) return this.reset();
    let minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
    for (const p of points) {
      minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon);
      minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    }
    const [x1, y2] = project(minLon - padDeg, minLat - padDeg);
    const [x2, y1] = project(maxLon + padDeg, maxLat + padDeg);
    this.setView(x1, y1, Math.max(x2 - x1, 40), Math.max(y2 - y1, 20));
  }

  reset() { this.fit(this.home, 9); }

  setHome(points) { this.home = points; }

  zoomBy(k, cx, cy) {
    const v = this.view;
    const px = cx ?? (v.x + v.w / 2);
    const py = cy ?? (v.y + v.h / 2);
    let w = v.w / k, h = v.h / k;
    w = Math.min(Math.max(w, MAP_W / 26), MAP_W * 1.1);
    h = w * (v.h / v.w);
    this.setView(px - (px - v.x) * (w / v.w), py - (py - v.y) * (h / v.h), w, h);
  }

  /** client px -> map units */
  #toMap(clientX, clientY) {
    const r = this.svg.getBoundingClientRect();
    const v = this.view;
    const sc = Math.min(r.width / v.w, r.height / v.h);
    const dw = v.w * sc, dh = v.h * sc;
    const ox = (r.width - dw) / 2, oy = (r.height - dh) / 2;
    return [
      v.x + (clientX - r.left - ox) / sc,
      v.y + (clientY - r.top - oy) / sc
    ];
  }

  #controls() {
    const bar = document.createElement('div');
    bar.className = 'mapctl';
    const mk = (label, title, fn, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      if (cls) b.className = cls;
      b.addEventListener('click', fn);
      return b;
    };
    bar.append(
      mk('+', 'Zoom in', () => this.zoomBy(1.5)),
      mk('\u2212', 'Zoom out', () => this.zoomBy(1 / 1.5)),
      mk('Fit', 'Fit all destinations', () => this.reset(), 'wide')
    );
    this.box.appendChild(bar);
  }

  #panZoom() {
    const svg = this.svg;
    let drag = null;

    svg.addEventListener('pointerdown', e => {
      if (e.target.closest('.pin')) return;
      drag = { id: e.pointerId, cx: e.clientX, cy: e.clientY, v: { ...this.view } };
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('dragging');
    });

    // The view's size is fixed while dragging, so one pixel-to-map scale holds
    // for the whole gesture and the grabbed point stays under the cursor.
    svg.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = svg.getBoundingClientRect();
      const sc = Math.min(r.width / drag.v.w, r.height / drag.v.h);
      this.setView(
        drag.v.x - (e.clientX - drag.cx) / sc,
        drag.v.y - (e.clientY - drag.cy) / sc,
        drag.v.w, drag.v.h
      );
    });

    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      svg.classList.remove('dragging');
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);

    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const [mx, my] = this.#toMap(e.clientX, e.clientY);
      this.zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, mx, my);
    }, { passive: false });

    let moved = 0;
    svg.addEventListener('pointerdown', e => { moved = 0; this._px = e.clientX; this._py = e.clientY; });
    svg.addEventListener('pointermove', e => {
      if (drag) moved = Math.max(moved, Math.hypot(e.clientX - this._px, e.clientY - this._py));
    });
    svg.addEventListener('click', e => {
      if (moved < 4 && !e.target.closest('.pin')) this.opts.onBlank?.();
    });

    addEventListener('resize', () => {
      const v = this.view;
      this.setView(v.x, v.y, v.w, v.h);
    });
  }
}
