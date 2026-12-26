/* Zhanchao Mind City: an original procedural 3D city and building interiors.
 * The city is a separate scene with its own camera and navigation controller.
 */
(() => {
	'use strict';
	const city = document.getElementById('mind-city');
	if (!city) return;
	const canvas = document.getElementById('mind-canvas');
	const pins = [...city.querySelectorAll('.mind-pin')];
	const rooms = [...city.querySelectorAll('[data-mind-room]')];
	const directory = city.querySelector('.mind-directory');
	const toast = city.querySelector('.mind-toast');
	const exit = city.querySelector('.mind-exit');
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
	const landmarks = {
		places:    {name:'World Atlas',x:-17,z:-12,w:9,d:7,h:8.5,paint:'#69a8a2'},
		rules:     {name:'City Hall & Court',x:0,z:-12,w:12,d:8,h:9.2,paint:'#ead1a0'},
		institute: {name:'Urban Studies Institute',x:16,z:-12,w:9,d:8,h:10.7,paint:'#8eb5bd'},
		bookshelf: {name:'Grand Library',x:-17,z:0,w:10,d:8,h:6,paint:'#d8b770'},
		screen:    {name:'Cinema',x:17,z:0,w:10,d:8,h:5.7,paint:'#bd786f'},
		stadium:   {name:'Stadium',x:-17,z:12,w:13,d:8.8,h:4.9,paint:'#b9c6a3'},
		travel:    {name:'International Airport',x:42,z:-9,w:14,d:8,h:6.4,paint:'#97c9c8'},
		systems:   {name:'Central Station',x:0,z:12,w:11,d:7,h:5.9,paint:'#cfbd8e'},
		else:      {name:'Theater',x:17,z:12,w:9,d:8,h:6.6,paint:'#c88b78'}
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
		return o;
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
				break;
		}
		for(let xx of [x-w*.5-.4,x+w*.5+.4]){
			if(Math.abs(xx)<26){shrub(o,xx,z+2.7,.52,.85);lamppost(o,xx,z+d*.5,.51);}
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
		for(let i=-8;i<=8;i+=2)line(o,i,-6.85,i,7.0,'#718480',.025,.363);
		for(let i=-6;i<=6;i+=2)line(o,-8.1,i,8.3,i,'#718480',.025,.363);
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
		} else if(id==='places'){
			cylinder(o,-.5,.36,-.4,2.75,2.75,.28,'#5b777d',32);
			cylinder(o,-.5,.64,-.4,.45,.31,1.0,'#d3c49b',12);
			sphere(o,-.5,4.04,-.4,2.42,2.42,2.42,'#629c9e',28,16);
			for(let v of [-.75,0,.75])for(let i=0;i<36;i++){
				const a=i*TAU/36,b=(i+1)*TAU/36,r=2.43*Math.cos(v),yy=4.04+2.43*Math.sin(v);
				beam(o,-.5+r*Math.cos(a),-.4+r*Math.sin(a),-.5+r*Math.cos(b),-.4+r*Math.sin(b),yy,.04,.03,'#d3e0ca');
			}
			for(let i=0;i<31;i++){
				const a=i*2.399,v=Math.sin(i*1.62)*1.13;
				sphere(o,-.5+2.40*Math.cos(v)*Math.cos(a),4.04+2.40*Math.sin(v),-.4+2.40*Math.cos(v)*Math.sin(a),.085,.085,.085,'#f7d286',7,4);
			}
			for(let i of [-5.8,-1.8,2.2,6.2]){
				box(o,i,1.1,-6.78,3.3,3.9,.19,'#b8cfc3');
				box(o,i,1.33,-6.64,2.9,3.45,.05,'#507c85');
				line(o,i-1.2,-6.60,i+1.2,-6.60,'#c0d3bd',.08,3.0);
			}
			table(o,3.7,4.9,3.7,1.5,'#c9d4bd');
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
		}
		return o;
	}

	// Separate mesh buffers make the building itself clickable and highlightable.
	let gl,program,matrixLoc,boostLoc,alphaLoc,posLoc,colorLoc,cityMesh,buildingMeshes={},insideMeshes={},airportGlassMesh=null,motionMesh;
	let renderer=false,visible=false,raf=0,width=1,height=1,matrix=null,scene='city',currentCamera=null,fly=null,lastTime=0;
	let pointerYaw=0,hovered='',cityTime=0;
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
			gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec3 position;attribute vec3 color;uniform mat4 camera;uniform float boost;varying vec3 paint;void main(){gl_Position=camera*vec4(position,1.0);paint=mix(color,vec3(1.0,.84,.48),boost);}'));
			gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision mediump float;uniform float opacity;varying vec3 paint;void main(){gl_FragColor=vec4(paint,opacity);}'));
			gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return false;
			gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
			gl.clearColor(...rgb(glassColor),1);
			posLoc=gl.getAttribLocation(program,'position');colorLoc=gl.getAttribLocation(program,'color');matrixLoc=gl.getUniformLocation(program,'camera');boostLoc=gl.getUniformLocation(program,'boost');alphaLoc=gl.getUniformLocation(program,'opacity');
			cityMesh=buffer(makeLand());
			for(const m of Object.values(landmarks)) buildingMeshes[m.id]=buffer(building(m));
			motionMesh={b:gl.createBuffer(),count:0};
			try{createScreenRenderer();}catch(error){screenProgram=null;console.warn('Cinema projection unavailable.',error);}
			return true;
		}catch(error){console.warn('Mind City: 3D rendering unavailable.',error);return false;}
	}
	function draw(mesh,boost=0,opacity=1){
		gl.uniform1f(boostLoc,boost);gl.uniform1f(alphaLoc,opacity);gl.bindBuffer(gl.ARRAY_BUFFER,mesh.b);
		gl.enableVertexAttribArray(posLoc);gl.vertexAttribPointer(posLoc,3,gl.FLOAT,false,24,0);
		gl.enableVertexAttribArray(colorLoc);gl.vertexAttribPointer(colorLoc,3,gl.FLOAT,false,24,12);
		gl.drawArrays(gl.TRIANGLES,0,mesh.count);
	}
	function overviewCamera(){
		const aspect=width/height,mobile=width<761;
		const f=Math.max(1,1.28/aspect);
		return {eye:[10+(34+pointerYaw*12)*f,71*f,96*f],focus:[10,mobile?4.8:10.6,-4],fov:Math.PI/4.85};
	}
	function doorway(m){
		const x=m.x+(m.id==='travel'?-1.8:m.id==='institute'?-1.6:0);
		return {eye:[x+.2,2.65,m.z+m.d*.5+2.1],focus:[x,1.75,m.z+m.d*.5-.12],fov:Math.PI/2.9};
	}
	function aboveDoor(m){
		return {eye:[m.x+4,m.h+12,m.z+m.d*.5+4.3],focus:[m.x,2.2,m.z+m.d*.1],fov:Math.PI/3.5};
	}
	function airportViewport(){
		return width<761
			? {x:0,y:Math.round(height*.555),w:width,h:Math.round(height*.36)}
			: {x:0,y:Math.round(height*.205),w:Math.round(width*.525),h:Math.round(height*.66)};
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
		if(!mobile&&(scene==='stadium'||scene==='else'))return {eye:near?[16,12,20]:[21,17,26],focus:[5,2.5,-2.2],fov:Math.PI/4.25};
		return mobile
			? {eye:near?[9,10,17]:[15,15,23],focus:[0,near?0:0,near?1:3.1],fov:Math.PI/4.1}
			: {eye:near?[17,13,21]:[21,18,26],focus:[8.5,2.8,-3.8],fov:Math.PI/4.25};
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
		for(const pin of pins){
			const m=landmarks[pin.dataset.mindTarget];
			const p=project(matrix,[m.x,m.h+.32,m.z+.55],width,height);
			if(!p)continue;
			// Pins are projected from actual building rooftops, with a stem to the building.
			const half=Math.max(35,pin.offsetWidth/2+7);
			const x=clamp(p[0],half,width-half);
			const y=clamp(p[1]-12-(m.id==='rules'?23:0),115,height-82);
			pin.style.left=x+'px';pin.style.top=y+'px';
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
		gl.bindBuffer(gl.ARRAY_BUFFER,motionMesh.b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(o),gl.DYNAMIC_DRAW);motionMesh.count=o.length/6;
		draw(motionMesh);
	}
	function render(now){
		raf=0;if(!renderer)return;
		const dt=lastTime?Math.min(.05,(now-lastTime)/1000):.016;lastTime=now;
		if(!reduced.matches)cityTime+=dt;
		if(fly){
			const t=clamp((now-fly.start)/fly.ms,0,1),e=ease(t);
			currentCamera={eye:fly.from.eye.map((a,i)=>mix(a,fly.to.eye[i],e)),focus:fly.from.focus.map((a,i)=>mix(a,fly.to.focus[i],e)),fov:mix(fly.from.fov,fly.to.fov,e)};
			if(t===1){const done=fly.done;fly=null;done();}
		}else if(scene==='city'&&!city.classList.contains('is-travelling')){
			const dest=overviewCamera();
			if(!currentCamera)currentCamera=dest;
			else if(!reduced.matches)currentCamera={eye:currentCamera.eye.map((a,i)=>mix(a,dest.eye[i],.07)),focus:dest.focus,fov:dest.fov};
			else currentCamera=dest;
		}
		if(!currentCamera)currentCamera=overviewCamera();
		const viewport=scene==='travel'?airportViewport():{x:0,y:0,w:width,h:height};
		gl.viewport(Math.round(viewport.x*canvas.width/width),Math.round(viewport.y*canvas.height/height),Math.round(viewport.w*canvas.width/width),Math.round(viewport.h*canvas.height/height));
		// Portrait overview framing pulls the camera much farther back than a wide display.
		// Keep the entire city (and room geometry during transitions) within the view volume.
		const cameraDistance=Math.hypot(...vectorSub(currentCamera.eye,currentCamera.focus));
		const farPlane=Math.max(240,cameraDistance+120);
		matrix=mm(perspective(currentCamera.fov,viewport.w/viewport.h,.12,farPlane),lookAt(currentCamera.eye,currentCamera.focus));
		gl.useProgram(program);
		gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
		gl.uniformMatrix4fv(matrixLoc,false,matrix);
		if(scene==='city'){
			draw(cityMesh);
			for(const [id,mesh] of Object.entries(buildingMeshes))draw(mesh,id===hovered?.13:0);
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
		if(fly||(visible&&scene==='city'&&!reduced.matches))raf=requestAnimationFrame(render);else lastTime=0;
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
		}else insideMeshes[id]=buffer(interior(id));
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
	let mode='city',active=null,returnFocus=null,toastTimer=0,wheelRun=0,wheelLast=0,touchY=0;
	const delay=ms=>reduced.matches?Promise.resolve():new Promise(r=>setTimeout(r,ms));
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
		returnFocus=document.activeElement;
		active=id;mode='entering';directory.open=false;hover('');alignCity();
		document.documentElement.classList.add('mind-locked');
		document.querySelector('.world-run').inert=true;
		if(push)setHash('#'+id);
		city.classList.add('is-travelling');
		city.querySelector('.mind-landmarks').inert=true;
		city.querySelector('.mind-instructions').inert=true;
		if(!instant&&renderer&&!reduced.matches){
			await flyTo(aboveDoor(landmarks[id]),680);
			await flyTo(doorway(landmarks[id]),630);
			city.classList.add('is-covered');await delay(300);
		}
		ensureRoom(id);scene=id;
		currentCamera=interiorFrame(true);wake();
		revealRoom(id);
		city.classList.remove('is-travelling','is-covered');
		mode='inside';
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
		if(!instant){city.classList.add('is-covered');await delay(280);}
		rooms.forEach(r=>{r.classList.remove('is-active');r.inert=true;r.setAttribute('aria-hidden','true');});
		city.classList.remove('is-inside');city.classList.add('is-travelling');
		alignCity();scene='city';currentCamera=instant?overviewCamera():doorway(landmarks[prev]);wake();
		if(changeHash)setHash('#mind-city');
		city.classList.remove('is-covered');
		if(!instant){await flyTo(aboveDoor(landmarks[prev]),580);await flyTo(overviewCamera(),680);}
		document.querySelector('.world-run').inert=false;
		document.documentElement.classList.remove('mind-locked');
		active=null;mode='city';city.classList.remove('is-travelling');
		city.querySelector('.mind-landmarks').inert=false;city.querySelector('.mind-instructions').inert=false;
		const pin=pins.find(p=>p.dataset.mindTarget===prev);
		(pin||returnFocus)?.focus({preventScroll:true});wake();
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
	function resistantScroll(amount){
		if(mode!=='city'||!atCity()||amount<=0)return false;
		const now=performance.now();if(now-wheelLast>500)wheelRun=0;wheelLast=now;
		wheelRun+=amount;if(wheelRun>85){showHint();wheelRun=0;}return true;
	}
	window.addEventListener('wheel',e=>{
		if(resistantScroll(e.deltaY*(e.deltaMode===1?16:1)))e.preventDefault();
	},{passive:false});
	city.addEventListener('touchstart',e=>{touchY=e.touches[0].clientY;},{passive:true});
	city.addEventListener('touchmove',e=>{
		const next=e.touches[0].clientY,d=touchY-next;touchY=next;
		if(resistantScroll(d))e.preventDefault();
	},{passive:false});
	document.addEventListener('keydown',e=>{
		if(e.key==='Escape'&&mode==='inside'){e.preventDefault();closeRoom();return;}
		if(mode==='city'&&atCity()&&(e.key==='ArrowDown'||e.key==='PageDown'||e.key==='End'||(e.key===' '&&!['BUTTON','A','SUMMARY','INPUT'].includes(document.activeElement.tagName)))){
			e.preventDefault();showHint();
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
