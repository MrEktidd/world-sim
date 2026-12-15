import {button, element as make, progress, readPreference, savePreference, status as statusMessage} from './game-ui/ui.js';
import {WorldEntities} from './world-entities.js?v=0.2.0';
import {BIOMES} from './geo.js';
import {unitKm} from './planet-model.js';
import {RESOURCES} from './resource-model.js?v=0.1.77-r4';

const $ = id => document.getElementById(id);
const pageSize = 40;
const resourceById = new Map(RESOURCES.map(resource=>[resource.id,resource]));
const formatPopulation = population => Math.round(population).toLocaleString();
const preferenceKey='world-sim.inspector.v1';

export class WorldInspector {
  constructor({onSelect, onFocus, renderLocation, onFocusLocation, managementLink, siteDetails, planetSettings, resourceReport, importedGoods, onResource, authored, openEntity, geographicDetails, settlementDetails}) {
    this.panel = $('world-inspector');
    this.body = $('entity-content');
    this.back = $('entity-back');
    this.focus = $('entity-focus');
    this.fold = $('entity-fold');
    this.tabs = [...$('entity-tabs').querySelectorAll('[role="tab"]')];
    this.onSelect = onSelect;
    this.onFocus = onFocus;
    this.renderLocation = renderLocation;
    this.onFocusLocation = onFocusLocation;
    this.managementLink = managementLink;
    this.locationPanel = $('inspector');
    this.preferences = readPreference(preferenceKey);
    this.pin = $('entity-pin');
    this.pin.onclick = () => this.setPinned(!this.pinned);
    this.setPinned(false);
    this.siteDetails = siteDetails;
    this.planetSettings = planetSettings;
    this.resourceReport = resourceReport;
    this.importedGoods = importedGoods;
    this.onResource = onResource;
    this.authored = authored;
    this.openEntity = openEntity;
    this.geographicDetails = geographicDetails;
    this.settlementDetails = settlementDetails;
    this.history = [];
    this.back.onclick = () => this.goBack();
    this.focus.onclick = () => this.entry.location ? this.onFocusLocation(this.entry.location) : this.onFocus(this.selection);
    this.fold.onclick = () => this.setCollapsed(this.panel.dataset.collapsed !== 'true');
    $('entity-close').onclick = () => this.close(true);
    this.tabs.forEach(button => {
      button.onclick = () => this.openTab(button.dataset.tab);
      button.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const visible = this.tabs.filter(tab=>!tab.hidden);
        const count = visible.length;
        const step = event.key === 'ArrowLeft' ? -1 : 1;
        const next = visible[event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (visible.indexOf(button) + step + count) % count];
        this.openTab(next.dataset.tab);
        next.focus();
      };
    });

