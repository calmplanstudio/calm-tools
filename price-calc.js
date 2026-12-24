/* Calm Tools: what should I charge? Shared by the pricing calculator pages.
   Tax year 2026 to 2027. Sources: gov.uk/income-tax-rates, gov.uk/scottish-income-tax,
   gov.uk rates and allowances: National Insurance contributions, gov.uk/national-minimum-wage-rates.
   Change these figures every April. */
(function(root){
var TAX={PA:12570,TAPER:100000,C4LO:12570,C4HI:50270,C4:.06,C4TOP:.02,TA:1000,VAT:90000,
  ruk:[[37700,.20],[125140,.40],[Infinity,.45]],
  sco:[[3967,.19],[16956,.20],[31092,.21],[62430,.42],[125140,.45],[Infinity,.48]]};
function incomeTax(income,where){
  var pa=Math.max(0,TAX.PA-Math.max(0,income-TAX.TAPER)/2),t=0,lo=0,x=Math.max(0,income-pa);
  TAX[where].forEach(function(b){if(x>lo)t+=(Math.min(x,b[0])-lo)*b[1];lo=b[0];});
  return t;
}
/* Tax and Class 4 on this trade's takings. Uses the £1,000 trading allowance when it beats the costs. */
function result(takings,costs,other,where){
  var taxable=Math.max(0,takings-Math.max(costs,Math.min(TAX.TA,takings)));
  var it=incomeTax(other+taxable,where)-incomeTax(other,where);
  var c4=Math.max(0,Math.min(taxable,TAX.C4HI)-TAX.C4LO)*TAX.C4+Math.max(0,taxable-TAX.C4HI)*TAX.C4TOP;
  return {takings:takings,costs:costs,taxable:taxable,it:it,c4:c4,tax:it+c4,home:takings-costs-it-c4};
}
function takingsFor(home,costs,other,where){
  var lo=0,hi=5e6,i,m;
  for(i=0;i<80;i++){m=(lo+hi)/2;if(result(m,costs,other,where).home<home)lo=m;else hi=m;}
  return hi;
}
function up(n,step){return Math.ceil(n/step-1e-6)*step;}
/* s: home (£ a month), where, other (£ a year), costs (£ a year), hours, unpaid, days, off (weeks), gaps (%) */
function plan(s){
  var weeks=Math.max(0,52-s.off),paidWeek=Math.max(0,s.hours-s.unpaid)*(1-Math.min(100,s.gaps)/100),paidYear=paidWeek*weeks;
  if(paidYear<=0)return null;
  var exact=takingsFor(s.home*12,s.costs,s.other,s.where)/paidYear,rate=up(exact,.5),r=result(rate*paidYear,s.costs,s.other,s.where);
  r.exact=exact;r.rate=rate;r.weeks=weeks;r.paidWeek=paidWeek;r.paidYear=paidYear;r.workedYear=s.hours*weeks;
  r.dayHours=s.days>0?Math.max(0,s.hours-s.unpaid)/s.days:0;r.day=up(rate*r.dayHours,1);
  return r;
}
function jobPrice(rate,min,extra,at){return up(rate*min/60/Math.max(1,at||1)+extra,.5);}
var api={TAX:TAX,incomeTax:incomeTax,result:result,takingsFor:takingsFor,plan:plan,jobPrice:jobPrice,up:up};

/* k: kit id, n: kit name, c: cover, form: matching free page. costs: [label, amount, period], jobs: [name, minutes, products £, at once].
   Every number is an example for the visitor to change, not an average. */
var T={
cleaner:{l:"Cleaner",at:0,k:"x2NuK",n:"UK Cleaning Business Kit",c:"o_1kaiuenn4u6vt0m1e6e1rm3165c1f",form:["cleaning-checklist-template.html","Cleaning checklists"],hours:35,unpaid:8,days:5,
 tip:"Travel between clients is the big one. Three homes a day with 20 minutes between them is over 3 hours a week.",
 costs:[["Insurance",120,"y"],["Products, cloths and vacuum bags",25,"m"],["Car or travel",35,"w"],["Phone, software and adverts",30,"m"]],
 jobs:[["Regular clean, 2 hours",120,0],["Regular clean, 3 hours",180,0],["Deep clean, half a day",240,8],["End of tenancy clean, 1 bed flat",360,15]]},
groomer:{l:"Dog groomer",at:0,k:"ADRPw",n:"UK Dog Grooming Business Kit",c:"o_1kaiuocl4opa1i5acl1gi318n41f",form:["dog-grooming-consent-form.html","Dog grooming consent form"],hours:38,unpaid:9,days:5,
 tip:"Count table and bath time in the job minutes below. Unpaid hours are for laundry, cleaning down, messages and late collections.",
 costs:[["Rent, or power and water at home",250,"m"],["Insurance",180,"y"],["Shampoo, towels and cleaning",45,"m"],["Blades, sharpening and equipment",500,"y"],["Phone, booking app and adverts",35,"m"]],
 jobs:[["Full groom, small dog",90,2],["Full groom, medium dog",120,3],["Full groom, large or double coat",180,5],["Bath and tidy",60,2],["Nail clip",15,0]]},
walker:{l:"Dog walker or pet sitter",at:"Dogs",k:"H7eWC",n:"UK Dog Walker & Pet Sitter Business Kit",c:"o_1kaiulsko2hfl0f1ahk1mf91l31f",form:["dog-walking-contract-template.html","Dog walking contract"],hours:32,unpaid:5,days:5,
 tip:"Put pick-up and drop-off time inside each walk's minutes below. Unpaid hours are for messages, meet and greets, and cleaning the car.",
 costs:[["Insurance",140,"y"],["Car or van",55,"w"],["Leads, bags, towels and treats",15,"m"],["Phone, software and adverts",25,"m"]],
 jobs:[["Group walk, price per dog",105,0,4],["Solo walk, 1 hour",75,0,1],["Solo walk, 30 minutes",45,0,1],["Puppy or cat visit",35,0,1]]},
handyman:{home:2400,l:"Handyman",at:0,k:"hyY1S",n:"UK Handyman Business Kit",c:"o_1kaiu885u1v0e19b1tj51v7i7mo1f",form:["job-sheet-template.html","Job sheet with sign-off"],hours:42,unpaid:14,days:5,
 tip:"Quotes you don't win, trips to the merchant and driving between small jobs all count as unpaid hours.",
 costs:[["Insurance",220,"y"],["Van: fuel, insurance, tax and repairs",330,"m"],["Tools and fixings",60,"m"],["Phone, software and adverts",45,"m"],["Accountant",250,"y"]],
 jobs:[["Minimum call-out",60,0],["Two hours of odd jobs",120,5],["Half a day",210,10],["Flat-pack wardrobe",150,0],["Fit a TV bracket",75,4]]},
nails:{l:"Nail tech",at:0,k:"ZB1Np",n:"UK Nail Tech Business Kit",c:"o_1kaivo3rlr1saog18bp111o1n1e1f",form:["nail-consultation-form.html","Nail consultation form"],hours:35,unpaid:7,days:5,
 tip:"Unpaid hours are for setting up, cleaning down, stock orders, messages and content for social media.",
 costs:[["Rent a desk, or power at home",160,"m"],["Insurance",80,"y"],["Lamp, e-file and tools",250,"y"],["Training",200,"y"],["Phone, booking app and adverts",30,"m"]],
 jobs:[["Gel polish, hands",60,2.5],["Builder gel overlay",90,4],["Extensions, full set",150,7],["Infills",105,4.5],["Removal",30,1]]},
hair:{l:"Mobile hairdresser",at:0,k:"xRbC1",n:"UK Hairdresser Business Kit",c:"o_1kaivdrc51kv53reeiv159n6sj1f",form:["hair-colour-consent-form.html","Hair colour consent form"],hours:36,unpaid:9,days:5,
 tip:"Driving between clients is unpaid unless you price it in. Colour processing time still counts as job time if you can't see anyone else.",
 costs:[["Insurance",90,"y"],["Car or travel",45,"w"],["Scissors, dryers and tools",300,"y"],["Shampoo, towels and basics",30,"m"],["Phone, booking app and adverts",30,"m"]],
 jobs:[["Cut and blow-dry",60,1],["Dry cut",40,0],["Root colour",90,9],["Half head highlights",135,14],["Child's cut",30,0]]},
lash:{l:"Lash tech",at:0,k:"VAid0",n:"UK Lash Tech Business Kit",c:"o_1kaivlcgsilg15vvs1314hukh1f",form:["lash-extension-consent-form.html","Lash extension consent form"],hours:33,unpaid:7,days:5,
 tip:"Patch tests, aftercare messages and cleaning down are usually unpaid. Count them.",
 costs:[["Rent a room, or power at home",180,"m"],["Insurance",90,"y"],["Bed, lamp and tweezers",250,"y"],["Training",250,"y"],["Phone, booking app and adverts",30,"m"]],
 jobs:[["Classic full set",120,6],["Volume full set",165,8],["Infills",75,4],["Lash lift and tint",60,5],["Removal",30,1.5]]},
gardener:{l:"Gardener",at:0,k:"SusZb",n:"UK Gardener Business Kit",c:"o_1kaiu0co1u6g1a4b1pbvbjf1cur1f",form:["garden-maintenance-contract-template.html","Garden maintenance contract"],hours:40,unpaid:9,days:5,off:9,
 tip:"Winter counts. If you lose weeks to frost, rain or short days, add them to your weeks off so summer prices carry them.",
 costs:[["Insurance",160,"y"],["Van: fuel, insurance, tax and repairs",290,"m"],["Mower, trimmer and servicing",700,"y"],["Green waste tipping",40,"m"],["Phone and adverts",25,"m"]],
 jobs:[["Regular visit, 2 hours",120,0],["Mow a medium lawn",45,1],["Hedge cutting, half a day",210,5],["Garden clearance, full day",420,45]]},
window:{l:"Window cleaner",at:0,k:"nlvae",n:"UK Window Cleaner Business Kit",c:"o_1kaj0i01g5nf4qqef6116tr31a",form:["window-cleaning-round-sheet.html","Window cleaning round sheet"],hours:35,unpaid:9,days:5,off:7,
 tip:"Close houses make a round pay. Time spent driving, filling the tank and collecting money is unpaid.",
 costs:[["Insurance",120,"y"],["Van: fuel, insurance, tax and repairs",260,"m"],["Poles, brushes and hoses",350,"y"],["Water and filters",30,"m"],["Phone and software",20,"m"]],
 jobs:[["Terraced house",15,0],["Semi-detached",22,0],["Detached",35,0],["First clean, semi",45,0],["Gutter clear, semi",60,0]]},
car:{l:"Car valeter or detailer",at:0,k:"B9jzc",n:"UK Car Valeting Business Kit",c:"o_1kaiuaqk31f50chv1uniceb1mqt1f",form:["vehicle-damage-check-sheet.html","Vehicle damage check sheet"],hours:40,unpaid:11,days:5,off:7,
 tip:"Setting up, packing away and driving to the next car all take time. Put them in the job minutes or in unpaid hours, not both.",
 costs:[["Insurance",350,"y"],["Van: fuel, insurance, tax and repairs",290,"m"],["Machines and servicing",450,"y"],["Phone and adverts",40,"m"]],
 jobs:[["Exterior wash and wax",60,3],["Mini valet",90,5],["Full valet, medium car",210,10],["Interior deep clean",180,9]]},
painter:{home:2400,l:"Painter and decorator",at:0,k:"IgpdX",n:"UK Painter & Decorator Business Kit",c:"o_1k9t6gm6p1tgj1dehhpk1p6j15kb1f",form:["paint-calculator-uk.html","Paint calculator"],hours:42,unpaid:8,days:5,
 tip:"Site visits, quotes and trips for paint are unpaid. Put prep and drying time you can't fill into the job minutes.",
 costs:[["Insurance",200,"y"],["Van: fuel, insurance, tax and repairs",300,"m"],["Brushes, rollers, sheets and filler",50,"m"],["Phone and adverts",35,"m"],["Accountant",250,"y"]],
 jobs:[["Box room, walls and ceiling",420,35],["Double bedroom, walls and ceiling",660,55],["Gloss a door, both sides",75,4],["Hang wallpaper, one feature wall",210,5]]},
van:{home:2400,l:"Man and van",at:0,k:"RHAqW",n:"UK Man and Van Business Kit",c:"o_1ka31e2e1q0f1062lto1b7711bo1f",form:["man-and-van-volume-calculator.html","Man and van volume calculator"],hours:42,unpaid:15,days:5,
 tip:"Empty miles are the trap. Driving to the first address and home from the last one is unpaid unless your price covers it.",
 costs:[["Van insurance, hire and reward",140,"m"],["Goods in transit and public liability",300,"y"],["Fuel",75,"w"],["Repairs, MOT and road tax",1400,"y"],["Phone and adverts",60,"m"]],
 jobs:[["One hour, you and the van",60,0],["Single item delivery",75,0],["Small flat move, half a day",240,0],["House clearance, full day",480,90]]},
trainer:{l:"Personal trainer",at:"Clients",k:"ATvao",n:"UK Personal Trainer Business Kit",c:"o_1kaiu4dgepf8j3ndas14k1is81f",form:["personal-trainer-client-intake-form.html","PT client intake form"],hours:34,unpaid:10,days:5,
 tip:"Writing programmes, check-ins and gaps between sessions are unpaid. Count them all.",
 costs:[["Gym rent",350,"m"],["Insurance",90,"y"],["Equipment",200,"y"],["Courses and first aid",250,"y"],["App and adverts",45,"m"]],
 jobs:[["One to one, 60 minutes",60,0,1],["One to one, 30 minutes",30,0,1],["Pair, price each",60,0,2],["Small group, price each",60,0,5]]},
tutor:{l:"Tutor",at:"Students",k:"TyjwU",n:"UK Tutor Business Kit",c:"o_1kaiui8uqnm31t0kq0tkq3151l1f",form:["tutoring-contract-template-uk.html","Tutoring contract"],hours:26,unpaid:9,days:5,off:12,noVat:1,
 tip:"Planning, marking and travel are unpaid. If most pupils stop for the school holidays, add those weeks to your weeks off.",
 costs:[["Books, printing and resources",20,"m"],["Insurance",80,"y"],["Car or travel",20,"w"],["Software, phone and adverts",35,"m"]],
 jobs:[["One to one, 60 minutes",60,0,1],["One to one, 90 minutes",90,0,1],["Small group, price each",60,1,3],["Mock paper marked with feedback",45,1,1]]},
tattoo:{home:2400,l:"Tattoo artist",at:0,k:"Wfj0d",n:"UK Tattoo Artist Business Kit",c:"o_1kaivtvmh19u6scf1o8bqg11kt81f",form:["tattoo-consent-form.html","Tattoo consent form"],hours:38,unpaid:13,days:5,
 tip:"Drawing time is the hidden cost. Add it to the job minutes for custom work.",
 costs:[["Chair or studio rent",600,"m"],["Insurance",250,"y"],["Machines and power supplies",400,"y"],["Registration and training",150,"y"],["Phone, booking app and adverts",30,"m"]],
 jobs:[["Shop minimum, small flash",60,9],["Two hour piece",150,14],["Half day",240,18],["Full day",420,28]]},
photo:{home:2400,l:"Photographer",at:0,k:"r5zu3",n:"UK Photographer Business Kit",c:"o_1kaivquaq1bh31tus195h19b9179a1f",form:["photography-model-release-form.html","Model release form"],hours:38,unpaid:14,days:5,
 tip:"Put shooting and editing time in the job minutes. Unpaid hours are for enquiries, calls, albums, your website and admin.",
 costs:[["Insurance",220,"y"],["Cameras, lenses and repairs",1500,"y"],["Editing, gallery and storage software",45,"m"],["Car or travel",35,"w"],["Website and adverts",60,"m"]],
 jobs:[["Family session, shoot and edit",300,5],["Headshot, shoot and edit",120,0],["Wedding, shoot and edit",2100,40],["Product photos, half a day and edit",420,0]]},
baker:{l:"Home baker or cake maker",at:0,k:"izvVE",n:"UK Home Baker & Cake Business Kit",c:"o_1kac8jr051oochl7l6u1h4uc4d1f",kd:"A cake costing sheet that works out ingredients, price per slice and your real hourly rate, plus order forms, an allergen chart and labels.",form:["free-quote-template-uk.html","Free quote template"],hours:28,unpaid:7,days:4,
 tip:"Shopping, washing up and messages are real work. Put baking and decorating time in the job minutes.",
 costs:[["Insurance",80,"y"],["Extra gas, electric and water",35,"m"],["Tins, tools and equipment",250,"y"],["Food hygiene course and labels",60,"y"],["Phone and adverts",20,"m"]],
 jobs:[["Celebration cake, 8 inch",210,14],["Cupcakes, box of 12",105,7],["Brownies, tray of 12",50,8],["Two tier cake",420,32]]}
};
api.TRADES=T;
if(typeof module!=="undefined"&&module.exports){module.exports=api;return;}

/* ---------- page ---------- */
var box=document.getElementById("calc");if(!box)return;
var fixed=box.dataset.trade,cur=fixed||"cleaner",S;
if(!fixed){
  try{cur=localStorage.getItem("cpsRateTrade")||cur;}catch(e){}
  var q=(location.search.match(/[?&]trade=([a-z]+)/)||[])[1];if(q&&T[q])cur=q;if(!T[cur])cur="cleaner";
}
function $(id){return document.getElementById(id);}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function num(v){v=parseFloat(v);return v>0&&isFinite(v)?v:0;}
function p2(n){return "£"+n.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});}
function p0(n){return (n<0?"−£":"£")+Math.round(Math.abs(n)).toLocaleString("en-GB");}
function dec(n){return (Math.round(n*10)/10).toLocaleString("en-GB");}
function start(k){var t=T[k];return {home:t.home||1800,where:"ruk",other:"",hours:t.hours,unpaid:t.unpaid,days:t.days,off:t.off||6,gaps:10,
  costs:t.costs.map(function(c){return c.slice();}),jobs:t.jobs.map(function(j){return [j[0],j[1],j[2],j[3]||1];}),now:"",nowMin:60,nowEx:"",nowAt:1};}
