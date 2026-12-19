import {ageBands} from '../definitions/scenarios.js';
import {addHelpTip,dismissHelpTip} from './help-tooltip.js';

const common={
 'create-world':['New campaign from Azgaar','Choose an Azgaar Full JSON export with cell polygons and neighbors. It supplies the geography for a new, unfounded campaign.'],
 'open-world-file':['Import .world','Restore a portable World Sim backup, including its campaign progress. Use the Azgaar button to start a new world instead.'],
 'setup-cancel':['Cancel setup','Return to the campaign library without applying the changes from this setup session.'],
 'campaign-name':['Campaign name','This is the name shown in your campaign library. You’ll name your nation and capital separately during founding.'],
 'setup-radius':['Planet radius','Sets the size of the globe. With imported land scale fixed, increasing the radius adds ocean around the same landmass.'],
 'setup-imported-radius':['Imported scale','Use the radius inferred from the source map’s distance scale. If the map has no usable scale, this uses Earth’s radius.'],
 'setup-earth':['Earth-sized','Set the radius to 6,371 km. Whether the land stretches to fit depends on the imported land-scale setting.'],
 'setup-fit':['Fit landmass to planet','Find the smallest radius that fits your imported land without clipping it. This keeps its original scale and leaves ocean at both poles.'],
 'setup-fixed-land':['Keep imported land scale fixed','Keep distances on your imported map roughly the same as the globe grows or shrinks. Turn this off to scale the geography with the globe.'],
 'keep-cultures':['Show imported cultures and religions','Keep the source map’s cultures and religions available in the map views. This does not import existing nations as playable states.'],
 'setup-lakes-enabled':['Generate inland lakes','Add procedural lakes when the campaign opens. Turning this off does not remove water already in the imported map.'],
 'setup-lakes-abundance':['Lake abundance','Controls how many new lakes the generator tries to place. At 0% it adds none; suitable terrain limits how many can fit.'],
 'setup-lakes-size':['Lake size distribution','Choose whether generated lakes skew toward small ponds or larger lakes. This does not resize imported lakes.'],
 'setup-lakes-seed':['Lake seed','Use the same seed with the same map and settings to reproduce the lake layout. Leave it blank to use the default layout for this map.'],
 'setup-diversity':['Species diversity','Higher values allow more types of wild plants and animals to appear and can make them more widespread.'],
 'setup-isolation':['Regional isolation','Higher values make species more localized, so fewer regions are likely to share the same wildlife or plants.'],
 'setup-guarantee':['Guarantee enabled species','Keep eligible species from being skipped by the diversity roll. They still need suitable habitat, and disabled species stay off.'],
 'setup-rule-frequency':['Frequency','Raise this for deposits or rich habitats to occur more often. It does not make each individual patch richer.'],
 'setup-rule-size':['Size','Makes deposits or habitat patterns broader or narrower. Use Richness to change the intensity instead.'],
 'setup-rule-richness':['Richness','Changes how concentrated the resource is where it occurs. At 0%, the affected resources will not generate.'],
 'start-population':['Starting population','How many people establish your capital. Changing this also changes the total food rations and shelter capacity.'],
 'start-shelterPercent':['Shelter capacity','At 100%, there’s room for everyone on day one. Lower values start crowded; higher values leave room for growth.'],
 'start-foodDays':['Food provisions','Your settlement starts with dried apples. At 120 people, 30 days of food is 300 kg of dried apples, worth 3,600 rations.'],
 'start-timberLog':['Timber species','Choose the species of logs and billets the founders bring. This does not change which trees grow on the map.'],
 'start-logs':['Starting logs','Whole logs in your capital at founding, plus up to 8 kg of split billets of the same species. Billets let you cook before you build a woodshop. All supplies share the capital’s storage.'],
 'start-stone':['Starting stone','Blocks of stone in your capital’s inventory when it is founded.'],
 'start-tools':['Primitive tools','General supplies for the first settlement. Specialized crew equipment must be crafted or delivered separately.'],
 'setup-chart-guide':['Read the age chart','Each bar is one year of age. Hover or tap the plot, or focus it and use the arrow keys. Open Exact age counts for a table.'],
 'nation':['Nation name','Names the nation in the political view and across management panels. The capital can have a different name.'],
 'color':['National color','Sets your nation’s color on the political map so you can distinguish its territory from others.'],
 'rival-area':['Rival density','Use an absolute count or scale it by dry land area. The total is rounded to the nearest whole nation and capped at 200.'],
 'rivals':['Rival civilizations','Choose 0–200 independent nations. The map sets the final limit through dry land and spacing. More rivals increase the cost of each simulated day.'],
 'capital':['Capital name','Names the first permanent settlement, not the nation itself.'],
 'found':['Found nation','Commit the selected site, establish your capital and place your starting goods there. Choose valid dry land before founding.'],
 'found-suggest':['Find a suitable starting cell','Center the globe on a suggested site and preview its territory. You can choose a different site before committing.'],
 'founding-open':['Nation setup','Open the founding panel to name your nation and capital, pick a color, or ask for a suggested starting site.'],
 'setup-back':['Back','Return to the previous step. The choices you’ve made so far are kept while setup stays open.']
};