    const resize = $('entity-resize');
    let origin;
    resize.onpointerdown = event => {
      if (event.button !== 0) return;
      origin = {x:event.clientX, width:this.panel.offsetWidth};
      resize.setPointerCapture(event.pointerId);
    };
    resize.onpointermove = event => {
      if (origin && resize.hasPointerCapture(event.pointerId)) {
        this.setWidth(origin.width + origin.x - event.clientX);
      }
    };
    resize.onlostpointercapture = () => { origin = null; this.remember(); };
    resize.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const width = this.panel.offsetWidth;
      this.setWidth(event.key === 'Home' ? 270 : event.key === 'End' ? 540 : width + (event.key === 'ArrowLeft' ? 16 : -16));
      this.remember();
    };
    if(Number.isFinite(this.preferences.width))this.setWidth(this.preferences.width);
    this.setCollapsed(this.preferences.collapsed===true,false);
  }

  setWidth(width) {
    const next = this.width = Math.round(Math.max(270,Math.min(540,width)));
    this.panel.style.setProperty('--entity-width', next + 'px');
    $('entity-resize').setAttribute('aria-valuenow', String(next));
  }

  setModel(model, geography) {
    this.close();
    this.directory = new WorldEntities(model,geography,this.authored);
  }

  remember() {
    savePreference(preferenceKey,{width:this.width,collapsed:this.preferences.collapsed});
  }

  setPinned(pinned) {
    this.pinned=pinned;
    this.pin.textContent=pinned?'Pinned':'Pin';
    this.pin.setAttribute('aria-pressed',String(pinned));
    this.pin.setAttribute('aria-label',pinned?'Unpin inspector':'Pin inspector');
  }

  setCollapsed(collapsed, remember=true) {
    this.panel.dataset.collapsed = String(collapsed);
    this.fold.textContent = collapsed ? '+' : '−';
    this.fold.setAttribute('aria-label', collapsed ? 'Expand world inspector' : 'Collapse world inspector');
    this.fold.setAttribute('aria-expanded', String(!collapsed));
    if (remember){this.preferences.collapsed=collapsed;this.remember();}
  }

  select(place, fromPanel = false, tab = 'overview') {
    const key = this.directory.key(place);
    if (this.entry?.key === key) {
      this.setCollapsed(false);
      if (tab !== this.entry.tab && tab !== 'overview') this.openTab(tab);
      return;
    }
    this.pushEntry({key,tab,query:'',sort:'population',limit:pageSize,scroll:0},fromPanel);
  }

  selectLocation(location, focusTitle=false) {
    const previous=this.entry?.location;
    if(previous?.lon===location.lon&&previous?.lat===location.lat){
      this.setCollapsed(false);
      return;
    }
    this.pushEntry({location,scroll:0},focusTitle);
  }

  pushEntry(entry, focusTitle) {
    if(this.entry){
      this.entry.scroll=(this.entry.location?this.locationPanel:this.body).scrollTop;
      this.history.push(this.entry);
      if(this.history.length>32)this.history.shift();
    }
    this.entry=entry;
    this.show(focusTitle);
  }

  goBack() {
    let entry=this.history.pop();
    while(entry&&!entry.location&&!this.directory.get(entry.key))entry=this.history.pop();
    this.back.disabled=!this.history.length;
    if(!entry)return;
    this.entry = entry;
    this.show(true);
  }

  show(focusTitle) {
    const location=this.entry.location;
    const place=location?null:this.directory.get(this.entry.key);
    if(!location&&!place)return;
    const first=this.panel.hidden;
    this.selection=place;
    this.panel.hidden=false;
    this.panel.classList.toggle('is-location',Boolean(location));
    this.locationPanel.hidden=!location;
    this.setCollapsed(first&&!focusTitle&&this.preferences.collapsed===true,false);
    this.back.disabled=!this.history.length;
    this.focus.disabled=!location&&!place.record.position;
    this.onSelect(place);
    if(location){
      this.renderLocation(location);
      this.locationPanel.scrollTop=this.entry.scroll;
      if(focusTitle)$('inspect-title').focus({preventScroll:true});
      return;
    }
    this.render();
    this.body.scrollTop=this.entry.scroll;
    if(focusTitle)$('entity-name').focus({preventScroll:true});
  }

  close(returnFocus = false) {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    this.locationPanel.hidden=true;
    this.setPinned(false);
    this.history.length = 0;
    this.entry = this.selection = null;
    this.onSelect(null);
    if (returnFocus) $('globe').focus({preventScroll:true});
  }

  refreshSelection() {
    if(!this.entry||this.entry.location)return;
    const place=this.directory.get(this.entry.key);
    if(!place){this.close();return;}
    const scroll=this.body.scrollTop;
    this.selection=place;
    this.focus.disabled=!place.record.position;
    this.render();
    this.body.scrollTop=scroll;
  }

  refreshMeasurements() {
    if (this.panel.hidden || !['overview','geography'].includes(this.entry.tab)) return;
    const scroll = this.body.scrollTop;
    this.render();
    this.body.scrollTop = scroll;
  }

  refreshResources() {
    if (!this.panel.hidden && (this.entry?.tab === 'resources' || this.entry?.tab === 'overview' && this.selection?.type === 'burg')) this.render();
  }

  openTab(tab) {
    this.entry.tab = tab;
    this.render();
    this.body.scrollTop = 0;
  }

  render() {
    const place = this.selection, state = place.type === 'state';
    const {record} = place;
    const kind = place.kind&&['building','worksite'].includes(place.type)?place.kind:state ? record.source.form || record.source.formName || 'Nation' : record.type || (record.capital ? 'Capital' : 'Settlement');
    $('entity-kind').textContent = kind;
    $('entity-name').textContent = this.directory.name(place);
    const color = record.source?.color ?? this.directory.states.get(record.ownerId??record.stateId)?.source.color;
    $('entity-color').style.backgroundColor = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : '';
    $('entity-tabs').setAttribute('aria-label',state?'Nation information':kind+' information');
    for (const tab of this.tabs) {
      const allowed=state?['overview','geography','settlements','resources']:place.type==='burg'&&record.cohorts?
        ['overview','population','workforce','storage','buildings','worksites']:['overview'];
      tab.hidden = !allowed.includes(tab.dataset.tab);
      const active = tab.dataset.tab === this.entry.tab;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    const activeTab = this.tabs.find(tab => tab.dataset.tab === this.entry.tab);
    this.body.setAttribute('role','tabpanel');
    this.body.setAttribute('aria-labelledby',activeTab.id);
    this.body.tabIndex = 0;
    let content;
    if (this.entry.tab === 'settlements') content = this.settlementList(record);
    else if (this.entry.tab === 'geography') content = this.nationGeography(record);
    else if (this.entry.tab === 'resources') content = this.nationResources(record);
    else if (state) content = this.nationOverview(place);
    else if (place.type==='burg') content = this.entry.tab==='overview'?this.settlementOverview(place):this.settlementDetails(record,this.entry.tab);
    else content = this.geographicDetails?.(record);
    this.body.replaceChildren(content);
    const link=this.managementLink?.(place,this.entry.tab);
    if(link)this.body.append(button(link.label,link.open,'entity-action management-context-link'));
  }

  statList(rows) {
    const list = make('dl',undefined,'entity-stats');
    for (const [name,value] of rows) {
      const entry = make('div');
      const description = make('dd');
      if (value instanceof Node) description.append(value);
      else description.textContent = value;
      entry.append(make('dt',name),description);
      list.append(entry);
    }
    return list;
  }

  placeButton(type, record, tab = 'overview') {
    return button(this.directory.name({type,record}),()=>this.select({type,record},true,tab),'entity-link');
  }

  nationOverview(place) {
    const {record} = place, population = this.directory.population(place);
    const settlements = this.directory.settlements.get(record.id) ?? [];
    const capital = this.directory.capital(record);
    const culture = this.directory.affiliation('cultures',record.source.culture);
    const fragment = document.createDocumentFragment();
    const rows = [];
    if (population !== null) rows.push(['Population',formatPopulation(population)]);
    const details=this.directory.populationDetails(place);
    rows.push(['Population basis',details.provenance[0].toUpperCase()+details.provenance.slice(1)]);
    if(details.provenance==='calculated'){
      rows.push(['Rural population',details.rural===null?'Unknown':formatPopulation(details.rural)],
        ['Current settlement population',details.urban===null?'Unknown':formatPopulation(details.urban)]);
    }
    const geography = this.directory.geography.get(record.id), planet = this.planetSettings();
    if (geography) {
      if(geography.count!=null)rows.push(['Claimed cells',formatPopulation(geography.count)]);
      const area = geography.area * planet.radius ** 2;
      rows.push(['Territory area','≈ ' + planet.area(area)]);
      if (population !== null) {
        const density = population * unitKm(planet.units) ** 2 / area;
        const number = density > 0 && density < .01 ? '<' + (.01).toLocaleString() :
          density.toLocaleString(undefined,{maximumFractionDigits:2});
        rows.push(['Population density',number + ' / ' + planet.units + '²']);
      }
    }
    if(!geography&&this.directory.cells.data)rows.push(['Territory area',planet.area(0)],['Claimed cells','0']);
    rows.push(['Settlements',settlements.length.toLocaleString()]);
    if (capital) rows.push(['Capital',this.placeButton('burg',capital)]);
    if (culture) rows.push(['State culture',this.entityReference('culture',record.source.culture)]);
    if(record.source.religion)rows.push(['State religion',this.entityReference('religion',record.source.religion)]);
    if(record.source.classification)rows.push(['Classification',record.source.classification]);
    if(record.source.founded)rows.push(['Founded',record.source.founded]);
    if(record.source.flag)rows.push(['Flag',record.source.flag]);
    const dominant=this.directory.dominance.get(record.id);
    if(dominant?.religion)rows.push(['Dominant religion',this.entityReference('religion',dominant.religion)]);
    fragment.append(this.statList(rows));
    if (settlements.length) {
      const block = make('section',undefined,'entity-section');
      block.append(make('h3','Major settlements'));
      this.addSettlementRows(block,settlements.slice(0,4));
      const all = make('button','Browse settlements','entity-action');
      all.type = 'button';
      all.onclick = () => { this.openTab('settlements'); $('entity-settlement-search').focus(); };
      block.append(all);
      fragment.append(block);
    }
    this.appendDescription(fragment,record);
    return fragment;
  }

  nationGeography(record) {
    const geography = this.directory.geography.get(record.id);
    if (!geography) return make('p','No land territory is mapped for this nation.');
    const planet = this.planetSettings();
    const rows = [
      ['Territory area','≈ ' + planet.area(geography.area * planet.radius ** 2)],
      ['Sea access',geography.coastal ? 'Coastal on atlas' : 'No coast on atlas']
    ];
    if (geography.minHeight !== null) {
      const low = planet.elevation({height:geography.minHeight,type:1});
      const high = planet.elevation({height:geography.maxHeight,type:1});
      if (low !== null && high !== null) rows.push(['Elevation range',low===high?low:low+' – '+high]);
      else {
        const {minHeight,maxHeight} = geography;
        rows.push(['Relative elevation',(minHeight===maxHeight?minHeight:minHeight+'–'+maxHeight) + ' / 100']);
      }
    }
    const fragment = document.createDocumentFragment();
    const composition=this.directory.cells.stats(record.id,planet.radius);
    for(const [kind, label] of [['culture','Cultural composition'],['religion','Religious composition']]){
      if(!composition?.[kind].size)continue;
      const value=[...composition[kind]].sort((a,b)=>b[1]-a[1]).slice(0,8)
        .map(([id,weight])=>(this.directory.affiliation(kind,id)??'Unresolved')+' '+Math.round(weight/composition.area*100)+'%')
        .join(' · ');
      rows.push([label,value]);
    }
    fragment.append(this.statList(rows));

    const biomes = make('section',undefined,'entity-section');
    biomes.append(make('h3','Biomes by land area'));
    const list = make('ol',undefined,'entity-biomes');
    const levels = Array.from(geography.biomes,(area,id) => ({area,id})).filter(({area})=>area>0)
      .sort((a,b)=>b.area-a.area);
    for (const {area,id} of levels) {
      const share = area / geography.area;
      const row = make('li');
      const percent = share<.001 ? '<' + (.001).toLocaleString(undefined,{style:'percent',maximumFractionDigits:1}) :
        share.toLocaleString(undefined,{style:'percent',maximumFractionDigits:1});
      const bar = make('div',undefined,'entity-biome-bar');
      bar.style.setProperty('--biome-share',Math.min(1,share)*100+'%');
      bar.setAttribute('aria-hidden','true');
      row.append(make('span',id ? BIOMES[id] : 'Unclassified'),make('span',percent,'entity-biome-percent'),bar);
      list.append(row);
    }
    biomes.append(list);

    const neighbours = make('section',undefined,'entity-section');
    const states = [...geography.neighbours].map(slot=>this.directory.states.get(slot)).filter(Boolean)
      .sort((a,b)=>this.directory.name({type:'state',record:a}).localeCompare(this.directory.name({type:'state',record:b})));
    neighbours.append(make('h3','Neighbouring states'));
    if (states.length) {
      const links = make('ul',undefined,'entity-neighbours');
      for (const state of states) {
        const row = make('li');
        row.append(this.placeButton('state',state,'geography'));
        links.append(row);
      }
      neighbours.append(links);
    } else neighbours.append(make('p','No shared land borders on the atlas.','muted'));
    fragment.append(biomes,neighbours,make('p',geography.cellBased?'Areas use resolved cell polygons and the planet radius.':'Estimates use the atlas grid and planet size. Unmapped areas can appear as ocean.','quality-note'));
    return fragment;
  }

  nationResources(record) {
    const panel = make('div');
    const status = statusMessage('Checking resources in this territory…');
    const indicator=progress('Loading territory resources');
    panel.append(status,indicator);
    this.resourceReport(record.id).then(result=>{
      if (!panel.isConnected) return;
      indicator.remove();
      if (!result) {
        status.textContent = 'Resource data is unavailable for this territory.';
        return;
      }
      const counted=(counts,catalog,unit)=>[...counts].map(([id,count])=>{
        const resource=catalog.get(id);
        return {id,name:resource?.name??id,value:count.toLocaleString()+' '+unit+(count===1?'':'s')};
      }).sort((a,b)=>a.name.localeCompare(b.name));
      const quantities=(result.quantities??[]).map(({id,name,label})=>({id,name,value:label}));
      const accessible=(result.accessible??[]).map(({id,name,label})=>({id,name,value:label}));
      const generated=result.generated.map(({id,share})=>({id,name:resourceById.get(id).name,
        value:share<.001?'<'+(.001).toLocaleString(undefined,{style:'percent',maximumFractionDigits:1}):
          share.toLocaleString(undefined,{style:'percent',maximumFractionDigits:1})}));
      panel.replaceChildren(
        this.resourceSection('Original Azgaar deposits','imported',counted(result.imported,this.importedGoods(),'site')),
        this.resourceSection('Painted resources','painted',counted(result.painted,resourceById,'stroke')),
        this.resourceSection('Generated potential','generated',generated),
        this.resourceSection('Estimated territorial quantities','generated',quantities),
        this.resourceSection('Accessible waters near capital','generated',accessible),
        make('p','Generated percentages show the share of mapped land with potential of about 10/100 or higher. Select a resource to view its layer.','quality-note')
      );
    });
    return panel;
  }

  resourceSection(title,source,rows) {
    const section=make('section',undefined,'entity-section entity-resource-section');
    section.append(make('h3',title));
    if (!rows.length) {
      section.append(make('p','None in mapped territory.','muted'));
      return section;
    }
    const list=make('ul',undefined,'entity-settlement-list');
    for(const {id,name,value} of rows){
      const row=make('li');
      const button=make('button',undefined,'entity-settlement');
      button.type='button';
      button.setAttribute('aria-label',name+' · '+value+' · Show on map');
      button.append(make('span',name),make('span',value,'entity-row-population'));
      button.onclick=()=>this.onResource(id,source);
      row.append(button);
      list.append(row);
    }
    section.append(list);
    return section;
  }

  entityReference(type,id) {
    if(id===0)return 'Unassigned';
    const entry=this.directory.entry(type+':'+id);
    if(!entry)return 'Unresolved · '+id;
    const control=make('button',entry.name,'entity-link');
    control.type='button';
    control.onclick=()=>this.openEntity(entry);
    return control;
  }

  settlementOverview(place) {
    const {record} = place, population = this.directory.population(place);
    const parent = this.directory.states.get(record.stateId);
    const rows = [];
    if (parent) rows.push(['Nation',this.placeButton('state',parent)]);
    else if(record.stateId!=null)rows.push(['Nation',this.entityReference('state',record.stateId)]);
    if (population !== null) rows.push(['Population',formatPopulation(population)]);
    if(Number.isSafeInteger(record.housing)){
      rows.push(['Shelter capacity',formatPopulation(record.housing)]);
      if(population>record.housing)rows.push(['Housing','Overcrowded · '+formatPopulation(population-record.housing)+' without shelter']);
    }
    if(record.position){
      const cell=this.directory.cells.pick(...record.position);
      const territory=this.directory.cells.value(cell,'state');
      if(territory&&territory!==record.stateId)rows.push(['Territorial nation',this.entityReference('state',territory)]);
    }
    rows.push(...this.siteDetails(record.position,record.id));
    if(record.capital)rows.push(['Capital','Yes']);
    if(record.populationSource==='authored'||record.imported&&population!==null)
      rows.push(['Population basis',record.populationSource==='authored'?'Campaign':'Imported']);
    for(const [kind,label] of [['province','Province'],['culture','Culture'],['religion','Religion']]){
      const id=record[kind+'Id'];
      if(id!=null)rows.push([label,this.entityReference(kind,id)]);
    }
    if(record.port!=null)rows.push(['Port',record.port?'Yes':'No']);
    if(record.walls!=null)rows.push(['Fortification',record.walls?'Yes':'No']);
    const fragment = document.createDocumentFragment();
    if (rows.length) fragment.append(this.statList(rows));
    const traits = [
      ['port','Port'],['walls','Walls'],['citadel','Citadel'],
      ['temple','Temple'],['plaza','Plaza'],['shanty','Outskirts']
    ].filter(([key]) => ['port','walls'].includes(key)?record[key]:record.source[key]).map(([,label]) => label);
    if (traits.length) {
      const block = make('section',undefined,'entity-section');
      const tags = make('ul',undefined,'entity-traits');
      tags.append(...traits.map(label => make('li',label)));
      block.append(make('h3','Characteristics'),tags);
      fragment.append(block);
    }
    this.appendDescription(fragment,record);
    if(record.definitionId&&this.geographicDetails)fragment.append(this.geographicDetails(record));
    return fragment;
  }

  appendDescription(container, record) {
    const description = record.source.description;
    if (typeof description !== 'string' || !description.trim()) return;
    const section = make('section',undefined,'entity-section');
    section.append(make('h3','Description'),make('p',description,'entity-description'));
    container.append(section);
  }

  settlementList(state) {
    const section = make('section',undefined,'entity-settlements');
    const filters = make('div',undefined,'entity-filters');
    const search = make('input');
    search.id = 'entity-settlement-search';
    search.type = 'search';
    search.placeholder = 'Find a settlement';
    search.setAttribute('aria-label','Find a settlement');
    search.value = this.entry.query;
    const sort = make('select');
    sort.setAttribute('aria-label','Sort settlements');
    sort.append(new Option('Largest first','population'),new Option('Name A–Z','name'));
    sort.value = this.entry.sort;
    filters.append(search,sort);
    const status = statusMessage('', 'entity-result-count');
    const rows = make('div');
    const list = this.directory.settlements.get(state.id) ?? [];
    const sortedByName = [...list].sort((a,b) => a.name.localeCompare(b.name));
    const renderRows = () => {
      const source = this.entry.sort === 'name' ? sortedByName : list;
      const query = this.entry.query.trim().toLocaleLowerCase();
      const filtered = query ? source.filter(record => record.name.toLocaleLowerCase().includes(query)) : source;
      status.textContent = filtered.length ? filtered.length.toLocaleString() + (filtered.length === 1 ? ' settlement' : ' settlements') :
        list.length ? 'No settlements match.' : 'No settlements.';
      rows.replaceChildren();
      this.addSettlementRows(rows,filtered.slice(0,this.entry.limit));
      if (filtered.length > this.entry.limit) {
        const more = make('button','Show more','entity-action');
        more.type = 'button';
        more.onclick = () => {
          const next = this.entry.limit;
          this.entry.limit += pageSize;
          renderRows();
          rows.querySelectorAll('.entity-settlement')[next]?.focus();
        };
        rows.append(more);
      }
    };
    const update = () => {
      this.entry.query = search.value;
      this.entry.sort = sort.value;
      this.entry.limit = pageSize;
      renderRows();
    };
    search.oninput = update;
    sort.onchange = update;
    renderRows();
    section.append(filters,status,rows);
    return section;
  }

  addSettlementRows(container, settlements) {
    if (!settlements.length) return;
    const list = make('ul',undefined,'entity-settlement-list');
    for (const record of settlements) {
      const item = make('li'), row = make('button',undefined,'entity-settlement');
      const label = make('span',record.name);
      if (record.capital) label.append(make('small','Capital'));
      row.type = 'button';
      row.append(label);
      const population = this.directory.population({type:'burg',record});
      if (population !== null) row.append(make('span',formatPopulation(population),'entity-row-population'));
      row.onclick = () => this.select({type:'burg',record},true);
      item.append(row);
      list.append(item);
    }
    container.append(list);
  }
}
