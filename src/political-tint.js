// The atlas shader samples political ownership on the same sphere as terrain.
// The terrain renderer uses its own shader and leaves this texture unit free.
const TEXTURE_UNIT = 16;
const CELL_FILL_UNIT = 17;

export class PoliticalTint {
  constructor(gl, program) {
    this.gl = gl;
    this.texture = gl.createTexture();
    this.enabled = gl.getUniformLocation(program, 'politicalColors');
    gl.uniform1i(gl.getUniformLocation(program, 'politicalTint'), TEXTURE_UNIT);
    gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fillTexture = gl.createTexture();
    this.useFills = gl.getUniformLocation(program, 'useCellFills');
    gl.uniform1i(gl.getUniformLocation(program, 'cellFills'), CELL_FILL_UNIT);
    gl.activeTexture(gl.TEXTURE0 + CELL_FILL_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.fillTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    gl.activeTexture(gl.TEXTURE0);
    this.setModel(null);
  }

  setModel(model) {
    if(this.model===model)return;
    if(this.model&&model&&this.model.ownership===model.ownership&&this.model.states.length===model.states.length&&
       this.model.states.every((state,i)=>state.source.color===model.states[i].source.color)){
      this.model=model;
      return;
    }
    this.model = model;
    this.uploaded = false;
    this.theme = null;
    this.upload(1, 1, new Uint8Array(4));
  }

  upload(width, height, pixels, linear=false) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    const filter=linear?gl.LINEAR:gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.activeTexture(gl.TEXTURE0);
  }

  bindFills(layer) {
    const gl=this.gl;
    gl.uniform1i(this.useFills,Number(Boolean(layer)));
    if(!layer||this.fills===layer)return;
    gl.activeTexture(gl.TEXTURE0 + CELL_FILL_UNIT);
    gl.bindTexture(gl.TEXTURE_2D,this.fillTexture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    const canvas=layer.canvas;
    if(this.fillWidth===canvas.width&&this.fillHeight===canvas.height){
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    }else{
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
      this.fillWidth=canvas.width;
      this.fillHeight=canvas.height;
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.activeTexture(gl.TEXTURE0);
    this.fills=layer;
  }

  bind(show,theme=null,layer=null) {
    const model = this.model;
    this.gl.activeTexture(this.gl.TEXTURE0 + TEXTURE_UNIT);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
    this.gl.activeTexture(this.gl.TEXTURE0);
    this.bindFills(layer);
    if(theme){
      if(this.theme!==theme||this.uploaded)this.upload(theme.width,theme.height,theme.pixels,true);
      this.theme=theme;
      this.uploaded=false;
      this.gl.uniform1i(this.enabled,2);
      return;
    }
    const previousTheme=this.theme;
    this.theme=null;
    const raster = Boolean(show && model?.ownership.length);
    const enabled = raster||Boolean(layer);
    if(!raster&&previousTheme)this.upload(1,1,new Uint8Array(4));
    if (raster && !this.uploaded) {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d', {willReadFrequently: true});
      const palette = new Uint32Array(model.states.length + 1);
      for (const [index, state] of model.states.entries()) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = 'transparent';
        if (typeof state.source.color === 'string') context.fillStyle = state.source.color;
        context.fillRect(0, 0, 1, 1);
        palette[index + 1] = new Uint32Array(context.getImageData(0, 0, 1, 1).data.buffer)[0];
      }
      const pixels = new Uint32Array(model.ownership.length);
      for (let index = 0; index < pixels.length; index++) pixels[index] = palette[model.ownership[index]];
      this.upload(model.width, model.height, new Uint8Array(pixels.buffer));
      this.uploaded = true;
    }
    this.gl.uniform1i(this.enabled, Number(enabled));
  }
}
