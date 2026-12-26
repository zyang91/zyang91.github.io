/* Little Zhanchao's World
 * Original, procedural 3D diorama. A deliberately small WebGL renderer keeps
 * the experience self-contained: no models, tracking, game assets or CDN.
 */
(() => {
	'use strict';

	const canvas = document.getElementById('little-world');
	const stage = document.querySelector('.world-stage');
	const run = document.querySelector('.world-run');
	if (!canvas || !stage || !run) return;
	const gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' });
	if (!gl) return;
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
	const sections = [...run.querySelectorAll('[data-scene]')];
	const labelNodes = Object.fromEntries([...stage.querySelectorAll('[data-world-label]')].map(el => [el.dataset.worldLabel, el]));
	const status = document.getElementById('world-current-place');
	const progressBar = document.getElementById('world-progress');
	const pauseButton = document.getElementById('world-pause');
	const siteNav = document.getElementById('site-nav');

	const light=window.DioramaLight;
	const VERTEX = `
		attribute vec3 position;
		attribute vec3 color;
		uniform mat4 camera;
		varying vec3 paint;
		${light.vertex}
		void main() {
			vec3 worldPosition=position;
			${light.vertexBody}
			gl_Position = camera * vec4(position, 1.0);
			paint = color;
		}
	`;
	const FRAGMENT = `
		precision highp float;
		varying vec3 paint;
		${light.fragment}
		void main() { gl_FragColor = vec4(shadeDiorama(paint),1.0); }
	`;

	function shader(type, source) {
		const object = gl.createShader(type);
		gl.shaderSource(object, source);
		gl.compileShader(object);
		if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) {
			gl.deleteShader(object);
			return null;
		}
		return object;
	}
	const vert = shader(gl.VERTEX_SHADER, VERTEX);
	const frag = shader(gl.FRAGMENT_SHADER, FRAGMENT);
	if (!vert || !frag) return;
	const program = gl.createProgram();
	gl.attachShader(program, vert);
	gl.attachShader(program, frag);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

	gl.useProgram(program);
	gl.enable(gl.DEPTH_TEST);
	gl.depthFunc(gl.LEQUAL);
	gl.clearColor(19 / 255, 39 / 255, 56 / 255, 1);
	const posLoc = gl.getAttribLocation(program, 'position');
	const colorLoc = gl.getAttribLocation(program, 'color');
	const matrixLoc = gl.getUniformLocation(program, 'camera');
	const staticBuffer = gl.createBuffer();
	const dynamicBuffer = gl.createBuffer();

	const colorCache = new Map();
	const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
	const mix = (a, b, t) => a + (b - a) * t;
	const ease = t => t * t * (3 - 2 * t);
	const TAU = Math.PI * 2;
	const colors = {
		grass: '#afbd87', greener: '#91ad7d', lawn: '#a7b784', darkGrass: '#728d65',
		stone: '#a09777', cliff: '#857459', sand: '#e9d6a8',
		sea: '#315b77', shallow: '#488a91', water: '#468c9a',
		road: '#5d656b', pavement: '#d3c9b5', cream: '#f5dfb5',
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
	let seed = 129538;
	function random() {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 4294967296;
	}
	function shadow(out,x,z,rx,rz,col='#88997a',y=.84) {
		ellipse(out,x+.18,y,z-.18,rx,rz,col,16);
	}
	function island(out,x,z,rx,rz,grass,variant) {
		// A faceted coastal cross-section and hand-cut colored land tile.
		const n=40;
		const ring=[];
		for (let i=0;i<n;i++) {
			const a=i*TAU/n;
			const f=1+Math.sin(i*2.6+variant)*.021;
			ring.push([x+Math.cos(a)*rx*f,.80,z+Math.sin(a)*rz*f]);
		}
		ellipse(out,x,-1.30,z,rx*1.20,rz*1.22,colors.sea,52);
		ellipse(out,x,-1.27,z,rx*1.105,rz*1.13,colors.shallow,42);
		for(let i=0;i<n;i++) {
			const j=(i+1)%n,a=ring[i],b=ring[j];
			const lowerA=[mix(x,a[0],.88),-1.06,mix(z,a[2],.88)];
			const lowerB=[mix(x,b[0],.88),-1.06,mix(z,b[2],.88)];
			const middleA=[a[0],.28,a[2]],middleB=[b[0],.28,b[2]];
			quad(out,lowerA,lowerB,middleB,middleA,colors.cliff,.82+(.12*Math.sin(i)));
			quad(out,middleA,middleB,b,a,colors.sand,.84+.1*Math.sin(i));
			triangle(out,[x,.80,z],a,b,grass,.98+.03*Math.sin(i*1.8));
		}
	}
	function tree(out,x,z,size=1,kind=0,y=.84) {
		shadow(out,x,z,size*.52,size*.42,'#83956d',y+.012);
		cylinder(out,x,y,z,.11*size,.075*size,.72*size,colors.bark,6);
		if(kind===1) {
			cylinder(out,x,y+.46*size,z,.61*size,.08*size,1.13*size,'#668768',8);
			cylinder(out,x,y+.96*size,z,.44*size,.025*size,.9*size,'#7f9e76',8);
		} else {
			sphere(out,x,y+1.05*size,z,.59*size,.66*size,.57*size,kind===2?'#91aa70':'#698d70',9,5);
			sphere(out,x-.32*size,y+.94*size,z+.1*size,.41*size,.43*size,.40*size,'#77996d',8,4);
		}
	}
	function mountain(out,x,z,r,h,col='#819b76') {
		const n=8, ring=[];
		for(let i=0;i<n;i++){
			const a=i*TAU/n;
			ring.push([x+Math.cos(a)*r*(.82+random()*.22),.83,z+Math.sin(a)*r*(.80+random()*.22)]);
		}
		const ledge=ring.map(p=>[mix(x,p[0],.53),.8+h*.56,mix(z,p[2],.55)]);
		const peak=[x+r*.08,.8+h,z-r*.11];
		for(let i=0;i<n;i++){
			let j=(i+1)%n;
			quad(out,ring[i],ring[j],ledge[j],ledge[i],col,.77+.22*(1+Math.sin(i))*.5);
			triangle(out,ledge[i],ledge[j],peak,'#a6b18b',.84+.14*Math.sin(i+.5));
		}
	}
	function house(out,x,z,w,d,h,body,roofColor,style=0,y=.83) {
		shadow(out,x,z,w*.64,d*.64,'#82926b',y+.008);
		box(out,x,y,z,w,h,d,body);
		roof(out,x,y+h,z,w*1.13,d*1.12,h*.48,roofColor);
		box(out,x,y+.08,z+d/2+.02,w*.22,h*.53,.055,colors.ink);
		box(out,x-w*.29,y+h*.48,z+d/2+.025,w*.22,h*.23,.05,colors.window);
		box(out,x+w*.29,y+h*.48,z+d/2+.025,w*.22,h*.23,.05,colors.window);
		box(out,x+w/2+.025,y+h*.40,z,w*.025,h*.24,d*.28,colors.window);
		for(let j=0;j<3;j++){
			const xx=x+(j-1)*w*.26;
			box(out,xx,y+h*.44,z+d/2+.038,w*.18,h*.31,.05,'#f2dfc3');
			box(out,xx,y+h*.49,z+d/2+.071,w*.12,h*.20,.025,'#455766');
			box(out,xx,y+h*.40,z+d/2+.075,w*.23,.045,.13,'#cbb69b');
		}
		box(out,x,y+h-.05,z,w*1.03,.08,d*1.03,'#e3d2b5');
		for(let j=0;j<4;j++)beam(out,x-w*.54,z-d*.55+j*d*.35,x+w*.54,z-d*.55+j*d*.35,y+h+.02,.018,.018,'#9b5947');
		if(style===1) {
			box(out,x+w*.29,y+h*.8,z-d*.2,.23,h*.64,.23,colors.brick);
		}
	}
	function windowGrid(out,x,y,z,w,h,d,cols,rows,body) {
		box(out,x,y,z,w,h,d,body);
		const fw=w/(cols+.6),fh=h/(rows+.7);
		for(let i=0;i<cols;i++) for(let j=0;j<rows;j++){
			const xc=x+(i-(cols-1)/2)*fw;
			const yy=y+(j+.75)*fh;
			const lit=(i+j)%5===0;
			box(out,xc,yy,z+d/2+.012,fw*.52,fh*.49,.035,lit?'#e4ce91':colors.window);
			box(out,x+w/2+.012,yy,z+(i-(cols-1)/2)*d/(cols+.6),.035,fh*.49,d/(cols+.6)*.47,lit?'#c3b77b':colors.window);
		}
	}
	function campusHall(out,x,z,w=4,d=3,h=2.7,y=.83) {
		shadow(out,x,z,w*.65,d*.65,'#82926b',y+.008);
		windowGrid(out,x,y,z,w,h,d,4,2,'#b47560');
		roofHip(out,x,y+h,z,w*1.07,d*1.07,.8,'#405f61');
		box(out,x,y,z+d/2+.06,.8,1.35,.18,'#5d5752');
		box(out,x,y+.09,z+d/2+.26,w*.43,.12,.65,'#e5d3ac');
		for(let i=0;i<4;i++) box(out,x-w*.36+i*w*.24,y+.1,z+d/2+.15,.12,h*.94,.13,'#e4c79e');
	}
	function civic(out,x,z,w=3.8,d=2.9,y=.83) {
		shadow(out,x,z,w*.7,d*.65,'#81906f',y+.008);
		box(out,x,y,z,w+.5,.25,d+.7,'#c6b998');
		box(out,x,y+.25,z,w,2.2,d,'#e0d0ad');
		box(out,x,y+.26,z+d/2+.14,w*.8,2.08,.21,'#ad9f7b');
		for(let i=0;i<5;i++) {
			cylinder(out,x+(i-2)*w*.18,y+.3,z+d/2+.32,.15,.13,2.0,'#f4e9cd',8);
			box(out,x+(i-2)*w*.18,y+2.28,z+d/2+.32,.38,.16,.39,'#f2e2bf');
		}
		roof(out,x,y+2.4,z,w*1.13,d*1.16,.8,'#d8c9a7',Math.PI/2);
		box(out,x,y+.14,z+d/2+.5,w*.84,.12,.72,'#c7b999');
	}
	function bench(out,x,z,y=.84,yaw=0) {
		box(out,x,y+.3,z,.98,.11,.32,'#8e6c49',yaw);
		box(out,x,y+.51,z-.13,.98,.25,.10,'#a58050',yaw);
		box(out,x-.3,y,z,.09,.31,.09,colors.ink);
		box(out,x+.3,y,z,.09,.31,.09,colors.ink);
	}
	function lamp(out,x,z,y=.84) {
		cylinder(out,x,y,z,.065,.045,1.24,colors.ink,7);
		sphere(out,x,y+1.32,z,.14,.13,.14,'#f6d87b',8,4);
	}
	function road(out,x1,z1,x2,z2,w=.85,y=.838,col=colors.pavement) {
		beam(out,x1,z1,x2,z2,y,w,.045,col);
	}
	function rail(out,x1,z1,x2,z2,y=.89) {
		const dx=x2-x1,dz=z2-z1,l=Math.hypot(dx,dz),ox=dz/l*.22,oz=-dx/l*.22;
		road(out,x1,z1,x2,z2,.80,y-.028,'#8f8065');
		beam(out,x1+ox,z1+oz,x2+ox,z2+oz,y,.055,.08,'#4d5658');
		beam(out,x1-ox,z1-oz,x2-ox,z2-oz,y,.055,.08,'#4d5658');
		for(let t=0;t<l;t+=.57){
			const xx=x1+dx*t/l,zz=z1+dz*t/l;
			beam(out,xx+ox*1.6,zz+oz*1.6,xx-ox*1.6,zz-oz*1.6,y-.005,.10,.045,'#6f5c45');
		}
	}
	function bridge(out,x1,z1,x2,z2,y=.78) {
		beam(out,x1,z1,x2,z2,y-.13,1.6,.23,'#b8aa83');
		beam(out,x1,z1-.68,x2,z2-.68,y+.12,.10,.13,'#f2e1b7');
		beam(out,x1,z1+.68,x2,z2+.68,y+.12,.10,.13,'#f2e1b7');
		const steps=Math.ceil(Math.hypot(x2-x1,z2-z1));
		for(let i=0;i<=steps;i++){
			const t=i/steps,x=mix(x1,x2,t),z=mix(z1,z2,t);
			box(out,x,y,z-.68,.1,.33,.1,'#d9c6a0'); box(out,x,y,z+.68,.1,.33,.1,'#d9c6a0');
			if(i%2===0) box(out,x,-1.05,z,.29,1.7,.6,'#89816b');
		}
	}
	function boat(out,x,z,yaw=0) {
		box(out,x,-1.25,z,.56,.28,1.5,'#e3d3a8',yaw);
		box(out,x,-.97,z,.34,.24,.64,'#bb7954',yaw);
		cylinder(out,x,-.72,z,.04,.04,.76,'#e8dabc',5);
		triangle(out,[x,-.68,z],[x,-.02,z],[x+.53,-.68,z],'#faf0d1',1);
	}
	function tower(out,x,z,w,d,h,body,style=0) {
		shadow(out,x,z,w*.7,d*.65,'#8d9b7e',.845);
		windowGrid(out,x,.83,z,w,h,d,Math.max(2,Math.floor(w*1.6)),Math.max(3,Math.floor(h*1.65)),body);
		box(out,x,.83+h,z,w*1.02,.14,d*1.02,'#e3d4b3');
		if(style===1){
			box(out,x,.97+h,z,w*.7,.48,d*.73,body);
			cylinder(out,x,1.45+h,z,.16,.04,.84,'#d7c5a3',6);
		} else if(style===2) {
			box(out,x,.97+h,z,w*.7,.50,d*.73,'#567b82');
			box(out,x,1.47+h,z,w*.36,.75,d*.42,'#6d9396');
		}
	}
	function townSquare(out,x,z,r=2.1) {
		ellipse(out,x,.843,z,r,r,'#d6c59e',24);
		ellipse(out,x,.859,z,.54,.54,'#8faaa2',18);
		cylinder(out,x,.86,z,.56,.56,.14,'#d2c5a1',14);
		cylinder(out,x,1.0,z,.19,.12,.48,'#8daaa3',9);
		sphere(out,x,1.55,z,.15,.19,.15,'#b5d6c9',8,4);
	}
	function mapTable(out,x,z,y=.84) {
		for(let i of [-1,1]) for(let j of [-1,1]) box(out,x+i*.37,y,z+j*.26,.1,.66,.1,'#806e55');
		box(out,x,y+.64,z,1.02,.12,.83,'#4b7474');
		box(out,x,y+.77,z,.88,.034,.70,'#e5d9ac');
		box(out,x-.15,y+.808,z+.1,.35,.025,.2,'#8ca78b');
		box(out,x+.24,y+.808,z-.13,.32,.025,.29,'#88aeb0');
	}
	// Architecture is an original, simplified model based on the recognizable
	// silhouettes of the named places, not a survey-grade reconstruction.
	function facade(out,x,y,z,w,h,d,body,rows,cols,cap='#e4d9c4'){
		windowGrid(out,x,y,z,w,h,d,cols,rows,body);
		for(let j=0;j<=rows;j++){
			const yy=y+.12+j*(h-.22)/rows;
			box(out,x,yy,z,w+.06,.045,d+.06,cap);
		}
		for(let i=0;i<=cols;i++){
			box(out,x-w/2+i*w/cols,y+.08,z+d/2+.025,.06,h-.12,.05,cap);
			box(out,x+w/2+.035,y+.08,z-d/2+i*d/cols,.05,h-.12,.06,cap);
		}
	}
	function huilan(out,x,z){
		// Huilan Pavilion: octagonal base, red timber, glazed double eaves.
		cylinder(out,x,.52,z,1.48,1.48,.26,'#bcb5a5',8);
		cylinder(out,x,.78,z,1.32,1.32,.19,'#e5d4b3',8);
		for(let i=0;i<8;i++){
			const a=i*TAU/8+Math.PI/8;
			cylinder(out,x+Math.cos(a)*.99,.96,z+Math.sin(a)*.99,.085,.075,1.48,'#a74637',10);
			beam(out,x+Math.cos(a)*1.26,z+Math.sin(a)*1.26,x+Math.cos(a+TAU/8)*1.26,z+Math.sin(a+TAU/8)*1.26,1.00,.045,.22,'#d7bf8d');
		}
		cylinder(out,x,.96,z,.65,.65,1.42,'#cfb58c',8);
		cylinder(out,x,2.42,z,1.55,1.55,.10,'#493f35',8);
		cylinder(out,x,2.52,z,1.56,.99,.28,'#2d615f',8);
		cylinder(out,x,2.80,z,.99,.65,.39,'#3c7771',8);
		cylinder(out,x,3.19,z,.65,.65,.62,'#a84939',8);
		cylinder(out,x,3.81,z,1.13,1.13,.10,'#473f34',8);
		cylinder(out,x,3.91,z,1.13,.12,.64,'#32716b',8);
		cylinder(out,x,4.55,z,.15,.04,.32,'#d4aa62',8);
	}
	function cathedral(out,x,z){
		const y=.84,stone='#b9a28c',roofColor='#a34f3f';
		facade(out,x,y,z,3.9,2.6,3.1,stone,2,5,'#d9c6ab');
		roofHip(out,x,3.44,z,4.12,3.27,1.1,roofColor);
		for(const dx of [-1.35,1.35]){
			facade(out,x+dx,y,z+1.05,.86,4.2,1.09,'#b9a68f',3,1,'#ddc8a6');
			box(out,x+dx,4.8,z+1.05,1.05,.15,1.25,'#e0cbb0');
			cylinder(out,x+dx,4.95,z+1.05,.72,.04,1.68,roofColor,4);
			cylinder(out,x+dx,6.63,z+1.05,.028,.028,.35,'#d4b06b',6);
			box(out,x+dx,6.82,z+1.05,.26,.045,.04,'#d4b06b');
		}
		box(out,x,1.0,z+1.58,.68,1.53,.07,'#604b40');
		cylinder(out,x,2.55,z+1.58,.40,.40,.06,'#d8c4a1',12);
		box(out,x,2.77,z+1.69,.45,.55,.04,'#53666a');
	}
	function bartle(out,x,z){
		// Glenn G. Bartle Library Tower: modern vertical slab and stone bands.
		const y=.83;
		facade(out,x,y,z,5.0,1.52,3.6,'#aa8a77',2,7,'#cfc5b6');
		facade(out,x-.35,2.35,z-.22,2.55,5.6,2.1,'#b3aa99',10,4,'#d9d5c8');
		for(let j=0;j<10;j++){
			const yy=2.52+j*.52;
			box(out,x-.35,yy,z+.85,2.31,.22,.035,'#5a7177');
			box(out,x+.94,yy,z-.22,.035,.22,1.87,'#526c78');
		}
		box(out,x-.35,7.95,z-.22,2.70,.17,2.23,'#d7d5ca');
		box(out,x-.35,8.12,z-.22,1.48,.36,1.21,'#a6aca6');
	}
	function fisher(out,x,z){
		// Fisher Fine Arts Library: red-brick Venetian Gothic with steep roof.
		const y=.83,brick='#a95544',trim='#d5a68a';
		facade(out,x,y,z,4.45,2.85,2.7,brick,2,6,trim);
		roofHip(out,x,3.68,z,4.68,2.92,1.4,'#4b6260');
		for(let i=0;i<5;i++){
			const xx=x-1.66+i*.83;
			box(out,xx,1.48,z+1.39,.51,1.47,.07,'#cda991');
			box(out,xx,1.58,z+1.43,.36,1.23,.045,'#45616c');
			triangle(out,[xx-.18,2.81,z+1.465],[xx+.18,2.81,z+1.465],[xx,3.12,z+1.465], '#45616c');
			box(out,xx,1.63,z+1.465,.045,1.17,.025,trim);
		}
		for(const dx of [-1.8,1.8]){
			facade(out,x+dx,y,z-.66,.62,3.92,.75,brick,4,1,trim);
			cylinder(out,x+dx,4.75,z-.66,.48,.03,.81,'#4b6260',8);
		}
	}
	function phillyHall(out,x,z){
		const y=.83;
		facade(out,x,y,z,4.6,2.25,3.5,'#d7d0c0',2,6,'#f2e7d3');
		for(let i=0;i<4;i++)box(out,x+(i-1.5)*1.12,2.98,z+1.34,.68,.53,.75,'#c9c4b6');
		roofHip(out,x,3.08,z,4.74,3.62,.61,'#8d9690');
		facade(out,x,3.1,z,1.5,2.45,1.5,'#d9d4ca',3,2,'#eee2ce');
		box(out,x,5.55,z,1.66,.18,1.66,'#e6dac8');
		facade(out,x,5.73,z,1.10,1.72,1.10,'#d5cec0',2,1,'#f1e6d4');
		box(out,x,6.30,z+.575,.72,.70,.055,'#f1e6d1');
		box(out,x,6.43,z+.62,.035,.39,.03,'#4d5458');
		box(out,x+.15,6.72,z+.62,.30,.035,.03,'#4d5458');
		cylinder(out,x,7.45,z,.76,.35,.81,'#9ca49f',8);
		cylinder(out,x,8.26,z,.35,.12,.43,'#d6c9aa',8);
		cylinder(out,x,8.69,z,.11,.07,.64,'#596a65',8);
		sphere(out,x,9.4,z,.1,.12,.1,'#596a65',8,4);
	}
	const world = [];

	// Qingdao: an imagined coast with a pier, hillside houses, mountains,
	// lighthouse and the first map on the traveler's path.
	island(world,-21,2,10.0,8.9,'#b0bd86',1.2);
	road(world,-29,4,-12.0,4,1.06);
	road(world,-22,4,-22,-4,.84);
	road(world,-29,1,-18,1,.65);
	mountain(world,-26,-3.7,2.8,2.25,'#819979');
	mountain(world,-22.3,-4.4,2.6,2.8,'#7d9471');
	mountain(world,-17.3,-4.6,2.3,1.85,'#90a178');
	const qhouses=[
		[-28.2,1.6,1.6,1.15,1.2],[-25.7,1.5,1.25,1.35,1.25],[-23.6,1.6,1.3,1.1,1.2],
		[-28.2,6.3,1.4,1.2,1.2],[-25.9,6.4,1.5,1.2,1.3],[-22.7,6.3,1.7,1.3,1.45],
		[-18.9,1.2,1.45,1.4,1.36],[-16.3,.8,1.3,1.25,1.45],[-14.8,1.45,1.2,1.0,1.14]
	];
	qhouses.forEach((a,i)=>house(world,...a,i%3===0?'#d5bb91':'#eddbb1',i%3===1?'#be684b':'#a95542',i%2));
	townSquare(world,-16.4,5.7,1.35);
	mapTable(world,-16.4,4.8);
	bench(world,-18.4,5.8);
	for(let i=0;i<12;i++) {
		const x=-28.6+random()*12.3,z=-.2-random()*3.9;
		tree(world,x,z,.65+random()*.25,i%2);
	}
	[-27,-23.6,-20,-18.2,-13.8].forEach((x,i)=>{tree(world,x,7.3,.75,i%2);lamp(world,x,3.25);});
	// Real landmark silhouettes: Zhanqiao and Huilan Pavilion, St Michael's Cathedral.
	bridge(world,-27.2,7.3,-32.0,10.2,.59);
	huilan(world,-32.1,10.25);
	cathedral(world,-21.2,-1.1);
	for(let i=0;i<6;i++){
		const xx=-29+i*1.52;
		house(world,xx,3.03,1.03,1.05,1.55+(i%3)*.2,'#dec4a3',i%2?'#b86246':'#9d4e3b',1);
	}
	for(const [xx,zz] of [[-28,-.8],[-25,-1.2],[-17.7,-1.2],[-15,-1.05],[-21,6.6],[-19,6.8]]){
		house(world,xx,zz,1.23,1.27,1.85,'#dcc4a1','#ad5943',1);
	}
	// Waterfront embankment, paving, flags, ripple lines and pier columns.
	for(let i=0;i<14;i++){
		const xx=-28.9+i*1.13;
		const zz=8.12-Math.pow((xx+21)/8,2)*1.62;
		box(world,xx,.48,zz,1.2,.36,.41,'#b5b1a0');
		box(world,xx,.85,zz,1.2,.08,.55,'#d9d2bf');
		if(i%2===0)lamp(world,xx,zz-.25,.89);
	}
	for(let i=0;i<34;i++){
		const xx=-32+random()*22,zz=9.0+random()*3.1;
		road(world,xx,zz,xx+.4+random()*.9,zz+.01,.035,-1.235,i%3===0?'#75b1b6':'#4c8397');
	}
	ellipse(world,-14.6,.86,7.2,.94,.94,'#e3d4b0',18);
	cylinder(world,-14.6,.85,7.2,.42,.31,.87,'#efe5c9',12);
	cylinder(world,-14.6,1.72,7.2,.32,.29,.48,'#b45f49',12);
	cylinder(world,-14.6,2.20,7.2,.3,.27,.62,'#eee3c5',12);
	cylinder(world,-14.6,2.82,7.2,.38,.38,.12,'#b56b49',12);
	cylinder(world,-14.6,2.94,7.2,.29,.25,.37,'#5c8586',12);
	cylinder(world,-14.6,3.31,7.2,.36,.03,.32,'#af5747',12);
	boat(world,-29,12.4,.3); boat(world,-9.4,9.2,-.55);
	// A few white wake streaks in the surrounding water tiles.
	for(let i=0;i<7;i++) {
		const z=10.0+i*.28,x=-24+i*.8;
		road(world,x,z,x+.7,z,.026,-1.245,'#baccc0');
	}

	// Binghamton: confluence, river paths, brick halls, clock tower and
	// two study encounters. The mentors are symbolic characters, not portraits.
	island(world,0,-1,10.1,9.6,'#a7bb88',2.5);
	road(world,-9.7,4,9.5,4,1.07);
	road(world,-3.5,4,-3.5,-5,.78);
	road(world,3.5,4,3.5,-4,.78);
	road(world,-7,0,7,0,.7);
	// Meandering blue channel at the northern edge, with small footbridge.
	road(world,-8,-4.2,-3.1,-5.6,1.7,.846,'#6f9da0');
	road(world,-3.1,-5.6,2.5,-5.1,1.7,.846,'#6f9da0');
	road(world,2.5,-5.1,8,-3.9,1.7,.846,'#6f9da0');
	bridge(world,-3.6,-6.6,-3.6,-4.3,.88);
	bartle(world,.3,-2.6);
	facade(world,-5.7,.83,-2.2,3,2.8,2.35,'#ae8471',3,4,'#d6c8b5');
	facade(world,5.8,.83,-1.8,3.0,2.75,2.35,'#a59f95',3,4,'#d5d0bc');
	facade(world,-6.8,.83,1.05,1.75,1.38,1.5,'#b69b80',2,3,'#d1c1a4');
	// Academic quadrangle paths and autumn campus tree canopy.
	for(let i=0;i<7;i++){
		let xx=-7.4+i*2.5;
		road(world,xx,-.2,xx,3.4,.12,.893,'#e0d5b2');
		for(let j=0;j<2;j++){
			const zz=-6.7-j*.85;
			cylinder(world,xx,.84,zz,.08,.045,.56,'#746459',7);
			sphere(world,xx,1.75,zz,.57,.70,.58,['#b8894c','#c38f56','#a56446','#c8ae66'][i%4],10,6);
		}
	}
	townSquare(world,-2.5,2.1,1.48);
	townSquare(world,4.7,2.0,1.5);
	mapTable(world,-1.25,2.4); mapTable(world,4.7,2.4);
	bench(world,-6,2.1); bench(world,7.05,2);
	for(let i=0;i<10;i++) {
		const x=-7.7+i*1.7;
		tree(world,x,6.0,.8+(i%3)*.06,i%3===0?1:0);
		if(i%2===0) lamp(world,x,3.35);
	}
	[[-8,-1],[-7,1],[-6,-7],[-2,-7],[2,-7],[6,-6.6],[8,-.5],[7,1.8]].forEach((p,i)=>tree(world,...p,.91,i%2));
	// Transit corridor through the connected world.
	bridge(world,-12.2,4,-9.45,4,.82);
	bridge(world,9.1,4,12.2,4,.82);
	rail(world,-28,8,-11.2,8);
	rail(world,-11.2,8,-8.3,6.5);
	rail(world,-8.3,6.5,8.5,6.5);
	rail(world,8.5,6.5,11.5,8);
	rail(world,11.5,8,29,8);
	// Additional floating rail viaducts crossing the gaps.
	bridge(world,-11.75,8,-8.6,6.52,.60);
	bridge(world,8.25,6.5,12,8,.60);
	box(world,-.6,.83,5.1,3.15,.19,.60,'#d0c7ac');
	box(world,-.6,1.95,5.1,3.12,.14,.88,'#547779');
	for(let x of [-2,.8]) box(world,x,.95,5.1,.10,1.05,.10,'#526760');

	// Philadelphia: Schuylkill, a compact skyline, a library and civic square.
	island(world,21,2,10.2,9.2,'#9fb190',3.8);
	road(world,12,4,30,4,1.25,.84,colors.road);
	road(world,17.4,8.1,17.4,-5.3,1.12,.84,colors.road);
	road(world,24.2,8,24.2,-5,1.12,.84,colors.road);
	road(world,16.2,-.8,29.3,-.8,1.08,.84,colors.road);
	road(world,13.5,-4.0,13.5,5.4,1.15,.845,'#639da1');
	road(world,12.5,4,14.4,4,1.34,.87,'#d9ceac');
	road(world,12.5,-.8,14.5,-.8,1.23,.87,'#d9ceac');
	// Marked lanes and crosswalks.
	for(let i=0;i<12;i++) box(world,16.1+i*1.13,.899,4,.42,.012,.045,'#e2d8b7');
	for(let i=0;i<5;i++) {
		box(world,17.42+(i-2)*.17,.90,4.68,.08,.014,.40,'#eee5ce');
		box(world,24.2+(i-2)*.17,.90,4.68,.08,.014,.40,'#eee5ce');
	}
	// skyline
	tower(world,19.6,-3.5,1.55,1.4,4.6,'#507781',0);
	tower(world,21.2,-2.65,1.60,1.65,6.5,'#668e92',1);
	tower(world,23.0,-3.55,1.60,1.8,7.90,'#456874',2);
	tower(world,25.9,-3.2,1.8,1.5,5.50,'#7a9fa1',1);
	tower(world,28.1,-2.9,1.6,1.6,4.25,'#668b8d',0);
	phillyHall(world,21.0,.95);
	tower(world,26.15,1.20,1.7,1.65,3.9,'#b8a68d',0);
	house(world,16.1,1.1,1.4,1.45,1.65,'#b77d61','#864f45',1);
	house(world,28.5,1.1,1.5,1.5,1.7,'#c49c75','#9c654d');
	// Civic destination: a library and small theater, with their own plazas.
	fisher(world,20.6,6.0);
	civic(world,15.4,-3.0,2.65,2.0);
	box(world,27.15,.84,6.0,3.0,2.15,2.55,'#405566');
	box(world,27.15,2.99,6.0,3.2,.20,2.7,'#d2a765');
	box(world,27.15,2.0,7.3,2.7,.48,.12,'#d1a563');
	box(world,27.15,.85,7.3,1.10,1.1,.12,'#263d4a');
	for(let i=0;i<4;i++) box(world,26.0+i*.77,2.14,7.39,.16,.15,.04,'#f7dc9e');
	// Philadelphia row houses, cornices, storefronts and street grain.
	for(let i=0;i<5;i++){
		let xx=24.0+i*.98;
		facade(world,xx,.83,2.1,.86,1.75,1.45,['#a85948','#b77755','#d3b999'][i%3],3,2,'#d9bc9c');
		box(world,xx,2.60,2.1,.98,.12,1.56,'#6c7269');
	}
	for(let i=0;i<4;i++){
		let xx=15.4+i*1.15;
		facade(world,xx,.83,0.45,.99,1.75,1.32,'#ad715c',3,2,'#d2bca0');
	}
	// Open planning model, gardens and civic greenery.
	townSquare(world,15.5,5.8,1.18);
	mapTable(world,15.7,5.5);
	for(let i=0;i<5;i++) tree(world,14.9+i*1.2,7.2,.65,i%2);
	for (const v of [[16.1,-3.5],[15.8,-5.1],[29.1,5.1],[29.7,6.2],[30.1,2.3],[22.7,6.8],[26.1,-5.1]]) tree(world,...v,.75,0);
	[15,19,22,26,28.5].forEach(x=>lamp(world,x,3.16));

	// Airport tile behind the campus; a small terminal and runway.
	island(world,0,-16,8.15,5.35,'#a7b7a0',1.7);
	road(world,-7.3,-17.7,7.3,-17.7,2.0,.843,'#667078');
	for(let x=-6.6;x<=6.7;x+=1.15) box(world,x,.892,-17.7,.66,.017,.07,'#e9dec3');
	for(let i=0;i<5;i++) {
		box(world,-6.7+i*.24,.9,-17.25,.105,.018,.53,'#e9dec3');
		box(world,5.2+i*.24,.9,-17.25,.105,.018,.53,'#e9dec3');
	}
	box(world,-1.0,.83,-14.0,5.6,1.20,1.9,'#e3d5ba');
	box(world,-1.0,2.03,-14.0,5.86,.17,2.16,'#769ba0');
	for(let i=0;i<8;i++) box(world,-3.4+i*.69,1.23,-13.035,.48,.48,.035,'#5e858c');
	for(let x of [-2.8,.3,2.9]) {
		beam(world,x,-13.0,x,-11.75,1.30,.34,.28,'#c6bfa9');
		box(world,x,.84,-11.65,.15,.48,.15,'#6d7771');
	}
	cylinder(world,5.8,.84,-14.0,.43,.32,2.8,'#e6d6b6',12);
	cylinder(world,5.8,3.64,-14.0,.64,.60,.58,'#5c828c',12);
	cylinder(world,5.8,4.22,-14.0,.68,.2,.22,'#e6d6b6',12);
	bridge(world,0,-10.7,0,-10,.74);
	tree(world,-6.4,-14.0,.68,0);

	function airplane(out,x,y,z,yaw=0,scale=1){
		const local=(a,b,c)=>rotated(x,y,z,yaw,a*scale,b*scale,c*scale);
		const xyz=(a,b,c,w,h,d,col)=>{const p=local(a,b,c);box(out,...p,w*scale,h*scale,d*scale,col,yaw);};
		xyz(0,0,0,.30,.28,2.5,'#f7ecd5');
		sphere(out,...local(0,.13,1.19),.17*scale,.14*scale,.22*scale,'#f5e7ca',8,4);
		xyz(0,.07,1.03,.23,.13,.24,'#547f89');
		const wing=['#e5d7bb','#f3e4c8'];
		for(let dir of [-1,1]){
			const points=[[0,.05,.38],[dir*1.40,.04,-.27],[dir*1.48,.04,-.55],[0,.05,-.37]].map(p=>local(...p));
			quad(out,...points,wing[dir===1?1:0],1.02);
			const tail=[[0,.14,-.97],[dir*.62,.13,-1.12],[dir*.65,.13,-1.35],[0,.14,-1.33]].map(p=>local(...p));
			quad(out,...tail,'#f1d8ad',1.04);
			xyz(dir*.57,-.12,-.19,.19,.19,.44,'#8ca5a6');
		}
		triangle(out,local(0,.23,-.78),local(0,.72,-1.18),local(0,.23,-1.26),'#cb7955',1.0);
	}
	airplane(world,-1.9,1.0,-12.0,Math.PI/2,.66);
	airplane(world,1.45,1.0,-12.0,Math.PI/2,.66);

	// The little people. The poses have a rigged walking gait; the NPCs
	// are deliberately stylized, not physical likenesses of either mentor.
	function limb(out,base,end,w,d,col) {
		const direction=end.map((v,i)=>v-base[i]);
		const axis=norm(direction);
		const side=norm(cross(axis,[0,0,1]));
		const depth=norm(cross(side,axis));
		const point=(origin,a,b)=>origin.map((v,i)=>v+side[i]*a*w/2+depth[i]*b*d/2);
		const p=[point(base,-1,-1),point(base,1,-1),point(base,1,1),point(base,-1,1),
			point(end,-1,-1),point(end,1,-1),point(end,1,1),point(end,-1,1)];
		const faces=[[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
		faces.forEach((f,i)=>quad(out,...f.map(k=>p[k]),col,[.83,1.02,.72,.82,.96,.79][i]));
	}

	function person(out,x,z,yaw,jacket,backpack,phase=0,scale=1,y=.91,travel=false) {
		const local = (a,b,c) => rotated(x,y,z,yaw,a*scale,b*scale,c*scale);
		const piece = (a,b,c,w,h,d,col)=>{ const p=local(a,b,c); box(out,...p,w*scale,h*scale,d*scale,col,yaw); };
		ellipse(out,x,y-.035,z,.43*scale,.29*scale,'#788c73',12);
		const swing=Math.sin(phase)*.14;
		for(const side of [-1,1]){
			limb(out,local(side*.12,.49,0),local(side*.12,.12,side*swing),.15*scale,.17*scale,'#344e5b');
			piece(side*.12,.015,side*swing+.065,.19,.13,.26,'#25393e');
		}
		piece(0,.43,0,.48,.52,.30,jacket);
		piece(0,.90,0,.18,.12,.19,colors.skin);
		for(const side of [-1,1]){
			limb(out,local(side*.27,.87,0),local(side*.31,.48,-side*swing),.14*scale,.15*scale,jacket);
			piece(side*.29,.39,-side*swing,.12,.12,.12,colors.skin);
		}
		const head=local(0,1.21,0);
		sphere(out,...head,.30*scale,.31*scale,.29*scale,colors.skin,12,6);
		const hair=local(0,1.37,-.025);
		sphere(out,...hair,.305*scale,.17*scale,.285*scale,'#263d41',12,5);
		// tiny eyes, glasses and an expressive nose point in the direction of travel.
		piece(-.10,1.24,.265,.12,.08,.04,'#293d43');
		piece(.10,1.24,.265,.12,.08,.04,'#293d43');
		piece(0,1.265,.27,.09,.025,.032,'#293d43');
		piece(0,1.15,.29,.07,.045,.062,'#bf8a70');
		if(backpack){
			piece(0,.49,-.23,.35,.38,.24,'#be7450');
			piece(0,.61,-.35,.29,.16,.04,'#e6ab65');
			piece(-.13,.55,.17,.045,.32,.03,'#d7a465');
			piece(.13,.55,.17,.045,.32,.03,'#d7a465');
		}
		if(travel) piece(0,.43,.18,.24,.1,.04,'#e4b95b');
	}
	person(world,-1.5,1.65,-.58,'#557c83',false,0,1.16);
	person(world,5.25,1.65,-.6,'#98664f',false,0,1.16);

	gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(world), gl.STATIC_DRAW);

	function drawBuffer(buffer, count) {
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.enableVertexAttribArray(posLoc);
		gl.vertexAttribPointer(posLoc,3,gl.FLOAT,false,24,0);
		gl.enableVertexAttribArray(colorLoc);
		gl.vertexAttribPointer(colorLoc,3,gl.FLOAT,false,24,12);
		gl.drawArrays(gl.TRIANGLES,0,count);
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
	// The static light atlas creates real cast shadows under the streets,
	// rooflines and trees; live objects receive the same soft sunlight.
	const sunMatrix=mm(ortho(105,83,.1,200),lookAt([-53,89,64],[0,0,0]));
	const sunlight=light.create(gl,sunMatrix,[{b:staticBuffer,count:world.length/6}],2048);
	gl.useProgram(program);
	gl.clearColor(19/255,39/255,56/255,1);
	light.apply(gl,program,sunlight,.83);
	function project(m,p){
		const x=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],y=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13];
		return [(x*.5+.5)*stage.clientWidth,(-y*.5+.5)*stage.clientHeight];
	}
	function positionLabel(name,point,m,on,dx=0,dy=0){
		const node=labelNodes[name];
		if(!node)return;
		const p=project(m,point); p[0]+=dx; p[1]+=dy;
		const visible=on&&p[0]>25&&p[0]<stage.clientWidth-25&&p[1]>70&&p[1]<stage.clientHeight-55;
		node.style.display=visible?'inline-flex':'none';
		if(visible){node.style.left=p[0].toFixed(1)+'px';node.style.top=p[1].toFixed(1)+'px';}
	}

	const locations=[
		{focus:[-21,5.4,1.0],zoom:28,yaw:.40,avatar:[-23.2,4],name:'Qingdao · The little world'},
		{focus:[-23,2.4,2],zoom:22,yaw:.40,avatar:[-24.4,4],name:'Qingdao · Home'},
		{focus:[-20.4,2.8,2.9],zoom:21.5,yaw:.36,avatar:[-17.7,4.4],name:'Qingdao · Early curiosity'},
		{focus:[-1.3,3.5,.3],zoom:22,yaw:.28,avatar:[-3.2,2.7],name:'Binghamton · Geography'},
		{focus:[2.4,3.4,.5],zoom:22,yaw:.20,avatar:[3.7,2.5],name:'Binghamton · Planning'},
		{focus:[21,4.0,1.1],zoom:24,yaw:.31,avatar:[16.1,4],name:'Philadelphia · Today'},
		{focus:[9,2.4,0.5],zoom:37,yaw:.34,avatar:[23.0,5.2],name:'A world of curiosity'}
	];
	let sizes=[];
	let current=0,target=0,previous=0,sceneIndex=-1;
	let mobile=window.innerWidth<=650;
	let paused=reduced.matches;
	let running=false,visible=true,frame=0;
	let last=0,worldTime=0;
	let pointerX=0,orbitYaw=0,dragStart=null;
	let width=0,height=0;
	function resize(){
		mobile=window.innerWidth<=650;
		const ratio=Math.min(window.devicePixelRatio||1,1.7);
		width=Math.max(1,stage.clientWidth);height=Math.max(1,stage.clientHeight);
		canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
		gl.viewport(0,0,canvas.width,canvas.height);
		measure();
	}
	function measure(){
		sizes=sections.map(s=>s.getBoundingClientRect().top+window.scrollY);
		readScroll();
	}
	function readScroll(){
		const y=window.scrollY;
		let n=0;
		for(let i=0;i<sizes.length-1;i++){
			if(y>=sizes[i+1]) n=i+1;
			else if(y>=sizes[i]){
				n=i+clamp((y-sizes[i])/(sizes[i+1]-sizes[i]),0,1);
				break;
			}else break;
		}
		target=clamp(n,0,locations.length-1);
		if(reduced.matches) current=target;
		if(!running&&visible) wake();
	}
	function train(out, time){
		const start=-27,end=27;
		const k=(time*.035)%2;
		const x=mix(start,end,k<=1?k:2-k);
		let z=8,y=.99;
		if(x>-11.2&&x<-8.3) z=mix(8,6.5,(x+11.2)/2.9);
		else if(x>=-8.3&&x<=8.5) z=6.5;
		else if(x>8.5&&x<11.5) z=mix(6.5,8,(x-8.5)/3);
		const direction=k<=1?1:-1;
		for(let i=0;i<3;i++){
			const xx=x-i*direction*.93;
			box(out,xx,y,z,.84,.42,.48,i===0?'#e2bd68':'#d5dfc6');
			box(out,xx,y+.43,z,.72,.07,.49,'#526f77');
			for(let j=0;j<3;j++) box(out,xx-.23+j*.23,y+.18,z+.248,.135,.15,.025,'#557981');
		}
	}
	function render(timestamp){
		running=true;
		const dt=last?Math.min(.05,(timestamp-last)/1000):.016;
		last=timestamp;
		if(!paused) worldTime+=dt;
		if(reduced.matches)current=target;
		else current=mix(current,target,1-Math.pow(.000012,dt));
		const i=Math.min(locations.length-2,Math.floor(current));
		const t=ease(clamp(current-i,0,1));
		const a=locations[i],b=locations[i+1];
		let focus=a.focus.map((v,k)=>mix(v,b.focus[k],t));
		let zoom=mix(a.zoom,b.zoom,t),yaw=mix(a.yaw,b.yaw,t)+orbitYaw;
		const aspect=width/height||1;
		const heroWeight=1-clamp(current,0,1);
		const endWeight=clamp(current-5,0,1);
		if(!paused&&!reduced.matches){
			yaw+=Math.sin(worldTime*.24)*.035+pointerX*.09;
		}
		if(mobile){
			// A phone follows the character more closely rather than shrinking
			// the whole continent into a postage stamp.
			const q=locations[1].focus;
			focus=focus.map((v,k)=>mix(v,q[k],heroWeight));
			zoom=mix(zoom,31.5,heroWeight);
			zoom=Math.max(zoom,17.8);
			focus[1]+=heroWeight*6.3-(1-heroWeight)*8.2;
			focus[0]=mix(focus[0],20,endWeight*.50);
			zoom=mix(zoom,26,endWeight);
		}else{
			// A true camera offset leaves room for the narrative on the left.
			const slide=(1-heroWeight)*(1-endWeight*.35)*zoom*aspect*.19;
			focus[0]-=Math.cos(yaw)*slide;
			focus[2]+=Math.sin(yaw)*slide;
			focus[1]+=heroWeight*1.5;
			zoom=Math.max(zoom,heroWeight*30/aspect*1.2);
		}
		const elevation=mobile?.62:.66;
		const eye=[focus[0]+Math.sin(yaw)*65,focus[1]+elevation*65,focus[2]+Math.cos(yaw)*65];
		const matrix=mm(ortho(zoom*aspect,zoom,.1,210),lookAt(eye,focus));
		gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
		gl.uniformMatrix4fv(matrixLoc,false,matrix);
		drawBuffer(staticBuffer,world.length/6);
		const dynamic=[];
		let ax=mix(a.avatar[0],b.avatar[0],t),az=mix(a.avatar[1],b.avatar[1],t);
		if(!paused&&current<.015) {
			ax+=Math.sin(worldTime*.30)*.85;
			az+=Math.cos(worldTime*.30)*.32;
		}
		const moving=Math.abs(current-previous)>.0004||current<.015;
		const heading=Math.atan2(b.avatar[0]-a.avatar[0],b.avatar[1]-a.avatar[1]);
		person(dynamic,ax,az,heading,'#dba550',true,paused||!moving?0:worldTime*10.2,1.28,.92,true);
		train(dynamic,worldTime);
		const pa=worldTime*.12;
		airplane(dynamic,Math.sin(pa)*22,8.2+.4*Math.sin(pa*2),-9+Math.cos(pa)*8,pa+Math.PI/2,1.02);
		gl.bindBuffer(gl.ARRAY_BUFFER,dynamicBuffer);
		gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(dynamic),gl.DYNAMIC_DRAW);
		drawBuffer(dynamicBuffer,dynamic.length/6);
		const nearest=clamp(Math.round(current),0,locations.length-1);
		if(nearest!==sceneIndex) {
			sceneIndex=nearest;
			status.textContent=locations[nearest].name;
			run.dataset.currentScene=String(nearest);
			if(siteNav) siteNav.dataset.worldScene=String(nearest);
		}
		progressBar.style.transform='scaleX('+(current/(locations.length-1)).toFixed(4)+')';
		const overview=current<.5||current>5.7;
		const hub=current>5.65&&!mobile;
		positionLabel('qingdao',[-21,7,-.8],matrix,overview&&!mobile&&!hub);
		positionLabel('binghamton',[0,8.7,-2.3],matrix,overview&&!mobile&&!hub&&current>5.7);
		positionLabel('philadelphia',[23,9.2,-3.0],matrix,overview&&!mobile&&!hub&&current>5.7);
		positionLabel('traveler',[ax,3.05,az],matrix,!hub,nearest===3||nearest===4?-30:0,nearest===3||nearest===4?12:0);
		positionLabel('mark',[-1.5,2.94,1.65],matrix,nearest===3,24,-17);
		positionLabel('frank',[5.25,2.94,1.65],matrix,nearest===4,24,-17);
		positionLabel('door-atlas',[.3,6.3,-2.6],matrix,hub,5,0);
		positionLabel('door-library',[20.6,3.8,6.0],matrix,hub,-23,17);
		positionLabel('door-cinema',[27.15,3.65,6.0],matrix,hub,22,15);
		positionLabel('door-airport',[0,3.5,-14.0],matrix,hub,0,-13);
		positionLabel('door-institutions',[20.4,4.15,.95],matrix,hub,0,-8);
		positionLabel('door-night',[28.1,5.8,-2.9],matrix,hub,8,-12);
		previous=current;
		if(visible&&(!paused||Math.abs(target-current)>.001)){
			frame=requestAnimationFrame(render);
		}else {running=false;last=0;}
	}
	function wake(){if(!running){running=true;frame=requestAnimationFrame(render);}}
	pauseButton.addEventListener('click',()=>{
		paused=!paused;
		pauseButton.setAttribute('aria-pressed',String(paused));
		pauseButton.textContent=paused?'Resume motion':'Pause motion';
		wake();
	});
	if(paused){pauseButton.textContent='Resume motion';pauseButton.setAttribute('aria-pressed','true');}
	canvas.addEventListener('pointermove',e=>{
		const rect=canvas.getBoundingClientRect();
		pointerX=clamp((e.clientX-rect.left)/Math.max(1,rect.width)*2-1,-1,1);
		if(dragStart&&e.pointerId===dragStart.id){orbitYaw=clamp(dragStart.yaw+(e.clientX-dragStart.x)*.003,-.65,.65);wake();}
	});
	canvas.addEventListener('pointerdown',e=>{
		if(e.pointerType==='mouse'&&e.button===0){dragStart={id:e.pointerId,x:e.clientX,yaw:orbitYaw};canvas.setPointerCapture(e.pointerId);}
	});
	canvas.addEventListener('pointerup',e=>{if(dragStart&&dragStart.id===e.pointerId)dragStart=null;});
	canvas.addEventListener('pointercancel',()=>{dragStart=null;});
	canvas.addEventListener('pointerleave',()=>{pointerX=0;});
	window.addEventListener('scroll',readScroll,{passive:true});
	window.addEventListener('resize',resize);
	reduced.addEventListener('change',()=>{paused=reduced.matches;measure();wake();});
	if('IntersectionObserver' in window){
		new IntersectionObserver(entries=>{
			visible=entries[0].isIntersecting;
			if(visible)wake();
			else if(frame){cancelAnimationFrame(frame);running=false;last=0;}
		},{threshold:0}).observe(stage);
	}
	// The fallback remains present until WebGL is ready and the first frame
	// can be drawn. The full story is ordinary semantic HTML.
	stage.classList.add('world-ready');
	resize();
	wake();
})();
