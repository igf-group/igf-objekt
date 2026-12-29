"use strict";
// IGF Flurstück-Finder (Handy) – läuft vollständig im Browser, kein eigener Server.
// PROXY: nur setzen, falls ein Dienst Browser-Abrufe (CORS) sperrt. Ziel-URL wird kodiert angehängt.
const PROXY="";
const NI="https://opendata.lgln.niedersachsen.de/doorman/noauth", NW="https://www.wms.nrw.de";
const WFS={NW:"https://www.wfs.nrw.de/geobasis/wfs_nw_alkis_vereinfacht",NI:NI+"/alkis_wfs_einfach"};
const KST="https://gis.kreis-steinfurt.de/arcgis14/rest/services";
const LANDNAME={NW:"Nordrhein-Westfalen",NI:"Niedersachsen"};
const $=i=>document.getElementById(i);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const zahl=(v,n=0)=>Number(v).toLocaleString("de-DE",{maximumFractionDigits:n});
const web=u=>/^https?:\/\//.test(u||"")?u:"";

// ---------- Koordinaten: WGS84 <-> ETRS89/UTM32 (EPSG:25832), Krüger-Reihe ----------
const UTM=(()=>{
  const f=1/298.257222101,n=f/(2-f),A=6378137/(1+n)*(1+n*n/4+n**4/64)*0.9996,L0=9*Math.PI/180,e=2*Math.sqrt(n)/(1+n);
  const a=[n/2-2*n*n/3+5*n**3/16,13*n*n/48-3*n**3/5,61*n**3/240],b=[n/2-2*n*n/3+37*n**3/96,n*n/48+n**3/15,17*n**3/480],d=[2*n-2*n*n/3-2*n**3,7*n*n/3-8*n**3/5,56*n**3/15];
  return {
    hin(lat,lon){const p=lat*Math.PI/180,l=lon*Math.PI/180-L0,s=Math.sin(p),t=Math.sinh(Math.atanh(s)-e*Math.atanh(e*s)),x=Math.atan2(t,Math.cos(l)),y=Math.atanh(Math.sin(l)/Math.hypot(1,t));
      let E=y,N=x;a.forEach((k,i)=>{const j=2*(i+1);E+=k*Math.cos(j*x)*Math.sinh(j*y);N+=k*Math.sin(j*x)*Math.cosh(j*y)});return [5e5+A*E,A*N]},
    her(E,N){const x=N/A,y=(E-5e5)/A;let u=x,v=y;b.forEach((k,i)=>{const j=2*(i+1);u-=k*Math.sin(j*x)*Math.cosh(j*y);v-=k*Math.cos(j*x)*Math.sinh(j*y)});
      const c=Math.asin(Math.sin(u)/Math.cosh(v));let p=c;d.forEach((k,i)=>p+=k*Math.sin(2*(i+1)*c));return [p*180/Math.PI,(L0+Math.atan2(Math.sinh(v),Math.cos(u)))*180/Math.PI]}
  }})();

// ---------- Netz ----------
async function hole(url,params,typ="text"){
  const u=url+(params?"?"+new URLSearchParams(params):""),host=new URL(url).host;
  let r;
  try{r=await fetch(PROXY?PROXY+encodeURIComponent(u):u,{signal:AbortSignal.timeout?.(60000)})}
  catch(e){throw Error(!navigator.onLine?"Keine Internetverbindung.":e.name==="TimeoutError"?`${host} antwortet nicht (Zeitüberschreitung).`:`${host} nicht erreichbar oder Abruf aus der App gesperrt.`)}
  if(!r.ok)throw Error(`${host} meldet Fehler ${r.status}.`);
  return r[typ]();
}
const FES='xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:ave="http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0"';
const eq=(k,v)=>`<fes:PropertyIsEqualTo><fes:ValueReference>ave:${k}</fes:ValueReference><fes:Literal>${esc(v)}</fes:Literal></fes:PropertyIsEqualTo>`;
const like=(k,v)=>`<fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="\\"><fes:ValueReference>ave:${k}</fes:ValueReference><fes:Literal>*${esc(v.replace(/[\\*?]/g,"\\$&"))}*</fes:Literal></fes:PropertyIsLike>`;
const oder=a=>a.length>1?`<fes:Or>${a.join("")}</fes:Or>`:a[0];
const MAX=200;