const stageCopy=(ecosystem)=>{
 const scope=ecosystem?'wild species':'geological resources',one=ecosystem?'species':'deposit';
 return {
  'setup-global':['Global abundance','Scales the amount of all generated '+scope+' on this step. This does not alter the other generation step.'],
  'setup-category':['Category abundance','Changes abundance for every entry in the selected '+one+'’s category. Choose a different preview target to edit its category.'],
  'setup-resource':['Preview '+one,'Choose what appears on the map and which entry you can customize. Selecting an entry does not change generation settings on its own.'],
  'setup-override':['Customize this '+one,'Give this entry its own Frequency, Size, and Richness. Turning it off removes that override and restores the stage defaults for this entry.'],
  'setup-randomize':['Randomize together','Roll one new set of Frequency, Size, and Richness values for this step. Existing overrides on this step are cleared.'],
  'setup-randomize-individual':['Randomize independently','Roll a separate profile for every '+one+' on this step, replacing its current overrides. The other generation step is unchanged.'],
  'setup-reroll':['Reroll distribution','Generate a new spatial pattern for this step without changing your slider values. The other generation step keeps its layout.'],
  'setup-category-roll':['Randomize selected category','Give each member of the selected category a new individual profile. Entries outside the category keep their settings.'],
  'setup-local':['Reroll selected '+one,'Change where this entry occurs while preserving its Frequency, Size, and Richness. Other entries keep their patterns.'],
  'setup-defaults':['Reset stage settings','Reset profiles, abundance and layout for this step. The settings on the other generation step are left alone.']
 };
};

const next=[
 ['Continue to resources','Keep your planet settings and move on to geology. You can return before entering the campaign.'],
 ['Continue to ecosystems','Keep your geology rules and move on to wild plants and animals.'],
 ['Continue to starting civilization','Keep your ecosystem rules and choose your starting population, shelter and supplies.'],
 ['Enter campaign','Apply the campaign settings and open the globe. You’ll still choose the site and names before founding.']
];

function wrap(control,[title,text]){
 const label=control.closest('label'),anchor=label??control;
 const wrapper=document.createElement('div');
 wrapper.className=label?'help-field':anchor.tagName==='DETAILS'?'help-disclosure':'help-action';
 anchor.before(wrapper);wrapper.append(anchor);
 return addHelpTip(wrapper,{title,text,control:anchor.tagName==='DETAILS'?anchor.querySelector('summary'):control});
}

export function installCampaignHelp({weights,bias}){
 const byId=id=>document.getElementById(id);
 for(const [id,copy] of Object.entries(common)){
  const control=byId(id);
  if(id==='setup-chart-guide')addHelpTip(control,{title:copy[0],text:copy[1]});
  else wrap(control,copy);
 }
 for(const [selector,copy] of [
  ['#setup-scale .setup-disclosure',['How land fitting works','See the minimum fitting radius, polar buffers and how fixed land scale changes the result.']],
  ['#setup-resource-advanced',['Advanced resource controls','Roll a single category, move only the selected entry, or reset this stage without touching the other one.']],
  ['.setup-age-options',['Adjust ages within each group','Control the mix of younger and older people inside each age group without changing that group’s size.']]
 ])wrap(document.querySelector(selector),copy);
 ageBands.forEach(({name,min,max},i)=>{
  wrap(weights[i],[name+' weight','Relative weight for ages '+min+'–'+max+'. Higher values give this group a bigger share of the same starting population. Weights don’t have to add to 100.']);
  wrap(bias[i],[name+' age bias','Within ages '+min+'–'+max+', positive shifts the group younger, negative shifts it older, and zero has no bias. The group’s size does not change.']);
 });
 const staged=Object.entries(stageCopy(false)).map(([id,copy])=>[id,wrap(byId(id),copy)]);
 const continueTip=wrap(byId('setup-next'),next[0]);
 return step=>{
  dismissHelpTip();
  const copy=stageCopy(step===3);
  for(const [id,tip] of staged)tip.update(...copy[id]);
  continueTip.update(...next[step-1]);
 };
}
