'use strict';
// Local supplier profiles only. Never place confidential rates in public app files.
const refMetals=[['au','Gold (Au)'],['ag','Silber (Ag)'],['pt','Platin (Pt)'],['pd','Palladium (Pd)']];
const refModelTypes={gold:{label:'Feingold 999,9',metals:['au']},silver:{label:'Silber',metals:['ag']},two:{label:'2-Stoff · Au + Ag',metals:['au','ag']},four:{label:'4-Stoff · Au + Ag + Pt + Pd',metals:['au','ag','pt','pd']}};
const refNum=(v,max=Infinity)=>{if(v===null||v===undefined||String(v).trim()==='')return null;const n=Number(String(v).trim().replace(',','.'));if(!Number.isFinite(n)||n<0||n>max)throw Error('Bitte gültige, nichtnegative Zahlen eingeben.');return n};
const refFmt=(v,d=2)=>v==null?'Offen':Number(v).toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
const refEuro=v=>v==null?'Offen':euro(v);
let refEditId=null;const refCalcDraft={};
function refField(parent,label,name,value=null,opts={}){const l=el('label',label),n=el('input');n.name=name;n.type='number';n.step=opts.step||'0.01';n.min='0';if(opts.max!=null)n.max=String(opts.max);n.inputMode='decimal';n.value=value??'';n.placeholder='Offen';l.append(n);parent.append(l);return n}
function refSelect(parent,label,name,options,value){let l=el('label',label),n=el('select');n.name=name;for(const [v,t] of options)n.add(new Option(t,v));n.value=value;l.append(n);parent.append(l);return n}
function refLine(parent,label,value){let r=el('div',null,'ref-row');r.append(el('span',label),el('strong',value));parent.append(r)}
function refSave(next){return saveState(rows,cats,docs,lastBackup,next)}
function refFindModel(profile,kind){return (profile?.models||[]).find(m=>m.kind===kind)}
function closeRefEditor(){$('refineryEditor').hidden=true;refEditId=null;$('refineryForm').reset();$('refineryEditorStatus').textContent=''}
function openRefEditor(profile=null){
  refEditId=profile?.id||null;const f=$('refineryForm');f.reset();
  f.elements.provider.value=profile?.name||'';f.elements.offerDate.value=profile?.date||today();f.elements.status.value=profile?.status||'draft';f.elements.notes.value=profile?.notes||'';
  $('refineryEditorTitle').textContent=profile?'Konditionen bearbeiten':'Anbieter hinzufügen';
  $('refineryAttached').textContent=profile?.offer?'Vorhanden: '+profile.offer.filename+' (bleibt erhalten, falls keine neue Datei gewählt wird)':'Kein Originalangebot hinterlegt.';
  $('refineryDiscounts').replaceChildren();for(const [k,n] of refMetals)refField($('refineryDiscounts'),n+' (€/g)','discount_'+k,profile?.discounts?.[k],{step:'0.001'});
  $('refineryModels').replaceChildren();
  for(const [kind,config] of Object.entries(refModelTypes)){const m=refFindModel(profile,kind),d=el('details',null,'ref-model'),head=el('summary',config.label);d.append(head);d.open=!!m||(!profile&&kind==='two');
    let enable=el('label',null,'check'),ck=el('input');ck.type='checkbox';ck.name='enabled_'+kind;ck.checked=!!m||(!profile&&kind==='two');enable.append(ck,document.createTextNode(' Modell anbieten / verwenden'));d.append(enable);
    const g=el('div',null,'grid ref-smallgrid');refField(g,'Analysepauschale (€)',kind+'_analysis',m?.analysis);refField(g,'Aufarbeitung (€/kg)',kind+'_processing',m?.processing);refField(g,'Mindestgewicht (g)',kind+'_minimum',m?.minimum,{step:'0.001'});refField(g,'Mindermengenpauschale (€)',kind+'_smallFee',m?.smallFee);refSelect(g,'Unter Mindestgewicht',kind+'_minimumPolicy',[['check','Noch zu klären'],['surcharge','Pauschale berechnen'],['reject','Keine Annahme']],m?.minimumPolicy||'check');
    d.append(g,el('h4','Vergütungsquote (%)'));const q=el('div',null,'grid ref-smallgrid');for(const [k,n] of refMetals)if(config.metals.includes(k))refField(q,n,kind+'_quote_'+k,m?.quotes?.[k],{max:100,step:'0.001'});d.append(q);
    const toggle=()=>{for(const n of [...g.querySelectorAll('input,select'),...q.querySelectorAll('input')])n.disabled=!ck.checked};ck.addEventListener('change',toggle);toggle();$('refineryModels').append(d)
  }
  $('refineryEditor').hidden=false;$('refineryEditorStatus').textContent='';$('refineryEditor').scrollIntoView?.({behavior:'smooth',block:'start'})
}
$('refineryNew').onclick=()=>openRefEditor();
$('refineryCancel').onclick=closeRefEditor;
$('refineryForm').onsubmit=async e=>{
  e.preventDefault();const f=e.currentTarget,previous=refEditId?refiners.find(r=>r.id===refEditId):null;
  if(!ready||writing)return notify('Speicher noch nicht bereit.');$('refinerySave').disabled=true;
  try{
    const v=n=>f.elements[n]?.value??'',num=(n,max)=>refNum(v(n),max),discounts=Object.fromEntries(refMetals.map(([k])=>[k,num('discount_'+k)])),models=[];
    for(const [kind,config] of Object.entries(refModelTypes))if(f.elements['enabled_'+kind].checked){const min=num(kind+'_minimum'),smallFee=num(kind+'_smallFee'),mode=v(kind+'_minimumPolicy');if(mode==='surcharge'&&(min===null||smallFee===null))throw Error('Für eine Mindermengenberechnung bitte Mindestgewicht und Pauschale angeben.');models.push({kind,analysis:num(kind+'_analysis'),processing:num(kind+'_processing'),minimum:min,smallFee,minimumPolicy:mode,quotes:Object.fromEntries(refMetals.map(([k])=>[k,config.metals.includes(k)?num(kind+'_quote_'+k,100):null]))})}
    if(!models.length)throw Error('Bitte mindestens ein Vergütungsmodell aktivieren.');
    let offer=previous?.offer||null;const file=f.elements.offerFile.files[0];if(file){if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')throw Error('Bitte ein PDF auswählen.');let first=new TextDecoder().decode(await file.slice(0,1024).arrayBuffer());if(!first.includes('%PDF-'))throw Error('Nicht als PDF erkannt.');offer={filename:file.name,data:await fileData(new Blob([file],{type:'application/pdf'}))}}
    const r={id:previous?.id||idFor('scheideanstalt'),name:v('provider').trim(),date:v('offerDate'),status:v('status'),notes:v('notes').trim(),discounts,models,offer};
    if(!validRefinery(r))throw Error('Bitte Angaben prüfen.');
    await refSave(previous?refiners.map(x=>x.id===previous.id?r:x):[...refiners,r]);closeRefEditor();renderRefineryList();storageStatus();notify('Konditionen lokal gespeichert.')
  }catch(err){$('refineryEditorStatus').textContent=err?.message||'Speichern fehlgeschlagen.'}finally{$('refinerySave').disabled=false}
};
$('refineryImportBtn').onclick=()=>$('refineryImport').click();
$('refineryImport').onchange=async e=>{
  try{const file=e.target.files[0];if(!file)return;if(!ready||writing)throw Error('Speicher noch nicht bereit.');const data=JSON.parse(await file.text());if(data?.type!=='refinery-profiles'||!Array.isArray(data.refiners)||!data.refiners.length||!data.refiners.every(validRefinery))throw Error('Ungültige Konditionendatei.');const ids=new Set(refiners.map(x=>x.id));let incoming=[];for(const r of data.refiners)if(!ids.has(r.id)){incoming.push(r);ids.add(r.id)}if(!incoming.length)return notify('Diese Profile sind bereits vorhanden.');if(!confirm(incoming.length+' Kondition(en) auf diesem Gerät speichern? Vorhandene Profile bleiben unverändert.'))return;await refSave([...refiners,...incoming]);renderRefineryList();storageStatus();notify(incoming.length+' Profil(e) importiert.')}catch(err){alert(err?.message||'Import fehlgeschlagen.')}finally{e.target.value=''}
};
function renderRefineryList(){
  const root=$('refineryList');root.replaceChildren();
  if(!refiners.length)root.append(el('p','Noch keine Konditionen gespeichert. Importiere deine private Konditionendatei oder füge einen Anbieter hinzu.','empty'));
  for(const r of refiners){
    const c=el('article',null,'ref-card'),top=el('div',null,'ref-heading');top.append(el('h3',r.name),el('span',r.status==='confirmed'?'Bestätigt':'Zu prüfen','ref-tag'+(r.status==='confirmed'?' ref-ok':'')));c.append(top,el('p',r.date?'Angebotsstand: '+fmtDate(r.date):'Angebotsdatum offen','muted'));
    if(r.notes)c.append(el('p',r.notes,'ref-notes'));
    const discounts=el('div',null,'ref-discounts');for(const [k,n] of refMetals){const a=el('div');a.append(el('small',n),el('strong',r.discounts[k]==null?'Offen':'−'+refFmt(r.discounts[k],Math.abs(r.discounts[k]*100-Math.round(r.discounts[k]*100))>1e-8?3:2)+' €/g'));discounts.append(a)}c.append(discounts);
    for(const m of r.models){const d=el('details',null,'ref-model');d.append(el('summary',refModelTypes[m.kind].label));const a=el('div',null,'ref-fields');refLine(a,'Analysegebühr',refEuro(m.analysis));refLine(a,'Aufarbeitung',m.processing==null?'Offen':euro(m.processing)+' / kg');refLine(a,'Mindestgewicht',m.minimum==null?'Offen':refFmt(m.minimum,0)+' g');refLine(a,'Mindermengenpauschale',refEuro(m.smallFee));refLine(a,'Unter Mindestgewicht',({check:'Zu klären',surcharge:'Pauschale',reject:'Keine Annahme'})[m.minimumPolicy]);for(const [k,n] of refMetals)if(refModelTypes[m.kind].metals.includes(k))refLine(a,'Vergütung '+n,m.quotes[k]==null?'Offen':refFmt(m.quotes[k],2)+' %');d.append(a);c.append(d)}
    const a=el('div',null,'actions');a.append(button('Bearbeiten',()=>openRefEditor(r)));if(r.offer)a.append(button('Originalangebot öffnen',()=>openViewer(r.offer),'primary'),button('PDF herunterladen',()=>downloadRecord(r.offer)));
    a.append(button('Löschen',async()=>{if(!confirm('Dieses Konditionsprofil wirklich löschen? Andere Belege bleiben erhalten.'))return;try{await refSave(refiners.filter(x=>x.id!==r.id));if(refEditId===r.id)closeRefEditor();renderRefineryList();storageStatus();notify('Profil gelöscht.')}catch{alert('Löschen fehlgeschlagen.')}},'danger'));c.append(a);root.append(c)
  }
  renderRefCalc()
}
// The calculation returns separate fees and metal settlement; no tax advice or automatic live prices.
function calculateRefinery(profile,model,input){
  const metals=refModelTypes[model.kind].metals,grams=input.gross;
  if(!(Number.isFinite(grams)&&grams>0))throw Error('Bitte ein Gesamtgewicht größer als 0 eingeben.');
  const used=metals.map(k=>({k,fineness:input.fineness[k]??0,spot:input.spot[k]??null}));
  if(used.some(x=>!Number.isFinite(x.fineness)||x.fineness<0||x.fineness>1000)||used.reduce((s,x)=>s+x.fineness,0)>1000+1e-8)throw Error('Die Summe der Feinheiten darf 1.000 ‰ nicht überschreiten.');
  const warnings=[],blocking=[];let analysis=model.analysis,work=model.processing==null?null:grams*model.processing/1000,small=0;
  if(analysis==null||work==null)blocking.push('Analyse- oder Aufarbeitungskosten fehlen.');
  if(model.minimum==null)blocking.push('Mindestgewicht noch offen.');
  else if(grams<model.minimum){if(model.minimumPolicy==='reject')blocking.push('Mindestgewicht unterschritten: keine Annahme.');else if(model.minimumPolicy==='check')blocking.push('Mindestgewicht unterschritten: Abrechnung klären.');else if(model.smallFee==null)blocking.push('Mindermengenpauschale offen.');else small=model.smallFee;}
  const fees=analysis==null||work==null?null:analysis+work+small,parts=[];let value=0,creditedValue=0,discount=0,complete=used.some(x=>x.fineness>0),fineTotal=0;
  for(const item of used){let fine=grams*item.fineness/1000;if(fine===0)continue;fineTotal+=fine;let quote=model.quotes[item.k],disc=profile.discounts[item.k];if(item.spot==null||quote==null||disc==null||!Number.isFinite(item.spot)||item.spot<0){complete=false;parts.push({k:item.k,fine,credited:quote==null?null:fine*quote/100});continue}
    const credited=fine*quote/100,metalValue=fine*item.spot,creditedMetalValue=credited*item.spot,metalDiscount=(input.basis==='fine'?fine:credited)*disc;
    value+=metalValue;creditedValue+=creditedMetalValue;discount+=metalDiscount;parts.push({k:item.k,fine,credited,market:metalValue,creditedValue:creditedMetalValue,discount:metalDiscount})
  }
  if(!complete)warnings.push(fineTotal?'Spotpreis, Vergütungsquote oder Abschlag für mindestens ein Metall fehlt.':'Nur Gebührenvergleich: Für eine Auszahlungsschätzung Feinheiten und Spotpreise angeben.');
  if(profile.status!=='confirmed')warnings.push('Angebotswerte sind noch zu prüfen.');
  return {analysis,work,small,fees,blocking,warnings,parts,value:complete?value:null,creditedValue:complete?creditedValue:null,discount:complete?discount:null,payout:complete&&fees!==null&&!blocking.length?creditedValue-discount-fees:null,totalCost:complete&&fees!==null&&!blocking.length?value-(creditedValue-discount-fees):null}
}
function updateRefCalcFields(){
  const old=refCalcDraft;for(const [k] of refMetals)for(const prefix of ['refFine_','refSpot_']){let n=$(prefix+k);if(n)old[prefix+k]=n.value}
  const box=$('refCalcMetals');box.replaceChildren();let allowed=refModelTypes[$('refCalcModel').value].metals;
  for(const [k,n] of refMetals)if(allowed.includes(k)){let item=el('div',null,'ref-calc-metal');item.append(el('strong',n));let g=el('div',null,'grid ref-smallgrid');const a=refField(g,'Feinheit (‰)','refFine_'+k,old['refFine_'+k]??null,{max:1000,step:'0.001'});a.id=a.name;const b=refField(g,'Referenzpreis (€/g)','refSpot_'+k,old['refSpot_'+k]??null,{step:'0.0001'});b.id=b.name;item.append(g);box.append(item);a.addEventListener('input',renderRefCalc);b.addEventListener('input',renderRefCalc)}
  renderRefCalc()
}
function renderRefCalc(){
  const root=$('refCalcResults'),status=$('refCalcStatus');root.replaceChildren();status.textContent='';
  const kind=$('refCalcModel').value,config=refModelTypes[kind],matching=refiners.filter(r=>refFindModel(r,kind));
  if(!matching.length){status.textContent='Noch keine Anbieter mit diesem Vergütungsmodell hinterlegt.';return}
  if(!$('refCalcGross').value){status.textContent='Gesamtgewicht eingeben, um die Gebühren zu vergleichen.';return}
  try{const input={gross:refNum($('refCalcGross').value),fineness:Object.fromEntries(config.metals.map(k=>[k,refNum($('refFine_'+k)?.value,1000)])),spot:Object.fromEntries(config.metals.map(k=>[k,refNum($('refSpot_'+k)?.value)])),basis:$('refCalcBasis').value};
    for(const profile of matching){let m=refFindModel(profile,kind),r=calculateRefinery(profile,m,input),c=el('div',null,'ref-card');c.append(el('h3',profile.name));for(const part of r.parts){let name=refMetals.find(([k])=>k===part.k)[1];refLine(c,name+' · Fein / vergütet',refFmt(part.fine,3)+' g / '+(part.credited==null?'offen':refFmt(part.credited,3)+' g'))}
      refLine(c,'Analysegebühr',refEuro(r.analysis));refLine(c,'Aufarbeitung',refEuro(r.work));refLine(c,'Mindermengenpauschale',r.small?euro(r.small):r.blocking.some(t=>t.includes('Mindestgewicht')||t.includes('Mindermengen'))?'Noch offen / zu klären':euro(0));refLine(c,r.blocking.length?'Bekannte Gebühren (netto)':'Aufarbeitungskosten gesamt (netto)',refEuro(r.fees));
      if(r.value!==null){refLine(c,'Referenz-Metallwert',euro(r.value));refLine(c,'Wert nach Vergütungsquote',euro(r.creditedValue));refLine(c,'Spot-Abschläge',euro(r.discount))}
      if(r.payout!==null){let total=el('div',null,'ref-total');total.append(el('small','Geschätzter Auszahlungsbetrag (vor Steuern / Versand)'),el('strong',euro(r.payout)));c.append(total);refLine(c,'Gesamtabzüge gegenüber Referenzwert',euro(r.totalCost))}
      for(const warn of r.blocking)c.append(el('p',warn,'ref-warning'));for(const warn of r.warnings)c.append(el('p',warn,'muted'));root.append(c)
    }
  }catch(err){status.textContent=err?.message||'Bitte Eingaben prüfen.'}
}
$('refCalcModel').addEventListener('change',updateRefCalcFields);
$('refCalcGross').addEventListener('input',renderRefCalc);
$('refCalcBasis').addEventListener('change',renderRefCalc);
window.renderRefineryList=renderRefineryList;
updateRefCalcFields();renderRefineryList();