function parse(xml,land){
  const d=new DOMParser().parseFromString(xml,"text/xml"),fehl=d.getElementsByTagNameNS("*","ExceptionText")[0];
  if(fehl)throw Error("Katasterdienst: "+fehl.textContent.trim().slice(0,160));
  if(!d.getElementsByTagNameNS("*","FeatureCollection").length)throw Error("Katasterdienst lieferte keine lesbare Antwort.");
  return [...d.getElementsByTagNameNS("*","Flurstueck")].map(e=>{
    const o={};
    for(const c of e.children)if(!c.children.length)o[c.localName]=c.textContent.trim();
    const g=[...e.getElementsByTagNameNS("*","Polygon"),...e.getElementsByTagNameNS("*","PolygonPatch")];
    o.land=land; // nach dem Einlesen: das Kataster hat selbst ein Feld „land“
    o.verkehr=/^(Straßenverkehr|Weg|Platz|Bahnverkehr|Fließgewässer)/.test(o.tntxt||"");
    o.poly=g.map(p=>[...p.getElementsByTagNameNS("*","posList")].map(l=>{const v=l.textContent.trim().split(/\s+/).map(Number),r=[];for(let i=0;i<v.length;i+=2)r.push([v[i],v[i+1]]);return r})).filter(p=>p.length);
    o.nr=(o.flstnrzae||"?").replace(/^0+(?=\d)/,"")+(o.flstnrnen?"/"+o.flstnrnen.replace(/^0+(?=\d)/,""):"");
    o.flaeche=parseFloat(o.flaeche);
    if(o.poly.length)[o.x,o.y]=innenpunkt(o.poly);
    return o}).filter(o=>o.poly.length);
}
async function wfs(land,p){return parse(await hole(WFS[land],{SERVICE:"WFS",VERSION:"2.0.0",REQUEST:"GetFeature",TYPENAMES:"ave:Flurstueck",COUNT:MAX,...p}),land)}
async function parallel(jobs,n=4){const out=[];let i=0;await Promise.all(Array.from({length:Math.min(n,jobs.length)},async()=>{while(i<jobs.length){const k=i++;out[k]=await jobs[k]()}}));return out}

// ---------- Geometrie ----------
const inRing=(x,y,r)=>{let i=false;for(let a=0,b=r.length-1;a<r.length;b=a++)if((r[a][1]>y)!==(r[b][1]>y)&&x<(r[b][0]-r[a][0])*(y-r[a][1])/(r[b][1]-r[a][1])+r[a][0])i=!i;return i};
const drin=(x,y,poly)=>poly.some(p=>inRing(x,y,p[0])&&!p.slice(1).some(r=>inRing(x,y,r)));
const ringFl=r=>{let s=0;for(let a=0,b=r.length-1;a<r.length;b=a++)s+=(r[b][0]-r[0][0])*(r[a][1]-r[0][1])-(r[a][0]-r[0][0])*(r[b][1]-r[0][1]);return s/2};
function innenpunkt(poly){ // Mitte des breitesten Streifens der größten Teilfläche – liegt immer im Flurstück
  const p=[...poly].sort((a,b)=>Math.abs(ringFl(b[0]))-Math.abs(ringFl(a[0])))[0],ys=p[0].map(q=>q[1]),lo=Math.min(...ys),hi=Math.max(...ys);let best=[0,...p[0][0]];
  for(let k=1;k<16;k++){const y=lo+(hi-lo)*k/16,s=[];for(const r of p)for(let a=0,b=r.length-1;a<r.length;b=a++)if((r[a][1]>y)!==(r[b][1]>y))s.push((r[b][0]-r[a][0])*(y-r[a][1])/(r[b][1]-r[a][1])+r[a][0]);
    s.sort((a,b)=>a-b);for(let i=0;i+1<s.length;i+=2){const w=(s[i+1]-s[i])*(1-Math.abs(k-8)/40);if(w>best[0])best=[w,(s[i]+s[i+1])/2,y]}}
  return [best[1],best[2]];
}
function skizze(f){
  const q=f.poly.flatMap(p=>p[0]),X=q.map(a=>a[0]),Y=q.map(a=>a[1]),x0=Math.min(...X),y1=Math.max(...Y),w=Math.max(...X)-x0,h=y1-Math.min(...Y),s=50/Math.max(w,h,1);
  const d=f.poly.flat().map(r=>"M"+r.map(([x,y])=>((x-x0)*s+(58-w*s)/2).toFixed(1)+" "+((y1-y)*s+(58-h*s)/2).toFixed(1)).join("L")+"Z").join("");
  return `<svg viewBox="0 0 58 58" aria-hidden="true"><path d="${d}" fill="#f4d3ce" stroke="#c0392b" stroke-width="1.5" fill-rule="evenodd"/></svg>`;
}

