/* Places & Faces — 360° walk (Pannellum, MIT). Photos: Hillyfield Productions, 2 December 2026. People blurred. */
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/tour\.js.*$/, '') : '';
  const wix = id => 'https://static.wixstatic.com/media/' + id + '/v1/fit/w_4096,h_2048,q_85/pano.jpg';
  const local = name => BASE + 'assets/pano/' + name + '.jpg';
  const link = (pitch, yaw, sceneId, text) => ({pitch, yaw, type: 'scene', sceneId, text, cssClass: 'pf-hot pf-go'});
  const info = (pitch, yaw, text) => ({pitch, yaw, type: 'info', text, cssClass: 'pf-hot pf-info'});

  const SCENES = [
    {id: 'outside', chip: 'The street', title: 'The street', panorama: wix('b78ffe_2332951ddd6d4c9a940d315d1c67eed2~mv2.jpg'), yaw: -6, pitch: 2,
      note: 'The street outside. The clinic is the white and blue building ahead.',
      hotSpots: [link(-2, -6, 'entrance', 'Walk to the entrance')]},
    {id: 'entrance', chip: 'The entrance', title: 'The entrance', panorama: wix('b78ffe_34de3aeec5024f68b03fe6e273a14ba6~mv2.jpg'), yaw: 3, pitch: 0,
      note: 'The front of the building. The glass doors lead into the lobby, with level paving up to the door.',
      hotSpots: [link(-6, 3, 'lobby', 'Go in through the glass doors'), link(-8, -140, 'outside', 'Back to the street')]},
    {id: 'lobby', chip: 'The lobby', title: 'The lobby', panorama: wix('b78ffe_f2b27e6f167f437a9eef381896dfa54d~mv2.jpg'), yaw: -9, pitch: 0,
      note: 'Inside the lobby. The lift is straight ahead, the stairs are on the left and the pharmacy door is beside the lift.',
      hotSpots: [link(-6, -9, 'lobby-lift', 'Walk to the lift'), info(0, -102, 'Stairs, with handrail'), info(2, -36, 'Pharmacy'), link(-10, -170, 'entrance', 'Back to the entrance')]},
    {id: 'lobby-lift', chip: 'By the lift', title: 'By the lift', panorama: local('lobby-lift'), yaw: 30, pitch: -4,
      note: 'Standing by the lift. The pharmacy door is in front of you, the stairs are on your left and the lift is on your right, beside the "First Floor" sign.',
      hotSpots: [link(-12, 67, 'lift-open', 'Call the lift'), info(-10, -8, "O'Dwyers Pharmacy"), info(2, -61, 'Stairs to the first floor'), link(-4, -91, 'entrance', 'Back to the front door')]},
    {id: 'lift-open', chip: 'Lift doors open', title: 'Lift doors open', panorama: local('lift-open'), yaw: -25, pitch: -4,
      note: 'The lift doors are open. There is a mat at the door and the lift floor is level with the lobby.',
      hotSpots: [link(-10, -25, 'in-lift', 'Step into the lift'), info(-12, -145, 'Pharmacy'), info(0, 134, 'Stairs')]},
    {id: 'in-lift', chip: 'In the lift', title: 'In the lift', panorama: local('in-lift'), yaw: -30, pitch: -4,
      note: 'Inside the lift. The buttons are on the panel to your left, with handrails on the walls. Press 1 for the first floor.',
      hotSpots: [info(-14, -78, 'Lift buttons: press 1 for the first floor'), link(-10, 3, 'first-floor', 'Step out on the first floor')]},
    {id: 'first-floor', chip: 'First floor', title: 'First floor landing', panorama: local('first-floor'), yaw: 0, pitch: -2,
      note: "The first-floor landing. The practice directory is on the wall beside the lift. Go straight ahead through the doorway for reception.",
      hotSpots: [link(-10, 10, 'corridor', 'Through to reception'), info(-1, -24, 'Practice directory'), info(-4, 100, 'Stairs'), link(-8, -91, 'in-lift', 'Back into the lift')]},
    {id: 'corridor', chip: 'Corridor', title: 'Corridor to reception', panorama: local('corridor'), yaw: 0, pitch: -2,
      note: 'A short corridor. Reception is through the open doorway straight ahead.',
      hotSpots: [link(-7, 2, 'reception', 'Go through to reception')]},
    {id: 'reception', chip: 'Reception', title: 'Reception and waiting area', panorama: local('reception'), yaw: 60, pitch: -4,
      note: 'Reception is the wooden desk on your right; check in there. The waiting area is behind you on the left, and the corridor ahead leads to the consultation rooms.',
      hotSpots: [info(-12, 126, 'Reception desk: check in here'), info(-6, -169, 'Waiting area'), info(0, -5, 'Corridor to the consultation rooms'), info(2, 87, 'Waiting room sign')]}
  ];

  const config = {default: {firstScene: 'outside', sceneFadeDuration: 900, autoLoad: true, showControls: true, compass: false, keyboardZoom: true, hfov: 105, minHfov: 50, maxHfov: 120}, scenes: {}};
  for (const s of SCENES) config.scenes[s.id] = {title: s.title, panorama: s.panorama, yaw: s.yaw, pitch: s.pitch, hotSpots: s.hotSpots};

  const start = document.getElementById('panoStart');
  const rooms = document.querySelector('.pano-rooms');
  const note = document.getElementById('panoNote');
  if (!start || !rooms) return;
  rooms.replaceChildren(...SCENES.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.dataset.scene = s.id;
    b.setAttribute('aria-pressed', String(i === 0));
    b.textContent = (i + 1) + '. ' + s.chip;
    return b;
  }));
  const chips = [...rooms.querySelectorAll('.chip')];
  let viewer = null;
  const mark = id => {
    chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.scene === id)));
    const s = SCENES.find(x => x.id === id); if (s && note) note.textContent = s.note;
  };
  const boot = scene => {
    if (viewer) { viewer.loadScene(scene); return; }
    if (!window.pannellum) { note.textContent = 'The 360° viewer is still loading. Please try again in a moment.'; return; }
    config.default.firstScene = scene;
    viewer = pannellum.viewer('pano', config);
    viewer.on('scenechange', mark);
    viewer.on('error', () => { note.textContent = 'The 360° photo could not load. Check your connection and try again.'; });
    start.hidden = true;
    mark(scene);
  };
  // The 360° walk. Where the page holds it as a pop-up (.look-pop), a step opens it over the page;
  // otherwise the page scrolls to it. Either way the keyboard goes to the 360° view.
  const look = document.getElementById('look-around'), closeBtn = document.getElementById('lookClose');
  const pop = !!(look && look.classList.contains('look-pop'));
  let opener = null;
  const focusPano = () => { const pano = document.getElementById('pano'); if (pano && viewer) { if (!pano.hasAttribute('tabindex')) pano.tabIndex = 0; pano.focus({preventScroll: true}); } };
  const closeWalk = () => {
    if (!pop || look.hidden) return;
    look.hidden = true; document.documentElement.classList.remove('look-open');
    if (opener) opener.focus({preventScroll: true});
  };
  const openWalk = (scene, from) => {
    if (!pop) { boot(scene); look && look.scrollIntoView({block: 'start'}); focusPano(); return; }
    opener = from || null;
    look.hidden = false; document.documentElement.classList.add('look-open');
    boot(scene);
    if (viewer && viewer.resize) viewer.resize();
    focusPano();
  };
  if (pop) {
    if (closeBtn) closeBtn.addEventListener('click', closeWalk);
    look.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeWalk(); } });
    look.addEventListener('click', e => { if (e.target === look) closeWalk(); });
    document.querySelectorAll('a[href="#look-around"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); openWalk('outside', a); }));
  }

  // The way in: scroll story of flat stills cut from the same 360° photos. Each step opens the walk at that space.
  const shot = document.getElementById('wayinShot'), rail = document.getElementById('wayinRail'), steps = document.getElementById('wayinSteps'), where = document.getElementById('wayinWhere');
  if (shot && rail && steps && where) {
    const last = SCENES.length - 1;
    SCENES.forEach((s, i) => {
      const img = new Image(); img.src = BASE + 'assets/pano/still-' + s.id + '.jpg'; img.alt = ''; img.loading = i < 2 ? 'eager' : 'lazy'; if (!i) img.className = 'on';
      shot.insertBefore(img, where);
      rail.appendChild(document.createElement('i'));
      const li = document.createElement('li'); li.dataset.i = i;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = 'STEP ' + (i + 1) + ' OF ' + SCENES.length;
      const h = document.createElement('h3'); h.textContent = s.title;
      const p = document.createElement('p'); p.textContent = s.note;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'wayin-btn' + (i === last ? ' go' : '');
      b.textContent = i === last ? 'Start the 360° walk' : 'Look around here in 360°';
      b.addEventListener('click', () => {
        openWalk(i === last ? 'outside' : s.id, b);
      });
      li.append(n, h, p, b); steps.appendChild(li);
    });
    const imgs = [...shot.querySelectorAll('img')], bars = [...rail.children], cards = [...steps.children];
    const show = i => {
      imgs.forEach((m, k) => m.classList.toggle('on', k === i));
      bars.forEach((x, k) => { x.classList.toggle('done', k < i); x.classList.toggle('now', k === i); });
      cards.forEach((c, k) => c.classList.toggle('now', k === i));
      where.textContent = (i + 1) + '. ' + SCENES[i].title;
    };
    show(0);
    // The active step is the one whose middle is nearest a line 60% down the window. Measured on scroll, so it does not depend on observer margins.
    let cur = 0, tick = false;
    const pick = () => {
      tick = false;
      const line = window.innerHeight * 0.6; let best = 0, gap = Infinity;
      cards.forEach((c, k) => { const r = c.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - line); if (d < gap) { gap = d; best = k; } });
      if (best !== cur) { cur = best; show(best); }
    };
    const queue = () => { if (!tick) { tick = true; requestAnimationFrame(pick); } };
    addEventListener('scroll', queue, {passive: true}); addEventListener('resize', queue);
  }

  start.addEventListener('click', () => boot('outside'));
  chips.forEach(c => c.addEventListener('click', () => boot(c.dataset.scene)));
})();
