/* Shared static shadow atlas for the two exterior dioramas. No dependencies.
 * Rooms keep their original art direction. If a device cannot allocate the
 * shadow framebuffer, the renderer falls back to the baked vertex colours.
 */
window.DioramaLight = (() => {
	'use strict';
	const vertex = 'uniform mat4 sunMatrix; varying vec4 sunPosition;';
	const vertexBody = 'sunPosition = sunMatrix * vec4(worldPosition, 1.0);';
	const fragment = `
		uniform sampler2D sunMap;
		uniform float sunStrength;
		uniform float sunTexel;
		varying vec4 sunPosition;
		vec3 shadeDiorama(vec3 color) {
			if (sunStrength < .001) return color;
			vec3 p = sunPosition.xyz / sunPosition.w * .5 + .5;
			if (p.x < .002 || p.x > .998 || p.y < .002 || p.y > .998 || p.z > 1.0 || p.z < 0.0) return color;
			float occlusion = 0.0;
			for (int x = -1; x <= 1; x++) {
				for (int y = -1; y <= 1; y++) {
					vec4 c = texture2D(sunMap, p.xy + vec2(float(x), float(y)) * sunTexel * 1.4);
					float depth = c.r + c.g / 255.0;
					occlusion += step(depth + .0016, p.z);
				}
			}
			float shade = occlusion / 9.0 * sunStrength;
			return mix(color, color * vec3(.60,.69,.84), shade);
		}
	`;
	function create(gl, matrix, meshes, maxSize=2048) {
		let framebuffer, texture, depth;
		try {
			const size = Math.min(maxSize, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
			const shader = (type, code) => {
				const s = gl.createShader(type);
				gl.shaderSource(s, code); gl.compileShader(s);
				if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
				return s;
			};
			const program = gl.createProgram();
			gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec3 position;uniform mat4 camera;void main(){gl_Position=camera*vec4(position,1.0);}'));
			gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision highp float;void main(){float d=gl_FragCoord.z;float lo=fract(d*255.0);gl_FragColor=vec4(d-lo/255.0,lo,0.,1.);}'));
			gl.linkProgram(program);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Shadow shader link failed');
			texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,texture);
			gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
			for (const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);
			for (const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
			framebuffer=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
			depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
			gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
			if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer unavailable');
			gl.viewport(0,0,size,size);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
			gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
			gl.uniformMatrix4fv(gl.getUniformLocation(program,'camera'),false,matrix);
			const pos=gl.getAttribLocation(program,'position');
			for(const mesh of meshes){
				gl.bindBuffer(gl.ARRAY_BUFFER,mesh.b);
				gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,24,0);
				gl.drawArrays(gl.TRIANGLES,0,mesh.count);
			}
			gl.deleteProgram(program);
			return {matrix,texture,size};
		} catch(error) {
			console.warn('Diorama shadows unavailable; using baked lighting.', error);
			if(texture)gl.deleteTexture(texture);
			return null;
		} finally {
			gl.bindFramebuffer(gl.FRAMEBUFFER,null);
			if(framebuffer)gl.deleteFramebuffer(framebuffer);
			if(depth)gl.deleteRenderbuffer(depth);
		}
	}
	function apply(gl,program,atlas,strength=1){
		gl.uniform1f(gl.getUniformLocation(program,'sunStrength'),atlas?strength:0);
		if(!atlas)return;
		gl.uniformMatrix4fv(gl.getUniformLocation(program,'sunMatrix'),false,atlas.matrix);
		gl.uniform1f(gl.getUniformLocation(program,'sunTexel'),1/atlas.size);
		gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,atlas.texture);
		gl.uniform1i(gl.getUniformLocation(program,'sunMap'),1);
		gl.activeTexture(gl.TEXTURE0);
	}
	return {vertex,vertexBody,fragment,create,apply};
})();