function load(k){var d=start(k);try{var s=JSON.parse(localStorage.getItem("cpsRate_"+k)||"null");
  if(s&&Array.isArray(s.costs)&&Array.isArray(s.jobs))Object.keys(d).forEach(function(x){if(s[x]!==undefined)d[x]=s[x];});}catch(e){}
  if(d.where!=="sco")d.where="ruk";return d;}
function save(){try{localStorage.setItem("cpsRate_"+cur,JSON.stringify(S));if(!fixed)localStorage.setItem("cpsRateTrade",cur);}catch(e){}}
function field(id,label,hint,attrs){return '<div><label for="'+id+'">'+label+'</label><input id="'+id+'" type="number" inputmode="decimal" min="0" step="any" '+(attrs||"")+'>'+(hint?'<span class="hint">'+hint+'</span>':'')+'</div>';}

box.innerHTML=
'<div class="card noprint"><h2>1. What you want to take home</h2>'+
(fixed?'':'<div class="pc-f"><label for="trade">Your trade</label><select id="trade">'+Object.keys(T).sort(function(a,b){return T[a].l<T[b].l?-1:1;}).map(function(k){return '<option value="'+k+'">'+T[k].l+'</option>';}).join("")+'</select></div>')+
'<p class="pc-eg">The numbers below are examples to start you off, not averages. Change them to yours.</p>'+
'<div class="pc-2">'+field("home","Take-home pay a month (£)","What you want left after costs, tax and National Insurance.")+
field("other","Other yearly pay before tax (£)","From a job, if you have one. Leave empty if not.",'placeholder="0"')+'</div>'+
'<fieldset class="pc-w"><legend>Where you live</legend><div class="chips"><label><input type="radio" name="where" value="ruk">England, Wales or NI</label><label><input type="radio" name="where" value="sco">Scotland</label></div></fieldset></div>'+
'<div class="card noprint"><h2>2. Your week</h2><div class="pc-2">'+
field("hours","Hours you work a week","Everything, including driving and admin.")+
field("unpaid","Of those, hours nobody pays for","Travel, quotes, messages, cleaning up.")+
field("days","Days you work a week","")+
field("off","Weeks off a year","Holidays, bank holidays, sick days and quiet weeks.")+
field("gaps","Empty or cancelled slots (%)","10% is 1 booking in every 10.")+
'</div><p class="pc-tip" id="tip"></p></div>'+
'<div class="card noprint"><h2>3. What it costs you to run</h2><p class="hint pc-sub">Only the business share. Weekly costs only count the weeks you work. Leave out products you use up on one job: they go in step 5.</p><div id="costs"></div><button type="button" class="ghost" id="addCost">+ Add a cost</button><p class="pc-tot">Costs a year: <b id="costTot"></b></p></div>'+
'<div class="card pc-res" id="res"><h2>4. What to charge</h2><div id="ok"><p class="pc-lead">Charge at least</p><div class="big" id="rate"></div><p class="pc-lead" id="rateSub"></p>'+
'<div class="pc-bar" id="bar" role="img"></div><ul class="pc-key" id="key"></ul>'+
'<div class="stats"><div class="stat"><b id="sDay"></b><span id="sDayL"></span></div><div class="stat"><b id="sTake"></b><span>takings you need a year</span></div><div class="stat"><b id="sTax"></b><span>to set aside for tax and NI a year</span></div><div class="stat"><b id="sHome"></b><span>take-home a month</span></div></div>'+
'<p class="pc-note" id="msg"></p></div><p class="pc-note" id="bad"></p></div>'+
'<div class="card pc-list"><h2><span class="noprint">5. Your price list</span><span class="pc-ph">Price list</span></h2><p class="hint pc-sub noprint">Change the jobs and minutes to yours. Prices are rounded up to the next 50p. Only the job names and prices are printed, so you can hand it to customers.</p><div id="jobs" class="noprint"></div><table class="pc-print" id="ptab"></table>'+
'<div class="toolbar noprint"><button type="button" class="ghost" id="addJob">+ Add a job</button><button type="button" id="print">Print or save as PDF</button></div></div>'+
'<div class="card noprint"><h2>6. Check what you charge now</h2><div class="pc-2" id="nowBox">'+
field("now","I charge (£)","",'placeholder="e.g. 30"')+field("nowMin","For how many minutes","")+field("nowEx","Products I use up on it (£)","",'placeholder="0"')+
'<div id="nowAtW"><label for="nowAt" id="nowAtL"></label><input id="nowAt" type="number" inputmode="numeric" min="1" step="1"></div></div><div id="nowOut" class="pc-note" aria-live="polite"></div></div>'+
'<div class="cta noprint" id="kit"></div>'+
'<p class="noprint pc-reset"><button type="button" class="ghost" id="reset">Start again with the examples</button></p>'+
'<div class="pc-stick noprint" id="stick"><span>Charge at least</span><b id="stickV"></b><a href="#res">Details</a></div>';

