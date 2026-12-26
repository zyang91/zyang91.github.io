/* Progressive enhancements for the personal journey and gallery wheels. */
(function () {
	'use strict';

	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

	function initJourney() {
		const journey = document.querySelector('[data-journey]');
		if (!journey) return;
		const chapters = Array.from(journey.querySelectorAll('.journey-chapter'));
		const city = journey.querySelector('[data-journey-city]');
		const era = journey.querySelector('[data-journey-era]');
		const stops = Array.from(journey.querySelectorAll('[data-journey-stop]'));
		const stage = journey.querySelector('.journey-stage');
		let pending = false;
		let previousProgress = -1;
		let current = -1;
		let walkTimer;
		journey.classList.add('is-ready');

		function update() {
			pending = false;
			// The reading line sits just below the sticky landscape on phones.
			const height = window.innerHeight;
			const stageRect = stage.getBoundingClientRect();
			const mobile = window.innerWidth <= 850;
			const reference = mobile
				? Math.min(height * .85, Math.max(height * .57, stageRect.bottom + 80))
				: height * .46;
			const centers = chapters.map(chapter => {
				const rect = chapter.getBoundingClientRect();
				return rect.top + rect.height * .35;
			});
			let position = 0;
			for (let index = 0; index < centers.length - 1; index++) {
				if (reference >= centers[index + 1]) {
					position = index + 1;
				} else if (reference >= centers[index]) {
					position = index + clamp((reference - centers[index]) /
						(centers[index + 1] - centers[index]), 0, 1);
					break;
				} else {
					break;
				}
			}
			const index = clamp(Math.round(position), 0, chapters.length - 1);
			const progress = clamp(position / (chapters.length - 1), 0, 1);
			// Landscape panoramas move smoothly from coast to confluence to riverfront.
			// The 2.9x canvas can travel (1 - 1/2.9) of its own width.
			const pan = progress * 65.52;
			if (index !== current) {
				current = index;
				city.textContent = chapters[index].dataset.city;
				era.textContent = chapters[index].dataset.era;
				stops.forEach(stop => {
					const active = stop.textContent.trim() === chapters[index].dataset.city;
					if (active) stop.setAttribute('aria-current', 'step');
					else stop.removeAttribute('aria-current');
				});
			}
			const displayProgress = reducedMotion.matches ? index / (chapters.length - 1) : progress;
			journey.style.setProperty('--journey-progress', displayProgress.toFixed(4));
			journey.style.setProperty('--journey-pan', (reducedMotion.matches ? displayProgress * 65.52 : pan).toFixed(2) + '%');
			if (!reducedMotion.matches && previousProgress >= 0 && Math.abs(previousProgress - progress) > .0006) {
				journey.classList.add('is-walking');
				window.clearTimeout(walkTimer);
				walkTimer = window.setTimeout(() => journey.classList.remove('is-walking'), 130);
			}
			previousProgress = progress;
		}

		function schedule() {
			if (!pending) {
				pending = true;
				window.requestAnimationFrame(update);
			}
		}
		stops.forEach(stop => stop.addEventListener('click', event => {
			event.preventDefault();
			const index = Number(stop.dataset.journeyStop);
			chapters[index].scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
		}));
		window.addEventListener('scroll', schedule, { passive: true });
		window.addEventListener('resize', schedule);
		reducedMotion.addEventListener('change', schedule);
		schedule();
	}

	function createButton(className, label, text) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = className;
		button.setAttribute('aria-label', label);
		if (text) button.textContent = text;
		return button;
	}

	function initOrbit(gallery) {
		const isBooks = gallery.dataset.orbit === 'books';
		const mindRoom = gallery.closest('[data-mind-room]');
		const immersive = Boolean(mindRoom);
		const articles = Array.from(gallery.children);
		if (articles.length < 2) return;
		const coverClass = isBooks ? '.bk-cover' : '.wt-art';
		const detailClass = isBooks ? '.bk-meta' : '.wt-body';
		const sources = articles.map(article => ({
			cover: article.querySelector(coverClass),
			detail: article.querySelector(detailClass),
			title: article.querySelector('h3')?.textContent.trim()
		}));
		if (sources.some(source => !source.cover || !source.detail || !source.title)) return;
		const count = sources.length;
		const noun = isBooks ? 'book' : 'show';
		const stage = document.createElement('div');
		stage.className = 'orbit-stage';
		stage.setAttribute('role', 'group');
		stage.setAttribute('aria-label', isBooks ? 'Rotating bookshelf' : 'Rotating show posters');
		stage.tabIndex = 0;
		const dial = document.createElement('div');
		dial.className = 'orbit-dial';
		dial.setAttribute('aria-hidden', 'true');
		stage.append(dial);
		const controls = document.createElement('div');
		controls.className = 'orbit-controls';
		const prev = createButton('orbit-control', 'Previous ' + noun, '‹');
		const next = createButton('orbit-control', 'Next ' + noun, '›');
		const pagination = document.createElement('div');
		pagination.className = 'orbit-pagination';
		const detailPanel = document.createElement('div');
		detailPanel.className = 'orbit-details';
		detailPanel.setAttribute('aria-live', 'polite');
		detailPanel.setAttribute('aria-atomic', 'true');
		const items = [];
		const dots = [];
		let position = 0;
		let target = 0;
		let selected = -1;
		let frame = 0;
		let drag = null;
		let suppressClick = false;
		let step = 145;
		let cardWidth = 206;
		let radius = 185;
		let autoSpin = null;
		let autoTimer = 0;
		let reader = null;
		let readerReturn = null;
		let closeTimer = 0;
		function stopSpin() {
			window.clearTimeout(autoTimer);
			if(autoSpin){autoSpin=null;target=position;}
		}
		function dispatchSelection(index) {
			if (!immersive) return;
			const img = sources[index].cover.querySelector(isBooks ? 'img' : '.wt-poster, img');
			document.dispatchEvent(new CustomEvent('mind:orbit-select',{detail:{type:gallery.dataset.orbit,index,title:sources[index].title,image:img?.getAttribute('src')}}));
		}
		function closeBook(immediate=false) {
			if(!reader||reader.hidden)return;
			reader.classList.remove('is-open');
			clearTimeout(closeTimer);
			const done=()=>{
				reader.hidden=true;
				mindRoom.classList.remove('book-reading');
				mindRoom.querySelector(':scope > .container').inert=false;
				if(!immediate)readerReturn?.focus({preventScroll:true});
			};
			if(immediate||reducedMotion.matches)done();
			else closeTimer=setTimeout(done,480);
		}
		function openBook(index) {
			if(!reader)return;
			stopSpin();selectIndex(index);readerReturn=document.activeElement;
			clearTimeout(closeTimer);reader.classList.remove('is-open');
			const source=sources[index], img=source.cover.querySelector('img');
			const title=reader.querySelector('.book-reader-title'),author=reader.querySelector('.book-reader-author');
			title.textContent=source.title;
			author.textContent=source.detail.querySelector('.bk-author')?.textContent||'';
			const cover=reader.querySelector('.book-reader-cover img');
			cover.src=img.getAttribute('src');cover.alt=img.alt;
			reader.querySelector('.book-reader-note').replaceChildren(...[...source.detail.querySelector('.orbit-description').children].map(n=>n.cloneNode(true)));
			mindRoom.scrollTop=0;
			mindRoom.classList.add('book-reading');
			mindRoom.querySelector(':scope > .container').inert=true;
			reader.hidden=false;
			// The closed hardcover begins over the right leaf, then hinges open.
			requestAnimationFrame(()=>requestAnimationFrame(()=>reader.classList.add('is-open')));
			reader.querySelector('.book-reader-close').focus({preventScroll:true});
		}

		sources.forEach((source, index) => {
			const coverButton = createButton('orbit-item', (immersive&&isBooks ? 'Open ' : 'Select ') + source.title);
			coverButton.append(source.cover);
			stage.append(coverButton);
			items.push(coverButton);
			const heading = source.detail.querySelector('h3');
			const descriptor = source.detail.querySelector(isBooks ? '.bk-author' : '.wt-cat');
			const description = document.createElement('div');
			description.className = 'orbit-description';
			Array.from(source.detail.children).forEach(element => {
				if (element !== heading && element !== descriptor) description.append(element);
			});
			source.detail.append(heading, descriptor, description);
			source.detail.hidden = true;
			source.detail.id = gallery.dataset.orbit + '-detail-' + index;
			coverButton.setAttribute('aria-controls', source.detail.id);
			detailPanel.append(source.detail);
			const dot = createButton('orbit-dot', 'Select ' + source.title);
			dot.setAttribute('aria-controls', source.detail.id);
			pagination.append(dot);
			dots.push(dot);
			coverButton.addEventListener('click', event => {
				if (suppressClick) {
					event.preventDefault();
					return;
				}
				if(immersive&&isBooks) openBook(index);
				else selectIndex(index);
			});
			dot.addEventListener('click', () => selectIndex(index));
		});

		controls.append(prev, pagination, next);
		gallery.replaceChildren(stage, controls, detailPanel);
		gallery.classList.add('orbit', isBooks ? 'orbit-books' : 'orbit-shows');
		if(immersive) {
			gallery.classList.add('orbit-immersive');
			if(isBooks){
				const readBtn=createButton('book-open-action','Open selected book','Open the book ↗');
				detailPanel.after(readBtn);
				reader=document.createElement('div');reader.className='book-reader';reader.hidden=true;
				reader.setAttribute('role','dialog');reader.setAttribute('aria-label','Open book');
				// All book copy is pulled from its original personal note, not generated.
				reader.innerHTML='<div class="book-reader-top"><button type="button" class="book-reader-close">← Back to the bookshelf</button><span>Grand Library</span></div><div class="book-reader-spread"><div class="book-reader-left" aria-hidden="true"></div><div class="book-reader-page"><p class="book-reader-eyebrow">My thoughts</p><div class="book-reader-note"></div><p class="book-reader-signature">— Zhanchao Yang</p></div><div class="book-reader-hinge"><div class="book-reader-cover"><img alt=""></div><div class="book-reader-inside"><p class="book-reader-eyebrow">From my bookshelf</p><h3 class="book-reader-title"></h3><p class="book-reader-author"></p></div></div></div>';
				mindRoom.append(reader);
				reader.querySelector('.book-reader-close').addEventListener('click',()=>closeBook());
				reader.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeBook();}});
				readBtn.addEventListener('click',()=>openBook(Math.max(0,selected)));
			}
			document.addEventListener('mind:room-enter',e=>{
				if(e.detail.id!==mindRoom.id)return;
				size();dispatchSelection(Math.max(0,selected));
				if(isBooks&&!reducedMotion.matches){
					stopSpin();
					autoTimer=setTimeout(()=>{
						autoSpin={start:performance.now(),from:position,to:position+count,duration:5700};
						schedule();
					},180);
				}
			});
			document.addEventListener('mind:room-leave',e=>{
				if(e.detail.id!==mindRoom.id)return;
				stopSpin();target=Math.round(position);position=target;render();setSelected(target);
				closeBook(true);
			});
		}

		function wrapped(index) {
			return ((index % count) + count) % count;
		}

		function distanceFrom(index, value) {
			return ((index - value + count / 2) % count + count) % count - count / 2;
		}

		function setSelected(value) {
			const index = wrapped(Math.round(value));
			if (index === selected) return;
			selected = index;
			dispatchSelection(index);
			sources.forEach((source, i) => {
				source.detail.hidden = i !== index;
				items[i].setAttribute('aria-pressed', String(i === index));
				dots[i].setAttribute('aria-current', String(i === index));
			});
		}

		function render() {
			items.forEach((item, index) => {
				const offset = distanceFrom(index, position);
				const absolute = Math.abs(offset);
				if(immersive){
					const a=offset*(isBooks?Math.PI*2/count:1.16);
					const c=Math.cos(a), x=Math.sin(a)*radius;
					const z=(c-1)*radius*(isBooks?1.13:.9);
					const y=(1-c)*(isBooks?12:18);
					const turn=clamp(a*180/Math.PI*.73,-83,83);
					const opacity=clamp(.26+.74*(c+1)/2,.32,1);
					item.style.transform='translate3d(calc(-50% + '+x.toFixed(2)+'px),'+y.toFixed(2)+'px,'+z.toFixed(2)+'px) rotateY('+turn.toFixed(2)+'deg)';
					item.style.opacity=opacity.toFixed(3);
					item.style.pointerEvents=c<-.73?'none':'auto';
					item.style.zIndex=String(Math.round((c+1)*100));
					return;
				}
				const angle = offset * (isBooks ? .49 : .62);
				const wheelRadius = step / (isBooks ? .47 : .58);
				const x = Math.sin(angle) * wheelRadius;
				const y = (1 - Math.cos(angle)) * (isBooks ? wheelRadius * .55 : wheelRadius * .31);
				const scale = 1 - Math.min(absolute, 3) * (isBooks ? .13 : .15);
				const edgeFade = clamp((count / 2 - absolute) * 2.5, 0, 1);
				const opacity = (1 - Math.min(absolute, 3) * .16) * edgeFade;
				const tilt = offset * (isBooks ? 10 : 4);
				item.style.transform = 'translate3d(calc(-50% + ' + x.toFixed(2) +
					'px), ' + y.toFixed(2) + 'px, 0) rotate(' + tilt.toFixed(2) +
					'deg) perspective(850px) rotateY(' + (-offset * 14).toFixed(2) +
					'deg) scale(' + scale.toFixed(3) + ')';
				item.style.opacity = opacity.toFixed(3);
				item.style.pointerEvents = opacity < .12 ? 'none' : 'auto';
				item.style.zIndex = String(Math.round((count - absolute) * 100));
			});
			if (drag) setSelected(position);
			if(immersive&&isBooks)document.dispatchEvent(new CustomEvent('mind:orbit-motion',{detail:{position,count}}));
		}

		function animate() {
			frame = 0;
			if(autoSpin&&!drag){
				const t=clamp((performance.now()-autoSpin.start)/autoSpin.duration,0,1);
				// Normalized eased curve: gradual acceleration, steady turn, soft stop.
				const e=t<.15 ? t*t/.3/.85 : t>.85 ? 1-(1-t)*(1-t)/.3/.85 : (t-.075)/.85;
				position=autoSpin.from+(autoSpin.to-autoSpin.from)*clamp(e,0,1);
				target=position;render();setSelected(position);
				if(t<1){schedule();return;}
				autoSpin=null;target=Math.round(position);
			}
			if (!drag) {
				const delta = target - position;
				if (Math.abs(delta) < .002 || reducedMotion.matches) {
					position = target;
					render();
					setSelected(target);
					return;
				}
				position += delta * .19;
			}
			render();
			if (!drag) frame = window.requestAnimationFrame(animate);
		}

		function schedule() {
			if (!frame) frame = window.requestAnimationFrame(animate);
		}

		function goTo(value) {
			stopSpin();
			target = value;
			setSelected(target);
			schedule();
		}

		function selectIndex(index) {
			goTo(Math.round(target + distanceFrom(index, target)));
		}

		function size() {
			const width = stage.clientWidth;
			const height = stage.clientHeight;
			cardWidth = immersive ? Math.max(30,Math.min(isBooks?178:218,height*(isBooks?.56:.56),width*.46)) : Math.min(isBooks ? 232 : 250, height * .59, width * .49);
			radius=immersive?Math.max(40,Math.min(width*(isBooks?.36:.40),cardWidth*(isBooks?1.24:1.24))):185;
			step = Math.min(cardWidth * (isBooks ? 1.02 : 1.28), width * (isBooks ? .247 : .37));
			stage.style.setProperty('--orbit-card-width', cardWidth + 'px');
			render();
		}

		prev.addEventListener('click', () => goTo(Math.round(target) - 1));
		next.addEventListener('click', () => goTo(Math.round(target) + 1));
		stage.addEventListener('keydown', event => {
			if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
				event.preventDefault();
				goTo(Math.round(target) + (event.key === 'ArrowRight' ? 1 : -1));
			} else if (event.key === 'Home' || event.key === 'End') {
				event.preventDefault();
				selectIndex(event.key === 'Home' ? 0 : count - 1);
			}
		});

		stage.addEventListener('pointerdown', event => {
			if (!event.isPrimary || event.button !== 0) return;
			suppressClick = false;
			stopSpin();
			drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
				start: position, time: performance.now(), lastX: event.clientX, velocity: 0, active: false };
			// Preserve a tap on a poster; capture only after a horizontal movement.
			target = position;
		});

		stage.addEventListener('pointermove', event => {
			if (!drag || event.pointerId !== drag.id) return;
			const dx = event.clientX - drag.x;
			const dy = event.clientY - drag.y;
			if (!drag.active && Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) {
				drag = null;
				goTo(Math.round(position));
				return;
			}
			if (!drag.active && Math.abs(dx) < 7) return;
			if (!drag.active) {
				drag.active = true;
				stage.setPointerCapture(event.pointerId);
				stage.classList.add('is-dragging');
			}
			const now = performance.now();
			drag.velocity = (event.clientX - drag.lastX) / Math.max(1, now - drag.time);
			drag.time = now;
			drag.lastX = event.clientX;
			position = drag.start - dx / Math.max(65, step * .84);
			target = position;
			schedule();
		});

		function endDrag(event, cancelled) {
			if (!drag || event.pointerId !== drag.id) return;
			const wasDragging = drag.active;
			const projection = reducedMotion.matches || cancelled || performance.now() - drag.time > 100
				? 0 : clamp(drag.velocity * 110 / Math.max(65, step), -.65, .65);
			drag = null;
			stage.classList.remove('is-dragging');
			if (wasDragging) {
				suppressClick = true;
				window.setTimeout(() => { suppressClick = false; }, 100);
			}
			if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
			goTo(Math.round(position - projection));
		}
		stage.addEventListener('pointerup', event => endDrag(event, false));
		stage.addEventListener('pointercancel', event => endDrag(event, true));
		stage.addEventListener('lostpointercapture', event => endDrag(event, true));
		stage.addEventListener('pointerleave', event => {
			if (drag && !drag.active) endDrag(event, true);
		});

		if ('ResizeObserver' in window) new ResizeObserver(size).observe(stage);
		else window.addEventListener('resize', size);
		size();
		setSelected(0);
	}

	initJourney();
	document.querySelectorAll('[data-orbit]').forEach(initOrbit);
})();
