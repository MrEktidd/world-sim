import assert from 'node:assert/strict';

export async function checkMapRendering(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:450,height:320}});
 const url=baseUrl+'/tests/map-rendering';
 await page.route(url,route=>route.fulfill({contentType:'text/html',body:
  '<div style="position:relative;width:384px;height:256px"><canvas id="map" style="width:100%;height:100%"></canvas><canvas id="cells" style="position:absolute;inset:0"></canvas></div><input id="cell-boundaries" type="checkbox">'}));
 try{
  await page.goto(url);
  const results=await page.evaluate(async()=>{
   const root=new URL('../src/',location.href);
   const [{GlobeRenderer},{buildRenderFields},{buildRiverAtlas},{CellInspector},{buildCellData},{project},{indexLakes},{buildLakeAtlas}]=
    await Promise.all(['renderer.js','render-fields.js','river-geometry.js','world/cell-inspector.js','world/cell-data.js','geo.js','world/hydrology.js','world/lake-atlas.js']
     .map(path=>import(new URL(path,root))));
   const width=2048,height=1024,data=new Uint8Array(width*height*4);
   for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
     const land=x<width/2+(y%4<2?0:1);
     const index=(y*width+x)*4;
     data[index]=land?42:0;
     data[index+1]=land?4:0;
     data[index+2]=Number(land);
    }
   }
   const source={width,height,data};
   const fields=buildRenderFields(source);
   fields.riverAtlas=buildRiverAtlas(null);
   const globe=new GlobeRenderer(document.querySelector('#map'));
   globe.setSurface(source,fields);
   const gl=globe.gl,view={yaw:0,pitch:0,distance:1.009};
   const opts={mode:0,clouds:false,atmosphere:false,sunlight:false,grid:false,rivers:false};
   const frame=(mode,extras={},scale=1)=>{
    globe.render(view,{...opts,...extras,mode},0,scale);
    const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL could not render map mode '+mode);
    return pixels;
   };
   const colors=new Uint8Array([230,80,30,255]);
   const thematic={width:1,height:1,pixels:colors};
   const w=globe.canvas.clientWidth,h=globe.canvas.clientHeight;
   const coast=(pixels,isLand)=>{
    const edges=[];
    for(let y=0;y<h;y+=2){
     let x=w-1;
     while(x>0&&!isLand(pixels,(y*w+x)*4))x--;
     edges.push(x);
    }
    return edges;
   };
   const physical=coast(frame(0),(p,i)=>p[i+1]>p[i+2]+3);
   const differences=[];
   for(let mode=1;mode<=8;mode++){
    const pixels=frame(mode,mode>=4?{thematic}:{});
    const edges=coast(pixels,mode===3?(p,i)=>p[i]>47:(p,i)=>p[i]>p[i+2]);
    differences.push(physical.reduce((sum,x,i)=>sum+Math.abs(x-edges[i]),0)/physical.length);
   }
   view.distance=1.06;
   const shape=coordinates=>({geometry:{type:'Polygon',coordinates:[coordinates]},properties:{type:'land'}});
   const cells=buildCellData({features:[
    shape([[-4,-4],[-.85,-4],[-1.15,4],[-4,4],[-4,-4]]),
    shape([[-.85,-4],[0,-4],[0,4],[-1.15,4],[-.85,-4]])
   ]});
   const inspector=new CellInspector(document.querySelector('#cells'),{redraw:()=>{},remember:()=>{}});
   inspector.cells={data:cells};
   const read=(pixels,lon,lat,width=w,height=h)=>{
    const {x,y}=project(lon,lat,width,height,view);
    const i=((height-1-Math.floor(y))*width+Math.floor(x))*4;
    return [...pixels.slice(i,i+3)];
   };
   const orange=0xff1e50e6,blue=0xffee8030;
   const cellFills=inspector.draw(view,true,Uint32Array.of(0,orange,blue));
   const regional=frame(4,{thematic,cellFills});
   const political=frame(0,{politicalColors:true,cellFills:
    inspector.draw(view,true,Uint32Array.of(0,orange,0x80000000))});
   const bare=frame(0);
   const motionScale=.60;
   view.yaw+=.001;
   const movingFills=inspector.draw(view,true,Uint32Array.of(0,orange,blue),motionScale);
   const movingFrame=frame(4,{thematic,cellFills:movingFills,interactiveDetail:true},motionScale);
   const movingWidth=globe.canvas.width,movingHeight=globe.canvas.height;
   const movingFillWidth=movingFills.canvas.width;
   const movingEast=read(movingFrame,-.5,0,movingWidth,movingHeight);
   const movingSea=read(movingFrame,1,0,movingWidth,movingHeight);
   inspector.draw(view,true,Uint32Array.of(0,orange,blue));
   view.yaw-=.001;
   const westColor=read(regional,-1.4,0),eastColor=read(regional,-.5,0),seaColor=read(regional,1,0);
   const westTint=read(political,-1.4,0),westBare=read(bare,-1.4,0),eastTint=read(political,-.5,0),eastBare=read(bare,-.5,0);
   const large={lon:-20,lat:12,major:3.6,minor:2.8,angle:.7,phase:1,level:.3,origin:'spillway'};
   const pond={...large,lon:-1.18,lat:0,major:.008,minor:.006};
   globe.uploadPools(buildLakeAtlas(indexLakes([large,pond])));
   const zoomRead=(mode,lake,distance)=>{
    view.yaw=lake.lon*Math.PI/180;
    view.pitch=lake.lat*Math.PI/180;
    view.distance=distance;
    return read(frame(mode),lake.lon,lake.lat);
   };
   const orbital=zoomRead(4,large,3.05),pondFar=zoomRead(4,pond,3.05);
   const pondNear=Array.from({length:9},(_,mode)=>zoomRead(mode,pond,1.0013));
   return {orbital,pondFar,pondNear,movingFillWidth,movingWidth,movingEast,movingSea,settledWidth:movingFills.canvas.width,
    differences,west:westColor,east:eastColor,sea:seaColor,
    westTint,westBare,eastTint,eastBare};
  });
  assert.ok(results.differences.every(delta=>delta<3),JSON.stringify(results));
  assert.deepEqual(results.west,[230,80,30]);
  assert.deepEqual(results.east,[48,128,238]);
  assert.ok(results.sea[2]>results.sea[0],JSON.stringify(results));
  assert.equal(results.movingWidth,230);
  assert.equal(results.movingFillWidth,results.movingWidth);
  assert.equal(results.settledWidth,384);
  assert.deepEqual(results.movingEast,[48,128,238]);
  assert.ok(results.movingSea[2]>results.movingSea[0],JSON.stringify(results));
  assert.notDeepEqual(results.westTint,results.westBare);
  assert.ok(results.eastTint.every((channel,i)=>Math.abs(channel-results.eastBare[i])<=2),JSON.stringify(results));
  assert.ok(results.orbital[0]<42&&results.orbital[2]>results.orbital[0],JSON.stringify(results));
  assert.ok(results.pondFar[0]>64,JSON.stringify(results));
  assert.ok(results.pondNear.every(([r,g,b])=>b>r&&r<50),JSON.stringify(results));
  console.log('Generated lake coverage fades with projected size and stays visible in every map mode.');
  console.log('Every map mode shares the Physical coastline. Regional cell fills align at rest and during motion.');
 }finally{await page.close();}
}