// ---------- Karte ----------
const karte=L.map("karte",{maxZoom:21}).setView([52.28,7.72],11);
karte.attributionControl.setPrefix(false);
const wms=(u,layers,o={})=>L.tileLayer.wms(u,{layers,format:"image/png",transparent:true,version:"1.3.0",maxZoom:21,tileSize:512,...o});
const BN=L.latLngBounds([50.3,5.8],[52.6,9.5]),BI=L.latLngBounds([51.2,6.5],[54,11.7]);
const paar=(nw,ni,o={})=>L.layerGroup([ni&&wms(...ni,{...o,bounds:BI,...ni[2]}),nw&&wms(...nw,{...o,bounds:BN,...nw[2]})].filter(Boolean));
L.tileLayer.wms("https://sgx.geodatenzentrum.de/wms_basemapde",{layers:"de_basemapde_web_raster_farbe",format:"image/png",version:"1.3.0",maxZoom:21,tileSize:512,attribution:"© basemap.de / BKG"}).addTo(karte);
const EBENEN={
  Luftbild:paar([NW+"/geobasis/wms_nw_dop","nw_dop_rgb"],[NI+"/dop_wms","ni_dop20"],{minZoom:15,attribution:"© GeoBasis NRW, © LGLN"}),
  Flurstücke:paar([NW+"/geobasis/wms_nw_alkis","adv_alkis_flurstuecke",{styles:"Grau"}],[NI+"/alkis_wms","ALKIS",{styles:"Gelb"}],{minZoom:17,zIndex:5}),
  Hochwasser:L.layerGroup([wms(NW+"/umwelt/wasser/uesg","5,6",{styles:",",bounds:BN,opacity:.65,zIndex:6,minZoom:13}),wms(NW+"/umwelt/HW_Gefahrenkarte","Tiefen_Ueberflutungsgebiet_mw",{bounds:BN,opacity:.6,zIndex:6,minZoom:13})]),
  Starkregen:wms("https://sgx.geodatenzentrum.de/wms_starkregen","nw_tiefe_agw,ni_tiefe_agw",{styles:",",opacity:.65,zIndex:7,minZoom:14}),
};
for(const [n,l] of Object.entries(EBENEN)){
  const b=document.createElement("button"),an=n==="Luftbild"||n==="Flurstücke";b.textContent=n==="Hochwasser"?"Hochwasser (nur NRW)":n;b.setAttribute("aria-pressed",an);if(an)l.addTo(karte);
  b.onclick=()=>{const a=karte.hasLayer(l);a?l.remove():l.addTo(karte);b.setAttribute("aria-pressed",!a)};$("ebenen").append(b);
}
const umrisse=L.featureGroup().addTo(karte);let ort=null;
function zeichne(fs,aktiv){
  umrisse.clearLayers();
  for(const f of fs){const p=L.polygon(f.poly.map(q=>q.map(r=>r.map(([x,y])=>UTM.her(x,y)))),{color:"#e0301e",weight:aktiv?4:3,fillOpacity:aktiv?.08:.3}).addTo(umrisse);
    if(!aktiv)p.on("click",e=>{L.DomEvent.stop(e);zeigeDetail(f)})}
  if(fs.length)karte.fitBounds(umrisse.getBounds(),{padding:[30,30],maxZoom:aktiv?19:18});
}

// ---------- Ablauf ----------
let lauf=0,treffer=[],aktuell=null;
const status=(t,f)=>{$("status").textContent=t||"";$("status").className=f?"fehler":""};
function sicht(n){for(const s of ["liste","detail","merk"])$(s).hidden=s!==n;$("suche").hidden=n==="detail"||n==="merk";$("merkBtn").textContent=n==="merk"?"Zur Suche":"Merkliste"}
async function starte(text,fn){const l=++lauf;status(text);try{await fn(()=>l!==lauf)}catch(e){if(l===lauf)status(e.message,true)}}

async function geo(q){
  const j=await hole("https://nominatim.openstreetmap.org/search",{q,format:"jsonv2",addressdetails:1,countrycodes:"de",limit:5},"json");
  return j.map(e=>({lat:+e.lat,lon:+e.lon,name:e.display_name,haus:!!e.address?.house_number,land:{"DE-NW":"NW","DE-NI":"NI"}[e.address?.["ISO3166-2-lvl4"]],
    gemeinde:e.address?.city||e.address?.town||e.address?.village||e.address?.municipality})).filter(e=>e.land);
}
// Straßenendung abschneiden: das Kataster schreibt mal „straße“, mal „str.“
const strKern=s=>s.trim().replace(/\s*\d+\s*[a-z]?$/i,"").replace(/(str)(aße|asse|\.)?$/i,"$1");

