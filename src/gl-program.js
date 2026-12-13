// Shared by resource overlays, river sampling and the standalone renderer.
export function program(gl,vertex,fragment,varyings=null){
 const shaders=[];
 let result;
 try{
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
   const shader=gl.createShader(type);
   shaders.push(shader);
   gl.shaderSource(shader,source);
   gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
  }
  result=gl.createProgram();
  for(const shader of shaders)gl.attachShader(result,shader);
  if(varyings)gl.transformFeedbackVaryings(result,varyings,gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(result);
  if(!gl.getProgramParameter(result,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(result));
  return result;
 }catch(error){
  if(result)gl.deleteProgram(result);
  throw error;
 }finally{
  for(const shader of shaders)gl.deleteShader(shader);
 }
}