var PER={y:"a year",m:"a month",w:"a week"};
function costRows(){$("costs").innerHTML=S.costs.map(function(c,i){return '<div class="pc-c"><input class="n" aria-label="Cost '+(i+1)+' name" value="'+esc(c[0])+'" data-c="'+i+'" data-f="0"><span class="pc-gbp"><input type="number" inputmode="decimal" min="0" step="any" aria-label="Cost '+(i+1)+' amount in pounds" value="'+esc(c[1])+'" data-c="'+i+'" data-f="1"></span><select aria-label="Cost '+(i+1)+' how often" data-c="'+i+'" data-f="2">'+Object.keys(PER).map(function(k){return '<option value="'+k+'"'+(c[2]===k?' selected':'')+'>'+PER[k]+'</option>';}).join("")+'</select><button type="button" class="pc-x" data-dc="'+i+'" aria-label="Remove '+esc(c[0]||"cost "+(i+1))+'">×</button></div>';}).join("");}
function jobRows(){var at=T[cur].at;$("jobs").innerHTML=S.jobs.map(function(j,i){function f(l,k,min){return '<label>'+l+'<input type="number" inputmode="decimal" min="'+min+'" step="any" value="'+esc(j[k])+'" data-j="'+i+'" data-f="'+k+'"></label>';}
  return '<div class="pc-j'+(at?' at':'')+'"><input class="n" aria-label="Job '+(i+1)+' name" value="'+esc(j[0])+'" data-j="'+i+'" data-f="0">'+f("Minutes",1,0)+f("Products £",2,0)+(at?f(at+" at once",3,1):"")+'<output data-o="'+i+'"></output><button type="button" class="pc-x" data-dj="'+i+'" aria-label="Remove '+esc(j[0]||"job "+(i+1))+'">×</button></div>';}).join("");}