async function sucheFlaeche(){
  const eingabe=$("ort").value.trim(),qm=Math.round(+$("qm").value)||0,tol=Math.min(25,Math.max(0,Math.round(+$("tol").value)||0)),str=strKern($("str").value);
  if(!qm&&!str)return status("Bitte Fläche oder Straße angeben, sonst sind es zu viele Treffer.",true);
  sicht("liste");$("liste").innerHTML="";umrisse.clearLayers();
  await starte("Suche im Kataster … das dauert meist 5 bis 15 Sekunden.",async alt=>{
    let land=$("land").value,gem=eingabe,hinweis="";
    if(!land){
      const g=(await geo(eingabe))[0];if(alt())return;
      if(!g)throw Error(`„${eingabe}“ in NRW oder Niedersachsen nicht gefunden. Schreibweise prüfen oder Bundesland wählen.`);
      land=g.land;if(g.gemeinde&&g.gemeinde!==eingabe){gem=g.gemeinde;hinweis=` (${eingabe} liegt in ${gem})`}
    }
    const basis=[eq("gemeinde",gem)];if(str)basis.push(like("lagebeztxt",str));
    let filter=[basis];
    if(qm){ // „Between“ ist beim NRW-Dienst defekt -> Oder-Kette in Paketen
      const w=[];for(let m=Math.max(1,qm-tol);m<=qm+tol;m++)w.push(m);
      filter=[];for(let i=0;i<w.length;i+=10)filter.push([...basis,oder(w.slice(i,i+10).flatMap(m=>land==="NW"?[eq("flaeche",m),eq("flaeche",m+".00")]:[eq("flaeche",m)]))]);
    }
    const r=await parallel(filter.map(f=>()=>wfs(land,{FILTER:`<fes:Filter ${FES}><fes:And>${f.join("")}</fes:And></fes:Filter>`})));if(alt())return;
    const voll=r.some(a=>a.length>=MAX);
    treffer=[...new Map(r.flat().map(f=>[f.flstkennz,f])).values()];
    treffer.sort((a,b)=>a.verkehr-b.verkehr||(qm?Math.abs(a.flaeche-qm)-Math.abs(b.flaeche-qm):0)||(a.lagebeztxt||"").localeCompare(b.lagebeztxt||"","de",{numeric:true}));
    for(const f of treffer)f.abw=qm?f.flaeche-qm:null;
    if(!treffer.length)return status(`Kein Flurstück gefunden in ${gem}, ${LANDNAME[land]}${hinweis}. Toleranz erhöhen oder ohne Straße suchen. Frisch geteilte Grundstücke fehlen oft noch.`);
    status(`${treffer.length} Treffer in ${gem}${hinweis}`+(voll?" – Liste ist unvollständig, bitte Straße oder Fläche eingrenzen.":""));
    zeigeListe();
  });
}
function zeigeListe(){
  sicht("liste");$("liste").innerHTML="";
  treffer.slice(0,100).forEach(f=>{const b=document.createElement("button");b.className="treffer";
    b.innerHTML=skizze(f)+`<span><b>${esc(f.lagebeztxt||"ohne Lagebezeichnung")}</b><br>${zahl(f.flaeche)} m²${f.abw!=null?` <small>(${f.abw>0?"+":f.abw<0?"−":"±"}${zahl(Math.abs(f.abw))} m²)</small>`:""}<br><small>${esc(f.gemarkung)}, Flur ${esc(+f.flur||f.flur)}, Flst. ${esc(f.nr)}${f.verkehr?" · Verkehrsfläche":""}</small></span>`;
    b.onclick=()=>zeigeDetail(f);$("liste").append(b)});
  if(treffer.length>100)$("liste").insertAdjacentHTML("beforeend",'<p class="klein">Die ersten 100 Treffer werden gezeigt.</p>');
  zeichne(treffer.slice(0,100));
}
async function amPunkt(lat,lon,vor=""){
  const [x,y]=UTM.hin(lat,lon),bb={BBOX:`${x-1},${y-1},${x+1},${y+1},urn:ogc:def:crs:EPSG::25832`,COUNT:10};
  const lae=["NW","NI"].filter(l=>(l==="NW"?BN:BI).contains([lat,lon]));
  if(!lae.length)throw Error("Der Punkt liegt außerhalb von NRW und Niedersachsen.");
  const r=await Promise.allSettled(lae.map(l=>wfs(l,bb))),f=r.flatMap(a=>a.value||[]).find(f=>drin(x,y,f.poly));
  if(f)return {f,vor};
  const e=r.find(a=>a.status==="rejected");throw e?e.reason:Error("An diesem Punkt wurde kein Flurstück gefunden.");
}
const punkt=(lat,lon,vor)=>starte("Flurstück wird abgefragt …",async alt=>{const r=await amPunkt(lat,lon);if(!alt())zeigeDetail(r.f,vor)});
karte.on("click",e=>karte.getZoom()<16?status("Bitte näher heranzoomen, dann antippen."):punkt(e.latlng.lat,e.latlng.lng));

