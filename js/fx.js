// The nightclub's moving table light, injected into table materials. Cards are never given it.
export const FX = { uT: { value: 0 }, uFx: { value: 0 } };

// kind: 'top' ripples over the surface, 'under' is light running beneath black glass
export function fx(mat, kind = 'top') {
  if (kind === 'soft' && Math.min(innerWidth, innerHeight) < 600) return mat;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uT: FX.uT, uFx: FX.uFx });
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;
      #endif
      vW=(modelMatrix*wq).xyz;`);
    const body = kind === 'under' ? `
        float a=atan(vW.z*.8,vW.x*1.25);
        vec3 c=vec3(1.,.03,.5)*pow(.5+.5*sin(a*2.-uT*.9),10.)
              +vec3(.03,.22,1.)*pow(.5+.5*sin(a*3.+uT*.7+2.),10.)
              +vec3(1.,.55,.1)*pow(.5+.5*sin(a-uT*.45+4.),14.);
        c+=vec3(.6,.3,1.)*pow(.5+.5*sin(a*14.-uT*2.2),8.)*.18;
        outgoingLight+=c*uFx*.5;`
      : `
        vec3 c=ripples(vW.xz,uT)*(.12+.88*smoothstep(-.6,-.1,vW.y));
        float paper=1.-.97*smoothstep(.25,.6,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
        outgoingLight+=c*(diffuseColor.rgb*3.+.11)*paper*uFx*${kind === 'top' ? '1.' : '.22'};`;
    sh.fragmentShader = `varying vec3 vW; uniform float uT,uFx;
      vec3 ripples(vec2 p,float t){
        // rings spreading from three wandering spots, plus a slow diagonal wash
        vec2 w=p+.09*vec2(sin(p.y*4.+t*.6),cos(p.x*5.-t*.5));
        vec3 c=vec3(0.);
        for(int i=0;i<3;i++){
          float f=float(i);
          vec2 o=vec2(sin(t*.17+f*2.1)*.65,cos(t*.13+f*1.9)*.85);
          float d=length(w-o);
          vec3 hue=i==0?vec3(1.,.02,.5):i==1?vec3(.02,.25,1.):vec3(1.,.56,.08);
          c+=hue*pow(.5+.5*sin(d*15.-t*(2.+.3*f)),14.)*exp(-d*d*1.3)*1.6;
        }
        float s=dot(w,vec2(.55,.83))-(fract(t*.085)*5.-2.5);
        c+=mix(vec3(.25,.05,1.),vec3(1.,.1,.45),.5+.5*sin(t*.3))*exp(-s*s*40.);
        return c;
      }
      ` + sh.fragmentShader.replace('#include <opaque_fragment>', `
      if(uFx>0.){ ${body} }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'fx-' + kind;
  return mat;
}