function kit(){var t=T[cur];$("kit").innerHTML='<img src="https://payhip.com/cdn-cgi/image/format=auto/https://pe56d.s3.amazonaws.com/'+t.c+'.png" alt="'+esc(t.n)+' cover" width="120" height="120"><div><h3>Got your prices? Now quote, book and get paid</h3><p>'+esc(t.n)+': '+(t.kd||"a price list and a Price a Job sheet that shows your real hourly rate, plus quotes, invoices and the client forms for your trade.")+' Spreadsheet for Excel or Google Sheets and printable forms. £7, instant download.</p><a class="btn" href="https://payhip.com/b/'+t.k+'">See the '+esc(t.n.replace(/^UK /,""))+'</a><p class="pc-free">Or start free: <a href="'+t.form[0]+'">'+t.form[1]+'</a></p></div>';}
var IDS=["home","other","hours","unpaid","days","off","gaps","now","nowMin","nowEx","nowAt"];
function draw(){var t=T[cur];if($("trade"))$("trade").value=cur;IDS.forEach(function(k){$(k).value=S[k];});
  document.querySelectorAll("input[name=where]").forEach(function(r){r.checked=r.value===S.where;});
  $("tip").textContent=t.tip;$("nowAtW").style.display=t.at?"":"none";$("nowAtL").textContent=t.at?t.at+" at once":"";
  costRows();jobRows();kit();calc();}
