import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { clamp } from '../music/score'
const vertexShader = `
varying vec2 tex;
void main() {
  tex = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
const base = `
uniform sampler2D image, depths;
uniform vec2 clip, frame;
uniform float lens;
varying vec2 tex;
float distanceAt(vec2 p) {
  float z = texture2D(depths,p).r;
  return clip.x * clip.y / (clip.y - z * (clip.y - clip.x));
}
vec3 pointAt(vec2 p) {
  float z = distanceAt(p);
  return vec3((p - 0.5) * frame * z / lens, -z);
}
float noise(vec2 p) {return fract(52.982 * fract(dot(p, vec2(0.06711056,0.00583715))));}
`
// Estimate crease and contact shading from the visible surface, in metres.
// Take derivatives on the nearer side of depth discontinuities to keep thin
// strings, rail pins and ball silhouettes out of the background.
const obscurance =
  base +
  `
void main(){
  // At half resolution the interpolated UV lies exactly between depth
  // texels. Center the taps before taking derivatives so floating-point
  // rounding never turns one side of a smooth surface into a false crease.
  vec2 center=(2.*floor(gl_FragCoord.xy)+.5)/frame;
  vec3 p=pointAt(center);
  vec2 dx=vec2(1.0/frame.x,0.0),dy=vec2(0.0,1.0/frame.y);
  vec3 l=p-pointAt(center-dx),r=pointAt(center+dx)-p;
  vec3 b=p-pointAt(center-dy),t=pointAt(center+dy)-p;
  vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
  float rot=noise(gl_FragCoord.xy)*6.2831853;
  vec2 d=vec2(cos(rot),sin(rot));
  float radius=clamp(-lens*.494/p.z,6.0,136.0);
  float occlusion=0.0;
  for(int i=0;i<16;i++){
    float u=(float(i)+1.0)/16.0;
    vec2 offset=round((1.8+u*u*radius)*d)/frame;
    vec3 delta=pointAt(center+offset)-p;
    float dist2=dot(delta,delta);
    occlusion+=max(dot(n,delta)*inversesqrt(.00031+dist2)-.107,0.0)*max(1.0-dist2*2.1,0.0);
    d=mat2(-.737368,.67549,-.67549,-.737368)*d;
  }
  vec3 color=min(texture2D(image,tex).rgb,vec3(8.));
  float power=max(color.r,max(color.g,color.b));
  gl_FragColor=vec4(color * smoothstep(.92,3.5,power),exp(-occlusion*.26));
}
`
const soften = `
uniform sampler2D source;
uniform vec2 stride;
varying vec2 tex;
void main(){
  vec4 col=texture2D(source,tex)*.227027;
  col+=.316216*(texture2D(source,tex+1.384615*stride)+texture2D(source,tex-1.384615*stride));
  col+=.07027*(texture2D(source,tex+3.230769*stride)+texture2D(source,tex-3.230769*stride));
  gl_FragColor=col;
}
`
const integrate = `
  varying vec2 tex;
  uniform sampler2D image;
  void main(){
    // Limit very bright specular spikes before adding the five exposures.
    gl_FragColor=.2*min(texture2D(image,tex),vec4(18.0));
  }
`
const finish =
  base +
  `
