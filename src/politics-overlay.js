import {drawMapMarker,markerRevision} from './game-ui/content-icons.js';
import {drawSettlementFootprint,settlementFootprintOpacity,settlementFootprintBounds} from './game-ui/settlement-footprint.js';
import {nearLongitude,buildCellIndex,cellsInView} from './world/cell-index.js';
import {project} from './geo.js';
import {settlementId} from './world/settlements.js';
import {vector} from './planet-model.js';
import {boundaryOwnerIds,labelKey} from './politics-model.js';

const within = (x, y, box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
// The decorative town is optional; preserve the marker and label even when
// adjacent settlements are too close to fit their full ornaments.
function drawUnclutteredFootprint(ctx,record,point,opacity,boxes){
 if(!opacity)return;
 const box=settlementFootprintBounds(record,point);
 if(!box||boxes.some(other=>overlaps(box,other)))return;
 drawSettlementFootprint(ctx,record,point,opacity);boxes.push(box);
}

const labelFont = size => `600 ${size}px Spectral, Georgia, serif`;


function sphericalEdges(model) {
  const boundaries = model?.boundaries ?? [];
  const result = [];
  const groups = new Map();
  const extents = new Map();
  for (let index = 0; index < boundaries.length; index += 4) {
    const [lon, lat, rawEnd, endLat] = boundaries.subarray(index, index + 4);
    const endLon=nearLongitude(rawEnd,lon);
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(endLon - lon), Math.abs(endLat - lat)) / 2));
    const coastal=Boolean(model.coastalEdges?.[index/4]);
    const ids=boundaryOwnerIds(model,index).filter(Boolean);
    const owners=ids.map(id=>{
      if(!groups.has(id))groups.set(id,[]);
      if(!extents.has(id))extents.set(id,[]);
      return {border:groups.get(id),extent:extents.get(id)};
    });
    let start = vector({lon, lat});
    for (let step = 1; step <= steps; step++) {
      const fraction = step / steps;
      const end = vector({lon: lon + (endLon - lon) * fraction, lat: lat + (endLat - lat) * fraction});
      if(!coastal)result.push(...start, ...end);
      for(const {border,extent} of owners){
        extent.push(...start, ...end);
        if(!coastal)border.push(...start, ...end);
      }
      start = end;
    }
  }
  const typed=map=>new Map([...map].map(([id,edges])=>[id,Float32Array.from(edges)]));
  return {all:Float32Array.from(result),byState:typed(groups),extents:typed(extents)};
}

function drawBoundaries(context, edges, width, height, view, highlight) {
  if (!edges?.length) return;
  const a = Math.cos(view.yaw), b = Math.sin(view.yaw);
  const c = Math.cos(view.pitch), s = Math.sin(view.pitch);
  const limb = 1 / view.distance;
  const cameraPoint = index => {
    const x = edges[index], y = edges[index + 1], z = edges[index + 2];
    const depth = b * x + a * z;
    return [a * x - b * z, c * y - s * depth, s * y + c * depth];
  };
  const clip = (outside, inside) => {
    const fraction = (limb - outside[2]) / (inside[2] - outside[2]);
    for (let axis = 0; axis < 2; axis++) outside[axis] += (inside[axis] - outside[axis]) * fraction;
    outside[2] = limb;
  };
  const screen = ([x, y, z]) => {
    const scale = height / (.96 * (view.distance - z));
    return [width / 2 + x * scale, height / 2 - y * scale];
  };

  context.beginPath();
  for (let index = 0; index < edges.length; index += 6) {
    const start = cameraPoint(index);
    const end = cameraPoint(index + 3);
    if (start[2] < limb && end[2] < limb) continue;
    if (start[2] < limb) clip(start, end);
    if (end[2] < limb) clip(end, start);
    const [x1, y1] = screen(start), [x2, y2] = screen(end);
    if (Math.max(x1, x2) < 0 || Math.min(x1, x2) > width ||
        Math.max(y1, y2) < 0 || Math.min(y1, y2) > height) continue;
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
  }
  context.lineCap = 'round';
  context.strokeStyle = '#111922b8';
  context.lineWidth = highlight === 'selected' ? 4 : 2.6;
  context.stroke();
  context.strokeStyle = highlight === 'selected' ? '#9cefe0' : highlight === 'hover' ? '#9cefe0a0' : '#f4e8c5c2';
  context.lineWidth = highlight === 'selected' ? 2.1 : highlight === 'hover' ? 1.5 : 1.05;
  context.stroke();
}

