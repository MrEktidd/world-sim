import {studies} from "./civilization.js";
// Source and license are shown in the dossier. Each local crop retains its own license.
const rows=[
 ...studies.map(([id,label])=>[id,id+".webp",label,"World Sim","Original artwork","https://github.com/MrEktidd/world-sim/tree/main/assets/research",label+" emblem"]),
 ["field-systems","field-systems.webp","Field Systems","World Sim","Original artwork",
  "https://github.com/MrEktidd/world-sim/tree/main/assets/research","Rows across layered fields"],
 ["food-preservation","food-preservation.webp","Food Preservation","World Sim","Original artwork",
  "https://github.com/MrEktidd/world-sim/tree/main/assets/research","A fish hanging from a drying rack"],
 ["grain-processing","grain-processing.webp","Grain Processing","World Sim","Original artwork",
  "https://github.com/MrEktidd/world-sim/tree/main/assets/research","A grain bowl with rising steam"],
 ["welcoming-customs", "welcoming-customs.webp", "Neolithic farmstead and house (detail)", "Albolandwex", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Neolithic_farmstead_and_house.jpg", "A close crop of the entrance to a thatched Neolithic dwelling"],
 ["cultivation", "cultivation-barley.webp", "Golden Barley", "Alexander von Halem", "CC BY 2.0",
  "https://commons.wikimedia.org/wiki/File:Hordeum_vulgare_f._hexastichon%2C_ripe_ear.jpg", "Ripe six-row barley with long, pale awns"],
 ["fire-making", "fire-making.webp", "A Hadza man starting a fire", "BrixL", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Starting_of_fire_by_Hadza_man.jpg", "A Hadza man works with a wooden fire drill"],
 ["stone-tools", "stone-tools.webp", "Neolithic flint blades", "Zde", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Flint_blades,_Neolithic,_City_Prague_Museum,_175883.jpg", "Thin flint blades displaying chipped edges"],
 ["hunting", "hunting.webp", "Deer tracks in sand", "Teresa Lien", "CC BY 4.0",
  "https://commons.wikimedia.org/wiki/File:Deer_Tracks_in_sand.jpg", "A deer hoofprint pressed into sand"],
 ["gathering", "gathering.webp", "Blueberries in a little bowl", "Daderot", "CC0 1.0",
  "https://commons.wikimedia.org/wiki/File:Blueberries_in_a_little_bowl.jpg", "A bowl filled with blueberries"],
 ["woodworking", "woodworking.webp", "Hand sawing timber in Arunachal Pradesh", "Rohit Naniwadekar", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Hand_sawing_timber_in_Arunachal_Pradesh.jpg", "Workers cutting a timber log with a hand saw"],
 ["primitive-shelter", "primitive-shelter.webp", "Neolithic farmstead and house", "Albolandwex", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Neolithic_farmstead_and_house.jpg", "Reconstruction of a thatched Neolithic dwelling"],
 ["fishing", "fishing.webp", "Stone fish hook with fibre trace", "akhenatenator", "CC0 1.0",
  "https://commons.wikimedia.org/wiki/File:Stone_fish_hook_with_fibre_trace_(16823623159).jpg", "An early stone fish hook with traces of fibre"],
 ["field-notes", "field-notes.webp", "Carlquist’s field notebook, page 103", "Sherwin John Carlquist / BRIT", "CC BY 4.0",
  "https://commons.wikimedia.org/wiki/File:%28Sherwin_Carlquist_field_notebook_from_1967_expeditions_to_Kenya_and_Western_Australia%29_-_DPLA_-_0dad1080621fd17a150c2cdd41f396ce_%28page_103%29.jpg", "A page of handwritten botanical field notes"],
 ["seasonal-rounds", "seasonal-rounds.webp", "Ripening blackberries", "Jim Clark", "CC BY 2.0",
  "https://commons.wikimedia.org/wiki/File:Black_and_red_ripening_blackberries.jpg", "Red and black blackberries ripening on the same branch"],
 ["shoals", "shoals.webp", "Sardines off Mactan", "TANAKA Juuyoh", "CC BY 2.0",
  "https://commons.wikimedia.org/wiki/File:Sardines_-_%E9%B0%AF(%E3%81%84%E3%82%8F%E3%81%97)_2.jpg", "A dense school of sardines underwater"],
 ["wedges", "wedges.webp", "Quarry, Vessagiri", "Michael Gunther", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Quarry%2C_Vessagiri_081.jpg", "A row of old wedge marks cut into rock"],
 ["axes", "axes.webp", "Neolithic axe from Ehenside Tarn", "JMiall", "CC BY-SA 3.0",
  "https://commons.wikimedia.org/wiki/File:Neolithic_stone_axe_with_handle_ehenside_tarn_british_museum.JPG", "A stone axe head mounted in a wooden handle"],
 ["beats", "beats.webp", "Bronze Age hunting petroglyph, Tamgaly", "Ken and Nyetta", "CC BY 2.0",
  "https://commons.wikimedia.org/wiki/File:Complex_hunting_scene_in_a_bronze_age_petroglyph_at_Tamgaly,_Kazakhstan.jpg", "Figures and animals carved into rock at Tamgaly"],
 ["signals", "signals.webp", "Beacon, Newbold Comyn", "David Stowell", "CC BY-SA 2.0",
  "https://commons.wikimedia.org/wiki/File:Beacon%2C_Newbold_Comyn_-_geograph.org.uk_-_4966.jpg", "A raised fire beacon silhouetted against the sky"],
 ["apprentices", "apprentices.webp", "Hands making pottery", "Eman abdelkader12", "CC BY-SA 4.0",
  "https://commons.wikimedia.org/wiki/File:Hands_making_pottery.jpg", "Hands shaping clay on a potter’s wheel"],
 ["record-keeping", "record-keeping.webp", "Sumerian barley and emmer account", "The Metropolitan Museum of Art", "CC0 1.0",
  "https://commons.wikimedia.org/wiki/File:Cuneiform_tablet-_administrative_account_concerning_the_distribution_of_barley_and_emmer_MET_DP297593.jpg", "A clay tablet inscribed with an account of barley and emmer"],
 ["permanent-storage", "permanent-storage.webp", "Raised granary", "Michael Dibb", "CC BY-SA 2.0",
  "https://commons.wikimedia.org/wiki/File:Raised_granary_-_geograph.org.uk_-_5262502.jpg", "A traditional grain store raised above the ground"],
 ["stone-extraction", "stone-extraction.webp", "Unfinished obelisk, Aswan", "Bazi", "CC BY-SA 3.0",
  "https://commons.wikimedia.org/wiki/File:Aswan_-_Unfinished_obelisk_-_2007.jpg", "A partly cut obelisk still attached to an ancient granite quarry"],
 ["route-surveying", "route-surveying.webp", "Surveyor’s vernier compass", "Daderot", "CC0 1.0",
  "https://commons.wikimedia.org/wiki/File:Surveyor%27s_vernier_compass%2C_1846-1854%2C_made_by_Levi_Colton%2C_New_York_City_-_National_Museum_of_American_History_-_DSC06199.JPG", "A historical surveyor’s compass with graduated markings"],
 ["road-construction", "road-construction.webp", "Roman pavement at Ostia Antica", "Dcrjsr", "CC BY 3.0",
  "https://commons.wikimedia.org/wiki/File:Ostia_Antica_Roman_road_stones.jpg", "Worn stone paving on a Roman road in Ostia Antica"]
];

const licenses={
 "Original artwork":"https://github.com/MrEktidd/world-sim",
 "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/",
 "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
 "CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
 "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
 "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
 "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
 "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/"
};

export const researchImages=new Map(rows.map(([id,filename,title,creator,license,source,alt])=>[id,Object.freeze({
 filename,width:720,height:270,title,creator,license,source,alt,licenseUrl:licenses[license]
})]));
export const researchImageFiles=[...researchImages.values()].map(photo=>'./assets/research/'+photo.filename);
