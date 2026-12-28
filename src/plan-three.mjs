// Faces and Places — 3D stacked-floor view in the brand palette. Loaded only when the 3D view opens.
import * as T from 'three';
import {OrbitControls} from 'three/addons/OrbitControls.js';

const C = {paper: 0xF7F7FA, paper2: 0xEEEEF3, white: 0xFFFFFF, ink: 0x121212, muted: 0x5B5B66, line: 0xE3E3EA, clay: 0xFC5200, gold: 0xB08A3E};
const GAP = 175;

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}

export class PlanThree {
  constructor(host, {palette} = {}) { this.host = host; this.palette = palette || {}; this.isolate = null; this.labels = true; }
  mount(b, r, {current} = {}) {
    this.dispose();
    this.b = b; this.r = r;
    const w = this.host.clientWidth || 600, h = this.host.clientHeight || 420;
    const renderer = this.renderer = new T.WebGLRenderer({antialias: true, alpha: false, powerPreference: 'low-power'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', '3D model of the building with your route. Use the buttons to rotate, zoom or show one floor. The floor plan view gives the same information in an accessible form.');
    this.host.replaceChildren(renderer.domElement);
    const scene = this.scene = new T.Scene();
    scene.background = new T.Color(this.palette.bg ?? C.paper);
    const camera = this.camera = new T.PerspectiveCamera(36, w / h, 1, 5000);
    const controls = this.controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false; controls.maxPolarAngle = Math.PI * .47; controls.minDistance = 220; controls.maxDistance = 2200;
    scene.add(new T.HemisphereLight(0xffffff, 0xd8d2c6, 2.1));
    const sun = new T.DirectionalLight(0xffffff, 1.4); sun.position.set(-300, 900, 500); scene.add(sun);
    this.build();
    this.home();
    this.render = () => renderer.render(scene, camera);
    controls.addEventListener('change', this.render);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.host);
    this.setCurrent(current);
    this.render();
  }
  idx(id) { return this.b.floors.findIndex(f => f.id === id); }
  build() {
    const b = this.b, scene = this.scene;
    if (this.root) { scene.remove(this.root); this.disposeObject(this.root); }
    const root = this.root = new T.Group(); scene.add(root);
    const mats = this.mats = {
      slab: new T.MeshStandardMaterial({color: C.white, roughness: .95}),
      slabSide: new T.MeshStandardMaterial({color: C.paper2, roughness: 1}),
      wall: new T.MeshStandardMaterial({color: C.paper, roughness: 1, transparent: true, opacity: .92}),
      room: new T.MeshStandardMaterial({color: C.paper2, roughness: 1}),
      quiet: new T.MeshStandardMaterial({color: 0xEFE6D2, roughness: 1}),
      edge: new T.LineBasicMaterial({color: C.ink, transparent: true, opacity: .55}),
      route: new T.MeshBasicMaterial({color: C.clay}),
      glow: new T.MeshBasicMaterial({color: C.clay, transparent: true, opacity: .18, depthWrite: false}),
      pin: new T.MeshStandardMaterial({color: C.clay, roughness: .6}),
      start: new T.MeshStandardMaterial({color: C.ink, roughness: .6}),
      gold: new T.MeshStandardMaterial({color: C.gold, roughness: .5})
    };
    const bounds = {x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity};
    for (const f of b.floors) for (const rm of f.rooms || []) { bounds.x0 = Math.min(bounds.x0, rm.x); bounds.z0 = Math.min(bounds.z0, rm.y); bounds.x1 = Math.max(bounds.x1, rm.x + rm.w); bounds.z1 = Math.max(bounds.z1, rm.y + rm.h); }
    if (!Number.isFinite(bounds.x0)) Object.assign(bounds, {x0: 0, z0: 0, x1: 600, z1: 420});
    this.center = new T.Vector3((bounds.x0 + bounds.x1) / 2, (b.floors.length - 1) * GAP / 2, (bounds.z0 + bounds.z1) / 2);
    const W = bounds.x1 - bounds.x0 + 30, D = bounds.z1 - bounds.z0 + 30;
    this.floorGroups = new Map();
    for (const f of b.floors) {
      const g = new T.Group(); g.position.y = this.idx(f.id) * GAP; root.add(g); this.floorGroups.set(f.id, g);
      const slab = new T.Mesh(new T.BoxGeometry(W, 6, D), [mats.slabSide, mats.slabSide, mats.slab, mats.slabSide, mats.slabSide, mats.slabSide]);
      slab.position.set(this.center.x, -3, this.center.z); g.add(slab);
      g.add(this.edges(slab));
      for (const rm of f.rooms || []) {
        const floorMat = /quiet/i.test(rm.name) ? mats.quiet : mats.room;
        const tile = new T.Mesh(new T.BoxGeometry(rm.w - 4, 1.5, rm.h - 4), floorMat); tile.position.set(rm.x + rm.w / 2, .8, rm.y + rm.h / 2); g.add(tile);
        const H = 26, t = 2.2;
        for (const [x, z, w, d] of [[rm.x + rm.w / 2, rm.y, rm.w, t], [rm.x + rm.w / 2, rm.y + rm.h, rm.w, t], [rm.x, rm.y + rm.h / 2, t, rm.h], [rm.x + rm.w, rm.y + rm.h / 2, t, rm.h]]) {
          const wall = new T.Mesh(new T.BoxGeometry(w, H, d), mats.wall); wall.position.set(x, H / 2, z); g.add(wall); g.add(this.edges(wall));
        }
        if (this.labels) { const s = this.label(rm.name); s.material.depthTest = true; s.position.set(rm.x + rm.w / 2, 34, rm.y + rm.h / 2); g.add(s); }
      }
      const fl = this.label(f.name, true); fl.material.depthTest = false; fl.position.set(bounds.x0 - 70, 4, bounds.z1 - 20); g.add(fl);
    }
    // Route tube across floors (vertical segments for lifts and stairs)
    this.routeGroup = new T.Group(); root.add(this.routeGroup);
    this.buildRoute();
  }
  edges(mesh) { const e = new T.LineSegments(new T.EdgesGeometry(mesh.geometry), this.mats.edge); e.position.copy(mesh.position); return e; }
  pos(n, lift = 10) { return new T.Vector3(n.x, (this.isolate ? 0 : this.idx(n.floor) * GAP) + lift, n.y); }
  buildRoute() {
    const g = this.routeGroup, r = this.r, b = this.b;
    g.children.slice().forEach(c => { g.remove(c); this.disposeObject(c); });
    if (!r) return;
    const ns = new Map(b.nodes.map(n => [n.id, n]));
    if (this.isolate) {
      // Only draw segments on the isolated floor
      for (let i = 0; i < r.path.length - 1; i++) {
        const a = ns.get(r.path[i]), z = ns.get(r.path[i + 1]);
        if (a.floor === this.isolate && z.floor === this.isolate) this.segment(g, this.pos(a), this.pos(z));
      }
    } else {
      for (let i = 0; i < r.path.length - 1; i++) this.segment(g, this.pos(ns.get(r.path[i])), this.pos(ns.get(r.path[i + 1])));
    }
    const start = ns.get(r.path[0]), end = ns.get(r.path.at(-1));
    if (!this.isolate || start.floor === this.isolate) { const s = new T.Mesh(new T.CylinderGeometry(7, 7, 3, 24), this.mats.start); s.position.copy(this.pos(start, 2)); g.add(s); }
    if (!this.isolate || end.floor === this.isolate) {
      const pin = new T.Mesh(new T.ConeGeometry(8, 22, 24), this.mats.pin); pin.rotation.x = Math.PI; pin.position.copy(this.pos(end, 30)); g.add(pin);
      const ball = new T.Mesh(new T.SphereGeometry(9, 24, 16), this.mats.pin); ball.position.copy(this.pos(end, 44)); g.add(ball);
    }
    this.cursor = new T.Mesh(new T.SphereGeometry(6, 20, 14), this.mats.gold); this.cursor.visible = false; g.add(this.cursor);
  }
  segment(g, a, z) {
    const len = a.distanceTo(z); if (!len) return;
    const mid = a.clone().add(z).multiplyScalar(.5), dir = z.clone().sub(a).normalize(), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
    for (const [rad, mat] of [[8, this.mats.glow], [3.2, this.mats.route]]) {
      const m = new T.Mesh(new T.CylinderGeometry(rad, rad, len, 16, 1, false), mat); m.position.copy(mid); m.quaternion.copy(q); g.add(m);
      const j = new T.Mesh(new T.SphereGeometry(rad, 16, 10), mat); j.position.copy(z); g.add(j);
    }
  }
  label(text, big = false) {
    const c = document.createElement('canvas'), dpr = 2, fs = big ? 30 : 24;
    const ctx = c.getContext('2d'); ctx.font = `${big ? '700 ' : '600 '}${fs}px "Inter Tight", system-ui, sans-serif`;
    const w = Math.ceil(ctx.measureText(text).width) + 28; c.width = w * dpr; c.height = (fs + 18) * dpr;
    ctx.scale(dpr, dpr); ctx.font = `${big ? '700 ' : '600 '}${fs}px "Inter Tight", system-ui, sans-serif`;
    if (!big) { ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.beginPath(); ctx.roundRect(0, 0, w, fs + 18, 10); ctx.fill(); }
    ctx.fillStyle = big ? '#FC5200' : '#121212'; ctx.textBaseline = 'middle'; ctx.fillText(text, 14, (fs + 18) / 2 + 1);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({map: tex, depthTest: big, transparent: true}));
    const k = big ? .9 : .62; s.scale.set(w * k, (fs + 18) * k, 1); s.renderOrder = 5; return s;
  }
  setCurrent(i) {
    if (!this.cursor || !this.r || i == null) { if (this.cursor) this.cursor.visible = false; this.render?.(); return; }
    this.current = i; this.render?.();
  }
  setCursorNode(n) {
    if (!this.cursor) return;
    if (!n || (this.isolate && n.floor !== this.isolate)) { this.cursor.visible = false; } else { this.cursor.visible = true; this.cursor.position.copy(this.pos(n, 18)); }
    this.render?.();
  }
  setIsolate(floorId) {
    this.isolate = floorId || null;
    for (const [id, g] of this.floorGroups || []) { g.visible = !this.isolate || id === this.isolate; g.position.y = this.isolate ? 0 : this.idx(id) * GAP; }
    this.buildRoute();
    if (this.isolate) { const y = 0; this.controls.target.set(this.center.x, y, this.center.z); }
    else this.controls.target.copy(this.center);
    this.controls.update(); this.render();
  }
  home() {
    const c = this.center; this.controls.target.copy(c);
    this.camera.position.set(c.x - 560, c.y + 640, c.z + 820); this.controls.update();
  }
  adjust(action) {
    if (!this.camera) return;
    const t = this.controls.target, d = this.camera.position.clone().sub(t);
    if (action === 'in' || action === 'out') d.multiplyScalar(action === 'in' ? .8 : 1.25);
    else if (action === 'left' || action === 'right') { const a = action === 'left' ? -.3 : .3, x = d.x * Math.cos(a) - d.z * Math.sin(a); d.z = d.x * Math.sin(a) + d.z * Math.cos(a); d.x = x; }
    else if (action === 'home') { this.home(); this.render(); return; }
    const len = d.length(); if (len < this.controls.minDistance || len > this.controls.maxDistance) d.setLength(Math.min(Math.max(len, this.controls.minDistance), this.controls.maxDistance));
    this.camera.position.copy(t).add(d); this.controls.update(); this.render();
  }
  resize() {
    if (!this.renderer) return;
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h); this.render();
  }
  disposeObject(o) {
    o.traverse?.(x => {
      x.geometry?.dispose();
      const ms = Array.isArray(x.material) ? x.material : x.material ? [x.material] : [];
      for (const m of ms) { m.map?.dispose(); if (!Object.values(this.mats || {}).includes(m)) m.dispose(); }
    });
  }
  dispose() {
    this.ro?.disconnect(); this.ro = null;
    if (this.controls) { this.controls.removeEventListener('change', this.render); this.controls.dispose(); }
    if (this.scene) { this.disposeObject(this.scene); for (const m of Object.values(this.mats || {})) m.dispose(); }
    if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss?.(); this.renderer.domElement.remove(); }
    this.renderer = this.scene = this.camera = this.controls = this.root = null; this.mats = null;
  }
}
