/* Awards page: a scroll-driven walk through a rendered museum, and an object
   view with a loupe. All award text lives in pages/awards.html, so without this
   script the page is still complete. Nav toggle and footer year: home.js. */

(function () {
	'use strict';

	const root = document.documentElement;
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	const base = '../assets/awards/exhibition/';

	/* ── Object view ────────────────────────────────────────── */
	const dialog = document.getElementById('aw-obj');
	const wrap = dialog.querySelector('.aw-lens-wrap');
	const picture = wrap.querySelector('img');
	const lens = wrap.querySelector('.aw-lens');
	const caption = dialog.querySelector('figcaption');
	const thumbs = dialog.querySelector('.aw-thumbs');
	const body = dialog.querySelector('.aw-obj-body');
	const ZOOM = 2.6;

	function show(link) {
		picture.src = link.href;
		picture.alt = link.dataset.alt;
		caption.textContent = link.textContent;
		lens.classList.remove('on');
		lens.style.backgroundImage = 'url("' + link.href + '")';
		wrap.classList.toggle('is-bare', 'bare' in link.dataset);
		thumbs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.src === link.href)));
	}

	function open(id, index, from) {
		const entry = document.getElementById('award-' + id);
		if (!entry) return;
		const objects = Array.from(entry.querySelectorAll('.aw-objects a'));
		const reserved = entry.querySelector('.aw-reserved');
		const text = entry.querySelector('.aw-body').cloneNode(true);
		text.querySelectorAll('.aw-objects, .aw-reserved').forEach((el) => el.remove());
		dialog.querySelector('#aw-obj-name').textContent = entry.querySelector('summary span').textContent;
		body.replaceChildren(...text.children);

		thumbs.replaceChildren();
		if (objects.length > 1) {
			objects.forEach((link) => {
				const b = document.createElement('button');
				const im = new Image();
				b.type = 'button';
				b.dataset.src = link.href;
				b.setAttribute('aria-label', link.textContent);
				im.alt = '';
				im.src = link.href;
				b.append(im);
				b.addEventListener('click', () => show(link));
				thumbs.append(b);
			});
		}
		if (reserved) thumbs.append(reserved.cloneNode(true));

		dialog.classList.toggle('no-image', !objects.length);
		if (objects.length) show(objects[index] || objects[0]);
		root.classList.add('is-inspecting');
		dialog.showModal();
		dialog.scrollTop = 0;
		if (from && objects.length && !calm.matches) lift(from);
	}

	/* the object travels from the wall to the hand */
	function lift(from) {
		const f = from.getBoundingClientRect();
		const t = picture.getBoundingClientRect();
		if (!f.width || !t.width) return;
		const dx = f.left + f.width / 2 - t.left - t.width / 2;
		const dy = f.top + f.height / 2 - t.top - t.height / 2;
		wrap.animate(
			[{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + f.width / t.width + ')' }, { transform: 'none' }],
			{ duration: 700, easing: 'cubic-bezier(.2,.75,.2,1)' }
		);
	}

	function loupe(e) {
		const r = picture.getBoundingClientRect();
		const x = e.clientX - r.left;
		const y = e.clientY - r.top;
		const on = x > 0 && y > 0 && x < r.width && y < r.height;
		lens.classList.toggle('on', on);
		if (!on) return;
		const half = lens.offsetWidth / 2;
		lens.style.transform = 'translate(' + (x - half) + 'px,' + (y - half) + 'px)';
		lens.style.backgroundSize = r.width * ZOOM + 'px ' + r.height * ZOOM + 'px';
		/* background-position starts inside the border */
		const inner = lens.clientWidth / 2;
		lens.style.backgroundPosition = inner - x * ZOOM + 'px ' + (inner - y * ZOOM) + 'px';
	}

	wrap.addEventListener('pointermove', loupe);
	wrap.addEventListener('pointerdown', loupe);
	wrap.addEventListener('pointerleave', () => lens.classList.remove('on'));
	dialog.addEventListener('close', () => root.classList.remove('is-inspecting'));
	dialog.querySelector('.aw-obj-close').addEventListener('click', () => dialog.close());
	dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
	document.addEventListener('click', (e) => {
		const b = e.target.closest('[data-open]');
		if (b) open(b.dataset.open, Number(b.dataset.k || 0), b.closest('.aw-hots') ? b : null);
	});
	document.querySelectorAll('.aw-entry summary').forEach((s) => {
		s.setAttribute('role', 'button');
		s.setAttribute('aria-haspopup', 'dialog');
		s.addEventListener('click', (e) => {
			e.preventDefault();
			open(s.parentElement.id.replace('award-', ''), 0, null);
		});
	});

	/* ── The walk ───────────────────────────────────────────── */
	const stage = document.getElementById('aw-stage');
	const canvas = stage.querySelector('canvas');
	const cx = canvas.getContext('2d');
	const rooms = Array.from(document.querySelectorAll('.aw-room'));
	const stops = rooms.map((r) => Number(r.dataset.frame));
	const focal = rooms.map((r) => Number(r.dataset.focal));
	const hots = document.querySelectorAll('.aw-hots');
	const way = document.querySelectorAll('.aw-way a');
	const record = document.getElementById('record');
	const COUNT = stops[stops.length - 1] + 1;
	const frames = [];
	const stills = {};
	const small = () => window.innerWidth <= 820;
	const light = Boolean(navigator.connection && navigator.connection.saveData);
	let W = 0, H = 0, cur = 0, goal = 0, key = '', raf = 0, then = 0, seen = -1, fade = 0, flight = 0;
	let mx = 0, my = 0, px = 0, py = 0;

	const name = (n) => String(n).padStart(3, '0') + '.webp';
	const ready = (im) => im && im.complete && im.naturalWidth > 0;

	function load(i) {
		if (frames[i]) return frames[i];
		const im = new Image();
		im.src = base + 'frames/' + name(i);
		im.addEventListener('load', () => { if (Math.abs(i - cur) < 5) redraw(); });
		frames[i] = im;
		return im;
	}
	/* the closest loaded frame at or before f (dir -1), or at or after it (dir 1) */
	function loaded(f, dir) {
		for (let i = dir < 0 ? Math.floor(f) : Math.ceil(f); i >= 0 && i < COUNT; i += dir) if (ready(frames[i])) return i;
		return -1;
	}
	function still(f) {
		if (!stills[f]) {
			stills[f] = new Image();
			stills[f].src = base + 'stills/' + name(f);
			stills[f].addEventListener('load', redraw);
		}
		return ready(stills[f]) ? stills[f] : null;
	}

	/* A pinned room holds its frame; the gap between two rooms is travel. */
	function aim() {
		const y = window.scrollY;
		const vh = window.innerHeight;
		let f = stops[stops.length - 1];
		let room = rooms.length - 1;
		for (let i = 0; i < rooms.length; i++) {
			const end = rooms[i].offsetTop + rooms[i].offsetHeight - vh;
			if (y <= end + 1) { f = stops[i]; room = i; break; }
			if (i === rooms.length - 1) break;
			const next = rooms[i + 1].offsetTop;
			if (y < next - 1) {
				const u = (y - end) / (next - end);
				room = u < .5 ? i : i + 1;
				f = calm.matches || light ? stops[room] : stops[i] + (stops[i + 1] - stops[i]) * u;
				break;
			}
		}
		goal = f;
		if (calm.matches || light) cur = goal;
		rooms.forEach((r, i) => r.classList.toggle('is-still', Math.abs(f - stops[i]) < 3));
		const here = rooms[room];
		hots.forEach((h) => h.classList.toggle('on', Number(h.dataset.room) === room && here.classList.contains('is-still')));
		const top = record.getBoundingClientRect().top;
		root.classList.toggle('is-past', top < vh * .9);
		root.classList.toggle('at-record', top < 60);
		root.dataset.tone = here.dataset.tone || '';
		root.dataset.room = here.id;
		way.forEach((a) => {
			const on = a.hash === '#' + (here.dataset.way || here.id);
			a.classList.toggle('on', on);
			if (on) a.setAttribute('aria-current', 'true');
			else a.removeAttribute('aria-current');
		});
		tick();
	}

	/* object-fit: cover around a focal point, shared by canvas and hotspots */
	function place() {
		let i = 0;
		while (i < stops.length - 2 && cur > stops[i + 1]) i++;
		const u = Math.max(0, Math.min(1, (cur - stops[i]) / (stops[i + 1] - stops[i])));
		const e = u * u * (3 - 2 * u);
		const s = Math.max(W / 16, H / 9) * 1.02;
		const w = 16 * s;
		const h = 9 * s;
		const mix = (at) => at(focal[i]) + (at(focal[i + 1]) - at(focal[i])) * e;
		/* phones center the work; wider screens trim the vista, never the frames hung at the right */
		const x = small() ? Math.max(W - w, Math.min(0, W / 2 - mix((v) => v) * w)) : (W - w) * mix((v) => (v > .7 ? .94 : .5));
		return [x + px * W * .006, (H - h) / 2 + py * H * .006, w, h];
	}
	function paint(im, alpha) {
		const [x, y, w, h] = place();
		const k = canvas.width / W;
		cx.setTransform(k, 0, 0, k, 0, 0);
		cx.globalAlpha = alpha;
		cx.imageSmoothingQuality = 'high';
		cx.drawImage(im, x, y, w, h);
	}
	function draw() {
		/* two neighbouring frames dissolve into each other, so motion has no steps */
		const a = loaded(cur, -1);
		const b = loaded(cur, 1);
		if (a < 0 && b < 0) return;
		const near = a < 0 ? b : b < 0 || cur - a <= b - cur ? a : b;
		if (a >= 0 && b > a && b - a <= 8) {
			paint(frames[a], 1);
			paint(frames[b], (cur - a) / (b - a));
		} else paint(frames[near], 1);
		const f = Math.round(cur);
		const im = stops.includes(f) ? still(f) : null;
		if (im && fade > 0) paint(im, fade * Math.max(0, 1 - Math.abs(cur - f) / .6));
		const [x, y, w, h] = place();
		[['--ix', x], ['--iy', y], ['--iw', w], ['--ih', h]].forEach(([p, v]) => stage.style.setProperty(p, v + 'px'));
		/* decode what comes next before it is needed */
		if (f !== seen) {
			const dir = f < seen ? -1 : 1;
			seen = f;
			for (let i = 1; i < 6; i++) {
				const next = frames[f + i * dir];
				if (ready(next)) next.decode().catch(() => {});
			}
		}
	}
	function redraw() { key = ''; tick(); }
	function tick() { if (!raf) raf = window.requestAnimationFrame(step); }
	function step(now) {
		raf = 0;
		const dt = Math.min(50, now - then || 16);
		then = now;
		const d = goal - cur;
		const jump = calm.matches || light;
		cur += Math.abs(d) < .01 || jump ? d : d * (1 - Math.exp(-dt / 150));
		const a = mx - px;
		const b = my - py;
		const ease = 1 - Math.exp(-dt / 260);
		px += a * ease;
		py += b * ease;
		const rest = Math.abs(goal - cur) < .5 && stops.includes(Math.round(cur)) && ready(stills[Math.round(cur)]);
		if (stops.includes(goal)) still(goal);
		fade = rest ? Math.min(1, jump ? 1 : fade + dt / 320) : 0;
		const k = cur.toFixed(3) + '|' + px.toFixed(3) + '|' + py.toFixed(3) + '|' + fade.toFixed(2);
		if (k !== key) { key = k; draw(); }
		if (cur !== goal || (rest && fade < 1) || Math.abs(a) + Math.abs(b) > .004) tick();
		else then = 0;
	}

	/* ── Gliding: links move the camera instead of jumping ──── */
	function scrollFor(f) {
		for (let i = 0; i < stops.length - 1; i++) {
			const end = rooms[i].offsetTop + rooms[i].offsetHeight - window.innerHeight;
			if (f <= stops[i]) return rooms[i].offsetTop;
			if (f < stops[i + 1]) return end + (rooms[i + 1].offsetTop - end) * (f - stops[i]) / (stops[i + 1] - stops[i]);
		}
		return rooms[rooms.length - 1].offsetTop;
	}
	function land(room) {
		window.scrollTo(0, room.offsetTop);
		window.history.replaceState(null, '', '#' + room.id);
		room.tabIndex = -1;
		room.focus({ preventScroll: true });
	}
	function glide(room) {
		const from = goal;
		const to = Number(room.dataset.frame);
		const time = Math.max(1100, Math.min(6800, Math.abs(to - from) * 56));
		const id = ++flight;
		const path = [];
		for (let i = from; i <= Math.min(to, from + 130); i += 4) path.push(load(Math.round(i / 4) * 4));
		const t0 = window.performance.now();
		let start = 0;
		root.classList.add('is-gliding');
		const move = (now) => {
			if (id !== flight) return;
			/* hold the first step briefly if the path is still arriving */
			if (!start && now - t0 < 2500 && !path.every(ready)) { window.requestAnimationFrame(move); return; }
			if (!start) start = now;
			const u = Math.min(1, (now - start) / time);
			const e = u < .5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
			window.scrollTo(0, scrollFor(from + (to - from) * (.45 * e + .55 * u)));
			if (u < 1) window.requestAnimationFrame(move);
			else { root.classList.remove('is-gliding'); land(room); }
		};
		window.requestAnimationFrame(move);
	}
	const stop = () => { flight++; root.classList.remove('is-gliding'); };
	['wheel', 'touchstart', 'keydown'].forEach((t) => window.addEventListener(t, stop, { passive: true }));
	document.addEventListener('click', (e) => {
		const link = e.target.closest('.aw-way a, .is-entry a');
		const room = link && document.querySelector(link.hash);
		if (!room || !rooms.includes(room) || e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		if (calm.matches || light || record.getBoundingClientRect().top < window.innerHeight * .5) land(room);
		else glide(room);
	});
	function size() {
		const r = stage.getBoundingClientRect();
		const k = Math.min(window.devicePixelRatio || 1, 2);
		if (stage.offsetWidth === W && stage.offsetHeight === H && canvas.width) { aim(); return; }
		W = stage.offsetWidth || r.width;
		H = stage.offsetHeight || r.height;
		canvas.width = Math.round(W * k);
		canvas.height = Math.round(H * k);
		redraw();
		aim();
	}

	/* The stops first, then the path from coarse to fine. Phones take every second frame. */
	function fetchPath() {
		const queue = [];
		const skip = small() ? 2 : 1;
		const add = (n, end) => { for (let i = 0; i < end; i += n) if (i % skip === 0 && !queue.includes(i)) queue.push(i); };
		/* the approach and the doors first, since that is where every visit begins */
		add(4, stops[1] + 1);
		add(8, COUNT);
		add(2, stops[1] + 1);
		[4, 2, 1].forEach((n) => add(n, COUNT));
		const pump = () => {
			const i = queue.shift();
			if (i === undefined) return;
			const im = load(i);
			if (im.complete) { pump(); return; }
			im.addEventListener('load', pump, { once: true });
			im.addEventListener('error', pump, { once: true });
		};
		for (let i = 0; i < 6; i++) pump();
	}

	const first = load(stops[0]);
	const rest = () => {
		stops.forEach(load);
		if (!calm.matches && !light) fetchPath();
	};
	if (first.complete) rest();
	else {
		first.addEventListener('load', rest, { once: true });
		first.addEventListener('error', rest, { once: true });
	}

	window.addEventListener('scroll', aim, { passive: true });
	window.addEventListener('resize', size);
	calm.addEventListener('change', () => { if (!calm.matches) fetchPath(); aim(); });
	if (window.matchMedia('(hover: hover)').matches) {
		window.addEventListener('pointermove', (e) => {
			if (calm.matches) return;
			mx = .5 - e.clientX / window.innerWidth;
			my = .5 - e.clientY / window.innerHeight;
			tick();
		}, { passive: true });
	}
	size();
	cur = goal;
	redraw();
})();