uniform sampler2D softPass, widePass;
uniform float focus, strength, fade;
void main(){
  vec3 lit=texture2D(image,tex).rgb;
  float z=distanceAt(tex);
  float defocus = abs(1.0-focus/z);
  float radius=clamp((defocus-.29)*frame.y*.0038,0.0,frame.y*.011)*strength;
  if(radius>.38){
    float spin=noise(gl_FragCoord.xy)*6.283;
    vec2 tap=vec2(sin(spin),cos(spin));
    float weight=1.0;
    for(int i=0;i<12;i++){
      tap=mat2(-.737368,.67549,-.67549,-.737368)*tap;
      vec2 q=tex+sqrt((float(i)+.5)/12.)*radius*tap/frame;
      float w=smoothstep(.65,1.,distanceAt(q)/z);
      lit+=texture2D(image,q).rgb*w;weight+=w;
    }
    lit/=weight;
  }
  vec4 soft=texture2D(softPass,tex);
  vec4 wide=texture2D(widePass,tex);
  float occlusion=mix(1.0,pow(max(.06,soft.a*.88+wide.a*.12),1.51),.93);
  lit*=mix(vec3(.073,.042,.122),vec3(1.0),occlusion);
  lit+=.115*soft.rgb+.098*wide.rgb;
  // Gentle fade at the corners and a cool lift in the shadow toe.
  float q=dot(tex-.5,tex-.5);
  lit*=1.-.64*q;
  lit=lit*vec3(1.018,1.025,1.0);
  gl_FragColor=vec4(lit,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float low=1.-smoothstep(.0,.37,max(max(gl_FragColor.r,gl_FragColor.g),gl_FragColor.b));
  gl_FragColor.rgb=clamp(gl_FragColor.rgb*.995+vec3(.041,.042,.08)*low,0.,1.);
  gl_FragColor.rgb=fade*(gl_FragColor.rgb+.009*(noise(gl_FragCoord.xy)-.5));
}
`
const target = (w = 1, h = 1) => new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false })
const pass = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
  new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false })
export class Optics {
  private sharp = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
    samples: 4,
  })
  private small = target()
  private temp = target()
  private wide = target()
  private low = target()
  private parameters = {
    image: { value: this.sharp.texture },
    depths: { value: this.sharp.depthTexture },
    clip: { value: new T.Vector2(0.065, 72) },
    frame: { value: new T.Vector2() },
    lens: { value: 1 },
    focus: { value: 10 },
    strength: { value: 0.93 },
    fade: { value: 1 },
    softPass: { value: this.small.texture },
    widePass: { value: this.wide.texture },
  }
  private blur = { source: { value: this.small.texture }, stride: { value: new T.Vector2() } }
  private shade = new FullScreenQuad(pass(obscurance, this.parameters))
  private soften = new FullScreenQuad(pass(soften, this.blur))
  private output = new FullScreenQuad(pass(finish, this.parameters))
  private accumulated = target()
  private addSample: FullScreenQuad
  constructor(private r: T.WebGLRenderer) {
    const mat = pass(integrate, { image: { value: this.sharp.texture } })
    mat.transparent = true
    mat.blending = T.CustomBlending
    mat.blendSrc = T.OneFactor
    mat.blendDst = T.OneFactor
    this.addSample = new FullScreenQuad(mat)
  }
  resize(w: number, h: number, supersample = false) {
    this.parameters.frame.value.set(w, h)
    this.sharp.samples = supersample || w * h > 5e6 ? 0 : w * h > 2.3e6 ? 2 : 4
    this.accumulated.setSize(1, 1)
    this.sharp.setSize(w, h)
    this.small.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
    this.temp.setSize(this.small.width, this.small.height)
    this.low.setSize(Math.ceil(w / 6), Math.ceil(h / 6))
    this.wide.setSize(this.low.width, this.low.height)
  }
  private smooth(source: T.WebGLRenderTarget, dest: T.WebGLRenderTarget, x: number, y: number) {
    this.r.setRenderTarget(dest)
    this.blur.source.value = source.texture
    this.blur.stride.value.set(x / dest.width, y / dest.height)
    this.soften.render(this.r)
  }
  draw(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    distance: number,
    fade: number,
    sample?: (fraction: number) => void,
  ) {
    const r = this.r,
      p = this.parameters
    p.focus.value = distance
    p.fade.value = fade
    p.lens.value = (0.5 * this.sharp.height) / Math.tan(T.MathUtils.degToRad(camera.fov * 0.5))
    p.strength.value = clamp(0.55 + (0.8 - distance / 16), 0.34, 1)
    if (sample) {
      // A stratified shutter and rotated subpixel pattern. Render the central
      // exposure last to keep the depth pass aligned to the output timestamp.
      const { width: w, height: h } = this.sharp
      this.accumulated.setSize(w, h)
      const clear = r.getClearColor(new T.Color()),
        alpha = r.getClearAlpha()
      r.setRenderTarget(this.accumulated)
      r.setClearColor(0, 0)
      r.clear()
      r.setClearColor(clear, alpha)
      for (const [fraction, x, y] of [
        [-0.4, 0.4, 0.2],
        [0.4, -0.4, -0.2],
        [0.2, -0.2, 0.4],
        [-0.2, 0.2, -0.4],
        [0, 0, 0],
      ]) {
        sample(fraction)
        camera.setViewOffset(w, h, x, y, w, h)
        r.setRenderTarget(this.sharp)
        r.render(scene, camera)
        r.setRenderTarget(this.accumulated)
        r.autoClear = false
        this.addSample.render(r)
        r.autoClear = true
      }
      camera.clearViewOffset()
      p.image.value = this.accumulated.texture
    } else {
      r.setRenderTarget(this.sharp)
      r.render(scene, camera)
      p.image.value = this.sharp.texture
    }
    r.setRenderTarget(this.small)
    this.shade.render(r)
    this.smooth(this.small, this.temp, 0.65, 0)
    this.smooth(this.temp, this.small, 0, 0.65)
    this.smooth(this.small, this.low, 1.61, 0)
    this.smooth(this.low, this.wide, 0, 1.61)
    this.smooth(this.wide, this.low, 0.74, 0)
    this.smooth(this.low, this.wide, 0, 0.74)
    r.setRenderTarget(null)
    this.output.render(r)
  }
}