$("fFlaeche").onsubmit=e=>{e.preventDefault();document.activeElement.blur();sucheFlaeche()};
$("fAdresse").onsubmit=e=>{e.preventDefault();document.activeElement.blur();
  starte("Adresse wird gesucht …",async alt=>{const g=(await geo($("adr").value))[0];if(alt())return;if(!g)throw Error("Adresse in NRW oder Niedersachsen nicht gefunden.");
    if(!g.haus){karte.setView([g.lat,g.lon],18);return status("Hausnummer nicht gefunden, nur die Straße. Bitte das Grundstück in der Karte antippen.",true)}
    const r=await amPunkt(g.lat,g.lon);if(alt())return;
    const hn=($("adr").value.match(/\s(\d+\s?[a-z]?)\s*(,|$)/i)||[])[1]?.replace(/\s/g,"").toLowerCase();
    const passt=!hn||(r.f.lagebeztxt||"").toLowerCase().replace(/(\d)\s+([a-z])\b/g,"$1$2").split(/[^a-z0-9äöüß]+/).includes(hn);
    zeigeDetail(r.f,passt?"":`Im Kataster steht für dieses Flurstück nicht die Hausnummer ${hn}. Bitte Lage in der Karte prüfen und ggf. das richtige Grundstück antippen.`)})};
$("gps").onclick=()=>{if(!navigator.geolocation)return status("Standort wird von diesem Gerät nicht unterstützt.",true);
  status("Standort wird ermittelt …");const l=++lauf;
  navigator.geolocation.getCurrentPosition(p=>{if(l!==lauf)return;const c=p.coords;ort?.remove();ort=L.circle([c.latitude,c.longitude],{radius:c.accuracy,color:"#1769c2",weight:2,fillOpacity:.12,interactive:false}).addTo(karte);
    punkt(c.latitude,c.longitude,`Standort auf ±${Math.round(c.accuracy)} m genau (blauer Kreis). Falls es das Nachbargrundstück ist: das richtige antippen.`)},
    e=>l===lauf&&status(e.code===1?"Standortfreigabe fehlt. Bitte in den Browser-Einstellungen erlauben.":"Standort konnte nicht ermittelt werden.",true),{enableHighAccuracy:true,timeout:20000})};
document.querySelectorAll("[data-art]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-art]").forEach(c=>c.setAttribute("aria-pressed",c===b));$("fFlaeche").hidden=b.dataset.art!=="flaeche";$("fAdresse").hidden=b.dataset.art!=="adresse"});