function drawMarker(context, record, {x, y}, selected, color) {
  if (!record.imported && drawMapMarker(context, record.capital?'capital':'settlement', {x,y},
    selected?'#a8f4e1':color??'#fff3cf',{selected}))return;
  context.beginPath();
  if (record.capital) {
    context.moveTo(x, y - 5);
    context.lineTo(x + 5, y);
    context.lineTo(x, y + 5);
    context.lineTo(x - 5, y);
    context.closePath();
  } else context.arc(x, y, 2.8, 0, 2 * Math.PI);
  context.fillStyle = selected ? '#a8f4e1' : '#fff3cf';
  context.strokeStyle = '#111922';
  context.lineWidth = 1.5;
  context.fill();
  context.stroke();
}

export class PoliticsOverlay {
  constructor(canvas, onFontReady, name=({record})=>record.name) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.onFontReady = onFontReady;
    this.name = name;
    this.setModel(null);
  }

  setModel(model, positions = new Map()) {
    this.model = model;
    this.positions = positions;
    this.preview = null;
    this.selected = null;
    this.hovered = null;
    this.key = null;
    this.hits = [];
    if(this.edgeSource!==model?.boundaries||!this.edges){
      this.edgeSource=model?.boundaries;
      this.edges=sphericalEdges(model);
    }
    this.states = [...(model?.states ?? [])].sort((a, b) => b.area - a.area);
    this.stateById = new Map(this.states.map(state => [state.id, state]));
    this.setSettlements(model?.burgs??[]);
    if (model) {
      const text = this.states.map(state => state.name.toLocaleUpperCase()).concat(this.burgs.map(burg => burg.name)).join(' ');
      this.canvas.ownerDocument.fonts.load('600 12px Spectral', text).then(() => {
        if (this.model !== model) return;
        this.key = null;
        this.onFontReady();
      }).catch(() => {}); // The serif fallback remains available if a font cannot load.
    }
  }

  setSettlements(records) {
    this.burgs=[...records].sort((a,b)=>Number(Boolean(b.capital))-Number(Boolean(a.capital))||
      Number(!b.imported&&Boolean(b.edit))-Number(!a.imported&&Boolean(a.edit))||
      (b.population??-1)-(a.population??-1));
    this.burgById=new Map(this.burgs.map(record=>[record.id,record]));
    this.majorBurgs=this.burgs.filter(record=>record.capital||(record.population??0)>=10000);
    this.burgBounds=Float64Array.from(this.burgs.flatMap(({position})=>position?
      [position[0],position[1],position[0],position[1]]:[NaN,NaN,NaN,NaN]));
    this.burgIndex=buildCellIndex(this.burgBounds);
    this.key=null;
  }

  hit(x, y) {
    return this.markerHit(x,y) ?? this.labelHit(x,y);
  }

  markerHit(x,y) {
    if (this.canvas.hidden) return null;
    let nearest = null, distance = 8 ** 2;
    for (const hit of this.hits) {
      if (!hit.marker) continue;
      const d = (x-hit.marker.x)**2+(y-hit.marker.y)**2;
      if (d < distance) { nearest = hit; distance = d; }
    }
    return nearest;
  }

  focusDistance(place, aspect) {
    if (place.type === 'burg') return 1.18;
    const edges = this.edges.extents.get(place.record.id);
    if (!edges?.length) return 1.38;
    const [lon,lat] = place.record.position;
    const center = vector({lon,lat});
    let largest = 1.15;
    const halfFrame = .36 * Math.min(1, aspect);
    for (let i=0;i<edges.length;i+=3) {
      const depth = Math.max(0, Math.min(1,center[0]*edges[i]+center[1]*edges[i+1]+center[2]*edges[i+2]));
      largest = Math.max(largest,depth+Math.sqrt(1-depth*depth)/halfFrame);
    }
    return Math.min(4.2,largest);
  }

  labelHit(x, y) {
    if (this.canvas.hidden) return null;
    return this.hits.find(hit => hit.box && within(x, y, hit.box)) ?? null;
  }

  placement(place) {
    return this.positions.get(labelKey(place));
  }

  setPlacement(place, position) {
    if (position) this.positions.set(labelKey(place), position);
    else this.positions.delete(labelKey(place));
    this.key = null;
  }

  previewPlacement(position) {
    this.preview = position;
    this.key = null;
  }

  draw(view, borders, labels, interactive = true, {scale=0,settlements=true,footprints=true,housingRevision=0}={}) {
    const selected = interactive && (this.selected?.type === 'state' ? this.selected.record.id : this.selected?.record.stateId);
    const hovered = interactive && this.hovered?.id;
    this.canvas.hidden = !borders && !labels && !selected && !hovered;
    if (this.canvas.hidden) {
      this.hits = [];
      this.key = null;
      return;
    }
    const {clientWidth: width, clientHeight: height} = this.canvas;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const footprintOpacity=labels&&settlements&&footprints?settlementFootprintOpacity(scale):0;
    const key = [width, height, dpr, view.yaw, view.pitch, view.distance, borders, labels,
      this.selected?.type, this.selected?.record.id, selected, hovered, scale, settlements,footprints,footprintOpacity?housingRevision:0,markerRevision()].join(',');
    if (this.key === key) return;
    this.key = key;
    this.hits = [];
    const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    const context = this.context;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    if (borders) drawBoundaries(context, this.edges.all, width, height, view);
    if (hovered !== selected) drawBoundaries(context,this.edges.byState.get(hovered),width,height,view,'hover');
    drawBoundaries(context,this.edges.byState.get(selected),width,height,view,'selected');
    const boxes = [{left: 0, top: 0, right: Math.min(width / 3, 210), bottom: 116}],ornaments=[];
    const viewport = {left: 0, top: 0, right: width, bottom: height};
    const screen = position => {
      const point = position && project(...position, width, height, view);
      return point && within(point.x, point.y, viewport) ? point : null;
    };
    const drawLabel = (place, position) => {
      const {type, record} = place;
      const marker = type === 'burg' ? screen(record.position) : null;
      const independentMarker=marker&&(position||record.edit&&(!record.imported||Object.hasOwn(record.edit,'position')));
      if (independentMarker) {
        if(footprintOpacity)ornaments.push({record,marker});
        drawMarker(context, record, marker, this.selected?.record === record,this.stateById.get(record.stateId)?.color);
        this.hits.push({...place, marker});
        boxes.push({left: marker.x - 9, top: marker.y - 9, right: marker.x + 9, bottom: marker.y + 9});
      }
      const point = screen(position ?? record.position);
      if (point) this.drawLabel(context, place, point, independentMarker ? null : marker, Boolean(position), boxes, width, height, footprintOpacity,ornaments);
    };
    if (this.selected) drawLabel(this.selected, this.preview ?? this.placement(this.selected));
    if (!labels) return;
    for (const [key, position] of this.positions) {
      const [type, id] = key.split(':');
      if(type==='burg'&&!settlements)continue;
      const record = (type === 'state' ? this.stateById : this.burgById).get(settlementId(id));
      if (record && this.selected?.record !== record) drawLabel({type, record}, position);
    }
    const drawRecords=(type,records)=>{
      for(const record of records){
        if(this.selected?.record===record)continue;
        const place={type,record};
        if(!this.placement(place))drawLabel(place);
      }
    };
    drawRecords('state',this.states);
    if(settlements){
      const records=scale>1000||view.distance>=2?this.majorBurgs:
        [...cellsInView(this.burgIndex,view,width/height,Infinity,this.burgBounds)].sort((a,b)=>a-b).map(i=>this.burgs[i]);
      drawRecords('burg',records);
    }
    // Place all real markers and labels first; ornaments never steal their slots.
    for(const {record,marker} of ornaments)drawUnclutteredFootprint(context,record,marker,footprintOpacity,boxes);
  }

  drawLabel(context, place, point, markerPoint, positioned, boxes, width, height, footprintOpacity, ornaments=[]) {
    const {type, record} = place;
    const state = type === 'state';
    const selected = this.selected?.record === record;
    const {x, y} = point;
    const name=this.name(place);
    const text=state?name.toLocaleUpperCase():name;
    context.font = labelFont(state ? 10 : record.capital ? 10 : 10);
    const textWidth = Math.min(190, context.measureText(text).width);
    const candidates = positioned ? [[x - textWidth / 2, y - 8]] :
      state ? [[x - textWidth / 2, y - 33], [x - textWidth / 2, y + 12]] :
      [[x + 9, y - 8], [x - textWidth - 9, y - 8], [x - textWidth / 2, y - 23]];
    for (const [left, top] of candidates) {
      const box = {left: left - 4, top: top - 2, right: left + textWidth + 4, bottom: top + 18};
      const marker = markerPoint && {left: x - 9, top: y - 9, right: x + 9, bottom: y + 9};
      if (!positioned && (box.left < 3 || box.right > width - 3 || box.top < 3 || box.bottom > height - 3 ||
          boxes.some(other => overlaps(box, other) || (marker && overlaps(marker, other))))) continue;
      boxes.push(box);
      if (marker) {
        boxes.push(marker);
        if(footprintOpacity)ornaments.push({record,marker:markerPoint});
        drawMarker(context, record, markerPoint, selected,this.stateById.get(record.stateId)?.color);
      }
      context.lineJoin = 'round';
      context.textAlign = 'left';
      context.textBaseline = 'middle';
      context.lineWidth = 2.4;
      context.strokeStyle = '#141a24';
      context.fillStyle = selected ? '#a8f4e1' : state ? '#ffebbc' : '#faf7eb';
      context.strokeText(text, left, top + 8, 190);
      context.fillText(text, left, top + 8, 190);
      this.hits.push({...place, box, marker: markerPoint, center: {x: left + textWidth / 2, y: top + 8}});
      return;
    }
  }
}
