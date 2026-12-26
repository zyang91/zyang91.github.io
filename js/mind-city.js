/* Zhanchao Mind City: an original procedural 3D city and building interiors.
 * The city is a separate scene with its own camera and navigation controller.
 */
(() => {
	'use strict';
	const city = document.getElementById('mind-city');
	if (!city) return;
	const canvas = document.getElementById('mind-canvas');
	const light=window.DioramaLight;
	const pins = [...city.querySelectorAll('.mind-pin')];
	const rooms = [...city.querySelectorAll('[data-mind-room]')];
	const directory = city.querySelector('.mind-directory');
	const toast = city.querySelector('.mind-toast');
	const exit = city.querySelector('.mind-exit');
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
	const landmarks = {
		places:    {name:'World Atlas',x:-19.3,z:42.2,w:9,d:7,h:8.5,paint:'#69a8a2'},
		rules:     {name:'City Hall & Court',x:0,z:-12,w:12,d:8,h:9.2,paint:'#ead1a0'},
		institute: {name:'Urban Studies Institute',x:-43.9,z:-18,w:9,d:8,h:10.7,paint:'#8eb5bd'},
		bookshelf: {name:'Grand Library',x:-43.9,z:6,w:10,d:8,h:6,paint:'#d8b770'},
		screen:    {name:'Cinema',x:15.2,z:42.2,w:10,d:8,h:5.7,paint:'#bd786f'},
		stadium:   {name:'Stadium',x:-36.55,z:42.2,w:13,d:8.8,h:4.9,paint:'#b9c6a3'},
		travel:    {name:'International Airport',x:42,z:-9,w:14,d:8,h:6.4,paint:'#97c9c8'},
		systems:   {name:'Central Station',x:0,z:12,w:11,d:7,h:5.9,paint:'#cfbd8e'},
		else:      {name:'Theater',x:38.2,z:42.2,w:9,d:8,h:6.6,paint:'#c88b78'}
	};
	for (const [id,m] of Object.entries(landmarks)) m.id=id;
	document.documentElement.classList.add('mind-enhanced');
	rooms.forEach(room=>{room.inert=true;room.setAttribute('aria-hidden','true');});
	const colorCache = new Map();
	const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
	const mix = (a, b, t) => a + (b - a) * t;
	const ease = t => t * t * (3 - 2 * t);
	const TAU = Math.PI * 2;
	const colors = {
		grass: '#afbd87', greener: '#91ad7d', lawn: '#a7b784', darkGrass: '#728d65',
		stone: '#a09777', cliff: '#857459', sand: '#e9d6a8',
		sea: '#558d90', shallow: '#7bb1a8', water: '#4a888c',
		road: '#677b76', pavement: '#cfc5a5', cream: '#f5dfb5',
		brick: '#b97b60', roof: '#a85443', red: '#c86a4e', navy: '#375765',
		window: '#3c5c66', ink: '#28434a', glass: '#719ba2',
		forest: '#5f846b', leaf: '#80a370', bark: '#846e4e',
		gold: '#f6c65d', white: '#fff2d8', skin: '#dca980'
	};
	function rgb(hex) {
		if (!colorCache.has(hex)) {
			const h = hex.charAt(0) === '#' ? hex.slice(1) : hex;
			colorCache.set(hex, [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
		}
		return colorCache.get(hex);
	}
	function vertex(out, point, color, brightness) {
		const c = rgb(color);
		out.push(point[0], point[1], point[2], Math.min(1, c[0] * brightness), Math.min(1, c[1] * brightness), Math.min(1, c[2] * brightness));
	}
	function triangle(out, a, b, c, color, brightness = 1) {
		vertex(out, a, color, brightness);
		vertex(out, b, color, brightness);
		vertex(out, c, color, brightness);
	}
	function quad(out, a, b, c, d, color, brightness = 1) {
		triangle(out, a, b, c, color, brightness);
		triangle(out, a, c, d, color, brightness);
	}
	function rotated(x, y, z, yaw, a, b, c) {
		const s = Math.sin(yaw), co = Math.cos(yaw);
		return [x + a * co + c * s, y + b, z - a * s + c * co];
	}
	function box(out, x, y, z, w, h, d, color, yaw = 0, shades = null) {
		const local = [
			[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2],
			[-w / 2, h, -d / 2], [w / 2, h, -d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2]
		].map(p => rotated(x, y, z, yaw, ...p));
		const f = [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1]];
		const a = shades || [1.08, .66, .81, .93, .75, .60];
		f.forEach((face, i) => quad(out, ...face.map(index => local[index]), color, a[i]));
	}
	function beam(out, x1, z1, x2, z2, y, width, height, color) {
		const distance = Math.hypot(x2 - x1, z2 - z1);
		if (distance < .01) return;
		const yaw = Math.atan2(x2 - x1, z2 - z1);
		box(out, (x1 + x2) / 2, y, (z1 + z2) / 2, width, height, distance, color, yaw);
	}
	function ellipse(out, x, y, z, rx, rz, color, segments = 24, brightness = 1) {
		for (let i = 0; i < segments; i++) {
			const a = i * TAU / segments, b = (i + 1) * TAU / segments;
			triangle(out, [x, y, z], [x + Math.cos(a) * rx, y, z + Math.sin(a) * rz], [x + Math.cos(b) * rx, y, z + Math.sin(b) * rz], color, brightness);
		}
	}
	function cylinder(out, x, y, z, r0, r1, h, col, segments = 12) {
		for (let i = 0; i < segments; i++) {
			const a = i * TAU / segments, b = (i + 1) * TAU / segments;
			const shade = .76 + .22 * (.5 + .5 * Math.sin(a + .75));
			const p = [x + Math.cos(a) * r0, y, z + Math.sin(a) * r0];
			const q = [x + Math.cos(b) * r0, y, z + Math.sin(b) * r0];
			const r = [x + Math.cos(b) * r1, y + h, z + Math.sin(b) * r1];
			const s = [x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1];
			quad(out, p, q, r, s, col, shade);
			triangle(out, [x, y + h, z], s, r, col, 1.05);
		}
	}
	function sphere(out, x, y, z, rx, ry, rz, col, segments = 12, rings = 7) {
		for (let j = 0; j < rings; j++) {
			const lo = -Math.PI / 2 + j * Math.PI / rings, hi = -Math.PI / 2 + (j + 1) * Math.PI / rings;
			for (let i = 0; i < segments; i++) {
				const a = i * TAU / segments, b = (i + 1) * TAU / segments;
				const pt = (lat, angle) => [x + rx * Math.cos(lat) * Math.cos(angle), y + ry * Math.sin(lat), z + rz * Math.cos(lat) * Math.sin(angle)];
				const shade = .79 + .23 * (.5 + .5 * Math.sin((lo + hi) / 2)) + .09 * Math.sin(a + .5);
				quad(out, pt(lo, a), pt(lo, b), pt(hi, b), pt(hi, a), col, shade);
			}
		}
	}
	function roof(out, x, y, z, w, d, rise, col, yaw = 0) {
		const p = [[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,0,d/2],[-w/2,0,d/2],[0,rise,-d/2],[0,rise,d/2]]
			.map(a => rotated(x, y, z, yaw, ...a));
		triangle(out,p[0],p[1],p[4],col,.8);
		triangle(out,p[2],p[3],p[5],col,.93);
		quad(out,p[0],p[3],p[5],p[4],col,.86);
		quad(out,p[1],p[2],p[5],p[4],col,1.09);
	}
	function roofHip(out,x,y,z,w,d,rise,col) {
		const p = [[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2],[x-w*.25,y+rise,z],[x+w*.25,y+rise,z]];
		quad(out,p[0],p[1],p[5],p[4],col,.88);
		quad(out,p[2],p[3],p[4],p[5],col,1.08);
		triangle(out,p[1],p[2],p[5],col,.76);
		triangle(out,p[3],p[0],p[4],col,.9);
	}
	function vectorSub(a,b){return a.map((v,i)=>v-b[i]);}
	function dot(a,b){return a.reduce((t,v,i)=>t+v*b[i],0);}
	function cross(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
	function norm(a){const l=Math.hypot(...a)||1;return a.map(v=>v/l);}
	function lookAt(eye,target){
		const z=norm(vectorSub(eye,target)),x=norm(cross([0,1,0],z)),y=cross(z,x);
		return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
	}
	function ortho(w,h,near,far) {return[2/w,0,0,0,0,2/h,0,0,0,0,-2/(far-near),0,0,0,-(far+near)/(far-near),1];}
	function mm(a,b){
		const out=new Float32Array(16);
		for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];
		return out;
	}
	function perspective(fovy,aspect,near,far) {
		const f=1/Math.tan(fovy/2),v=1/(near-far);
		return [f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*v,-1,0,0,2*near*far*v,0];
	}
	function project(m,p,w,h) {
		const a=[0,1,2,3].map(i=>m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i]);
		if(a[3]<=.02) return null;
		return [(a[0]/a[3]*.5+.5)*w,(-a[1]/a[3]*.5+.5)*h,a[2]/a[3]];
	}
	let seed=85621;
	function random(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
	function tile(out,x,z,w,d,col,y=.05) {box(out,x,y,z,w,.09,d,col);}
	function edge(out,x,z,w,d,col,y=.14) {
		box(out,x,y,z,w,.16,d,col);
	}
	function shrub(out,x,z,y=.24,sz=1) {
		cylinder(out,x,y,z,.09*sz,.07*sz,.52*sz,'#7e7760',5);
		sphere(out,x,y+.8*sz,z,.48*sz,.58*sz,.47*sz,'#739b86',7,4);
		sphere(out,x+.18*sz,y+.70*sz,z-.22*sz,.31*sz,.4*sz,.32*sz,'#9ab18c',6,4);
	}
	function lamppost(out,x,z,y=.16) {
		cylinder(out,x,y,z,.055,.04,.94,'#415661',6);
		box(out,x,y+.94,z,.25,.13,.22,'#f7d58e');
	}
	function windowed(out,x,y,z,w,h,d,col,rows=3,cols=4) {
		box(out,x,y,z,w,h,d,col);
		let dw=w/(cols+.5),dy=h/(rows+.65),dz=d/(cols+.5);
		for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
			const lit=random()>.46,wind=lit?'#ebcc90':'#446673';
			box(out,x+(i-(cols-1)/2)*dw,y+(j+.48)*dy,z+d/2+.025,dw*.58,dy*.56,.045,wind);
			box(out,x+w/2+.025,y+(j+.48)*dy,z+(i-(cols-1)/2)*dz,.045,dy*.56,dz*.58,wind);
			if(rows<6){
				box(out,x+(i-(cols-1)/2)*dw,y+(j+.43)*dy,z+d/2+.055,dw*.67,.038,.10,'#d4c9b4');
				box(out,x+w/2+.055,y+(j+.43)*dy,z+(i-(cols-1)/2)*dz,.10,.038,dz*.67,'#d4c9b4');
			}
		}
	}
	function entrance(out,x,z,w=2.2,h=2.2,y=.28,color='#304b55') {
		box(out,x,y,z,w,h,.13,color);
		box(out,x,y,z+.1,w*.94,h*.94,.055,'#668a91');
		box(out,x,y,z+.16,.07,h,.08,'#e3c9a0');
		box(out,x,y+h+.04,z+.25,w*1.18,.13,.7,'#edc87f');
		for(let i=0;i<3;i++) box(out,x,y-.15-i*.065,z+.24+i*.22,w+(.35+i*.22),.08,.45,'#cfc6ab');
	}
	function columns(out,x,z,count,width,h,y=.35) {
		for(let i=0;i<count;i++){
			const xx=x-width/2+i*width/(count-1);
			cylinder(out,xx,y,z,.19,.16,h,'#e8d9b6',10);
			box(out,xx,y+h-.03,z,.55,.16,.55,'#e8d4a9');
			box(out,xx,y-.09,z,.49,.12,.49,'#e8d4a9');
		}
	}
	function tower(out,x,z,w,d,h,body) {
		windowed(out,x,.3,z,w,h,d,body,Math.max(2,Math.floor(h/1.5)),Math.max(2,Math.floor(w/.9)));
		box(out,x,h+.30,z,w*1.04,.15,d*1.04,'#cecab1');
		if(random()>.5){
			box(out,x,h+.45,z,w*.48,.45,d*.55,'#8aa6aa');
			cylinder(out,x,h+.9,z,.045,.02,.6,'#d5c7a9',5);
		}
	}
	function line(out,x1,z1,x2,z2,col='#aab9b0',width=.08,y=.19){
		beam(out,x1,z1,x2,z2,y,width,.018,col);
	}
	function track(out,x1,z1,x2,z2,y=.26){
		let nx=z2-z1,nz=x1-x2,l=Math.hypot(nx,nz);nx/=l;nz/=l;
		line(out,x1+nx*.29,z1+nz*.29,x2+nx*.29,z2+nz*.29,'#c5b99e',.075,y);
		line(out,x1-nx*.29,z1-nz*.29,x2-nx*.29,z2-nz*.29,'#c5b99e',.075,y);
		for(let t=0;t<l;t+=.55){
			let x=mix(x1,x2,t/l),z=mix(z1,z2,t/l);
			line(out,x+nx*.45,z+nz*.45,x-nx*.45,z-nz*.45,'#736d5d',.13,y-.018);
		}
	}
	function plane(out,x,y,z,yaw=0,sz=1) {
		const p=(a,b,c)=>rotated(x,y,z,yaw,a*sz,b*sz,c*sz);
		const part=(a,b,c,w,h,d,col)=>box(out,...p(a,b,c),w*sz,h*sz,d*sz,col,yaw);
		part(0,0,0,.46,.4,3.95,'#e8e3d5');
		sphere(out,...p(0,.2,1.94),.235*sz,.2*sz,.4*sz,'#f6e9d3',8,4);
		part(0,.17,1.64,.39,.14,.35,'#496e79');
		for(let k of [-1,1]){
			quad(out,p(0,.08,.8),p(k*2.15,.08,-.38),p(k*2.2,.08,-.78),p(0,.08,-.61),'#e7d9c5',1.04);
			quad(out,p(0,.2,-1.3),p(k*.73,.2,-1.61),p(k*.81,.2,-1.92),p(0,.2,-1.91),'#d0b8a5',1);
			part(k*.95,-.1,-.2,.29,.3,.7,'#8ba8a6');
		}
		triangle(out,p(0,.28,-1.14),p(0,1.06,-1.8),p(0,.28,-1.93),'#ba806b',1);
	}
	function tram(out,x,z,y=.3,yaw=0,paint='#b6c7b6'){
		box(out,x,y,z,1.05,.75,3.0,paint,yaw);
		box(out,x,y+.72,z,1.04,.13,2.88,'#e2d3aa',yaw);
		for(let k=0;k<4;k++){
			const pt=rotated(x,y+.35,z,yaw,.539,0,-.99+k*.65);
			box(out,...pt,.034,.26,.43,'#4c6b75',yaw);
		}
		const p=rotated(x,y+.28,z,yaw,0,0,1.52);box(out,...p,.72,.38,.045,'#456675',yaw);
	}
	function makeLand(){
		const o=[];
		// The whole model sits over a continuous water table, so districts are
		// part of one city rather than a collection of disconnected tiles.
		box(o,3,-2.65,1,126,.40,116,'#1c3448');
		box(o,3,-2.25,1,125,.30,115,'#254b63');
		box(o,3,-1.94,1,124,.25,114,'#3c758a');
		// A connected city model based on blocks and street hierarchy.
		box(o,0,-1.72,-5.8,60,1.2,58.6,'#243d48');
		box(o,0,-.53,-5.8,58.5,.61,57.1,'#799c99');
		box(o,0,.05,-5.8,55.5,.20,54.4,'#a8ad97');
		for(let x of [-17,0,17]) for(let z of [-12,0,12]){
			edge(o,x,z,15.5,10.4,'#c1c6ad',.26);
			tile(o,x,z,14.7,9.8,'#aab69a',.43);
		}
		// Two boulevards in either direction; planted verge, lane markings, crossings.
		for(let z of [-6,6]){
			tile(o,0,z,56,2.05,'#415965',.31);
			for(let x=-26;x<27;x+=2.2) tile(o,x,z,.94,.06,'#c0c6ad',.43);
			for(let x of [-8.45,8.45]) for(let i=0;i<6;i++)
				tile(o,x-.69+i*.275,z,.13,.95,'#d9deca',.45);
		}
		for(let x of [-8.5,8.5]){
			tile(o,x,0,1.6,43.2,'#415965',.32);
			for(let z=-19;z<20;z+=1.9) tile(o,x,z,.055,.8,'#b4bbad',.44);
			for(let z of [-6,6]) for(let i=0;i<6;i++)
				tile(o,x,z-.69+i*.275,.88,.13,'#d9deca',.46);
		}
		// Plaza, fountain and civic axis.
		tile(o,0,0,11.3,8.5,'#d6c8a8',.54);
		for(let k=-5;k<6;k++)line(o,k,-4.1,k,4.1,'#a3aa96',.035,.65);
		for(let k=-4;k<5;k++)line(o,-5.5,k,5.5,k,'#a3aa96',.035,.65);
		cylinder(o,0,.63,0,2.05,2.05,.22,'#a2ada0',32);
		cylinder(o,0,.85,0,1.77,1.77,.09,'#67969d',32);
		cylinder(o,0,.91,0,.44,.28,1.05,'#e0d4b0',14);
		cylinder(o,0,1.96,0,.27,.46,.17,'#e8d3aa',14);
		sphere(o,0,2.28,0,.19,.23,.19,'#d8ebe0',9,6);
		for(let x of [-5.9,5.9])for(let z of [-3,0,3]){
			edge(o,x,z,1.1,1.1,'#617f72',.62);shrub(o,x,z,.82,1.2);
		}
		for(let x of [-6.3,6.3])for(let z of [-5,5]) lamppost(o,x,z,.48);
		// Waterfront rail loop and a small park along the outside of the district.
		tile(o,0,19.3,55.5,3.4,'#667d7e',.36);
		track(o,-27,19,27,19,.53);track(o,-27,20.45,27,20.45,.53);
		bridgeEmbankment(o);
		// The civic core is one walkable district in a much larger downtown.
		// Layered commercial blocks extend the skyline beyond the landmarks.
		tile(o,0,-24.6,55.2,2.15,'#415965',.28);
		for(let x=-26;x<27;x+=1.85)tile(o,x,-24.6,.72,.065,'#bfccbd',.40);
		for(let x of [-21,-13,-4,5,14,23]){
			edge(o,x,-29.0,7.05,7.25,'#b0bcaa',.29);
			const h=6.4+random()*6.2;
			tower(o,x-1.45,-29.2,3.1,4.1,h,['#789ba4','#8fa9aa','#638894'][Math.floor(random()*3)]);
			tower(o,x+1.85,-29.6,2.75,3.4,h*.63+random()*2.4,'#a0b0a7');
			tower(o,x+.5,-26.6,2.2,1.9,2.1+random()*2.4,'#909e92');
			shrub(o,x-2.4,-25.82,.46,.7);
		}
		// Peripheral skyline deliberately stays behind the prominent destinations.
		for(let i=0;i<10;i++){
			let x=-25+i*5.5;
			if(i===2||i===5||i===8)continue;
			tower(o,x,-20.1,2.65,2.2,2.3+random()*5.2,i%2?'#7d9ca2':'#8ba1a4');
		}
		for(let z of [-15,-3,5,14]){
			tower(o,25.4,z,2.6,2.4,2.2+random()*3.1,'#879f99');
			tower(o,-25.1,z,2.15,2.4,1.8+random()*2.45,'#a1aa94');
		}
		// Airport peninsula: a real open airfield, beyond the urban street grid.
		box(o,45.5,-1.72,-8.7,34,1.2,43.5,'#243d48');
		box(o,45.5,-.53,-8.7,32.7,.61,42,'#799c99');
		box(o,45.5,.05,-8.7,31.3,.20,40.3,'#9eae95');
		tile(o,55.4,-9,5.8,35.8,'#536b72',.27);
		tile(o,49.5,-9,2.05,32.75,'#6c8283',.28);
		for(let z=-24.6;z<7;z+=2.8)tile(o,55.4,z,.11,1.15,'#e4dfc5',.39);
		for(let k=0;k<6;k++)for(let z of [-25.4,7.4])tile(o,53.1+k*.92,z,.55,1.0,'#ebdfbb',.40);
		for(let z of [-23.5,5.9])tile(o,52.55,z,7.75,1.72,'#718686',.31);
		tile(o,41.7,-9,15.1,13.2,'#b4bcb0',.31);
		tile(o,47.5,-9,2.45,13.1,'#829896',.37);
		for(let z=-24;z<8;z+=2.25){
			tile(o,49.45,z,.10,.92,'#e1c68b',.41);
			for(let x of [52.6,58.3])box(o,x,.41,z,.13,.12,.13,'#e0d6a6');
		}
		for(let z of [-12.4,-5.1]) {
			line(o,43.0,z,48.2,z,'#e3d6a3',.08,.44);
			plane(o,47.0,.53,z,Math.PI/2,.69);
		}
		// Landside access road and rail connection bridge.
		tile(o,31.5,6,12.4,2.0,'#415965',.33);
		tile(o,36.5,.5,1.85,12.3,'#415965',.33);
		tile(o,40.5,1.0,8.5,5.1,'#748986',.34);
		for(let x=37.1;x<44.6;x+=1.22)for(let z of [-.45,2.5])tile(o,x,z,.055,1.26,'#d3d5bf',.45);
		beam(o,25.8,19,31.3,19,.16,1.7,.27,'#9caeaa');beam(o,31.3,19,33.5,7.2,.16,1.7,.27,'#9caeaa');
		for(let i=0;i<4;i++)box(o,31.3+i*.55,-1.35,19-i*2.95,.5,1.64,.5,'#829c99');
		track(o,25.8,19,31.3,19,.53);track(o,31.3,19,33.5,7.2,.53);
		track(o,33.5,7.2,33.5,-2.6,.53);
		for(let z of [-23,-19,5,9])shrub(o,33,z,.42,1.0);
		// street trees, streetlamps, benches and little traffic signals.
		for(let x=-24;x<25;x+=2.7){
			if(Math.abs(x-8.5)<1||Math.abs(x+8.5)<1)continue;
			shrub(o,x,7.38,.51,.72);shrub(o,x,-7.55,.51,.75);
			if(Math.round(x)%3===0){lamppost(o,x,4.64,.49);lamppost(o,x,-4.65,.49);}
		}
		for(let z of [-16.2,-9,-2.4,2.6,9.3,16]){
			shrub(o,-7.16,z,.51,.64);shrub(o,7.16,z,.51,.68);
		}
		for(let x of [-9.9,9.9]) for(let z of [-7.6,7.6]){
			box(o,x,.5,z,.08,.83,.08,'#425a5e');
			box(o,x,1.33,z,.16,.31,.14,'#273f4a');
			box(o,x,1.36,z+.081,.09,.09,.025,'#e6b66b');
		}
		// Former landmark blocks become ordinary city fabric. Keep the civic
		// square, court and station as the central axis, not a cluster of every attraction.
		for(let x of [-17,17])for(let z of [-12,0,12]){
			if(z===0&&x===-17){
				tile(o,x,z,13.9,9.2,'#87a486',.55);
				tile(o,x,z,11.8,.9,'#d5cbb3',.67);tile(o,x,z,.9,7.8,'#d5cbb3',.67);
				ellipse(o,x,.72,z,1.7,1.7,'#cfd2bb',28);
				ellipse(o,x,.76,z,1.3,1.3,'#6a9fac',28);
				for(let dx of [-5.2,5.2])for(let dz of [-3.2,0,3.2])shrub(o,x+dx,z+dz,.68,1.1);
				continue;
			}
			for(let dx of [-4.8,0,4.8])for(let dz of [-2.5,2.5]){
				streetHouse(o,x+dx,z+dz,3.45,3.45,3.1+random()*4.0,Math.floor(random()*5));
			}
		}
		expandCity(o);
		return o;
	}
	// District fabric: narrow blocks, terraces, roof equipment, townhouses,
	// promenades, pocket gardens and a second shoreline across the river.
	function districtBase(o,x,z,w,d){
		box(o,x,-1.72,z,w,1.18,d,'#334958');
		box(o,x,-.53,z,w-.45,.61,d-.45,'#8aaba4');
		box(o,x,.05,z,w-.85,.20,d-.85,'#a6b59c');
	}
	function street(o,x,z,w,d){
		tile(o,x,z,w,d,'#495a63',.28);
		const horizontal=w>d, length=horizontal?w:d;
		for(let t=-length/2+1;t<length/2-.4;t+=2.0)
			tile(o,x+(horizontal?t:0),z+(horizontal?0:t),horizontal?.8:.06,horizontal?.06:.8,'#d3d1b6',.39);
	}
	function block(o,x,z,w,d){
		edge(o,x,z,w,d,'#c7c8b5',.27);
		tile(o,x,z,w-.45,d-.45,'#aab69d',.45);
	}
	function streetHouse(o,x,z,w,d,h,style){
		const colors=['#c49f82','#d4c0a3','#b97c6b','#a8bfc0','#c9b18a'];
		const paint=colors[style%colors.length],y=.55;
		windowed(o,x,y,z,w,h,d,paint,Math.max(2,Math.round(h/.8)),Math.max(2,Math.floor(w/.7)));
		for(let k=.75;k<h;k+=.8)box(o,x,y+k,z,w+.08,.055,d+.08,'#d9cbb3');
		box(o,x,y+h,z,w+.12,.12,d+.12,'#c8cdc0');
		if(style%3!==1)roofHip(o,x,y+h+.12,z,w+.18,d+.18,.48+style%2*.16,style%2?'#ae6651':'#607d7c');
		else{
			box(o,x,y+h+.12,z,w*.5,.3,d*.5,'#aab6ae');
			box(o,x+w*.21,y+h+.42,z-.25,.33,.16,.5,'#627d86');
		}
		box(o,x,y+.12,z+d/2+.035,.38,.62,.07,'#415d67');
		box(o,x,y+.77,z+d/2+.055,w*.78,.075,.14,'#dccba9');
	}
	function expandCity(o){
		// West: compact red-brick urban neighbourhood with civic gardens.
		districtBase(o,-43,-6,26,57);
		for(let z of [-24,-12,0,12])street(o,-43,z,25,1.65);
		for(let x of [-49,-37])street(o,x,-6,1.55,54);
		for(let ix=0;ix<3;ix++)for(let iz=0;iz<4;iz++){
			const x=-53.3+ix*9.4,z=-18+iz*12;
			block(o,x,z,7.55,9.25);
			if(ix===1&&(iz===0||iz===2)){
				// Campus landmarks get their own paved forecourts.
				tile(o,x,z,9.7,10.0,'#c9c7b2',.47);
				for(let dx of [-4.7,4.7])for(let dz of [-4.3,4.3])shrub(o,x+dx,z+dz,.6,.68);
				continue;
			}
			if(ix===1&&iz===1){
				tile(o,x,z,6.95,8.65,'#7fa287',.56);
				for(let t=-3;t<=3;t+=1.5){shrub(o,x-2.6,z+t,.67,.85);shrub(o,x+2.6,z+t,.67,.8);}
				tile(o,x,z,.70,7.7,'#d2c7a9',.67);
				ellipse(o,x,.72,z,1.25,1.25,'#d2c7a9',28);
				ellipse(o,x,.74,z,.85,.85,'#5a969d',28);
			}else{
				for(let k=0;k<3;k++){
					const zz=z-3+k*3.0;
					streetHouse(o,x-1.8,zz,2.5,2.38,2.0+random()*2.9,(ix+iz+k)%5);
					streetHouse(o,x+1.7,zz,2.72,2.38,2.3+random()*2.6,(ix+iz+k+1)%5);
				}
			}
		}
		for(let x=-54;x<-31;x+=2.6)for(let z of [-24.95,12.95]){
			shrub(o,x,z,.47,.66);if(Math.round(x)%3===0)lamppost(o,x,z,.48);
		}
		for(let z of [-6,6]){
			tile(o,-29,z,4.8,2.05,'#4b5c66',.31);
			line(o,-31.2,z,-26.8,z,'#d2d1b7',.07,.43);
		}
		// Northern skyline: a modern central business district.
		districtBase(o,-3,-42,61,15);
		street(o,-3,-39.6,59,1.9);
		for(let i=0;i<8;i++){
			const x=-29+i*7.45;
			block(o,x,-45,6.6,7.5);
			const h=[12.4,17.3,10.4,22.2,14.5,19.0,11.9,15.5][i];
			const paint=['#7897a8','#aab2ab','#7395a9','#527c92','#b3b4a4','#678a9b','#9babad','#7c969f'][i];
			if(i===3||i===5){
				const xx=x-.8,base=h*.51,mid=h*.30;
				windowed(o,xx,.55,-45,4.2,base,4.3,paint,Math.floor(base/1.15),5);
				windowed(o,xx,.55+base,-45,3.25,mid,3.35,paint,Math.floor(mid/1.05),4);
				windowed(o,xx,.55+base+mid,-45,2.22,h-base-mid,2.4,paint,4,3);
				for(let y of [.55+base,.55+base+mid,.55+h])box(o,xx,y,-45,y>h?2.35:y>.55+base?3.4:4.35,.15,y>h?2.5:y>.55+base?3.5:4.45,'#d1d3c8');
				cylinder(o,xx,.75+h,-45,.18,.025,2.9,'#e0d8c3',8);
			}else if(i===1){
				// An original cylindrical glass tower with vertical mullions.
				cylinder(o,x-.9,.55,-45,1.85,1.85,h,'#618b9b',28);
				for(let y=.8;y<h;y+=.85)cylinder(o,x-.9,y,-45,1.89,1.89,.065,'#bdd0cb',28);
				for(let j=0;j<16;j++){
					const a=j*TAU/16;
					cylinder(o,x-.9+Math.cos(a)*1.84,.55,-45+Math.sin(a)*1.84,.035,.035,h,'#ced5cb',6);
				}
				cylinder(o,x-.9,.55+h,-45,1.9,1.32,.38,'#c2ccc6',28);
			}else{
				tower(o,x-.9,-45,3.4,4.1,h,paint);
				for(let j=1;j<h/1.45;j++)box(o,x-.9,.3+j*1.45,-45,3.45,.045,4.15,'#aeb9b9');
				if(i%3===0)roofHip(o,x-.9,h+.46,-45,3.39,4.07,1.2,'#607d86');
			}
			streetHouse(o,x+2.05,-43,2.18,2.15,2.5+random()*2,i%5);
			shrub(o,x,-40.7,.49,.8);
		}
		// South bank: continuous riverfront, mixed use blocks and a park.
		districtBase(o,-4,43,100,20);
		street(o,-4,37,98,1.65);street(o,-4,48,98,1.65);
		for(let x=-48;x<45;x+=11.5){
			if(Math.abs(x+36.5)>.25)street(o,x,42,1.6,18.6);
			const xx=x+5.7;
			if(xx<-43||xx>43)continue;
			block(o,xx,42.2,9.1,8.9);
			if(xx<-30){
				// A superblock for the stadium and sports plaza, with no road through the bowl.
				tile(o,-36.55,42.2,20.5,9.7,'#b2c5ae',.49);
				continue;
			}
			if([-19.3,15.2,38.2].some(target=>Math.abs(xx-target)<.4)){
				tile(o,xx,42.2,10.4,9.4,'#c8c5b1',.49);
				continue;
			}
			if(Math.abs(xx-6)<7){
				tile(o,xx,42.2,8.5,8.3,'#82a78b',.56);
				tile(o,xx,42.2,1.05,7.8,'#d0cbb2',.68);
				tile(o,xx,42.2,7.5,.85,'#d0cbb2',.69);
				ellipse(o,xx,.73,42.2,1.35,1.35,'#cbceb0',28);
				ellipse(o,xx,.75,42.2,.96,.96,'#669fa4',28);
				for(let dx of [-3.1,3.1])for(let zz of [39.1,42.2,45.3])shrub(o,xx+dx,zz,.7,1.12);
			}else{
				for(let dx of [-2.1,2.1])for(let dz of [-2.05,2.05])
					streetHouse(o,xx+dx,42.2+dz,3.2,3.05,2.7+random()*5,Math.floor(random()*5));
			}
		}
		for(let x=-52;x<46;x+=2.4){
			tile(o,x,34.1,2.4,1.6,'#d1cbbb',.39);
			if(Math.round(x)%3===0)lamppost(o,x,33.85,.59);
			if(Math.round(x)%2===0)shrub(o,x,35.0,.53,.83);
		}
		// South-side promenade and boardwalk, with a planted buffer along
		// the waterfront rather than an empty strip next to the street.
		tile(o,-4,51.0,97.8,2.65,'#bbc5ad',.31);
		tile(o,-4,52.0,97.8,.70,'#d2c7ae',.43);
		for(let x=-50;x<45;x+=3.6){
			box(o,x,.42,50.8,1.23,.16,1.10,'#a4b49b');
			shrub(o,x,50.8,.58,.70);
			if(Math.round(x)%2===0){lamppost(o,x,52,.49);}
		}
		for(let x=-48;x<45;x+=5.2){
			box(o,x,.46,51.83,.85,.22,.28,'#6e7770');
			box(o,x,.68,51.83,.92,.08,.32,'#b4976e');
		}
		for(let x of [-24,8.5,26]){
			beam(o,x,22.5,x,34.8,.28,2.45,.3,'#aab5ad');
			beam(o,x,22.5,x,34.8,.60,1.86,.075,'#566b72');
			for(let z=24;z<34;z+=2.5){
				box(o,x,-1.66,z,.54,2.0,.61,'#899e9f');
				for(let dx of [-1.14,1.14])box(o,x+dx,.58,z,.07,.6,.07,'#d3cbb6');
			}
			for(let dx of [-1.14,1.14])beam(o,x+dx,22.5,x+dx,34.8,1.12,.065,.075,'#d3cbb6');
			// Connect the bridge to a local street on both banks.
			street(o,x,35.6,1.86,2.6);
		}
		// Water glints are deliberately irregular (not a synthetic grid).
		for(let i=0;i<100;i++){
			const x=-57+random()*112,z=24.1+random()*8.6;
			beam(o,x,z,x+.35+random()*1.6,z-.05,-1.64,.05,.02,i%4===0?'#80b4b8':'#4b8596');
		}
		for(let [x,z,yaw] of [[-38,28.1,.9],[-3,29.8,-.8],[26,26.6,1.2]]){
			box(o,x,-1.64,z,.62,.28,2.0,'#e1d5c4',yaw);
			box(o,x,-1.35,z,.42,.32,.88,'#8d7666',yaw);
			box(o,x,-1.03,z,.48,.065,1.05,'#e6e0d1',yaw);
		}
	}
	function bridgeEmbankment(o){
		for(let x=-25;x<28;x+=5){
			box(o,x,-.37,22.7,1.35,.9,1.03,'#718b88');
			box(o,x,.36,22.65,1.65,.13,1.05,'#b5bea6');
		}
		for(let i=0;i<12;i++) line(o,-27+i*4.4,24.8,-24.5+i*4.4,24.8,'#77a4a6',.045,-.65);
	}
	function ovalBand(o,x,y,z,rx,rz,ix,iz,h,col,segments=40){
		for(let i=0;i<segments;i++){
			const a=i*TAU/segments,b=(i+1)*TAU/segments;
			const pt=(a,r,t,yy)=>[x+Math.cos(a)*r,yy,z+Math.sin(a)*t];
			const shade=.78+.22*(.5+.5*Math.sin(a+.9));
			quad(o,pt(a,rx,rz,y),pt(b,rx,rz,y),pt(b,rx,rz,y+h),pt(a,rx,rz,y+h),col,shade);
			quad(o,pt(a,rx,rz,y+h),pt(b,rx,rz,y+h),pt(b,ix,iz,y+h),pt(a,ix,iz,y+h),col,1.05);
			quad(o,pt(a,ix,iz,y),pt(b,ix,iz,y),pt(b,ix,iz,y+h),pt(a,ix,iz,y+h),col,shade*.92);
		}
	}
	function court(o,x,z,y,w,d){
		tile(o,x,z,w,d,'#c79367',y);
		const q=y+.10,k='#f0e4cb';
		for(let a of [-1,1]) {
			line(o,x+a*w/2,z-d/2,x+a*w/2,z+d/2,k,.045,q);
			line(o,x-w/2,z+a*d/2,x+w/2,z+a*d/2,k,.045,q);
			const zz=z+a*(d/2-.86);
			line(o,x-w*.22,zz,x+w*.22,zz,k,.045,q);
			line(o,x-w*.22,z+a*d/2,x-w*.22,zz,k,.045,q);
			line(o,x+w*.22,z+a*d/2,x+w*.22,zz,k,.045,q);
			box(o,x,y+.17,z+a*(d/2-.12),.065,.86,.065,'#d7d8c8');
			box(o,x,y+.94,z+a*(d/2-.16),.57,.36,.08,'#f3e8d7');
			cylinder(o,x,y+.85,z+a*(d/2-.36),.1,.1,.05,'#c57856',12);
		}
		line(o,x-w/2,z,x+w/2,z,k,.045,q);
		for(let i=0;i<24;i++){const a=i*TAU/24,b=(i+1)*TAU/24,r=w*.14;line(o,x+Math.cos(a)*r,z+Math.sin(a)*r,x+Math.cos(b)*r,z+Math.sin(b)*r,k,.04,q);}
	}
	function building(m){
		const o=[],{id,x,z,w,d}=m,y=.56;
		tile(o,x,z,w+1.1,d+.8,'#d4c9a8',.55);
		switch(id){
			case 'places':
				box(o,x,y,z,9,2.7,6.6,'#8aaea6');
				windowed(o,x,y+.25,z,8.8,2.4,6.5,'#7caaa4',2,5);
				box(o,x,3.27,z,9.3,.18,6.9,'#ced2b6');
				cylinder(o,x,3.45,z,2.86,2.86,.44,'#426e78',24);
				sphere(o,x,5.95,z,2.5,2.5,2.5,'#568f96',20,13);
				// sculptural atlas meridians and latitudes painted with thin arcs.
				for(let j=0;j<3;j++) {
					const lat=(j-1)*.55,rad=2.51*Math.cos(lat),yy=5.95+2.51*Math.sin(lat);
					for(let i=0;i<32;i++){let a=i*TAU/32,b=(i+1)*TAU/32;beam(o,x+rad*Math.cos(a),z+rad*Math.sin(a),x+rad*Math.cos(b),z+rad*Math.sin(b),yy,.045,.050,'#b6d5c4');}
				}
				// continent-like raised geometric land (decorative, not a geographic map).
				for(let i=0;i<25;i++){
					const u=(i*.81)%TAU,v=Math.sin(i*2.6)*.8;
					if(i%3===0)continue;
					sphere(o,x+2.37*Math.cos(v)*Math.cos(u),5.95+2.37*Math.sin(v),z+2.37*Math.cos(v)*Math.sin(u),.32,.28,.3,'#91b4a0',6,4);
				}
				entrance(o,x,z+3.39,2.2,2.1,y+.06);
				break;
			case 'rules':
				box(o,x,y,z,12,.3,8.0,'#ded2b1');
				windowed(o,x,y+.3,z,11.15,3.45,7.8,'#c7bda1',2,6);
				box(o,x,y+.4,z+3.92,8.3,3.2,.6,'#a4a58d');
				columns(o,x,z+4.25,7,9.9,3.25,y+.4);
				box(o,x,4.3,z,12.2,.32,8.4,'#e3d0a8');
				roofHip(o,x,4.62,z,12.2,8.3,1.1,'#b9ad91');
				cylinder(o,x,5.25,z,2.1,2.1,.58,'#d5c8a7',24);
				sphere(o,x,6.22,z,2.05,1.75,2.05,'#b1beaf',24,12);
				cylinder(o,x,7.8,z,.28,.24,.68,'#dfd1af',9);
				cylinder(o,x,8.47,z,.34,.06,.54,'#d5c39c',9);
				entrance(o,x,z+4.35,2.45,2.5,y+.42,'#526b6c');
				break;
			case 'institute':
				windowed(o,x-1.7,y,z,5.1,8.65,7.6,'#779ca5',6,4);
				windowed(o,x+2.3,y,z+.28,3.25,6.0,6.7,'#658c9a',4,3);
				box(o,x-1.7,9.2,z,5.16,.16,7.65,'#b6c7b8');
				box(o,x-1.7,9.36,z,2.7,.38,2.3,'#aec1bd');
				cylinder(o,x-1.7,9.74,z,.08,.035,.9,'#e1d4b2',6);
				box(o,x+2.3,6.55,z+.28,3.36,.15,6.85,'#c1d1bd');
				for(let i=0;i<4;i++)box(o,x-3.45+i*1.15,9.38,z-2,.73,.28,1.0,'#547a86');
				entrance(o,x-1.6,z+3.85,2.65,2.4,y+.08);
				break;
			case 'bookshelf':
				windowed(o,x,y,z,10,3.9,7.5,'#c0a771',3,5);
				box(o,x,4.46,z,10.3,.18,7.9,'#e5cb91');
				roofHip(o,x,4.63,z,10.5,8.1,.92,'#788d83');
				box(o,x,y,z+3.89,7.3,3.74,.35,'#b49b66');
				columns(o,x,z+4.1,5,7.2,3.5,y+.20);
				box(o,x,4.52,z+4.07,8.25,.27,.9,'#e4cd91');
				entrance(o,x,z+4.31,2.4,2.4,y+.13);
				break;
			case 'screen':
				box(o,x,y,z,10,4.02,7.6,'#a26465');
				box(o,x,y+.08,z+3.86,10.05,3.94,.4,'#775561');
				box(o,x,4.58,z,10.15,.3,7.8,'#d7a26f');
				box(o,x,4.88,z-.65,6.9,.53,5.5,'#b77f77');
				box(o,x,2.9,z+4.2,7.3,.87,.7,'#d5b17b');
				for(let i=0;i<9;i++)box(o,x-3.35+i*.84,3.02,z+4.58,.14,.13,.06,'#fff0b5');
				for(let i=0;i<3;i++){
					box(o,x-3.5+i*3.5,y+.52,z+4.1,1.32,1.96,.12,'#c49386');
					box(o,x-3.5+i*3.5,y+.64,z+4.18,1.02,1.7,.085,['#4a6a7c','#d6a170','#7a5369'][i]);
				}
				entrance(o,x,z+4.22,2.7,2.3,y+.08,'#514551');
				for(let dx of [-4.55,-3.9,3.9,4.55]){
					box(o,x+dx,y+.18,z+4.12,.10,3.75,.11,'#e2b17c');
					box(o,x+dx,4.25,z+4.12,.18,.13,.19,'#f2d0a0');
				}
				box(o,x-4.1,3.6,z+4.34,.58,2.35,.20,'#bf8c75');
				for(let j=0;j<5;j++)box(o,x-4.1,3.82+j*.37,z+4.48,.25,.13,.04,'#f4d18c');
				for(let dx of [-3.55,3.55]){
					box(o,x+dx,.57,z+4.35,1.10,.48,.48,'#d0b5a2');
					shrub(o,x+dx,z+4.35,1.02,.64);
				}
				break;
			case 'stadium': {
				// Open bowl, elevated seating tiers and a playing surface.
				ellipse(o,x,y+.05,z,6.6,4.5,'#91a899',48);
				ovalBand(o,x,y,z,6.35,4.25,4.45,2.95,1.2,'#c9c4af',44);
				for(let i=0;i<4;i++)ovalBand(o,x,y+1.2+i*.32,z,6.17-i*.48,4.1-i*.34,5.63-i*.48,3.71-i*.34,.26,i%2?'#8baba4':'#a7bdaf',44);
				ovalBand(o,x,2.02,z,6.61,4.42,6.28,4.14,.67,'#d7d5bf',44);
				for(let i=0;i<20;i++){
					const a=i*TAU/20,xx=x+6.37*Math.cos(a),zz=z+4.23*Math.sin(a);
					box(o,xx,1.1,zz,.17,1.52,.18,'#6d8887',-a);
				}
				tile(o,x,z,7.7,5.3,'#79a281',.69);
				court(o,x,z, .81,4.2,3.8);
				for(let a of [-1,1])for(let b of [-1,1]){
					const xx=x+a*4.8,zz=z+b*3.4;
					box(o,xx,2.45,zz,.09,2.18,.09,'#6e888b');
					box(o,xx,4.56,zz,.9,.22,.32,'#d9ddbd');
				}
				entrance(o,x,z+4.45,2.1,1.65,.62);
				break;
			}
			case 'travel':
				windowed(o,x-1.8,y,z+.55,9.5,2.9,6.2,'#86adb0',2,6);
				box(o,x-1.8,3.45,z+.55,10.05,.24,6.65,'#d7dbca');
				box(o,x-1.8,3.69,z+.55,7.65,.25,5.9,'#93aead');
				for(let i=0;i<4;i++) box(o,x-5.2+i*2.3,3.98,z+.55,1.1,.18,4.2,'#587f8a');
				cylinder(o,x+5,y,z-.8,.62,.48,4.1,'#d6ccb0',12);
				cylinder(o,x+5,4.66,z-.8,1.06,.85,.63,'#52797f',12);
				cylinder(o,x+5,5.29,z-.8,1.16,.20,.34,'#dbd8b7',12);
				plane(o,x-5,.82,z+5.0,Math.PI/2,.56);
				entrance(o,x-1.8,z+3.78,2.5,2.4,y+.05);
				break;
			case 'systems':
				windowed(o,x,y,z,10.6,3.05,6.6,'#b9ae83',2,5);
				// broad curved train shed over terminal hall.
				for(let k=0;k<14;k++){
					const a=Math.PI*k/14,b=Math.PI*(k+1)/14;
					const p=[x+Math.cos(a)*5.5,3.5+Math.sin(a)*2.1],q=[x+Math.cos(b)*5.5,3.5+Math.sin(b)*2.1];
					quad(o,[p[0],p[1],z-3.6],[q[0],q[1],z-3.6],[q[0],q[1],z+3.6],[p[0],p[1],z+3.6],'#759ca0',.82+.18*Math.sin(a));
					triangle(o,[x,3.5,z+3.6],[p[0],p[1],z+3.6],[q[0],q[1],z+3.6],'#b5c7b8',1);
				}
				for(let i=0;i<5;i++)box(o,x-4+i*2,y+.24,z+3.36,1.3,2.62,.08,'#5e7e84');
				entrance(o,x,z+3.5,2.8,2.5,y+.1);
				break;
			case 'else':
				windowed(o,x,y,z,8.8,4.65,7.7,'#b7806f',3,4);
				box(o,x,5.21,z,9.2,.26,8,'#e0b28d');
				roofHip(o,x,5.47,z,9.35,8.2,.87,'#7b6671');
				box(o,x,y+.2,z+3.93,6.5,3.75,.17,'#956a68');
				for(let i=0;i<5;i++)box(o,x-2.78+i*1.38,y+.2,z+4.03,.1,3.69,.15,'#e9bf94');
				box(o,x,3.45,z+4.2,6.8,.55,.85,'#d4a36f');
				for(let i=0;i<14;i++)box(o,x-3.1+i*.48,3.59,z+4.65,.13,.13,.055,'#ffe1a0');
				entrance(o,x,z+4.16,2.25,2.4,y+.08);
				for(let dx of [-3.8,-2.7,2.7,3.8]){
					box(o,x+dx,.64,z+4.19,.13,4.33,.17,'#d7ae91');
					box(o,x+dx,4.95,z+4.19,.29,.13,.29,'#f0cf9f');
				}
				box(o,x,5.40,z+2.8,5.90,.12,.42,'#e2b690');
				for(let dx of [-3.1,3.1])lamppost(o,x+dx,z+4.7,.6);
				break;
		}
		for(let xx of [x-w*.5-.4,x+w*.5+.4]){
			if(id!=='travel'){shrub(o,xx,z+2.7,.52,.85);lamppost(o,xx,z+d*.5,.51);}
		}
		return o;
	}
	function shelf(out,x,z,w,h=4.7,y=.25,turn=false) {
		const wood='#9e7952',dark='#715640',books=['#7c9090','#be7765','#d6b479','#e7d3a4','#6b8386','#a49f79'];
		const add=(a,b,c,ww,hh,dd,col)=>{let p=rotated(x,y,z,turn?Math.PI/2:0,a,b,c);box(out,...p,ww,hh,dd,col,turn?Math.PI/2:0);};
		add(0,0,0,w,h,.58,dark);
		for(let i=0;i<5;i++){
			add(0,i*(h/5),.37,w,.15,.38,wood);
			let off=-w/2+.25;
			while(off<w/2-.28){
				const bw=.16+random()*.22,bh=.41+random()*.36;
				add(off,i*h/5+.15,.45,bw,bh,.26,books[Math.floor(random()*books.length)]);
				off+=bw+.033;
			}
		}
		add(-w/2,0,.36,.15,h,.42,wood);add(w/2,0,.36,.15,h,.42,wood);
		add(0,h,.35,w+.2,.14,.43,'#d0b17b');
	}
	function chair(o,x,z,y,col='#a96e6d',yaw=0) {
		box(o,x,y+.32,z,.64,.17,.63,col,yaw);
		const q=rotated(x,y,z,yaw,0,0,-.29);
		box(o,q[0],y+.48,q[2],.65,.63,.15,col,yaw);
		for(let i of [-1,1]) {const r=rotated(x,y,z,yaw,i*.22,0,.18);box(o,r[0],y,r[2],.10,.32,.1,'#4c5558',yaw);}
	}
	function table(o,x,z,w,d,col='#a79670') {
		for(let a of [-1,1])for(let b of [-1,1])box(o,x+a*w*.36,.35,z+b*d*.34,.14,1,.14,'#6b706a');
		box(o,x,1.35,z,w,.16,d,col);
	}
	// A purpose-built airport cutaway, with an airside apron behind the glass.
	function airportTerminal(){
		const o=[],glass=[],stone='#d4d9cf',steel='#849b9b',ink='#284957',gold='#e6bb70';
		const white='#e8e5d6',teal='#527c82',apron='#829294';
		const px=(x,y,z,w,h,d,c,yaw=0)=>box(o,x,y,z,w,h,d,c,yaw);
		function strut(a,b,w,col){
			// Rectangular cross section following a 3D structural member.
			const v=vectorSub(b,a),t=norm(v),side=norm(cross(t,Math.abs(t[1])>.95?[1,0,0]:[0,1,0])),up=norm(cross(side,t));
			const corners=p=>[-1,1].flatMap(i=>[-1,1].map(j=>p.map((m,k)=>m+w*.5*(i*side[k]+j*up[k]))));
			const c=corners(a),d=corners(b);
			for(const [i,j] of [[0,1],[1,3],[3,2],[2,0]])quad(o,c[i],c[j],d[j],d[i],col,i===0?.8:1.04);
			quad(o,c[0],c[1],c[3],c[2],col,.8);quad(o,d[0],d[1],d[3],d[2],col,1.05);
		}
		const letters={
			A:['01110','10001','10001','11111','10001','10001','10001'],
			B:['11110','10001','10001','11110','10001','10001','11110'],
			D:['11110','10001','10001','10001','10001','10001','11110'],
			E:['11111','10000','10000','11110','10000','10000','11111'],
			G:['01111','10000','10000','10111','10001','10001','01111'],
			I:['111','010','010','010','010','010','111'],
			L:['10000','10000','10000','10000','10000','10000','11111'],
			M:['10001','11011','10101','10101','10001','10001','10001'],
			N:['10001','11001','10101','10011','10001','10001','10001'],
			O:['01110','10001','10001','10001','10001','10001','01110'],
			P:['11110','10001','10001','11110','10000','10000','10000'],
			R:['11110','10001','10001','11110','10100','10010','10001'],
			S:['01111','10000','10000','01110','00001','00001','11110'],
			T:['11111','00100','00100','00100','00100','00100','00100'],
			U:['10001','10001','10001','10001','10001','10001','01110'],
			W:['10001','10001','10001','10101','10101','10101','01010'],
			Y:['10001','10001','01010','00100','00100','00100','00100'],
			'0':['01110','10001','10011','10101','11001','10001','01110'],
			'1':['010','110','010','010','010','010','111'],
			'2':['01110','10001','00001','00010','00100','01000','11111'],
			'4':['00010','00110','01010','10010','11111','00010','00010'],
			'5':['11111','10000','11110','00001','00001','10001','01110'],
			'6':['01110','10000','10000','11110','10001','10001','01110'],
			'8':['01110','10001','10001','01110','10001','10001','01110'],
			':':['0','1','1','0','1','1','0'],
			' ':['000','000','000','000','000','000','000']
		};
		function label(s,x,top,z,size,col){
			// Fine pixel signage on the terminal's modeled information boards.
			let dx=0;
			for(const letter of s){
				const rows=letters[letter]||letters[' '];
				rows.forEach((row,j)=>[...row].forEach((v,i)=>{
					if(v==='1'){
						const a=x+dx+i*size,b=top-j*size;
						quad(o,[a,b-size*.86,z],[a+size*.88,b-size*.86,z],[a+size*.88,b,z],[a,b,z],col,1.1);
					}
				}));
				dx+=(rows[0].length+1)*size;
			}
		}
		function traveler(x,z,coat,yaw=0,bag=true){
			const y=.4;
			ellipse(o,x,.38,z,.4,.29,'#929f97',12);
			const q=(a,b,c)=>rotated(x,y,z,yaw,a,b,c);
			for(const a of [-.105,.105]){
				px(...q(a,0,0),.13,.42,.16,'#374b55',yaw);
				px(...q(a,0,.075),.16,.09,.28,'#344653',yaw);
			}
			px(...q(0,.36,0),.39,.52,.27,coat,yaw);
			for(const a of [-.245,.245])px(...q(a,.39,0),.115,.40,.14,coat,yaw);
			sphere(o,...q(0,1.02,0),.18,.20,.17,'#e2bb94',10,6);
			sphere(o,...q(0,1.125,-.025),.185,.103,.17,'#40525a',10,5);
			if(bag){
				const a=q(.43,0,.13);px(...a,.30,.42,.25,'#a88967',yaw);
				px(...q(.43,.42,.13),.17,.15,.05,ink,yaw);
				px(...q(.43,.045,.13),.33,.06,.28,ink,yaw);
			}
		}
		function bench(x,z,yaw,col=teal,count=4){
			// A continuous row of upholstered airport seats, metal frames and armrests.
			const q=(a,b,c)=>rotated(x,.37,z,yaw,a,b,c);
			const w=count*.78;
			px(...q(0,.22,0),w,.12,.64,'#7a8d90',yaw);
			for(let i=0;i<count;i++){
				const xx=(i-(count-1)/2)*.78;
				px(...q(xx,.33,.02),.71,.16,.64,col,yaw);
				px(...q(xx,.48,-.29),.71,.68,.15,col,yaw);
				px(...q(xx-.36,.57,.03),.055,.31,.51,'#91a6a6',yaw);
			}
			for(const a of [-w*.37,w*.37])px(...q(a,0,0),.095,.25,.70,'#6b7f81',yaw);
			px(...q(w*.5,.57,.03),.065,.31,.51,'#91a6a6',yaw);
		}
		function planter(x,z){
			cylinder(o,x,.37,z,.57,.48,.52,'#b7b6a1',14);
			cylinder(o,x,.89,z,.43,.43,.035,'#7b8470',12);
			shrub(o,x,z,.88,1.14);
		}
		function jet(x,z,yaw,scale,tail){
			// Rounded fuselage, swept wings, twin nacelles, cabin windows and landing gear.
			const p=(a,b,c)=>rotated(x,.32,z,yaw,a*scale,b*scale,c*scale);
			const fuselage=[
				[-4.4,.08],[-4.06,.32],[-3.65,.50],[-3.1,.54],[2.9,.54],[3.55,.49],[4.03,.32],[4.27,.04]
			];
			for(let j=0;j<fuselage.length-1;j++)for(let i=0;i<16;i++){
				const a=i*TAU/16,b=(i+1)*TAU/16,ring=(k,t)=>p(Math.cos(t)*fuselage[k][1],.91+Math.sin(t)*fuselage[k][1],fuselage[k][0]);
				quad(o,ring(j,a),ring(j,b),ring(j+1,b),ring(j+1,a),white,.83+.22*(1+Math.sin(a))/2);
			}
			for(let side of [-1,1]){
				const wing=[p(0,.77,1.06),p(side*4.15,.72,-.78),p(side*4.34,.72,-1.35),p(0,.77,-1.15)];
				quad(o,...wing,'#e3e6d6',1.04);
				quad(o,wing[1],wing[2],p(side*4.34,.61,-1.35),p(side*4.15,.61,-.78),'#9dadab',.96);
				quad(o,p(0,.91,-2.70),p(side*1.55,1,-3.27),p(side*1.65,1,-3.64),p(0,.91,-3.56),'#e3e5d8',1.05);
				// Rounded engine nacelles; the dark front openings remain visible.
				const n=p(side*1.65,.56,-.03);
				for(let j=0;j<16;j++){
					const a=j*TAU/16,b=(j+1)*TAU/16;
					const f=(u,v)=>p(side*1.65+.31*Math.cos(u),.55+.31*Math.sin(u),v);
					quad(o,f(a,.26),f(b,.26),f(b,-.73),f(a,-.73),'#d3dccc',.82+.18*(1+Math.sin(a))/2);
					triangle(o,p(side*1.65,.55,.271),f(a,.271),f(b,.271),'#40555e',1);
				}
				for(let i=0;i<13;i++){
					const v=-2.85+i*.43,a=side*.506;
					quad(o,p(a,1.07,v),p(a,1.07,v+.14),p(a,.96,v+.14),p(a,.96,v),'#425f69',1);
				}
				quad(o,p(side*.37,1.20,3.49),p(side*.20,1.16,3.91),p(side*.26,1.06,3.93),p(side*.44,1.09,3.52),'#395560',1);
				const wheel=p(side*.38,.12,-.29);
				px(...wheel,.15*scale,.19*scale,.22*scale,'#354952',yaw);
			}
			triangle(o,p(0,1.13,-2.45),p(0,2.57,-3.48),p(0,1.05,-4.06),tail,1);
			quad(o,p(.018,1.54,-2.83),p(.018,1.65,-3.78),p(.018,1.84,-3.72),p(.018,1.72,-3.04),'#ecd6a4',1);
			px(...p(0,.08,2.83),.13*scale,.16*scale,.23*scale,'#354952',yaw);
		}
		// Two-level stone plinth: concourse and the lower concrete airfield.
		px(0,-.66,-4.3,24.6,.75,26.2,'#2b4854');
		px(0,.09,-4.3,24.2,.19,25.8,'#71898a');
		px(0,.28,2,23.8,.08,13.1,stone);
		px(0,.24,-10.65,23.8,.07,12.15,apron);
		// Quiet stone-joint lines and a polished flooring pattern.
		for(let x=-11;x<12;x+=2.2)line(o,x,-4.5,x,8.45,'#aab9b1',.022,.374);
		for(let z=-4.42;z<8.5;z+=2.15)line(o,-11.8,z,11.8,z,'#aab9b1',.022,.374);
		px(0,.365,5.6,23.5,.015,1.0,'#b8cbc5');
		for(let z of [5.05,6.15])line(o,-11.7,z,11.7,z,'#638a8c',.045,.391);
		// Apron markings, parking positions and ground vehicles.
		for(let x of [-6.1,6.1]){
			line(o,x,-16.3,x,-5.05,'#e3bb72',.105,.32);
			for(let z=-16.1;z<-7;z+=1.12)line(o,x-5.3,z,x-5.3,z+.53,'#d9dfc8',.055,.322);
			line(o,x-4.75,-15.3,x+4.75,-15.3,'#d1d9cb',.085,.326);
			ellipse(o,x,.321,-11,4.1,1.5,'#6e8387',28);
		}
		jet(-6.0,-11.5,Math.PI/2,.99,'#427982');
		jet(6.25,-11.6,-Math.PI/2,1.02,'#b77b62');
		for(const [x,z] of [[-10.3,-7.3],[9.8,-7.1],[.2,-15.5]]){
			px(x,.31,z,.74,.39,1.23,'#e2d5b0');
			px(x,.69,z+.32,.70,.33,.53,'#5c7d89');
			for(let k of [-1,1])for(let t of [-1,1])px(x+k*.37,.35,z+t*.38,.13,.25,.22,'#39525c');
		}
		// Two articulated, glazed jet bridges connect the concourse to the apron.
		for(const x of [-3.5,3.5]){
			px(x,1.25,-6.6,1.17,1.36,3.95,'#c5cfbf');
			px(x,1.64,-6.65,1.19,.75,3.76,'#638996');
			for(let z=-8.2;z<-4.7;z+=.72)px(x,1.60,z,1.22,.91,.075,'#bdcdcb');
			px(x,2.63,-6.65,1.34,.17,4.05,'#e5ddc5');
			cylinder(o,x,.32,-7.9,.13,.13,1.1,'#708a92',9);
			px(x,1.27,-8.8,1.48,1.5,1.21,'#b6c6c6');
		}
		// The sculpted curtain wall: steel mullions, clear blue-green glazing, and a raised ribbon canopy.
		for(let x=-11.6;x<12;x+=1.45){
			px(x,.36,-4.56,.075,7.6,.11,steel);
			if(x<10.2)for(let k=0;k<4;k++){
				const y=.54+k*1.83;
				quad(glass,[x+.085,y,-4.57],[x+1.36,y,-4.57],[x+1.36,y+1.71,-4.57],[x+.085,y+1.71,-4.57],'#a1cdd0',1);
			}
		}
		for(let y of [.39,2.32,4.14,5.96,7.91])px(0,y,-4.56,23.5,.105,.135,steel);
		for(let x of [-11.65,-5.8,0,5.8,11.65]){
			cylinder(o,x,.37,-3.95,.19,.15,7.92,'#c5d2c7',12);
			px(x,.37,-3.95,.56,.14,.56,'#91a39e');
			strut([x,6.95,-3.95],[x,8.9,-2.4],.17,white);
			strut([x,6.95,-3.95],[x,8.45,-5.7],.17,white);
		}
		// Cutaway ceiling: visible laminated arches and suspended high-level lighting.
		for(let x of [-11.65,-6.0,-.25,5.5,11.65]){
			const ar=[];
			for(let i=0;i<=12;i++){
				const z=-5.7+i*1.13,y=8.2+1.66*Math.sin(i*Math.PI/12);
				ar.push([x,y,z]);
			}
			for(let i=0;i<ar.length-1;i++)strut(ar[i],ar[i+1],.17,'#e3d7ba');
			// Only the rear ribbon of the roof is filled; the rest is open to the viewer.
		}
		for(let i=0;i<4;i++){
			const z=-5.7+i*.84,y=8.2+1.66*Math.sin((i*.84/13.56)*Math.PI);
			px(0,y,z,23.7,.16,.17,'#b8c9c7');
			if(i<3)quad(o,[-11.82,y+.10,z],[11.82,y+.10,z],[11.82,y+.33,z+.72],[-11.82,y+.33,z+.72],'#c8d4cc',1.06);
		}
		for(let x of [-8.7,-2.9,2.9,8.7])for(let z of [-.5,4.5]){
			px(x,7.65,z,.036,1.21,.036,'#b3c1bc');
			px(x,7.48,z,2.8,.12,.16,'#637d83');
			px(x,7.40,z,2.55,.08,.12,'#f8dea2');
		}
		// Tall gate wayfinding signs and sculpted desks.
		for(const [x,number] of [[-5.85,'A12'],[5.85,'A14']]){
			px(x,3.37,-3.8,2.75,.99,.22,ink);
			label(number,x-.72,4.12,-3.676,.13,'#f7d080');
			px(x,.37,-2.8,2.48,1.1,.78,'#96b0ad');
			px(x,1.47,-2.8,2.68,.13,.93,white);
			px(x+.7,1.59,-2.95,.57,.43,.10,'#365666');
			px(x+.7,1.65,-2.885,.46,.30,.025,'#8fb9bb');
			for(let k=0;k<3;k++){
				const zz=-1.8+k*.78;
				cylinder(o,x-1.25,.37,zz,.07,.07,.83,'#849698',8);
				cylinder(o,x+1.25,.37,zz,.07,.07,.83,'#849698',8);
				if(k<2){strut([x-1.25,1.14,zz],[x-1.25,1.14,zz+.78],.04,'#c7a461');strut([x+1.25,1.14,zz],[x+1.25,1.14,zz+.78],.04,'#c7a461');}
			}
		}
		// Suspended departures board, with gate numbers and status rows.
		for(let x of [-2.55,2.55])px(x,4.72,-.6,.09,2.85,.09,steel);
		px(0,3.25,-.6,6.8,1.95,.28,'#213e51');
		px(0,4.79,-.44,6.52,.31,.06,'#406773');
		label('DEPARTURES',-3.0,5.00,-.394,.086,'#f5e3b6');
		for(let i=0;i<3;i++){
			const y=4.54-i*.40;
			label(['LONDON','MIAMI','SEATTLE'][i],-3.00,y,-.43,.049,'#c8d8d6');
			label(['A12','A14','A16'][i],-.02,y,-.43,.049,'#e9d297');
			label(['BOARDING','GATE OPEN','ON TIME'][i],1.08,y,-.43,.044,i===0?'#eecb78':'#b5cebd');
			px(0,y-.37,-.418,6.1,.012,.016,'#68848a');
		}
		// Lounge clusters, marble tables, live plants, and passengers with carry-ons.
		for(let x of [-7.25,5.5]){
			bench(x,1.35,0,teal,4);
			bench(x,2.27,Math.PI,'#8eaaa5',4);
			bench(x,3.9,0,teal,4);
			bench(x,4.82,Math.PI,'#8eaaa5',4);
		}
		for(let x of [-10.1,9.6])for(let z of [.2,5.1])planter(x,z);
		cylinder(o,-1.25,.38,3.7,.16,.13,.65,'#718a89',12);
		cylinder(o,-1.25,1.03,3.7,.83,.83,.12,'#e4dccc',24);
		cylinder(o,1.3,.38,3.7,.16,.13,.65,'#718a89',12);
		cylinder(o,1.3,1.03,3.7,.83,.83,.12,'#e4dccc',24);
		for(const [x,z,coat,angle,bag] of [[-3,4.7,'#a7755e',-.25,true],[.6,6.65,'#6a9195',.65,true],[3.3,.2,'#b99c6d',2.9,true],[-5.5,-1.2,'#607a80',Math.PI,true],[6.3,-1.0,'#ad806b',Math.PI,true],[10.2,6.3,'#57717a',-.7,false],[-10.3,7,'#b4997a',1.25,true]])traveler(x,z,coat,angle,bag);
		// The low foreground cutaway trim keeps the actual space visually open.
		px(0,.34,8.51,24,.16,.12,'#bac9c1');
		px(-11.94,.34,2.1,.12,.16,13.0,'#bac9c1');
		return {solid:o,glass};
	}
	// Geographic outlines from assets/globe-land.json (Natural Earth, public domain),
	// simplified for the Atlas's wall exhibit.
	const atlasOutlines=[[107,77,111.1,76.7,114.1,75.8,109.4,74.2,113,74,115.6,73.8,123.2,73,127,73.6,128.6,73,131.3,70.8,139.9,71.5,149.5,72.2,153,70.8,159,70.9,160.9,69.4,167.8,69.6,169.6,68.7,170.5,70.1,178.6,69.4,180,65,177.4,64.6,179.5,62.6,173.7,61.7,170.3,59.9,168.9,60.6,166.3,59.8,163.5,59.9,162,58.2,163.1,56.2,161.7,55.3,160.4,54.3,158.5,53,156.8,51,155.4,55.4,156.8,57.8,158.4,58.1,163.7,61.1,164.5,62.6,160.1,60.5,159.3,61.8,156.7,61.4,154.2,59.8,151.3,58.8,149.8,59.7,142.2,59,135.1,54.7,138.2,53.8,139.9,54.2,141.3,53.1,140.6,51.2,140.1,48.4,138.2,46.3,134.9,43.4,133.5,42.8,127.5,39.8,129.5,36.8,129.1,35.1,126.5,34.4,126.1,36.7,124.7,38.1,125.3,39.6,121.1,38.9,122.2,40.4,118,39.2,118.9,37.4,120.8,37.9,122.4,37.5,121.1,36.7,119.2,34.9,121.9,31.7,122.1,29.8,121.7,28.2,118.7,24.5,115.9,22.8,110.8,21.4,108.5,21.7,105.9,19.8,108.9,15.3,109.3,13.4,109.2,11.7,105.2,8.6,103.5,10.6,102.6,12.2,100.8,12.6,99.2,9.2,100.5,7.4,103,5.5,104.2,1.3,101.4,2.8,100.1,6.5,98.5,8.4,98.8,11.4,97.2,16.9,95.4,15.7,94.3,18.2,91.4,22.8,87,21.5,85.1,19.5,82.2,16.6,80.3,15.9,79.9,10.4,77.5,8,73.5,16,72.6,21.4,70.5,20.9,69.2,22.1,67.4,23.9,66.4,25.4,61.5,25.1,57.4,25.7,56.5,27.1,54.7,26.5,51.5,27.9,50.1,30.1,48,30,50.8,24.8,54,24.1,56.4,26.4,56.8,24.2,58.7,23.6,59.8,22.3,57.8,20.2,55.3,17.2,52.4,16.4,48.7,14,43.5,12.6,42.6,16.8,39.1,21.3,38.5,23.7,34.6,28.1,32.4,29.9,35.7,23.9,36.9,22,37.5,18.6,39.3,15.9,43.3,12.4,44.6,10.4,51.1,12,47.7,4.2,40.3,-2.6,39.2,-4.7,38.8,-6.5,39.2,-8.5,40.5,-10.8,40.8,-14.7,39.5,-16.7,34.8,-19.8,35.6,-23.7,32.6,-25.7,32.2,-28.8,28.2,-32.8,25.8,-33.9,22.6,-33.9,19.6,-34.8,18.2,-31.7,15.2,-27.1,14.3,-22.1,11.8,-18.1,11.8,-15.8,13.6,-12,11.9,-5,8.8,-1.1,9.8,3.1,8.5,4.8,5.9,4.3,4.3,6.3,1.9,6.1,-2,4.7,-4.6,5.2,-7.5,4.3,-9,4.8,-12.4,7.3,-14.8,10.9,-16.6,12.2,-17.6,14.7,-16.5,16.1,-16.1,18.1,-17,21.9,-14.4,26.3,-9.6,29.9,-9.3,32.6,-6.9,34.1,-5.9,35.8,-2.2,35.2,1.5,36.6,9.5,37.4,11.1,36.9,10.3,33.8,15.2,32.3,19.1,30.3,20.1,32.2,21.5,32.8,28.9,30.9,31,31.6,33.8,31,36,34.6,36.2,36.7,32.5,36.1,29.7,36.1,27.6,36.7,26.3,38.2,27.3,40.4,28.8,40.5,31.1,41.1,33.5,42,38.3,40.9,40.4,41,41.7,42,36.7,45.2,38.2,46.2,35,46.3,36.5,45.5,33.9,44.4,32.5,45.3,30.7,46.6,29.6,45,27.7,42.6,28.8,41.1,26.4,40.2,24.9,40.9,22.6,40.3,24,37.7,23.2,36.4,19.4,40.3,13.1,45.7,12.6,44.1,18.5,40.2,16.9,40.4,17.1,38.9,15.7,37.9,15.4,40,12.1,41.7,10.5,42.9,8.9,44.4,6.5,43.1,3.1,43.1,0.8,41,-0.3,39.3,-2.1,36.7,-4.4,36.7,-6.5,36.9,-8.9,36.9,-9.5,38.7,-8.8,40.8,-9.4,43,-8,43.7,-1.9,43.4,-1.2,46,-3,47.6,-4.5,48,-1.6,48.6,1.3,50.1,3.8,51.6,4.7,53.1,8.1,53.5,8.1,55.5,8.5,57.1,10.6,57.7,9.7,55.5,10.9,54,12.5,54.5,14.1,53.8,17.6,54.9,19.7,54.4,21.3,55.2,21.6,57.4,24.1,57,23.4,58.6,29.1,60,22.9,59.8,21.3,60.7,21.1,62.6,25.4,65.1,23.9,66,22.2,65.7,21.4,64.4,17.8,62.7,17.1,61.3,18.8,60.1,16.8,58.7,15.9,56.1,12.9,55.4,10.4,59.5,8.4,58.3,5.7,58.6,5,62,10.5,64.5,14.8,67.8,19.2,69.8,23,70.2,24.5,71,28.2,71.2,31.3,70.5,40.3,67.9,40,66.3,33.2,66.6,34.8,65.9,34.9,64.4,37,63.8,39.6,64.5,42.1,66.5,43.9,66.1,44.2,68,46.3,68.3,46.3,66.7,53.7,68.9,58.8,68.9,61.1,68.9,68.5,68.1,66.9,69.5,66.7,71,69.2,72.8,72.6,72.8,71.8,71.4,72.6,69,71.3,66.3,75.1,67.8,73.6,69.6,73.1,71.4,74.9,72.1,76.4,71.2,77.6,72.3,81.5,71.8,80.5,73.6,86.8,73.9,100.8,76.4,104.4,77.7,106.1,77.4,107,77],[-90.5,69.5,-88,68.6,-87.4,67.2,-85.6,68.8,-82.6,69.7,-82,68.1,-83.3,66.4,-85.8,66.6,-87.3,64.8,-89.9,64,-93.2,62,-94.7,58.9,-93.2,58.8,-92.3,57.1,-85,55.3,-82.3,55.1,-82.1,53.3,-79.9,51.2,-78.6,52.6,-79.8,54.7,-76.5,56.5,-77.3,58.1,-77.3,59.9,-78.1,62.3,-73.8,62.4,-71.4,61.1,-69.6,61.1,-69.3,59,-67.6,58.2,-64.6,60.3,-61.4,57,-57.3,54.6,-55.8,53.3,-60,50.2,-66.4,50.2,-71.1,46.8,-68.7,48.3,-65.1,49.2,-64.5,46.2,-61.5,45.9,-59.8,45.9,-65.4,43.5,-64.4,45.3,-67.1,45.1,-70.7,43,-70,41.6,-73.7,40.9,-71.9,40.9,-74,40.8,-74.9,38.9,-75.9,37.2,-76.3,39.2,-75.7,35.6,-81.3,31.4,-80.1,26.9,-80.4,25.2,-82.9,29.1,-84.1,30.1,-86.4,30.4,-89.2,30.3,-90.2,29.1,-93.8,29.7,-96.6,28.3,-97.9,22.4,-96.3,19.3,-94.4,18.1,-92,18.7,-90.3,21,-87.1,21.5,-87.8,18.3,-88.4,16.5,-85,16,-83.4,15.3,-83.8,11.1,-81.4,8.8,-79.6,9.6,-76.8,8.6,-74.9,11.1,-73.4,11.2,-71.8,12.4,-71.7,9.1,-71.4,11,-69.9,12.2,-68.2,10.6,-64.9,10.1,-61.9,10.7,-60.8,9.4,-59.1,8,-57.1,6,-54,5.8,-51.3,4.2,-50,1.7,-50.4,-0.1,-48.6,-0.2,-44.9,-1.6,-40,-2.9,-37.2,-4.8,-35.6,-5.1,-34.7,-7.3,-35.1,-9,-38.7,-13.1,-39.3,-17.9,-40.9,-21.9,-42,-23,-44.6,-23.4,-47.6,-24.9,-48.9,-28.7,-53.8,-34.4,-56.2,-34.9,-58.4,-33.9,-56.8,-36.9,-57.7,-38.2,-59.2,-38.7,-62.3,-38.8,-62.1,-40.7,-65.1,-41.1,-63.5,-42.6,-65.2,-43.5,-65.6,-45,-67.3,-45.6,-65.6,-47.2,-69.1,-50.7,-68.2,-52.3,-70.8,-52.9,-74.9,-52.3,-75.6,-48.7,-74.1,-46.9,-75.6,-46.6,-74.4,-44.1,-72.7,-42.4,-74.3,-43.2,-73.2,-39.3,-73.6,-37.2,-71.4,-32.4,-71.5,-28.9,-70.2,-19.8,-70.4,-18.3,-76,-14.6,-79.8,-7.2,-81.2,-6.1,-79.8,-2.7,-80.9,-1.1,-80.1,0.8,-77.1,3.8,-78.2,8.3,-79.6,8.9,-80.9,7.2,-83.5,8.4,-85,10.1,-87.5,13.3,-91.2,13.9,-94.7,16.2,-96.6,15.7,-103.5,18.3,-105.5,19.9,-105.3,21.4,-106,22.8,-109.3,25.6,-112.2,29,-113.1,31.2,-114.8,31.8,-114.7,30.2,-111.6,26.7,-110.7,24.3,-109.4,23.4,-112.2,24.7,-115.1,27.7,-115.5,29.6,-117.3,33,-120.6,34.6,-124.4,40.3,-123.9,45.5,-124.7,48.2,-123.1,48,-127.4,50.8,-127.9,52.3,-129.3,53.6,-132,55.5,-134.1,58.1,-136.6,58.2,-139.9,59.5,-147.1,60.9,-151.7,59.2,-151.4,60.7,-154,59.4,-158.4,56,-164.8,54.4,-157.7,57.6,-162,58.7,-163.8,59.8,-166.1,61.5,-164.6,63.1,-160.8,63.8,-165,64.4,-168.1,65.7,-164.5,66.6,-161.7,66.1,-166.8,68.4,-163.2,69.4,-161.9,70.3,-156.6,71.4,-136.5,68.9,-129.8,70.2,-128.1,70.5,-125.8,69.5,-124.4,70.2,-121.5,69.8,-115.2,68.9,-109.9,68,-107.8,67.9,-106.2,68.8,-101.5,67.6,-98.4,67.8,-96.1,68.2,-94.2,69.1,-96.5,70.1,-95.2,71.9,-92.9,71.3,-91.5,70.2,-90.5,69.5],[-58.6,-64.2,-62,-64.8,-63.7,-66.5,-65.7,-68,-63.2,-69.2,-61.8,-70.7,-60.8,-73.7,-64.4,-75.3,-70.6,-76.6,-77.2,-76.7,-73.7,-77.9,-77.9,-78.4,-75.4,-80.3,-59.7,-82.4,-58.2,-83.2,-49.8,-81.7,-42.8,-82.1,-40.8,-81.4,-28.5,-80.3,-29.7,-79.3,-35.6,-79.5,-17.5,-75.1,-15.7,-74.5,-10.3,-71.3,-7.4,-71.7,-0.2,-71.6,7.7,-69.9,9.5,-70,10.8,-70.8,13.4,-70,27.1,-70.5,32,-69.7,33.9,-68.5,38.6,-69.8,54.5,-65.8,61.4,-68,64.1,-67.4,68.9,-67.9,69.7,-69.2,67.8,-70.3,67.9,-71.9,69.9,-72.3,73.9,-69.9,77.6,-69.5,79.1,-68.3,82.8,-67.2,86.8,-67.2,88,-66.2,89.7,-67.2,95.8,-67.4,99.7,-67.2,102.8,-65.6,106.2,-66.9,113.6,-65.9,119.8,-67.3,123.2,-66.5,128.8,-66.8,134.8,-66.2,137.5,-67,145.5,-66.9,148.8,-68.4,154.3,-68.6,161.6,-70.6,167.3,-70.8,171.2,-71.7,169.3,-73.7,166.1,-74.4,163.6,-76.2,164.7,-78.2,167,-78.8,161.8,-79.2,159.8,-80.9,169.4,-83.8,180,-84.7,180,-90,-180,-90,-180,-84.7,-174.4,-84.5,-170,-83.9,-158.1,-85.4,-148.5,-85.6,-143.1,-85,-153.6,-83.7,-152.9,-82,-156.8,-81.1,-150.6,-81.3,-146.4,-80.3,-149.5,-79.4,-155.3,-79.1,-158.1,-78,-151.3,-77.4,-146.1,-76.5,-144.9,-75.2,-135.2,-74.3,-119.7,-74.5,-113.9,-73.7,-112.3,-74.7,-100.6,-75.3,-102.5,-74.1,-103.7,-72.6,-96.3,-73.6,-90.1,-73.3,-81.5,-73.9,-74.9,-73.9,-67.4,-72.5,-68.5,-69.7,-67.4,-68.1,-63,-64.6,-57.8,-63.3,-58.6,-64.2],[-27.1,83.5,-20.8,82.7,-31.4,82,-22.9,82.1,-15.8,81.9,-12.2,81.3,-20,80.2,-17.7,80.1,-19.7,78.8,-18.5,77,-21.7,76.6,-19.8,76.1,-19.4,74.3,-21.6,74.2,-23.6,73.3,-22.3,72.2,-24.8,72.3,-22.1,71.5,-23.5,70.5,-25.5,71.4,-26.4,70.2,-22.3,70.1,-27.7,68.5,-31.8,68.1,-34.2,66.7,-39.8,65.5,-41.2,63.5,-42.8,62.7,-43.4,60.1,-48.3,60.9,-51.6,63.6,-54,67.2,-53,68.4,-51.5,68.7,-53.5,69.3,-54.4,70.8,-51.4,70.6,-55.8,71.7,-58.6,75.5,-61.3,76.1,-68.5,76.1,-71.4,77,-66.8,77.4,-73.3,78,-65.7,79.4,-68,80.1,-62.2,81.3,-53,81.9,-50.4,82.4,-44.5,81.7,-46.9,82.2,-43.4,83.2,-27.1,83.5],[143.6,-13.8,145.4,-15,146.4,-19,148.8,-20.4,149.7,-22.3,150.9,-23.5,153.1,-26.1,153.6,-28.1,152.9,-31.6,150.3,-35.7,150,-37.4,146.3,-39,144.9,-38.4,140.6,-38,139.6,-36.1,138.1,-35.6,137.8,-32.9,136,-34.9,134.3,-32.6,131.3,-31.5,126.1,-32.2,124.2,-33,119.9,-34,118,-35.1,115,-34.2,115.7,-31.6,113.3,-26.1,113.4,-24.4,114.1,-21.8,116.7,-20.7,120.9,-19.7,123,-16.4,125.7,-14.2,128.4,-14.9,130.6,-12.5,132.6,-12.1,135.3,-12.2,137,-12.4,135.5,-15,140.2,-17.7,141.7,-15,142.1,-11,143.6,-13.8],[-86.6,73.2,-84.9,73.3,-82.3,73.8,-80.6,72.7,-77.8,72.7,-74.1,71.3,-72.2,71.6,-67.9,70.1,-68.8,68.7,-61.9,66.9,-63.9,65,-66.7,66.4,-68.1,65.7,-65.3,64.4,-65,62.7,-68.8,63.7,-66.2,61.9,-71,62.9,-74.8,64.7,-77.7,64.2,-74,65.5,-72.7,67.3,-79,70.2,-81.3,69.7,-88.7,70.4,-90.2,72.2,-88.4,73.5,-85.8,73.8,-86.6,73.2],[-68.5,83.1,-61.9,82.4,-67.7,81.5,-65.5,81.5,-71.2,79.8,-76.9,79.3,-75.4,78.5,-79.8,77.2,-77.9,76.8,-80.6,76.2,-89.5,76.5,-87.8,77.2,-85,77.5,-88,78.4,-85.1,79.3,-86.9,80.3,-81.8,80.5,-87.6,80.5,-91.6,81.9,-85.5,82.7,-83.2,82.3,-79.3,83.1,-68.5,83.1],[134.1,-1.2,134.4,-2.8,136.3,-2.3,138.3,-1.7,144.6,-3.9,146,-5.5,147.6,-6.1,150.7,-10.6,147.9,-10.1,146,-8.1,143.3,-8.2,139.1,-8.1,137.6,-8.4,138.7,-7.3,137.9,-5.4,133.7,-3.5,132,-2.8,133.7,-2.2,132.2,-2.2,130.5,-0.9,132.4,-0.4,134.1,-1.2],[-114.2,73.1,-112.4,73,-109.9,73,-108.2,71.7,-106.5,73.1,-104.5,71,-101,70,-102.7,69.5,-106,69.2,-113.3,68.5,-116.1,69.2,-112.4,70.4,-117.9,70.5,-116.1,71.3,-119.4,71.6,-117.9,72.7,-114.2,73.1],[49.1,41.3,50.4,40.3,48.9,38.8,50.8,36.9,53.8,37,53.9,39,52.7,40,54.7,41,52.9,41.9,51.3,43.1,50.3,44.6,53,45.3,53,46.9,51.2,47,49.1,46.4,46.7,44.6,49.1,41.3],[-3,58.6,-3.1,56,0.5,52.9,1.4,51.3,-5.2,50,-3.4,51.4,-5.3,52,-4.6,53.5,-3.1,53.4,-4.8,54.8,-6.1,56.8,-5,58.6,-3,58.6],[50.1,-13.6,50.4,-15.7,47.1,-24.9,45.4,-25.6,44,-25,43.3,-22.1,44.4,-20.1,44,-17.4,46.3,-15.8,47.7,-14.6,49.2,-12,50.1,-13.6],[117.9,1.8,117.5,-0.8,116.1,-4,110.2,-2.9,109.1,-0.5,109.1,1.3,111.2,1.9,113,3.1,116.7,6.9,119.2,5.4,117.3,3.2,117.9,1.8],[105.8,-5.9,102.6,-4.2,98.6,1.8,95.3,5.5,97.5,5.2,100.6,2.1,103.8,0.1,106.1,-3.1,105.8,-5.9]];
	function wallLine(o,x1,y1,x2,y2,z,col,width=.045){
		const l=Math.hypot(x2-x1,y2-y1)||1,dx=(y2-y1)*width/l/2,dy=-(x2-x1)*width/l/2;
		quad(o,[x1+dx,y1+dy,z],[x1-dx,y1-dy,z],[x2-dx,y2-dy,z],[x2+dx,y2+dy,z],col,1.05);
	}
	function wallFrame(o,x,y,z,w,h,mat='#c6b898',inside='#40545c'){
		box(o,x,y,z,w,h,.12,mat);
		box(o,x,y+.12,z+.085,w-.24,h-.24,.025,inside);
	}
	function pinLight(o,x,y,z){
		sphere(o,x,y,z,.103,.103,.073,'#f6c76d',9,5);
	}
	function lampDesk(o,x,z,y=1.51){
		cylinder(o,x,y,z,.21,.21,.075,'#6f5940',14);
		cylinder(o,x,y+.075,z,.045,.033,.67,'#b79760',10);
		cylinder(o,x,y+.68,z,.34,.15,.27,'#e5c996',16);
		cylinder(o,x,y+.68,z,.28,.28,.045,'#fff0c2',16);
	}
	function bookStack(o,x,z,y=1.51){
		box(o,x,y,z,.70,.11,.46,'#9c5f4b',.12);
		box(o,x+.035,y+.11,z-.035,.65,.095,.42,'#d9cbab',-.13);
		box(o,x-.05,y+.205,z+.035,.56,.10,.40,'#617a76',.19);
	}
	function notebook(o,x,z,y=1.51){
		box(o,x,y,z,.86,.045,.58,'#d9cba9');
		box(o,x-.215,y+.05,z,.40,.028,.55,'#f2e8ce',-.05);
		box(o,x+.215,y+.05,z,.40,.028,.55,'#f2e8ce',.05);
		for(let i=0;i<4;i++)for(let dx of [-.21,.21])
			line(o,x+dx-.12,z-.16+i*.085,x+dx+.12,z-.16+i*.085,'#9d9b8d',.012,y+.084);
		box(o,x+.48,y+.065,z,.035,.03,.45,'#485d66',-.14);
	}
	function potted(o,x,z,y=.36,sz=1){
		cylinder(o,x,y,z,.27*sz,.39*sz,.48*sz,'#c1b097',12);
		cylinder(o,x,y+.47*sz,z,.40*sz,.40*sz,.08*sz,'#d3c1a5',12);
		for(let i=0;i<6;i++){
			const a=i*TAU/6;
			sphere(o,x+Math.cos(a)*.25*sz,y+(1.0+i%2*.22)*sz,z+Math.sin(a)*.25*sz,.23*sz,.39*sz,.23*sz,i%2?'#689276':'#88a47c',8,5);
		}
	}
	function rug(o,x,z,w,d,color,border){
		tile(o,x,z,w,d,border,.365);tile(o,x,z,w-.24,d-.24,color,.46);
		for(let dx of [-1,1])line(o,x+dx*(w/2-.24),z-d/2+.2,x+dx*(w/2-.24),z+d/2-.2,'#e1cba0',.045,.56);
		for(let dz of [-1,1])line(o,x-w/2+.2,z+dz*(d/2-.24),x+w/2-.2,z+dz*(d/2-.24),'#e1cba0',.045,.56);
	}
	function atlasExhibit(o){
		wallFrame(o,0,1.55,-6.76,14.65,4.60,'#dfcda4','#254b62');
		const map=(lon,lat)=>[lon/180*6.64,3.77+lat/90*1.90];
		for(const r of atlasOutlines)for(let i=0;i+3<r.length;i+=2){
			if(Math.abs(r[i+2]-r[i])>100)continue;
			const a=map(r[i],r[i+1]),b=map(r[i+2],r[i+3]);
			wallLine(o,...a,...b,-6.595,'#a5c8bd',.050);
		}
		for(const [lon,lat] of [[120.38,36.07],[-75.92,42.10],[-75.17,39.95],[-74.00,40.71],[-77.04,38.91],[-71.06,42.36],[-118.24,34.05],[-122.42,37.77],[-122.33,47.61],[-21.94,64.15],[-.13,51.51],[-80.19,25.76],[-112.07,33.45],[-115.14,36.17]]){
			const [x,y]=map(lon,lat);pinLight(o,x,y,-6.53);
		}
	}
	// Each interior is an individually furnished architectural model.
	function interior(id) {
		const o=[],m=landmarks[id];
		const tone={places:'#466875',rules:'#b9aa8b',institute:'#708b92',bookshelf:'#b59b65',screen:'#7e535f',travel:'#91b4b4',systems:'#8c9f94',stadium:'#759492',else:'#a16f68'}[id];
		const floor={places:'#8bb1ad',rules:'#d4c4a0',institute:'#9caaa1',bookshelf:'#b99c6c',screen:'#645262',travel:'#aebbb0',systems:'#a1ae9c',stadium:'#9aafa1',else:'#9d7771'}[id];
		box(o,0,-.43,0,17.8,.53,15.2,'#294451');
		box(o,0,.1,0,17.3,.25,14.8,floor);
		box(o,0,.35,-7.12,17.3,6.8,.42,tone);
		box(o,-8.45,.35,0,.42,6.8,14.2,tone);
		box(o,0,7.16,-7.12,17.65,.24,.78,'#e0c89b');
		box(o,-8.45,7.16,0,.78,.24,14.4,'#e0c89b');
		// Architectural skirting, a continuous ceiling cornice and floor grid.
		box(o,0,.35,-6.83,17,.22,.14,'#d7c6a1');
		box(o,-8.17,.35,0,.14,.22,14.1,'#d7c6a1');
		const woodRoom=['bookshelf','else','rules'].includes(id);
		if(woodRoom){
			const boards=id==='bookshelf'?['#a9855e','#b69067','#c19e70','#b28a5d']:id==='else'?['#946b55','#a87d61','#b88868','#a2755c']:['#c4ae88','#ceba96','#bda57e'];
			for(let i=0;i<24;i++)box(o,-8.24+i*.69,.348,0,.682,.014,14.55,boards[i%boards.length]);
		}else{
			for(let i=-8;i<=8;i+=2)line(o,i,-6.85,i,7.0,'#718480',.025,.363);
			for(let i=-6;i<=6;i+=2)line(o,-8.1,i,8.3,i,'#718480',.025,.363);
		}
		for(let i=-6;i<=6;i+=4){
			box(o,i,5.85,-6.87,.20,.55,.12,'#f0d59e');
			box(o,i,5.97,-6.70,.34,.34,.14,'#f5d28c');
		}
		if(id==='bookshelf'){
			for(let i=-5.6;i<=5.6;i+=3.7)shelf(o,i,-6.46,3.4,5.55,.35);
			for(let i=-4.8;i<=4;i+=3.4)shelf(o,-7.77,i,3.1,5.55,.35,true);
			cylinder(o,-.7,.37,-.35,3.45,3.45,.12,'#ad8d59',32);
			cylinder(o,-.7,.49,-.35,3.12,3.12,.055,'#d2b784',32);

			table(o,3.2,4,2.8,1.7,'#b89662');chair(o,3.2,5.25,.35,'#728b83',Math.PI);
			cylinder(o,-.7,4.05,-.35,.12,.12,2.8,'#c7ac77',10);
			cylinder(o,-.7,3.75,-.35,1.35,.25,.43,'#ecd197',20);
			// Warm reading room: panelled joinery, a brass ladder, desk lamp,
			// a notebook and a tiered circular display of the selected books.
			for(let x of [-7.35,-3.65,.05,3.75,7.45]){
				box(o,x,.38,-6.01,.13,5.8,.20,'#c5a374');
				box(o,x,6.08,-6.03,.24,.14,.34,'#d8bd8a');
			}
			for(let z of [-5.1,-1.7,1.7,5.1])box(o,-7.33,.4,z,.2,5.54,.14,'#b89a6b');
			rug(o,3.2,4.2,4.4,3.8,'#81725c','#cdb182');
			lampDesk(o,4.08,3.85);notebook(o,2.78,3.95);bookStack(o,3.9,4.45);
			for(let x of [-5.55,-4.88])box(o,x,.36,-5.77,.075,4.6,.11,'#c2a375');
			for(let y=.65;y<4.9;y+=.44)box(o,-5.215,y,-5.77,.76,.065,.16,'#b79b70');
			potted(o,6.5,-4.55,.36,1.15);potted(o,-6.8,5.4,.36,1.05);
			box(o,-.7,.53,-.35,4.6,.06,.12,'#c9ad75');
		} else if(id==='screen'){
			box(o,0,1.5,-6.63,12.9,4.95,.23,'#2d3e4c');
			box(o,0,1.73,-6.48,12.2,4.46,.05,'#dedac3');
			box(o,0,2.05,-6.42,11.5,3.7,.035,'#9fb2b2');
			for(let k of [-1,1])for(let i=0;i<6;i++) box(o,k*(6.2+i*.23),.42,-6.34,.31,6.33,.36,i%2?'#945c65':'#a56d72');
			box(o,0,.35,-4.9,13.0,.5,2.3,'#ad9380');
			for(let r=0;r<4;r++) for(let i=0;i<9;i++) {
				if(i===4)continue;
				const yy=.37+r*.22,zz=-2.6+r*2.28,xx=(i-4)*1.45;
				box(o,xx,.35,zz,1.28,yy-.15,1.5,'#6a5c63');
				chair(o,xx,zz,yy,'#ae7678',Math.PI);
			}
			box(o,0,.38,2.6,.8,.07,8.7,'#a98e70');
			// Art Deco cinema, stepped aisle lighting and upholstered armrests.
			for(let x of [-6.7,6.7])for(let k=0;k<4;k++){
				box(o,x+k*.035,.5+k*.22,-6.11,.10,5.75-k*.22,.21,'#d2aa76');
			}
			for(let z=-2.5;z<6.4;z+=2.25)for(let dx of [-.52,.52]){
				box(o,dx,.5+(z+2.5)*.095,z,.11,.06,.45,'#f2c47e');
			}
			for(let r=0;r<4;r++)for(let i=0;i<9;i++){
				if(i===4)continue;
				const yy=.37+r*.22,zz=-2.6+r*2.28,xx=(i-4)*1.45;
				for(let dx of [-.38,.38])box(o,xx+dx,yy+.61,zz,.1,.14,.55,'#554853');
			}
			for(let z of [-4.7,-1.8,1.1,4.0]){
				box(o,-8.17,1.35,z,.11,4.55,1.72,'#5d4656');
				for(let i=0;i<4;i++)box(o,-8.05,1.58,z-.60+i*.38,.06,4.05,.05,'#91707a');
				box(o,-8.0,5.51,z,.18,.14,.5,'#e4bd89');
			}
		} else if(id==='places'){
			cylinder(o,-.5,.36,-.4,2.75,2.75,.28,'#5b777d',32);
			cylinder(o,-.5,.64,-.4,.45,.31,1.0,'#d3c49b',12);
			sphere(o,-.5,4.04,-.4,2.42,2.42,2.42,'#629c9e',28,16);
			for(let v of [-.75,0,.75])for(let i=0;i<36;i++){
				const a=i*TAU/36,b=(i+1)*TAU/36,r=2.43*Math.cos(v),yy=4.04+2.43*Math.sin(v);
				beam(o,-.5+r*Math.cos(a),-.4+r*Math.sin(a),-.5+r*Math.cos(b),-.4+r*Math.sin(b),yy,.04,.03,'#d3e0ca');
			}
			for(const [lon,lat] of [[120.38,36.07],[-75.92,42.10],[-75.17,39.95],[-74,40.71],[-77,38.9],[-122.4,37.8],[-118.2,34.1],[-21.9,64.2],[-.13,51.5],[-80.2,25.8]]){
				const a=lon*Math.PI/180,v=lat*Math.PI/180;
				sphere(o,-.5+2.40*Math.cos(v)*Math.cos(a),4.04+2.40*Math.sin(v),-.4+2.40*Math.cos(v)*Math.sin(a),.085,.085,.085,'#f7d286',7,4);
			}
			atlasExhibit(o);
			tile(o,-.5,-.4,6.6,6.6,'#4f7981',.365);
			tile(o,-.5,-.4,6.24,6.24,'#719ca1',.46);
			table(o,3.7,4.9,3.7,1.5,'#c9d4bd');
			notebook(o,3.15,4.85);bookStack(o,4.65,4.85);lampDesk(o,2.38,4.71);
			potted(o,-6.7,4.9,.36,1.3);
			for(let z of [-4.2,-1.6,1.0]){
				box(o,-8.12,1.7,z,.12,2.9,2.04,'#cfbb91');
				box(o,-8.045,1.84,z,.035,2.62,1.78,'#315766');
				for(let i=0;i<3;i++)box(o,-8.009,2.05+i*.32,z,.025,.045,1.25-i*.18,'#9fb9b4');
				ellipse(o,-8.000,2.95,z,.015,.30,'#f0c878',12);
			}

		} else if(id==='rules'){
			box(o,0,.36,-4.85,12.2,.5,3.5,'#d2c19b');
			columns(o,0,-6.48,7,14.4,5.9,.5);
			box(o,0,1.04,-4.9,8.8,1.53,1.25,'#9b7659');
			box(o,0,2.57,-4.9,9.0,.2,1.3,'#cfb18a');
			for(let i=-3;i<=3;i++)chair(o,i*1.2,-5.8,.87,'#606d6d');
			for(let r=0;r<3;r++)for(let i=0;i<6;i++) {
				let xx=(i-2.5)*2.18,zz=-.4+r*2.27;
				chair(o,xx,zz,.35,'#9c8267',Math.PI);
			}
			table(o,0,-1.65,2.8,1.0,'#a97d58');
			box(o,-7.95,1.2,-3,.14,4.6,3.3,'#f0ddbe');
			for(let x=-4;x<=4;x+=1.33){
				box(o,x,1.21,-4.23,1.10,1.07,.075,'#c4a17a');
				box(o,x,1.33,-4.175,.92,.82,.06,'#8f6f50');
				box(o,x,2.45,-4.16,.72,.11,.12,'#e1cc9c');
				bookStack(o,x,-5.0,2.78);
			}
			rug(o,0,2,2.15,7.6,'#8f6959','#d0b889');
			// Gavel and a law desk, plus bronze scales of justice.
			cylinder(o,.55,1.52,-1.55,.30,.30,.085,'#8b6748',14);
			box(o,.55,1.61,-1.55,.20,.15,.75,'#775039',.68);
			box(o,.55,1.70,-1.55,.44,.16,.20,'#9b7651',.68);
			cylinder(o,-7.0,1.55,-3.5,.08,.055,1.45,'#ba9867',10);
			box(o,-7.0,2.98,-3.5,1.40,.075,.095,'#ba9867');
			for(let dx of [-.56,.56]){
				cylinder(o,-7+dx,2.28,-3.5,.24,.27,.07,'#bda176',14);
				cylinder(o,-7+dx,2.35,-3.5,.018,.018,.61,'#baa170',6);
			}
			potted(o,6.8,-6.0,.36,1.05);
		} else if(id==='systems'){
			// A miniature terminal/rail hall with panoramic glass.
			for(let i=0;i<6;i++) {
				const x=-6.6+2.65*i;
				box(o,x,.65,-6.87,2.44,5.72,.18,'#527893');
				box(o,x,.77,-6.75,2.21,5.46,.08,'#8fb3b7');
				box(o,x,3.35,-6.68,2.23,.1,.04,'#d9ddc5');
			}
			for(let i=0;i<4;i++){
				const x=-5.5+i*3.2;
				box(o,x,4.89,-4.6,2.7,.23,.65,'#344e5c');
				for(let r=0;r<3;r++)box(o,x,5.14+r*.20,-4.25,2.44,.1,.04,'#e2d098');
			}
			track(o,-7.8,-2.25,8.2,-2.25,.43);track(o,-7.8,-3.71,8.2,-3.71,.43);
			for(let i=0;i<3;i++)tram(o,-5.15+i*3.4,-2.25,.48,Math.PI/2,i===0?'#e4bb79':'#b7c9bd');
			box(o,0,.36,.12,16.0,.30,2.5,'#d6c8ad');
			for(let i=0;i<7;i++) chair(o,-6+i*2.0,2.5,.35,'#71928c',Math.PI);
			for(let x=-7.8;x<8;x+=.38)box(o,x,.683,-1.13,.19,.045,.17,'#e7c169');
			for(let x of [-6,0,6]){
				box(o,x,.36,3.6,.1,2.5,.10,'#526d76');
				box(o,x,2.74,3.6,1.9,.44,.12,'#254c64');
				for(let i=0;i<3;i++)box(o,x-.66+i*.60,2.88,3.67,.29,.12,.04,'#e3d6bb');
			}
			wallFrame(o,-4.8,3.8,-6.54,3.1,2.05,'#e0d6b8','#4c7280');
			for(let k=0;k<3;k++){
				const yy=4.14+k*.52;
				wallLine(o,-6.10,yy,-3.57,yy+.25,-6.38,['#c5965f','#82b7ae','#c2ccd0'][k],.065);
				for(let i=0;i<4;i++)pinLight(o,-6.0+i*.75,yy+.11,-6.36);
			}
			potted(o,6.75,5.3,.36,1.05);
		} else if(id==='stadium'){
			court(o,0,-.1,.38,8.8,12);
			// Raked seats along the length of the court, accessible from a center aisle.
			for(let side of [-1,1])for(let r=0;r<4;r++){
				let xx=side*(5.1+r*.76);
				box(o,xx,.36,-.1,.79,.33+r*.36,13.2,'#708e91');
				for(let i=0;i<9;i++)chair(o,xx,-5.5+i*1.35,.69+r*.36,'#63888e',side*Math.PI/2);
			}
			box(o,0,4.94,-6.73,4.4,1.3,.23,'#2c4d5d');
			for(let i of [-1,1])box(o,i*1.25,5.19,-6.60,1.2,.52,.06,'#dbcc99');
			box(o,0,5.38,-6.6,.13,.28,.065,'#e3d4a6');
			for(let x of [-5.9,5.9]){
				wallFrame(o,x,3.8,-6.78,2.25,2.45,'#c2c9b4','#395f69');
				box(o,x,4.0,-6.59,1.7,.12,.05,'#d9c38c');
				box(o,x,5.65,-6.59,1.7,.12,.05,'#d9c38c');
			}
			for(let side of [-1,1]){
				for(let z of [-6.4,6.4])box(o,side*5.2,.4,z,.065,2.22,.065,'#cbcebb');
				beam(o,side*5.2,-6.4,side*5.2,6.4,2.62,.073,.073,'#c8ccbd');
				for(let z=-6;z<6;z+=2)box(o,side*5.2,.5,z,.055,2.05,.055,'#a6b8b2');
			}
			// Courtside media table and small equipment bench.
			table(o,0,6.45,3.3,.72,'#45616e');for(let x of [-.93,0,.93])box(o,x,1.51,6.47,.6,.39,.11,'#293e4a');
			sphere(o,4.0,.56,5.45,.19,.19,.19,'#ba7749',12,7);
		} else if(id==='institute'){
			for(let k=0;k<4;k++){
				const x=-5.96+k*3.9;
				box(o,x,2.3,-6.83,3.4,3.0,.16,'#2d5263');
				box(o,x,2.5,-6.73,3.0,2.62,.045,'#8eb6b4');
				for(let j=0;j<5;j++)box(o,x-1.12+j*.53,2.76,-6.67,.3,.4+(Math.sin(j+k)+1)*.5,.05,'#4f8390');
			}
			for(let x of [-4.4,3.7])for(let z of [-1.8,3.1]){
				table(o,x,z,3.45,1.45,'#d0c6ab');
				box(o,x,1.54,z,1.17,.88,.14,'#314f60');
				box(o,x,1.61,z+.093,1.03,.71,.045,'#a2c0b9');
				chair(o,x,z+1.2,.35,'#637e83',Math.PI);
			}
			shelf(o,-7.8,-.8,4.5,4.2,.35,true);
			// A miniature planning studio: a real table of urban massing blocks,
			// roads, a green corridor and small transit lines. Decorative, not data.
			table(o,.0,.3,3.55,3.1,'#c7cbb4');
			tile(o,0,.3,3.12,2.62,'#91ad9a',1.52);
			line(o,-1.40,.3,1.40,.3,'#497082',.25,1.63);line(o,0,-.92,0,1.5,'#497082',.22,1.63);
			for(let x of [-.9,-.43,.43,.9])for(let z of [-.42,.88]){
				box(o,x,1.64,z,.31,.35+random()*.8,.27,['#b5a587','#7e9ea4','#d2d0be'][Math.floor(random()*3)]);
			}
			for(let x of [-4.4,3.7])for(let z of [-1.8,3.1]){
				notebook(o,x-.82,z+.37);bookStack(o,x+.92,z-.32);
				cylinder(o,x+.85,1.52,z+.47,.105,.105,.18,'#cfb48a',10);
			}
			potted(o,6.5,-5.1,.36,1.25);
		} else {
			box(o,0,.35,-4,12.9,.66,5.15,'#d3b08a');
			box(o,0,6.25,-5.9,13.7,.52,.55,'#e6bf89');
			for(let k of [-1,1]){
				box(o,k*6.6,1.0,-5.6,.45,5.45,.76,'#d6ac80');
				for(let i=0;i<7;i++)box(o,k*(5.9-i*.31),.99,-5.6,.38,5.31,.42,i%2?'#b97078':'#925762');
			}
			for(let i=0;i<8;i++)box(o,-5.6+i*1.6,1.02,-1.4,.24,.13,.25,'#f4da99');
			for(let i=-6;i<7;i++)box(o,i,.98,-6.55,.72,5.6,.34,i%2?'#9b5863':'#ba7271');
			for(let i=-4;i<=4;i+=2){
				chair(o,i,-3.8,1.01,'#766870');
				box(o,i,1.56,-2.97,.54,.46,.09,'#495761');
			}
			for(let r=0;r<3;r++)for(let i=0;i<7;i++) chair(o,(i-3)*1.5,-.15+r*2.2,.35,'#a96d70',Math.PI);
			for(let dx of [-1,1]){
				box(o,dx*6.50,1,-5.44,.34,5.53,.40,'#d0a36c');
				box(o,dx*6.50,6.48,-5.44,.6,.18,.64,'#f0ca8b');
			}
			for(let x of [-5.8,-4.6,4.6,5.8]){box(o,x,1.0,-5.7,.16,5.3,.16,'#6b4754');box(o,x,3.6,-5.48,.54,.10,.09,'#d6af78');}
			// Orchestra pit, black grand piano and sheet music.
			box(o,-3.5,1.15,-3.45,2.05,.63,1.42,'#303a42');
			box(o,-3.76,1.78,-3.45,1.53,.09,1.47,'#26343b');
			for(let dx of [-.62,.62])box(o,-3.5+dx,.99,-3.45,.11,.22,.12,'#2b3438');
			box(o,-2.28,1.25,-3.45,.43,.09,1.32,'#f1e5cf');
			for(let i=0;i<7;i++)box(o,-2.45,1.34,-4.01+i*.17,.21,.045,.07,'#354047');
			for(let x of [-.5,1.4,3.3]){
				cylinder(o,x,1.07,-2.73,.035,.035,.91,'#3d4748',6);
				box(o,x,1.93,-2.73,.58,.44,.065,'#514c4a');
				box(o,x,1.98,-2.687,.46,.35,.025,'#e4d3ae');
			}
		}
		return o;
	}

	// Separate mesh buffers make the building itself clickable and highlightable.
	let gl,program,matrixLoc,boostLoc,alphaLoc,posLoc,colorLoc,modelLoc,cityMesh,buildingMeshes={},splitMeshes={},insideMeshes={},roomShadows={},airportGlassMesh=null,motionMesh,sunlight=null;
	let renderer=false,visible=false,raf=0,width=1,height=1,matrix=null,scene='city',currentCamera=null,fly=null,lastTime=0;
	let pointerYaw=0,hovered='',cityTime=0;
	let districtPosition=0,districtTarget=0,activeDistrict=-1;
	let cutaway=null,cutawayAnimation=null,sceneCapture=null;
	const districtButtons=[...city.querySelectorAll('[data-district]')];
	const districtNames=[
		{ name:'City overview',description:'Explore the entire city',focus:[2,9,-1],offset:[64,113,150],ids:[] },
		{ name:'Civic District',description:'Government, law and public transport',focus:[0,3.0,-1],offset:[20,37,51],ids:['rules','systems'] },
		{ name:'University District',description:'Ideas, books and research',focus:[-43.9,3,-6],offset:[20,36,51],ids:['bookshelf','institute'] },
		{ name:'Culture District',description:'Cinema, theater and the arts',focus:[26.7,2.1,42.2],offset:[18,32,43],ids:['screen','else'] },
		{ name:'Waterfront District',description:'Sports and a world beyond the map',focus:[-28.0,2.1,40.7],offset:[20,32,47],ids:['stadium','places'] },
		{ name:'Gateway District',description:'The airport and the world beyond',focus:[43,2.6,-9],offset:[16,32,44],ids:['travel'] }
	];
	const districtName=city.querySelector('#mind-district-name'),districtDescription=city.querySelector('#mind-district-description');
	function syncDistrict(){
		const index=clamp(Math.round(districtPosition),0,districtNames.length-1);
		if(index===activeDistrict)return;
		activeDistrict=index;
		city.dataset.district=String(index);
		districtName.textContent=districtNames[index].name;
		districtDescription.textContent=districtNames[index].description;
		for(const button of districtButtons){
			if(Number(button.dataset.district)===index)button.setAttribute('aria-current','step');
			else button.removeAttribute('aria-current');
		}
	}
	function chooseDistrict(index){
		districtTarget=clamp(index,0,districtNames.length-1);
		if(reduced.matches||!renderer)districtPosition=districtTarget;
		syncDistrict();wake();
	}
	for(const button of districtButtons)button.addEventListener('click',()=>chooseDistrict(Number(button.dataset.district)));

	let libraryPosition=0,libraryCount=5;
	let screenProgram=null,screenBuffer=null,screenTexture=null,screenAspect=1,screenSrc='',screenLoaded=false;
	function createScreenRenderer(){
		// The selected television poster is projected on the actual cinema screen.
		screenProgram=gl.createProgram();
		gl.attachShader(screenProgram,compile(gl.VERTEX_SHADER,'attribute vec3 position;attribute vec2 uv;uniform mat4 camera;varying vec2 tex;void main(){gl_Position=camera*vec4(position,1.0);tex=uv;}'));
		gl.attachShader(screenProgram,compile(gl.FRAGMENT_SHADER,'precision mediump float;uniform sampler2D poster;uniform float imageAspect;varying vec2 tex;void main(){float fit=min(1.0,imageAspect/3.1);float x=(tex.x-.5)/fit+.5;if(x<0.0||x>1.0){vec2 backdrop=vec2(tex.x,(tex.y-.5)*fit+.5);gl_FragColor=vec4(texture2D(poster,backdrop).rgb*.22+vec3(.07,.09,.12),1.0);}else{gl_FragColor=texture2D(poster,vec2(x,tex.y));}}'));
		gl.linkProgram(screenProgram);
		if(!gl.getProgramParameter(screenProgram,gl.LINK_STATUS)){screenProgram=null;return;}
		screenBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,screenBuffer);
		gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-5.74,2.06,-6.384,0,1,5.74,2.06,-6.384,1,1,5.74,5.74,-6.384,1,0,-5.74,2.06,-6.384,0,1,5.74,5.74,-6.384,1,0,-5.74,5.74,-6.384,0,0]),gl.STATIC_DRAW);
		screenTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,screenTexture);
		gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
	}
	function loadScreen(src){
		if(!renderer||!screenProgram||!src||src===screenSrc)return;
		screenSrc=src;const img=new Image();
		img.onload=()=>{
			if(screenSrc!==src)return;
			gl.bindTexture(gl.TEXTURE_2D,screenTexture);
			gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
			screenAspect=img.naturalWidth/img.naturalHeight;screenLoaded=true;wake();
		};
		img.src=src;
	}
	function drawScreen(){
		if(!screenProgram||!screenLoaded)return;
		gl.useProgram(screenProgram);gl.bindBuffer(gl.ARRAY_BUFFER,screenBuffer);
		const position=gl.getAttribLocation(screenProgram,'position'),uv=gl.getAttribLocation(screenProgram,'uv');
		gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,20,0);
		gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,12);
		gl.uniformMatrix4fv(gl.getUniformLocation(screenProgram,'camera'),false,matrix);
		gl.uniform1f(gl.getUniformLocation(screenProgram,'imageAspect'),screenAspect);
		gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,screenTexture);
		gl.uniform1i(gl.getUniformLocation(screenProgram,'poster'),0);
		gl.drawArrays(gl.TRIANGLES,0,6);gl.useProgram(program);
	}
	function drawLibrary(){
		const o=[],colors=['#566b6c','#d5c4a0','#a48957','#6b8c82','#9f8f7a'];
		for(let i=0;i<libraryCount;i++){
			const a=(i-libraryPosition)*TAU/libraryCount,x=-.7+2.25*Math.sin(a),z=-.35+2.25*Math.cos(a);
			box(o,x,.55,z,1.23,1.65,.27,colors[i%colors.length],a);
			const p=rotated(x,.62,z,a,0,0,-.15);box(o,...p,1.13,1.5,.04,'#ead6b1',a);
			const q=rotated(x,.61,z,a,-.52,0,.04);box(o,...q,.11,1.55,.29,colors[i%colors.length],a);
		}
		gl.bindBuffer(gl.ARRAY_BUFFER,motionMesh.b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(o),gl.DYNAMIC_DRAW);motionMesh.count=o.length/6;draw(motionMesh);
	}
	document.addEventListener('mind:orbit-motion',e=>{
		libraryPosition=e.detail.position;libraryCount=e.detail.count;
		if(scene==='bookshelf')wake();
	});
	document.addEventListener('mind:orbit-select',e=>{
		if(e.detail.type==='shows')loadScreen(e.detail.image);
	});
	const glassColor='#112933';
	function compile(type,src){
		const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
		if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
		return shader;
	}
	function buffer(data) {
		const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
		return {b,count:data.length/6};
	}
	function initialize(){
		try{
			gl=canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'low-power'});
			if(!gl)return false;
			program=gl.createProgram();
			gl.attachShader(program,compile(gl.VERTEX_SHADER,`attribute vec3 position;attribute vec3 color;uniform mat4 camera;uniform vec4 model;uniform float boost;varying vec3 paint;${light.vertex}void main(){vec3 worldPosition=position*model.w+model.xyz;gl_Position=camera*vec4(worldPosition,1.0);${light.vertexBody}paint=mix(color,vec3(1.0,.84,.48),boost);}`));
			gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`precision highp float;uniform float opacity;varying vec3 paint;${light.fragment}void main(){gl_FragColor=vec4(shadeDiorama(paint),opacity);}`));
			gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return false;
			gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
			gl.clearColor(...rgb(glassColor),1);
			posLoc=gl.getAttribLocation(program,'position');colorLoc=gl.getAttribLocation(program,'color');matrixLoc=gl.getUniformLocation(program,'camera');boostLoc=gl.getUniformLocation(program,'boost');alphaLoc=gl.getUniformLocation(program,'opacity');modelLoc=gl.getUniformLocation(program,'model');
			cityMesh=buffer(makeLand());
			for(const m of Object.values(landmarks)){
				const data=building(m);buildingMeshes[m.id]=buffer(data);
				// Split the existing exterior mesh into foundation, lower envelope
				// and roof. Each part can move independently during an architectural reveal.
				const parts={base:[],walls:[],roof:[]};
				const roofY={places:3.2,rules:4.1,institute:6.3,bookshelf:4.35,screen:4.4,stadium:2.0,travel:3.3,systems:3.35,else:5.1}[m.id];
				for(let i=0;i<data.length;i+=18){
					const ys=[data[i+1],data[i+7],data[i+13]],y=ys.reduce((a,b)=>a+b,0)/3;
					const part=y<.68?'base':y>=roofY?'roof':'walls';
					parts[part].push(...data.slice(i,i+18));
				}
				splitMeshes[m.id]=Object.fromEntries(Object.entries(parts).map(([key,val])=>[key,buffer(val)]));
			}
			sunlight=light.create(gl,mm(ortho(157,121,.1,270),lookAt([-76,125,85],[3,0,0])),[cityMesh,...Object.values(buildingMeshes)],2048);
			gl.useProgram(program);gl.clearColor(...rgb(glassColor),1);
			motionMesh={b:gl.createBuffer(),count:0};
			try{createScreenRenderer();}catch(error){screenProgram=null;console.warn('Cinema projection unavailable.',error);}
			return true;
		}catch(error){console.warn('Mind City: 3D rendering unavailable.',error);return false;}
	}
	function draw(mesh,boost=0,opacity=1,transform=[0,0,0,1]){
		gl.uniform4fv(modelLoc,transform);
		gl.uniform1f(boostLoc,boost);gl.uniform1f(alphaLoc,opacity);gl.bindBuffer(gl.ARRAY_BUFFER,mesh.b);
		gl.enableVertexAttribArray(posLoc);gl.vertexAttribPointer(posLoc,3,gl.FLOAT,false,24,0);
		gl.enableVertexAttribArray(colorLoc);gl.vertexAttribPointer(colorLoc,3,gl.FLOAT,false,24,12);
		gl.drawArrays(gl.TRIANGLES,0,mesh.count);
	}
	function overviewCamera(){
		const aspect=width/height,mobile=width<761;
		const i=Math.min(districtNames.length-2,Math.floor(districtPosition)),t=ease(clamp(districtPosition-i,0,1));
		const a=districtNames[i],b=districtNames[i+1];
		const focus=a.focus.map((v,k)=>mix(v,b.focus[k],t));
		const offset=a.offset.map((v,k)=>mix(v,b.offset[k],t));
		const factor=Math.max(1,1.10/aspect);
		// Keep the complete city visible on portrait screens without flattening
		// the neighbourhood-level views; the directory remains available.
		if(mobile)focus[1]+=mix(4,2,clamp(districtPosition,0,1));
		return {eye:offset.map((v,k)=>focus[k]+(v+(k===0?pointerYaw*3:0))*factor),focus,fov:Math.PI/4.8};
	}
	function approachCamera(m,near=false){
		const focus=[m.x,Math.min(m.h*.38,2.3),m.z];
		const scale=Math.max(1,1.0/(width/height)),size=Math.max(m.w,m.d);
		const d=near?1.27:2.25;
		return {eye:[m.x+size*.66*d*scale,focus[1]+size*.81*d*scale,m.z+size*d*scale],focus,fov:Math.PI/4.35};
	}
	function entryCamera(m){
		// Same elevated front-right orientation as the room cutaway.
		const scale=Math.max(1,1.0/(width/height)),size=Math.max(m.w,m.d);
		const focus=[m.x,1.85,m.z];
		return {eye:[m.x+size*.76*scale,focus[1]+size*.72*scale,m.z+size*.98*scale],focus,fov:Math.PI/3.65};
	}
	function airportViewport(){
		return width<761
			? {x:0,y:Math.round(height*.555),w:width,h:Math.round(height*.36)}
			: {x:0,y:Math.round(height*.205),w:Math.round(width*.525),h:Math.round(height*.66)};
	}
	function roomViewport(){
		return width<761
			? {x:0,y:Math.round(height*.555),w:width,h:Math.round(height*.36)}
			: {x:0,y:Math.round(height*.20),w:Math.round(width*.47),h:Math.round(height*.65)};
	}
	function interiorFrame(near=false){
		const mobile=width<761;
		if(scene==='travel'){
			const v=airportViewport(),aspect=v.w/v.h;
			const distance=Math.max(1,1.02/aspect);
			const focus=[0,2.8,-4.15];
			const offset=near?[31,34,42]:[28,31,38];
			return {eye:offset.map((a,i)=>focus[i]+a*distance),focus,fov:Math.PI/(mobile?5.0:5.2)};
		}
		const v=roomViewport(),aspect=v.w/v.h;
		const distance=Math.max(.95,1.02/aspect);
		const focus=[0,2.1,0];
		const offset=near?[16.0,14.5,20.0]:[18.0,16.5,22.5];
		return {eye:offset.map((a,i)=>focus[i]+a*distance),focus,fov:Math.PI/4.45};
	}
	function resize(){
		if(!renderer)return;
		const s=city.querySelector('.mind-stage'),dpr=Math.min(window.devicePixelRatio||1,1.55);
		width=Math.max(1,s.clientWidth);height=Math.max(1,s.clientHeight);
		canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);gl.viewport(0,0,canvas.width,canvas.height);
		if(!fly)currentCamera=scene==='city'?overviewCamera():interiorFrame();
		wake();
	}
	function updatePins(){
		if(scene!=='city'||!matrix)return;
		if(city.classList.contains('is-travelling')){
			for(const pin of pins){pin.style.visibility='hidden';pin.tabIndex=-1;pin.setAttribute('aria-hidden','true');}
			return;
		}
		const boxes=[];
		const index=clamp(Math.round(districtPosition),0,districtNames.length-1);
		const preferred=districtNames[index].ids;
		const ordered=[...pins].sort((a,b)=>Number(preferred.includes(b.dataset.mindTarget))-Number(preferred.includes(a.dataset.mindTarget)));
		for(const pin of ordered){
			const m=landmarks[pin.dataset.mindTarget];
			const p=project(matrix,[m.x,m.h+.32,m.z+.55],width,height);
			const half=Math.max(27,pin.offsetWidth/2+4);
			let show=Boolean(p&&p[0]>half&&p[0]<width-half&&p[1]>Math.max(112,height*.14)&&p[1]<height-105&&p[2]<1);
			if(index!==0&&preferred.length&&!preferred.includes(m.id))show=false;
			if(show){
				let placement=null;
				for(const stem of [12,43,74,105]){
					const y=p[1]-stem,x=p[0],b={l:x-half,r:x+half,t:y-30,b:y+4};
					if(y<Math.max(105,height*.14)||boxes.some(o=>b.l<o.r&&b.r>o.l&&b.t<o.b&&b.b>o.t))continue;
					placement={x,y,stem,b};break;
				}
				if(!placement)show=false;
				else{
					boxes.push(placement.b);
					pin.style.left=placement.x+'px';pin.style.top=placement.y+'px';
					pin.style.setProperty('--pin-stem',placement.stem+'px');
				}
			}
			pin.style.visibility=show?'visible':'hidden';
			pin.tabIndex=show?0:-1;pin.setAttribute('aria-hidden',String(!show));
		}
	}
	function movingObjects(){
		const o=[];
		const x=-26+((cityTime*3.1)%53);
		tram(o,x,19,.52,Math.PI/2,'#d5b66e');
		tram(o,x-3.1,19,.52,Math.PI/2,'#bacbc1');
		const px=26-((cityTime*2.1+16)%52);
		box(o,px,.48,-6.4,.8,.31,.42,'#ca956e');
		box(o,px-.10,.78,-6.4,.43,.18,.35,'#7a9b9f');
		const q=-26+((cityTime*2.6+27)%52);
		box(o,q,.48,6.40,.86,.32,.43,'#93b7b4');
		box(o,q+.08,.80,6.40,.43,.15,.34,'#e8cda0');
		const pa=cityTime*.15;plane(o,Math.sin(pa)*24,12+Math.cos(pa)*1.1,-13+Math.cos(pa)*10,pa+Math.PI/2,.65);
		for(let k=0;k<5;k++){
			const xx=-51+(cityTime*(2.4+k*.12)+k*18)%94,zz=k%2?37:48;
			box(o,xx,.46,zz,.72,.27,.38,['#bcb8aa','#987669','#729ba3'][k%3]);
			box(o,xx,.73,zz,.40,.15,.34,'#688c93');
		}
		const boatX=-49+(cityTime*1.1+12)%95;
		box(o,boatX,-1.64,30.6,2.25,.31,.73,'#d1d2c4');
		box(o,boatX-.2,-1.33,30.6,.88,.31,.59,'#8b9c9a');
		gl.bindBuffer(gl.ARRAY_BUFFER,motionMesh.b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(o),gl.DYNAMIC_DRAW);motionMesh.count=o.length/6;
		draw(motionMesh);
	}
	// Seamless spatial match: lift the roof and separate the envelope before
	// matching the revealed miniature to its full-size room camera.
	function drawCutaway(id,amount){
		const m=landmarks[id],parts=splitMeshes[id],t=ease(amount);
		const scale=Math.min(m.w/18,m.d/15)*.92*(id==='travel'?.72:1);
		draw(parts.base);
		light.apply(gl,program,sunlight,0);
		if(insideMeshes[id])draw(insideMeshes[id],0,1,[m.x,.72,m.z,scale]);
		gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
		const alpha=clamp(1-(t-.20)*1.4,0,1);
		draw(parts.walls,0,alpha,[m.w*.50*t,-.35*t,m.d*.62*t,1]);
		draw(parts.roof,0,alpha,[-m.w*.20*t,m.h*.88*t,-m.d*.20*t,1]);
		gl.depthMask(true);gl.disable(gl.BLEND);
		light.apply(gl,program,sunlight,1);
	}
	function animateCutaway(id,to,ms){
		if(!renderer||reduced.matches){cutaway={id,amount:to};return Promise.resolve();}
		return new Promise(resolve=>{
			const from=cutaway?.amount||0;
			cutaway={id,amount:from};
			cutawayAnimation={from,to,ms,start:performance.now(),done:resolve};wake();
		});
	}
	function captureScene(){
		if(!renderer||reduced.matches)return Promise.resolve();
		return new Promise(resolve=>{sceneCapture=resolve;wake();});
	}
	const matchCanvas=document.createElement('canvas');
	matchCanvas.className='mind-match-frame';matchCanvas.setAttribute('aria-hidden','true');city.querySelector('.mind-stage').append(matchCanvas);
	function dissolve(){
		matchCanvas.getBoundingClientRect();
		matchCanvas.classList.add('is-dissolving');
		setTimeout(()=>{matchCanvas.classList.remove('is-frozen','is-dissolving');},520);
	}
	function render(now){
		raf=0;if(!renderer)return;
		const dt=lastTime?Math.min(.05,(now-lastTime)/1000):.016;lastTime=now;
		if(!reduced.matches)cityTime+=dt;
		if(cutawayAnimation){
			const a=cutawayAnimation,t=clamp((now-a.start)/a.ms,0,1);
			cutaway.amount=mix(a.from,a.to,t);
			if(t===1){cutawayAnimation=null;a.done();}
		}
		if(scene==='city'&&!city.classList.contains('is-travelling')){
			districtPosition=reduced.matches?districtTarget:mix(districtPosition,districtTarget,1-Math.pow(.0002,dt));
			if(Math.abs(districtPosition-districtTarget)<.001)districtPosition=districtTarget;
			syncDistrict();
		}
		if(fly){
			const t=clamp((now-fly.start)/fly.ms,0,1),e=ease(t);
			currentCamera={eye:fly.from.eye.map((a,i)=>mix(a,fly.to.eye[i],e)),focus:fly.from.focus.map((a,i)=>mix(a,fly.to.focus[i],e)),fov:mix(fly.from.fov,fly.to.fov,e)};
			if(t===1){const done=fly.done;fly=null;done();}
		}else if(scene==='city'&&!city.classList.contains('is-travelling')){
			const dest=overviewCamera();
			if(!currentCamera)currentCamera=dest;
			else if(!reduced.matches)currentCamera={eye:currentCamera.eye.map((a,i)=>mix(a,dest.eye[i],.07)),focus:currentCamera.focus.map((a,i)=>mix(a,dest.focus[i],.10)),fov:mix(currentCamera.fov,dest.fov,.10)};
			else currentCamera=dest;
		}
		if(!currentCamera)currentCamera=overviewCamera();
		const viewport=scene==='travel'?airportViewport():scene==='city'?{x:0,y:0,w:width,h:height}:roomViewport();
		gl.viewport(Math.round(viewport.x*canvas.width/width),Math.round(viewport.y*canvas.height/height),Math.round(viewport.w*canvas.width/width),Math.round(viewport.h*canvas.height/height));
		// Portrait overview framing pulls the camera much farther back than a wide display.
		// Keep the entire city (and room geometry during transitions) within the view volume.
		const cameraDistance=Math.hypot(...vectorSub(currentCamera.eye,currentCamera.focus));
		const farPlane=Math.max(240,cameraDistance+120);
		matrix=mm(perspective(currentCamera.fov,viewport.w/viewport.h,.12,farPlane),lookAt(currentCamera.eye,currentCamera.focus));
		gl.useProgram(program);
		gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
		gl.uniformMatrix4fv(matrixLoc,false,matrix);
		light.apply(gl,program,scene==='city'?sunlight:roomShadows[scene],scene==='city'?1:.74);
		if(scene==='city'){
			draw(cityMesh);
			for(const [id,mesh] of Object.entries(buildingMeshes)){
				if(cutaway?.id===id&&cutaway.amount>.001)continue;
				draw(mesh,id===hovered?.13:0);
			}
			if(cutaway&&cutaway.amount>.001)drawCutaway(cutaway.id,cutaway.amount);
			movingObjects();updatePins();
		}else if(insideMeshes[scene]) {
			draw(insideMeshes[scene]);
			if(scene==='travel'&&airportGlassMesh){
				gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
				draw(airportGlassMesh,0,.19);
				gl.depthMask(true);gl.disable(gl.BLEND);
			}
			if(scene==='bookshelf')drawLibrary();
			if(scene==='screen')drawScreen();
		}
		if(sceneCapture){
			matchCanvas.width=canvas.width;matchCanvas.height=canvas.height;
			matchCanvas.getContext('2d').drawImage(canvas,0,0);
			matchCanvas.classList.remove('is-dissolving');matchCanvas.classList.add('is-frozen');
			const resolve=sceneCapture;sceneCapture=null;resolve();
		}
		if(fly||cutawayAnimation||(visible&&scene==='city'&&!reduced.matches))raf=requestAnimationFrame(render);else lastTime=0;
	}
	function wake(){if(renderer&&!raf)raf=requestAnimationFrame(render);}
	function flyTo(to,ms){
		if(!renderer||reduced.matches){currentCamera=to;wake();return Promise.resolve();}
		return new Promise(resolve=>{
			fly={from:currentCamera||overviewCamera(),to,ms,start:performance.now(),done:resolve};wake();
		});
	}
	function ensureRoom(id){
		if(!renderer||insideMeshes[id])return;
		if(id==='travel'){
			const terminal=airportTerminal();
			insideMeshes[id]=buffer(terminal.solid);airportGlassMesh=buffer(terminal.glass);
		}else{
			insideMeshes[id]=buffer(interior(id));
			roomShadows[id]=light.create(gl,mm(ortho(31,31,.1,80),lookAt([13,23,16],[0,1,0])),[insideMeshes[id]],1024);
			gl.useProgram(program);gl.clearColor(...rgb(glassColor),1);
		}
	}
	renderer=initialize();
	if(renderer){city.classList.add('has-renderer');resize();
		if('IntersectionObserver' in window)new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)wake();},{threshold:0}).observe(city);
		else {visible=true;wake();}
		window.addEventListener('resize',resize);
	}
	// Actual building picking (roof and front/side faces) in addition to labelled targets.
	function pick(px,py){
		if(scene!=='city'||!renderer||!matrix)return '';
		let winner='',depth=Infinity;
		for(const m of Object.values(landmarks)){
			const points=[];
			for(let y of [.55,m.h])for(let x of [m.x-m.w/2,m.x+m.w/2])for(let z of [m.z-m.d/2,m.z+m.d/2]){
				const p=project(matrix,[x,y,z],width,height);if(p)points.push(p);
			}
			if(!points.length)continue;
			// Convex hull around the projected building volume.
			const sorted=points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
			const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
			const lower=[],upper=[];
			for(const p of sorted){while(lower.length>=2&&orient(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
			for(const p of sorted.slice().reverse()){while(upper.length>=2&&orient(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
			const hull=lower.slice(0,-1).concat(upper.slice(0,-1));
			const inside=hull.every((p,i)=>orient(p,hull[(i+1)%hull.length],[px,py])>=-2);
			if(inside){
				const d=points.reduce((s,p)=>s+p[2],0)/points.length;
				if(d<depth){depth=d;winner=m.id;}
			}
		}
		return winner;
	}
	function hover(id){
		if(hovered===id)return;hovered=id;
		pins.forEach(pin=>pin.classList.toggle('is-hovered',pin.dataset.mindTarget===id));
		canvas.style.cursor=id?'pointer':'default';wake();
	}
	canvas.addEventListener('pointermove',e=>{
		if(mode!=='city')return;
		const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
		hover(pick(x,y));pointerYaw=reduced.matches?0:clamp(x/rect.width*2-1,-1,1)*.7;wake();
	});
	canvas.addEventListener('pointerleave',()=>{hover('');pointerYaw=0;wake();});
	canvas.addEventListener('click',e=>{
		if(mode!=='city')return;const r=canvas.getBoundingClientRect(),id=pick(e.clientX-r.left,e.clientY-r.top);
		if(id)openRoom(id,true);
	});
	pins.forEach(pin=>{pin.addEventListener('mouseenter',()=>hover(pin.dataset.mindTarget));pin.addEventListener('mouseleave',()=>hover(''));pin.addEventListener('focus',()=>hover(pin.dataset.mindTarget));pin.addEventListener('blur',()=>hover(''));});

	// Routing and physical camera flight. The page ends at the city.
	let mode='city',active=null,toastTimer=0,wheelRun=0,wheelLast=0,touchY=0;
	const roomById=id=>rooms.find(r=>r.id===id);
	// A small, accessible room HUD replaces the browser's scrollbar.
	// Its buttons page through the active room; the ring reports reading progress.
	const scrollNav=document.createElement('div');
	scrollNav.className='mind-room-scrollnav';
	scrollNav.hidden=true;
	scrollNav.setAttribute('role','group');
	scrollNav.setAttribute('aria-label','Room reading controls');
	scrollNav.innerHTML='<button type="button" data-room-page="-1" aria-label="Scroll room up" title="Scroll up">↑</button><div class="mind-room-scroll-progress" role="progressbar" aria-label="Room reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div><button type="button" data-room-page="1" aria-label="Scroll room down" title="Scroll down">↓</button>';
	city.append(scrollNav);
	const scrollProgress=scrollNav.querySelector('.mind-room-scroll-progress');
	const scrollUp=scrollNav.querySelector('[data-room-page="-1"]');
	const scrollDown=scrollNav.querySelector('[data-room-page="1"]');
	let scrollNavFrame=0;
	function roomScrollTarget(){
		if(!active||mode==='leaving'||!city.classList.contains('is-inside'))return null;
		const room=roomById(active);
		const reader=room?.querySelector('.book-reader:not([hidden])');
		return reader||room;
	}
	function syncRoomScrollNav(){
		scrollNavFrame=0;
		const target=roomScrollTarget();
		const max=target?Math.max(0,target.scrollHeight-target.clientHeight):0;
		const on=Boolean(target&&target.clientHeight&&max>7);
		scrollNav.hidden=!on;
		if(!on)return;
		const progress=Math.min(100,Math.max(0,Math.round(target.scrollTop/max*100)));
		scrollProgress.style.setProperty('--room-progress',progress+'%');
		scrollProgress.setAttribute('aria-valuenow',String(progress));
		scrollUp.disabled=target.scrollTop<3;
		scrollDown.disabled=target.scrollTop>=max-3;
	}
	function scheduleRoomScrollNav(){
		if(!scrollNavFrame)scrollNavFrame=requestAnimationFrame(syncRoomScrollNav);
	}
	scrollNav.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
		const target=roomScrollTarget();
		if(target)target.scrollBy({top:Number(button.dataset.roomPage)*Math.max(100,target.clientHeight*.72),behavior:reduced.matches?'instant':'smooth'});
	}));
	for(const room of rooms){
		room.addEventListener('scroll',scheduleRoomScrollNav,{passive:true});
		const reader=room.querySelector('.book-reader');
		reader?.addEventListener('scroll',scheduleRoomScrollNav,{passive:true});
	}
	if('ResizeObserver' in window){
		const observer=new ResizeObserver(scheduleRoomScrollNav);
		for(const room of rooms){
			observer.observe(room);
			const content=room.querySelector(':scope > .container');if(content)observer.observe(content);
			const reader=room.querySelector('.book-reader');if(reader)observer.observe(reader);
		}
	}
	if('MutationObserver' in window){
		const observer=new MutationObserver(scheduleRoomScrollNav);
		for(const room of rooms)observer.observe(room,{subtree:true,attributes:true,attributeFilter:['open','hidden','class']});
	}
	window.addEventListener('resize',scheduleRoomScrollNav);

	function setHash(hash,replace=false){
		if(location.hash===hash)return;
		const action=replace?'replaceState':'pushState';
		history[action]({mindCity:true},'',location.pathname+location.search+hash);
	}
	function atCity(){
		const r=city.getBoundingClientRect();
		return r.top<=12&&r.bottom>=window.innerHeight-20;
	}
	function alignCity(){
		// Instant alignment keeps camera animation independent from document scroll.
		const top=city.getBoundingClientRect().top+window.scrollY;
		window.scrollTo({top,behavior:'instant'});
	}
	function revealRoom(id){
		const room=roomById(id);if(!room)return;
		rooms.forEach(r=>{const on=r===room;r.classList.toggle('is-active',on);r.inert=!on;r.setAttribute('aria-hidden',String(!on));});
		room.scrollTop=0;
		document.dispatchEvent(new CustomEvent('mind:room-enter',{detail:{id}}));
		document.getElementById('mind-room-name').textContent=landmarks[id].name;
		document.getElementById('mind-interior-name').textContent=landmarks[id].name;
		city.classList.add('is-inside');
		scheduleRoomScrollNav();
		document.querySelector('.world-run').inert=true;
		document.documentElement.classList.add('mind-locked');
		exit.focus({preventScroll:true});
	}
	async function openRoom(id,push=true,instant=false){
		if(!landmarks[id]||mode!=='city')return;
		active=id;mode='entering';directory.open=false;hover('');alignCity();
		document.documentElement.classList.add('mind-locked');
		document.querySelector('.world-run').inert=true;
		if(push)setHash('#'+id);
		city.classList.add('is-travelling');
		city.querySelector('.mind-landmarks').inert=true;
		city.querySelector('.mind-instructions').inert=true;
		city.querySelector('.mind-transit').inert=true;
		ensureRoom(id);
		if(!instant&&renderer&&!reduced.matches){
			const m=landmarks[id];
			await flyTo(approachCamera(m),820);
			await Promise.all([flyTo(entryCamera(m),880),animateCutaway(id,1,880)]);
			await captureScene();
		}
		scene=id;
		cutaway=null;
		currentCamera=interiorFrame(true);wake();
		revealRoom(id);
		city.classList.remove('is-travelling','is-covered');
		mode='inside';
		if(!instant&&renderer&&!reduced.matches)dissolve();
		if(location.hash!=='#'+id&&push){route();return;}
		if(!instant)flyTo(interiorFrame(),600);
		else currentCamera=interiorFrame();
		wake();
	}
	async function closeRoom(changeHash=true,instant=false){
		if(mode!=='inside')return;
		if(fly){const done=fly.done;fly=null;done();}
		mode='leaving';const prev=active;
		scrollNav.hidden=true;
		document.dispatchEvent(new CustomEvent('mind:room-leave',{detail:{id:prev}}));
		if(!instant&&renderer&&!reduced.matches)await captureScene();
		rooms.forEach(r=>{r.classList.remove('is-active');r.inert=true;r.setAttribute('aria-hidden','true');});
		city.classList.remove('is-inside');city.classList.add('is-travelling');
		alignCity();scene='city';
		const animate=!instant&&renderer&&!reduced.matches;
		cutaway=animate?{id:prev,amount:1}:null;
		currentCamera=animate?entryCamera(landmarks[prev]):overviewCamera();wake();
		if(changeHash)setHash('#mind-city');
		if(animate){
			dissolve();
			await Promise.all([flyTo(approachCamera(landmarks[prev]),820),animateCutaway(prev,0,820)]);
			cutaway=null;
			await flyTo(overviewCamera(),900);
		}
		document.querySelector('.world-run').inert=false;
		document.documentElement.classList.remove('mind-locked');
		active=null;mode='city';city.classList.remove('is-travelling');
		city.querySelector('.mind-landmarks').inert=false;city.querySelector('.mind-instructions').inert=false;
		city.querySelector('.mind-transit').inert=false;
		const pin=pins.find(p=>p.dataset.mindTarget===prev);
		wake();
		requestAnimationFrame(()=>{(pin&&pin.tabIndex===0?pin:directory.querySelector('summary'))?.focus({preventScroll:true});});
	}
	city.querySelectorAll('[data-mind-target]').forEach(link=>link.addEventListener('click',e=>{
		e.preventDefault();openRoom(link.dataset.mindTarget);
	}));
	exit.addEventListener('click',()=>closeRoom());
	city.querySelectorAll('.world-back').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();closeRoom();}));
	function showHint(){
		toast.classList.add('is-visible');clearTimeout(toastTimer);
		toastTimer=setTimeout(()=>toast.classList.remove('is-visible'),2700);
	}
	function travelScroll(amount){
		if(mode!=='city'||!atCity()||amount===0)return false;
		if(amount<0&&districtTarget<=.001&&districtPosition<.05)return false;
		const old=districtTarget;
		chooseDistrict(districtTarget+amount/720);
		if(old>=districtNames.length-1-.01&&amount>0){
			const now=performance.now();if(now-wheelLast>500)wheelRun=0;wheelLast=now;
			wheelRun+=amount;if(wheelRun>100){showHint();wheelRun=0;}
		}
		return true;
	}
	window.addEventListener('wheel',e=>{
		if(directory.open&&directory.contains(e.target))return;
		if(travelScroll(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?window.innerHeight:1)))e.preventDefault();
	},{passive:false});
	city.addEventListener('touchstart',e=>{touchY=e.touches[0].clientY;},{passive:true});
	city.addEventListener('touchmove',e=>{
		if(directory.open&&directory.contains(e.target))return;
		const next=e.touches[0].clientY,d=touchY-next;touchY=next;
		if(travelScroll(d*1.55))e.preventDefault();
	},{passive:false});
	document.addEventListener('keydown',e=>{
		if(e.key==='Escape'&&mode==='inside'){e.preventDefault();closeRoom();return;}
		if(mode!=='city'||!atCity())return;
		const focused=document.activeElement.tagName;
		if(['BUTTON','A','SUMMARY','INPUT'].includes(focused)&&e.key===' ')return;
		if(['ArrowDown','PageDown','End',' ','ArrowUp','PageUp','Home'].includes(e.key)){
			const delta=['ArrowUp','PageUp','Home'].includes(e.key)?-720:720;
			if(e.key==='End'){e.preventDefault();chooseDistrict(5);return;}
			if(e.key==='Home'){e.preventDefault();chooseDistrict(0);return;}
			if(travelScroll(delta))e.preventDefault();
		}
	});
	function route(){
		const id=decodeURIComponent(location.hash.slice(1));
		if(landmarks[id]){
			if(mode==='city')openRoom(id,false,true);
			else if(mode==='inside'&&id!==active)closeRoom(false,true).then(()=>openRoom(id,false,true));
		}else if(mode==='inside')closeRoom(false,true).then(()=>{if(id&&id!=='mind-city')document.getElementById(id)?.scrollIntoView();});
	}
	window.addEventListener('popstate',route);window.addEventListener('hashchange',route);
	// A bookmarked destination still works, but a room is never a scroll stop.
	if(landmarks[location.hash.slice(1)])requestAnimationFrame(route);
})();
