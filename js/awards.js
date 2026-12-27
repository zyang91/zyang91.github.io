/* Awards page: a stop-by-stop walk through a rendered museum, and an object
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

	/* ── The walk ───────────────────────────────────────────────
	   One gesture moves one stop. Between stops a rendered path plays once,
	   one sharp frame at a time; it never rests halfway. */
	const stage = document.getElementById('aw-stage');
	const canvas = stage.querySelector('canvas');
	const cx = canvas.getContext('2d');
	const rooms = Array.from(document.querySelectorAll('.aw-room'));
	const stops = rooms.map((r) => Number(r.dataset.frame));
	const focal = rooms.map((r) => Number(r.dataset.focal));
	const hots = document.querySelectorAll('.aw-hots');
	const way = document.querySelectorAll('.aw-way a');
	const record = document.getElementById('record');
	const last = rooms.length - 1;
	const frames = [];
	const stills = {};
	const small = () => window.innerWidth <= 820;
	const light = Boolean(navigator.connection && navigator.connection.saveData);
	const plain = () => calm.matches || light;
	let W = 0, H = 0, at = 0, cur = 0, raf = 0, then = 0, sharp = 0, move = null;
	let mx = 0, my = 0, px = 0, py = 0;

	const name = (n) => String(n).padStart(3, '0') + '.webp';
	const ready = (im) => im && im.complete && im.naturalWidth > 0;
	const tick = () => { if (!raf) raf = window.requestAnimationFrame(step); };

	/* ── Loading: the next move first ───────────────────────── */
	const queue = [];
	let active = 0;
	function load(i) {
		if (!frames[i]) {
			frames[i] = new Image();
			frames[i].src = base + 'frames/' + name(i);
			if (stops.includes(i)) frames[i].addEventListener('load', tick);
		}
		return frames[i];
	}
	function pump() {
		while (active < 6 && queue.length) {
			const i = queue.shift();
			if (frames[i]) continue;
			const im = load(i);
			const done = () => { active--; pump(); };
			active++;
			im.addEventListener('load', done, { once: true });
			im.addEventListener('error', done, { once: true });
		}
	}
	function fetchLeg(i, first) {
		if (plain() || i < 0 || i >= last) return;
		const list = [];
		[8, 4, 2, 1].forEach((n) => {
			for (let f = stops[i]; f <= stops[i + 1]; f += n) if (!frames[f] && !list.includes(f)) list.push(f);
		});
		if (first) queue.unshift(...list);
		else queue.push(...list);
		pump();
	}
	function still(f) {
		if (!stills[f]) {
			stills[f] = new Image();
			stills[f].src = base + 'stills/' + name(f);
			stills[f].addEventListener('load', tick);
		}
		return stills[f];
	}
	/* share of a leg that has arrived */
	function share(a, b) {
		const lo = Math.min(a, b);
		const hi = Math.max(a, b);
		let n = 0;
		for (let f = lo; f <= hi; f++) if (ready(frames[f])) n++;
		return n / (hi - lo + 1);
	}
	function nearest(f) {
		for (let d = 0; d <= stops[last]; d++) {
			if (ready(frames[f - d])) return frames[f - d];
			if (ready(frames[f + d])) return frames[f + d];
		}
		return null;
	}

	/* ── Drawing ────────────────────────────────────────────── */
	/* object-fit: cover around a focal point, shared by canvas and hotspots */
	function place(f) {
		let i = 0;
		while (i < last - 1 && f > stops[i + 1]) i++;
		const u = Math.max(0, Math.min(1, (f - stops[i]) / (stops[i + 1] - stops[i])));
		const e = u * u * (3 - 2 * u);
		const s = Math.max(W / 16, H / 9) * 1.02;
		const w = 16 * s;
		const h = 9 * s;
		const mix = (of) => of(focal[i]) + (of(focal[i + 1]) - of(focal[i])) * e;
		/* phones center the work; wider screens trim the vista, never the frames hung at the right */
		const x = small() ? Math.max(W - w, Math.min(0, W / 2 - mix((v) => v) * w)) : (W - w) * mix((v) => (v > .7 ? .94 : .5));
		return [x + px * W * .006, (H - h) / 2 + py * H * .006, w, h];
	}
	function paint(im, f, alpha) {
		if (!im) return;
		const k = canvas.width / W;
		cx.setTransform(k, 0, 0, k, 0, 0);
		cx.globalAlpha = alpha;
		cx.imageSmoothingQuality = 'high';
		cx.drawImage(im, ...place(f));
	}
	function draw() {
		if (move && move.fade) {
			paint(nearest(move.from), move.from, 1);
			paint(ready(stills[move.to]) ? stills[move.to] : nearest(move.to), move.to, move.u);
			return;
		}
		const f = Math.round(cur);
		paint(nearest(f), f, 1);
		if (sharp > 0) paint(stills[f], f, sharp);
		if (!move) {
			const [x, y, w, h] = place(f);
			[['--ix', x], ['--iy', y], ['--iw', w], ['--ih', h]].forEach(([p, v]) => stage.style.setProperty(p, v + 'px'));
		}
	}
	function step(now) {
		raf = 0;
		const dt = Math.min(50, now - then || 16);
		then = now;
		const a = mx - px;
		const b = my - py;
		const ease = 1 - Math.exp(-dt / 260);
		px += a * ease;
		py += b * ease;
		if (move) {
			const m = move;
			/* the first step waits a moment if the path is still arriving, then dissolves instead */
			if (!m.t0) {
				if (!m.fade && share(m.from, m.to) < .5) {
					if (now - m.asked < 1400) { tick(); return; }
					m.fade = true;
					m.time = 420;
				}
				m.t0 = now;
			}
			const u = Math.min(1, (now - m.t0) / m.time);
			const e = u < .5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
			m.u = m.fade ? e : .5 * e + .5 * u;
			if (!m.fade) {
				cur = m.from + (m.to - m.from) * m.u;
				const dir = Math.sign(m.to - m.from);
				for (let i = 1; i < 7; i++) {
					const next = frames[Math.round(cur) + i * dir];
					if (ready(next)) next.decode().catch(() => {});
				}
			}
			if (u >= .5) dress(m.room);
			if (u >= 1) { cur = m.to; move = null; arrive(); }
		} else {
			sharp = ready(still(stops[at])) ? Math.min(1, sharp + dt / 180) : 0;
		}
		draw();
		if (move || (sharp > 0 && sharp < 1) || Math.abs(a) + Math.abs(b) > .004) tick();
		else then = 0;
	}

	/* ── Moving from stop to stop ───────────────────────────── */
	function dress(i) {
		const here = rooms[i];
		root.dataset.tone = here.dataset.tone || '';
		root.dataset.room = here.id;
		way.forEach((a) => {
			const on = a.hash === '#' + (here.dataset.way || here.id);
			a.classList.toggle('on', on);
			if (on) a.setAttribute('aria-current', 'true');
			else a.removeAttribute('aria-current');
		});
	}
	function arrive() {
		root.classList.remove('is-moving');
		rooms.forEach((r, i) => r.classList.toggle('is-still', i === at));
		hots.forEach((h) => h.classList.toggle('on', Number(h.dataset.room) === at));
		dress(at);
		fetchLeg(at - 1, true);
		fetchLeg(at, true);
		if (at < last && !light) still(stops[at + 1]);
		tick();
	}
	function travel(i) {
		if (i === at) return;
		const leg = Math.abs(i - at) === 1 && !move && !plain();
		const from = Math.round(cur);
		const to = stops[i];
		const door = leg && Math.min(i, at) === 0;
		const time = door ? (i ? 2300 : 1500) : Math.max(750, Math.abs(to - from) * 25);
		if (leg) fetchLeg(Math.min(i, at), true);
		at = i;
		sharp = 0;
		move = { from, to, room: i, fade: !leg, time: leg ? time : 420, asked: window.performance.now(), t0: 0, u: 0 };
		still(to);
		load(to);
		root.classList.add('is-moving');
		rooms.forEach((r) => r.classList.remove('is-still'));
		hots.forEach((h) => h.classList.remove('on'));
		tick();
	}
	/* go to a stop; one past the last stop is the full record */
	let quiet = 0;
	function go(i) {
		if (i < 0) return;
		if (i > last) {
			quiet = window.performance.now() + 700;
			window.scrollTo({ top: record.offsetTop, behavior: plain() ? 'auto' : 'smooth' });
			return;
		}
		const back = window.scrollY > rooms[last].offsetTop + 2 && i === last && at === last;
		if (back) quiet = window.performance.now() + 700;
		window.scrollTo({ top: rooms[i].offsetTop, behavior: back && !plain() ? 'smooth' : 'auto' });
		travel(i);
	}
	/* the scroll bar, anchors, and assistive tools scroll the page directly */
	let settle = 0;
	function follow() {
		const y = window.scrollY;
		const top = record.getBoundingClientRect().top;
		root.classList.toggle('is-past', top < window.innerHeight * .9);
		root.classList.toggle('at-record', top < 60);
		let i = 0;
		rooms.forEach((r, n) => { if (Math.abs(r.offsetTop - y) < Math.abs(rooms[i].offsetTop - y)) i = n; });
		travel(i);
		window.clearTimeout(settle);
		settle = window.setTimeout(() => {
			const s = window.scrollY;
			const end = record.offsetTop;
			if (plain() || touch || dialog.open || s >= end - 2) return;
			if (s <= rooms[last].offsetTop) window.scrollTo(0, rooms[at].offsetTop);
			else go((s - rooms[last].offsetTop) / (end - rooms[last].offsetTop) > .5 ? last + 1 : last);
		}, 180);
	}

	/* ── Gestures ───────────────────────────────────────────── */
	const busy = () => Boolean(move) || window.performance.now() < quiet;
	/* does the walk, not the page, own a gesture in this direction? */
	const owns = (dir) => {
		const y = window.scrollY;
		return !plain() && !dialog.open && (y < record.offsetTop - 2 || (dir < 0 && y <= record.offsetTop + 2));
	};
	const next = (dir) => go(window.scrollY >= record.offsetTop - 2 ? last : at + dir);

	/* a trackpad keeps sending after the fingers lift; that tail must not count as a new gesture */
	let wheelAt = 0, wheelSize = 0;
	window.addEventListener('wheel', (e) => {
		if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
		const dir = Math.sign(e.deltaY);
		if (!owns(dir)) { wheelAt = e.timeStamp; wheelSize = Math.abs(e.deltaY); return; }
		e.preventDefault();
		const size = Math.abs(e.deltaY) * (e.deltaMode ? 30 : 1);
		const fresh = e.timeStamp - wheelAt > 140 || size > wheelSize * 1.5 + 6 || (size >= 80 && size === wheelSize);
		wheelAt = e.timeStamp;
		wheelSize = size;
		if (fresh && size >= 3 && !busy()) next(dir);
	}, { passive: false });

	let touch = null;
	window.addEventListener('touchstart', (e) => {
		touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dy: 0, mine: false } : null;
	}, { passive: true });
	window.addEventListener('touchmove', (e) => {
		if (!touch || e.touches.length > 1) return;
		touch.dy = touch.y - e.touches[0].clientY;
		if (!touch.mine && Math.abs(touch.dy) < Math.abs(touch.x - e.touches[0].clientX)) return;
		if (!e.cancelable || !touch.dy || !owns(Math.sign(touch.dy))) return;
		e.preventDefault();
		touch.mine = true;
		/* answer while the finger is still moving */
		if (Math.abs(touch.dy) > 34 && !touch.done && !busy()) { touch.done = true; next(Math.sign(touch.dy)); }
	}, { passive: false });
	['touchend', 'touchcancel'].forEach((t) => window.addEventListener(t, () => { touch = null; }, { passive: true }));

	window.addEventListener('keydown', (e) => {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const onControl = e.target.closest && e.target.closest('a, button, summary, input');
		const dir = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key] || (e.key === ' ' && !onControl ? (e.shiftKey ? -1 : 1) : 0);
		if (!dir || !owns(dir)) return;
		e.preventDefault();
		if (!busy()) next(dir);
	});
	/* tabbing into a stop walks there */
	document.addEventListener('focusin', (e) => {
		const i = rooms.indexOf(e.target.closest('.aw-room'));
		if (i >= 0 && i !== at) go(i);
	});
	document.addEventListener('click', (e) => {
		const link = e.target.closest('.aw-way a, .is-entry a');
		const i = link ? rooms.indexOf(document.querySelector(link.hash)) : -1;
		if (i < 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		go(i);
		window.history.replaceState(null, '', link.hash);
		rooms[i].tabIndex = -1;
		rooms[i].focus({ preventScroll: true });
	});

	function size() {
		const w = stage.offsetWidth;
		const h = stage.offsetHeight;
		if (w === W && h === H) return;
		W = w;
		H = h;
		const k = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(W * k);
		canvas.height = Math.round(H * k);
		if (window.scrollY < record.offsetTop - 2) window.scrollTo(0, rooms[at].offsetTop);
		tick();
	}

	window.addEventListener('scroll', follow, { passive: true });
	window.addEventListener('resize', size);
	if (window.matchMedia('(hover: hover)').matches) {
		window.addEventListener('pointermove', (e) => {
			if (calm.matches) return;
			mx = .5 - e.clientX / window.innerWidth;
			my = .5 - e.clientY / window.innerHeight;
			tick();
		}, { passive: true });
	}

	size();
	follow();
	move = null;
	cur = stops[at];
	load(cur);
	arrive();
	stops.forEach(load);
	/* phones fetch one move ahead; larger screens fill in the rest of the path */
	if (!small()) rooms.forEach((r, i) => fetchLeg(i, false));
})();