function yearCosts(){var w=Math.max(0,52-num(S.off));return S.costs.reduce(function(a,c){return a+num(c[1])*(c[2]==="m"?12:c[2]==="w"?w:1);},0);}
function calc(){
  var t=T[cur],s={home:num(S.home),where:S.where,other:num(S.other),costs:yearCosts(),hours:num(S.hours),unpaid:num(S.unpaid),days:num(S.days),off:num(S.off),gaps:num(S.gaps)};
  $("costTot").textContent=p0(s.costs);
  var r=plan(s),bad=!r?"There are no paid hours left. Lower the unpaid hours, weeks off or empty slots.":s.hours>168||s.days>7||(s.days>0&&s.hours>s.days*24)?"Check your week: that's more hours or days than a week has.":r.home<s.home*12-1?"That take-home is too big for this calculator. Check that you typed a monthly figure.":r.rate<=0?"Type in the take-home pay you want, or your costs, to see a rate.":"";
  $("ok").style.display=bad?"none":"";$("bad").style.display=bad?"":"none";$("bad").textContent=bad;$("stick").classList.toggle("hide",!!bad);
  var list=document.querySelectorAll("[data-o]");
  if(bad){list.forEach(function(o){o.textContent="–";});$("ptab").innerHTML="";$("nowOut").textContent=bad;return;}
  $("rate").textContent=p2(r.rate)+" an hour";$("stickV").textContent=p2(r.rate)+" an hour";
  $("rateSub").textContent="for each paid hour. You have about "+dec(r.paidWeek)+" of those a week, for "+dec(r.weeks)+" weeks a year.";
  var parts=[["Running costs",r.costs,"c"],["Tax and National Insurance",r.tax,"t"],["Yours to keep",Math.max(0,r.home),"h"]];
  $("bar").innerHTML=parts.map(function(p){return '<i class="'+p[2]+'" style="width:'+(p[1]/r.takings*100)+'%"></i>';}).join("");
  $("bar").setAttribute("aria-label",parts.map(function(p){return p[0]+" "+p2(p[1]/r.paidYear);}).join(", ")+" of every paid hour");
  $("key").innerHTML=parts.map(function(p){return '<li><i class="'+p[2]+'"></i>'+p[0]+' <b>'+p2(p[1]/r.paidYear)+'</b></li>';}).join("");
  $("sDay").textContent=r.dayHours?p0(r.day):"–";$("sDayL").textContent=r.dayHours?"day rate, for "+dec(r.dayHours)+" paid hours":"add your days a week for a day rate";
  $("sTake").textContent=p0(r.takings);$("sTax").textContent=p0(r.tax);$("sHome").textContent=p0(r.home/12);
  var m=["This is your floor, not a limit. If you're fully booked or better qualified than others nearby, charge more."];
  if(r.takings>TAX.VAT&&!t.noVat)m.push("Takings over £90,000 in 12 months mean you must register for VAT, which this doesn't include.");
  if(s.other)m.push("Take-home is from this trade only, and the tax is the extra you'd pay on top of your other job.");
  $("msg").textContent=m.join(" ");
  var rows=S.jobs.map(function(j){return jobPrice(r.rate,num(j[1]),num(j[2]),t.at?num(j[3]):1);});
  list.forEach(function(o){o.textContent=p2(rows[+o.dataset.o]);});
  $("ptab").innerHTML="<tr><th>Service</th><th>Price</th></tr>"+S.jobs.map(function(j,i){return j[0]&&rows[i]>0?"<tr><td>"+esc(j[0])+"</td><td>"+p2(rows[i])+"</td></tr>":"";}).join("");
  var now=num(S.now),min=num(S.nowMin),out="Type in a price to see what it really earns you.";
  if(now&&min){
    var hr=(now*(t.at?Math.max(1,num(S.nowAt)):1)-num(S.nowEx)*(t.at?Math.max(1,num(S.nowAt)):1))/min*60,x=result(hr*r.paidYear,s.costs,s.other,s.where),worked=(x.takings-x.costs)/r.workedYear;
    var d=new Date(),nlw=d>=new Date(2027,3,1)?13.21:12.71,gap=r.rate-hr;
    out="<p><b>"+(hr<0?"That price doesn't cover the products.":"That's "+p2(hr)+" for each paid hour.")+"</b> With the same week and costs you'd "+(x.home>=0?"take home about <b>"+p0(x.home/12)+" a month</b>":"lose about <b>"+p0(-x.home/12)+" a month</b>")+" after tax and National Insurance.</p>"+
     "<p>Before tax, that's "+(worked<0?"a loss":p2(worked))+" for every hour you work, counting the unpaid ones. For comparison, the legal minimum for an employee aged 21 or over is "+p2(nlw)+" an hour. It doesn't apply to the self-employed.</p>"+
     (gap>.005?"<p>To reach your target, this job needs to be <b>"+p2(jobPrice(r.rate,min,num(S.nowEx),t.at?num(S.nowAt):1))+"</b>.</p>":"<p>You're at or above your target. Nice work.</p>");
  }
  $("nowOut").innerHTML=out;
}
box.addEventListener("input",function(e){var x=e.target,d=x.dataset;
  if(x.id==="trade")return;
  if(d.c!==undefined)S.costs[+d.c][+d.f]=x.value;else if(d.j!==undefined)S.jobs[+d.j][+d.f]=x.value;
  else if(x.name==="where")S.where=x.value;else if(IDS.indexOf(x.id)>=0)S[x.id]=x.value;else return;
  save();calc();});
box.addEventListener("change",function(e){if(e.target.id==="trade"){save();cur=e.target.value;S=load(cur);save();draw();}});
box.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;var d=b.dataset;
  if(d.dc!==undefined)S.costs.splice(+d.dc,1);else if(d.dj!==undefined)S.jobs.splice(+d.dj,1);
  else if(b.id==="addCost")S.costs.push(["","","m"]);else if(b.id==="addJob")S.jobs.push(["",60,0,1]);
  else if(b.id==="reset")S=start(cur);else if(b.id==="print"){window.print();return;}else return;
  save();if(b.id==="reset"){draw();return;}costRows();jobRows();calc();
  if(b.id==="addCost")$("costs").lastChild.querySelector("input").focus();if(b.id==="addJob")$("jobs").lastChild.querySelector("input").focus();});
S=load(cur);draw();
if("IntersectionObserver" in window){var seen={},io=new IntersectionObserver(function(en){en.forEach(function(x){seen[x.target.id]=x.isIntersecting;});$("stick").classList.toggle("off",!seen.calc||!!seen.res);});io.observe(box);io.observe($("res"));}
})(typeof window!=="undefined"?window:this);
