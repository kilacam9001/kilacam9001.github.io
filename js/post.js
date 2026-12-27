// One light-weight pipeline: HDR target, small bloom chain, depth of field, AgX, grain.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });

export function createPost(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const scene = new THREE.Scene(); scene.add(quad);
  const opt = { type: THREE.HalfFloatType, depthBuffer: false };
  const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) });
  const mips = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, opt));

  const down = mat(`
    varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float thr;
    void main(){
      vec3 c=(texture2D(t,vUv+px*vec2(-1,-1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+
              texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,1)).rgb)*.25;
      float l=max(c.r,max(c.g,c.b));
      c*=max(0.,l-thr)/max(l,1e-4);
      gl_FragColor=vec4(min(c,vec3(12.)),1.);
    }`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 1 } });
  const up = mat(`
    varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
    void main(){
      vec3 c=vec3(0.);
      for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++)
        c+=texture2D(t,vUv+px*vec2(i,j)).rgb*(i==0?2.:1.)*(j==0?2.:1.);
      gl_FragColor=vec4(c/16.,1.);
    }`, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });

  const final = mat(`
    varying vec2 vUv;
    uniform sampler2D tC, tD, tB; uniform vec2 px; uniform float near, far, focus, range, maxCoc, bloom, time, sat, contrast;
    uniform vec3 lift;
    float dist(vec2 u){ float z=texture2D(tD,u).x*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
    // only things beyond the table go soft: cards and chips always stay sharp
    float coc(float d){ return clamp((d-focus-range)/(d*1.1)*2.2,0.,1.)*maxCoc; }
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      float d=dist(vUv), r=coc(d);
      vec3 c=texture2D(tC,vUv).rgb; float w=1.;
      if(r>.5){
        float a=hash(vUv*913.)*6.2831;
        for(int i=0;i<TAPS;i++){
          float k=sqrt((float(i)+.5)/float(TAPS)); a+=2.39996;
          vec2 o=vec2(cos(a),sin(a))*k*maxCoc;
          vec2 u=vUv+o*px;
          float sd=dist(u), sr=coc(sd);
          if(sd>d) sr=min(sr,r);
          float s=smoothstep(k*maxCoc-1.5,k*maxCoc+1.5,sr);
          c+=mix(c/w,texture2D(tC,u).rgb,s); w+=1.;
        }
      }
      c/=w;
      c+=texture2D(tB,vUv).rgb*bloom;
      vec2 q=vUv-.5;
      c*=1.-smoothstep(.35,.95,length(q*vec2(.9,1.)))*.55;
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=max(vec3(0.),mix(vec3(l),c,sat));
      c=.18*pow(c/.18,vec3(contrast));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=lift*(1.-gl_FragColor.rgb)*(1.-gl_FragColor.rgb);
      gl_FragColor.rgb+=(hash(vUv*719.+fract(time))-.5)*.028;
    }`, {
    tC: { value: null }, tD: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() },
    near: { value: .1 }, far: { value: 100 }, focus: { value: 2 }, range: { value: .5 }, maxCoc: { value: 8 },
    bloom: { value: .6 }, time: { value: 0 }, sat: { value: 1.15 }, contrast: { value: 1 }, lift: { value: new THREE.Color(0, 0, 0) },
  }, { defines: { TAPS: 14 } });

  const size = new THREE.Vector2();
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(scene, cam); };

  return {
    u: final.uniforms,
    threshold: down.uniforms.thr,
    taps(n) { if (final.defines.TAPS !== n) { final.defines.TAPS = n; final.needsUpdate = true; } },
    resize() {
      renderer.getDrawingBufferSize(size);
      main.setSize(size.x, size.y);
      mips.forEach((m, i) => m.setSize(Math.max(2, size.x >> (i + 2)), Math.max(2, size.y >> (i + 2))));
      final.uniforms.px.value.set(1 / size.x, 1 / size.y);
    },
    render(world, camera) {
      renderer.setRenderTarget(main); renderer.render(world, camera);
      const thr = down.uniforms.thr.value;
      let src = main.texture, w = size.x, h = size.y;
      mips.forEach((m, i) => {
        down.uniforms.t.value = src; down.uniforms.px.value.set((i ? .7 : 1.4) / w, (i ? .7 : 1.4) / h);
        down.uniforms.thr.value = i ? 0 : thr;
        pass(down, m); src = m.texture; w = m.width; h = m.height;
      });
      down.uniforms.thr.value = thr;
      renderer.autoClear = false;
      for (let i = mips.length - 1; i > 0; i--) {
        up.uniforms.t.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height);
        pass(up, mips[i - 1]);
      }
      renderer.autoClear = true;
      const u = final.uniforms;
      u.tC.value = main.texture; u.tD.value = main.depthTexture; u.tB.value = mips[0].texture;
      u.near.value = camera.near; u.far.value = camera.far;
      pass(final, null);
    },
  };
}