// ---------- Bodenrichtwert, B-Plan, Altlasten ----------
const info=(url,l,x,y)=>hole(url,{SERVICE:"WMS",VERSION:"1.3.0",REQUEST:"GetFeatureInfo",LAYERS:l,QUERY_LAYERS:l,STYLES:"",CRS:"EPSG:25832",BBOX:`${x-5},${y-5},${x+5},${y+5}`,WIDTH:11,HEIGHT:11,I:5,J:5,INFO_FORMAT:"text/xml",FORMAT:"image/png"});
async function brw(f){
  if(f.land==="NI"){
    for(const l of ["Bauland","Landwirtschaft"]){
      const d=new DOMParser().parseFromString(await info(NI+"/boris_wms",l,f.x,f.y),"text/xml");
      const r=[...d.getElementsByTagNameNS("*","BR_BodenrichtwertZonal")].map(e=>{const g=t=>e.getElementsByTagNameNS("*",t)[0]?.textContent.trim()||"";return {wert:g("bodenrichtwert"),stichtag:g("stichtag"),art:l,nutzung:g("art"),entw:g("entwicklungszustand"),zone:g("bodenrichtwertNummer"),gfz:g("wertigeGeschossflaechenzahl"),fl:g("flaeche")}}).filter(r=>r.wert);
      if(r.length)return r;
    }return [];
  }
  const LAY={20:"Wohnbau 1–2-geschossig",17:"Wohnbau mehrgeschossig",14:"Gewerbe/Industrie/Sonder",2:"Sonstige Flächen",5:"Außenbereich",8:"Landwirtschaft",11:"Forst"};
  const r=await parallel(Object.entries(LAY).map(([i,art])=>async()=>[...(await info(NW+"/boris/wms_nw_brw",i,f.x,f.y)).matchAll(/<FIELDS ([^>]*)\/>/g)].map(m=>{
    const a=Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map(q=>[q[1],q[2].trim()]));return {wert:a.BRW,stichtag:a.STAG,art,nutzung:a.NUTA,entw:a.ENTW,zone:a.BRWZNR,gfz:a.GFZ,grz:a.GRZ,gesch:a.BAUW||a.GEZ,fl:a.FLAE,tiefe:a.GTIE}}).filter(q=>q.wert)));
  return r.flat();
}
const steinfurt=f=>f.land==="NW"&&((f.gmdschl||"").startsWith("05566")||/Steinfurt/.test(f.kreis||""));
async function bplan(f){
  const {x,y}=f,j=await hole(KST+"/OpenData/OpenData_Bauen_und_Wohnen/MapServer/identify",{geometry:`${x},${y}`,geometryType:"esriGeometryPoint",sr:25832,layers:"all",tolerance:2,mapExtent:[x-200,y-200,x+200,y+200].join(),imageDisplay:"400,400,96",returnGeometry:false,f:"json"},"json");
  if(j.error)throw Error(j.error.message);return (j.results||[]).map(r=>({layer:r.layerName,...r.attributes}));
}
async function altlasten(f){
  const R=250,{x,y}=f,r=await parallel([[7,"Altlast"],[4,"Bergaufsicht"],[1,"Deponie"]].map(([i,art])=>async()=>{
    const j=await hole(`${KST}/Umwelt/Umwelt_Altlasten_Deponien/MapServer/${i}/query`,{geometry:[x-R,y-R,x+R,y+R].join(),geometryType:"esriGeometryEnvelope",inSR:25832,outSR:25832,spatialRel:"esriSpatialRelIntersects",outFields:"*",returnGeometry:true,f:"json"},"json");
    if(j.error)throw Error(j.error.message);
    return (j.features||[]).filter(q=>q.geometry).map(q=>({art,nr:q.attributes.LFD_NR_||q.attributes.ALTLAST_NR||"",was:q.attributes.art_der_flaeche_falbo||q.attributes.NAME||"",d:Math.round(Math.hypot(q.geometry.x-x,q.geometry.y-y)),auf:drin(q.geometry.x,q.geometry.y,f.poly)}))}));
  return r.flat().filter(a=>a.d<=R||a.auf).sort((a,b)=>b.auf-a.auf||a.d-b.d);
}

// ---------- Detail ----------
const titel=f=>`${f.lagebeztxt||"Flurstück "+f.nr}, ${f.gemeinde||""}`;
const datum=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)/.exec(s||"");return m?`${m[3]}.${m[2]}.${m[1]}`:s||"–"};
function zeigeDetail(f,hinweis=""){
  lauf++;aktuell=f;status("");sicht("detail");zeichne([f],true);
  const [lat,lon]=UTM.her(f.x,f.y),ll=lat.toFixed(6)+","+lon.toFixed(6),m=merk().find(q=>q.id===f.flstkennz);
  const L1=(u,t)=>`<a class="btn" target="_blank" rel="noopener" href="${esc(u)}">${t}</a>`;
  $("detail").innerHTML=`<button id="zur" class="nodruck">‹ Zurück</button>
  ${hinweis?`<p class="warn">${esc(hinweis)}</p>`:""}
  <h2 style="margin-top:14px">${esc(titel(f))}</h2><div class="zahl">${zahl(f.flaeche)} m²</div>
  <dl><dt>Gemarkung</dt><dd>${esc(f.gemarkung)}</dd><dt>Flur / Flurstück</dt><dd>${esc(+f.flur||f.flur)} / ${esc(f.nr)}</dd><dt>Kennzeichen</dt><dd>${esc(f.flstkennz)}</dd><dt>Nutzung</dt><dd>${esc((f.tntxt||"–").replace(/\(\w+:null\)/g,"").replace(/\(\w+:/g," (").replace(/;(\d+)/g,": $1 m²").replace(/\|/g,", "))}</dd><dt>Datenstand</dt><dd>${esc(datum(f.aktualit))}</dd><dt>UTM32</dt><dd>${f.x.toFixed(1)} / ${f.y.toFixed(1)}</dd></dl>
  <h3>Bodenrichtwert</h3><div id="dBrw" class="klein">wird geladen …</div>
  <h3>Bebauungsplan</h3><div id="dBp" class="klein"></div>
  <h3>Altlasten, 250 m Umkreis</h3><div id="dAl" class="klein"></div>
  <h3 class="nodruck">Ansehen</h3><div class="reihe nodruck">${L1("https://www.google.com/maps/search/?api=1&query="+ll,"Google Maps")}${L1("https://www.google.com/maps/@?api=1&map_action=pano&viewpoint="+ll,"Street View")}${f.land==="NW"?L1(`https://www.tim-online.nrw.de/tim-online2/?center=${f.x.toFixed(0)},${f.y.toFixed(0)}&scale=1000&bg=dop`,"TIM-online"):""}</div>
  <h3 class="nodruck">Merken</h3><div class="nodruck"><label for="proj" style="margin-top:0">Projektnummer (optional)</label><input id="proj" placeholder="z. B. 26-3073" value="${esc(m?.proj)}"><label for="notiz">Notiz</label><textarea id="notiz" rows="2">${esc(m?.notiz)}</textarea><button id="merken" style="margin-top:8px;width:100%">${m?"Änderung speichern":"Auf die Merkliste"}</button></div>
  <h3 class="nodruck">Weitergeben</h3><div class="reihe nodruck"><button id="teilen">Teilen</button><button id="druck">Drucken / PDF</button></div>
  <button id="auftrag" class="haupt nodruck">Auftrag für Claude-Steckbrief kopieren</button>`;
  f.texte={};
  $("zur").onclick=()=>{aktuell=null;lauf++;status("");if(treffer.length)zeigeListe();else{sicht("liste");umrisse.clearLayers()}};
  $("druck").onclick=()=>window.print();
  $("teilen").onclick=async()=>{const t=text(f,ll);if(navigator.share)try{return await navigator.share({title:titel(f),text:t})}catch(e){if(e.name==="AbortError")return}kopiere(t)};
  $("auftrag").onclick=()=>kopiere(`Erstelle mit dem Skill igf-grundstuecks-steckbrief einen Grundstücks-Steckbrief als PDF.\n${text(f,ll)}\nAufruf über Koordinate: --xy ${f.x.toFixed(1)} ${f.y.toFixed(1)}`);
  $("merken").onclick=()=>{const p=$("proj").value.trim();if(p&&!/^\d{2}-\d{3,4}$/.test(p))return melde("merken","Projektnummer bitte wie 26-3073");
    const a=merk().filter(q=>q.id!==f.flstkennz);const [la,lo]=UTM.her(f.x,f.y);a.unshift({id:f.flstkennz,titel:titel(f),fl:f.flaeche,lat:la,lon:lo,proj:p,notiz:$("notiz").value.trim()});melde("merken",speicher(a)?"Gespeichert":"Speichern nicht möglich")};
  lade("dBrw",f,brw,r=>{f.texte.brw=r.map(b=>`${zahl(b.wert,2)} €/m² (${b.art}, Stichtag ${datum(b.stichtag)})`).join("; ");
    return r.length?r.map(b=>`<div class="block"><b style="font-size:20px">${zahl(b.wert,2)} €/m²</b><br>${esc([b.art,b.nutzung,b.entw].filter(Boolean).join(", "))}<br><span class="klein">Stichtag ${esc(datum(b.stichtag))}, Zone ${esc(b.zone||"–")}${b.gfz?", GFZ "+esc(b.gfz):""}${b.grz?", GRZ "+esc(b.grz):""}${b.gesch?", "+esc(b.gesch):""}${b.fl?", Richtgröße "+esc(b.fl)+" m²":""}${b.tiefe?", Tiefe "+esc(b.tiefe)+" m":""}</span></div>`).join("")+'<p class="klein">Zonenwert, kein Verkehrswert.</p>':"Kein Bodenrichtwert an diesem Punkt."});
  if(steinfurt(f)){
    lade("dBp",f,bplan,r=>{f.texte.bp=r.map(b=>[b.NUMMER,b.NAME].filter(v=>v&&v!=="Null").join(" ")).join("; ");return r.length?r.map(b=>{const w=v=>v&&v!=="Null"?v:"";return `<div class="block"><b>${esc([w(b.NUMMER),w(b.NAME)].filter(Boolean).join(" ")||b.layer)}</b><br><span class="klein">${esc([b.layer,w(b.ORT),w(b.STAND)].filter(Boolean).join(", "))}</span>${web(b.Hyperlink)?`<br><a target="_blank" rel="noopener" href="${esc(b.Hyperlink)}">Plan öffnen</a>`:""}</div>`}).join(""):"Kein Eintrag beim Kreis Steinfurt. Das heißt nicht sicher, dass kein B-Plan gilt; bei der Gemeinde prüfen."});
    lade("dAl",f,altlasten,r=>r.length?r.slice(0,8).map(a=>`<div class="${a.auf?"warn":"block"}"><b>${a.auf?"Auf dem Flurstück":a.d+" m entfernt"}</b>: ${esc([a.art,a.nr,a.was].filter(Boolean).join(", "))}</div>`).join(""):"Kein Eintrag im öffentlichen Kataster. Das ersetzt keine Auskunft der Bodenschutzbehörde.");
  }else{
    $("dBp").innerHTML=f.land==="NW"?'In der App nur für den Kreis Steinfurt. <a target="_blank" rel="noopener" href="https://www.bauleitplanung.nrw.de/">Bauleitplanung NRW öffnen</a>':"In der App für Niedersachsen nicht abrufbar. Im Landkreis Osnabrück liefert ihn der Claude-Steckbrief.";
    $("dAl").textContent="In der App nur für den Kreis Steinfurt.";
  }
  scrollTo({top:0});
}
async function lade(id,f,fn,bau){const el=$(id);el.textContent="wird geladen …";let h;try{h=bau(await fn(f))}catch(e){h=`<span style="color:#a02417">Nicht abrufbar: ${esc(e.message)}</span>`}if(aktuell===f&&el.isConnected){el.innerHTML=h;el.classList.toggle("klein",!h.includes("class=\"block"))}}
function text(f,ll){return [titel(f),`Fläche ${zahl(f.flaeche)} m²`,`Gemarkung ${f.gemarkung}, Flur ${+f.flur||f.flur}, Flurstück ${f.nr}`,f.texte.brw&&"Bodenrichtwert: "+f.texte.brw,f.texte.bp&&"B-Plan: "+f.texte.bp,"Karte: https://www.google.com/maps/search/?api=1&query="+ll].filter(Boolean).join("\n")}
function melde(id,t){const b=$(id);b.dataset.t??=b.textContent;b.textContent=t;setTimeout(()=>b.textContent=b.dataset.t,2200)}
async function kopiere(t){const id=t.startsWith("Erstelle")?"auftrag":"teilen";try{await navigator.clipboard.writeText(t);melde(id,"Kopiert")}catch{melde(id,"Kopieren nicht möglich")}}

// ---------- Merkliste (nur auf diesem Gerät) ----------
const MK="igf-flst-merkliste";
const merk=()=>{try{return JSON.parse(localStorage.getItem(MK))||[]}catch{return []}};
const speicher=a=>{try{localStorage.setItem(MK,JSON.stringify(a));return true}catch{return false}};
function zeigeMerk(){
  lauf++;aktuell=null;status("");sicht("merk");const a=merk();
  $("merk").innerHTML=`<h2>Merkliste</h2><p class="klein">Liegt nur auf diesem Handy.</p>`+(a.length?"":"<p>Noch leer. Ein Flurstück öffnen und „Auf die Merkliste“ tippen.</p>");
  a.forEach(m=>{const d=document.createElement("div");d.className="block";d.innerHTML=`<b>${esc([m.proj,m.titel].filter(Boolean).join(" "))}</b><br>${zahl(m.fl)} m²${m.notiz?`<br><span class="klein">${esc(m.notiz)}</span>`:""}<div class="reihe" style="margin-top:8px"><button>Öffnen</button><button>Entfernen</button></div>`;
    const [o,e]=d.querySelectorAll("button");o.onclick=()=>punkt(m.lat,m.lon);
    e.onclick=()=>{if(e.dataset.s){speicher(merk().filter(q=>q.id!==m.id));zeigeMerk()}else{e.dataset.s=1;e.textContent="Wirklich entfernen?"}};$("merk").append(d)});
}
$("merkBtn").onclick=()=>$("merk").hidden?zeigeMerk():(status(""),treffer.length?zeigeListe():sicht("liste"));
if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("sw.js");
