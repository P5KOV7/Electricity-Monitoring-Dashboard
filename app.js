/* ЕлектроПанел — отделни данни за всяка година */
const SUPABASE_URL = "https://efgdkdctgladcjaewrde.supabase.co";
const SUPABASE_KEY = "sb_publishable_n7HyfvQGsHDoBFWy5foyyA_8jEs07Em";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const labels=["Начално показание","Януари","Февруари","Март","Април","Май","Юни","Юли","Август","Септември","Октомври","Ноември","Декември"];
const months=["Ян","Фев","Мар","Апр","Май","Юни","Юли","Авг","Сеп","Окт","Ное","Дек"];
let selectedYear=2027;
let reportDay=7;
let dates=[];
let data={};
let currentUser=null;
let channel=null;
let busy=false;
let key="";
let tariffs={t1:null,t2:null};
let resizeFrame=0;
let cloudLoadRequest=0;
let appStartRequest=0;
let correctionHistoryRequest=0;
let yearCompareRequest=0;
let monthlyCompareRequest=0;
let tariffLoadRequest=0;
let reportDaySaveRequest=0;
const $=id=>document.getElementById(id);
function decorateMobileTable(table){
  if(!table)return;
  table.classList.add("mobile-card-table");
  table.style.minWidth="0";
  const labels=Array.from(table.querySelectorAll("thead th")).map(th=>th.textContent.trim());
  table.querySelectorAll("tbody tr").forEach(row=>Array.from(row.cells).forEach((cell,index)=>{if(labels[index])cell.dataset.label=labels[index];}));
}

function normalizeReportDay(value){const day=Number(value);return Number.isInteger(day)&&day>=1&&day<=31?day:7;}
function makeDates(year,day=7){return Array.from({length:13},(_,i)=>{const lastDay=new Date(year,i+1,0).getDate();const d=new Date(year,i,Math.min(normalizeReportDay(day),lastDay));return String(d.getDate()).padStart(2,"0")+"."+String(d.getMonth()+1).padStart(2,"0")+"."+d.getFullYear();});}
function displayDate(iso){if(!iso)return "";const p=String(iso).slice(0,10).split("-");return p.length===3?p[2]+"."+p[1]+"."+p[0]:"";}
function dateToISO(display){const p=String(display).split(".");return p.length===3?p[2]+"-"+p[1]+"-"+p[0]:null;}
function updateUsageNote(){const note=$("usageNote");if(!note)return;const ds=makeDates(selectedYear,reportDay);note.innerHTML="<b>Как се използва:</b> На "+ds[0]+" въведи началните показания за "+selectedYear+" г. След това въвеждай показанията на дата "+reportDay+" всеки месец (или на последния календарен ден, ако месецът е по-кратък). Разходът се пресмята автоматично спрямо предходния отчет.";}
function rowId(year,index){return year===2027?index:year*100+index;}
function yearBounds(year){return year===2027?[0,12]:[year*100,year*100+12];}
function belongsToYear(id,year){const b=yearBounds(year);return id>=b[0]&&id<=b[1];}
function rowIndex(id,year){return year===2027?id:id-year*100;}
function localKey(year){return "electricityMonitoring_"+currentUser.id+"_"+year+"_v2";}
function userStorageKey(name){return "electricity_"+currentUser.id+"_"+name;}
function loadLocalYear(){
  key=localKey(selectedYear);
  data={};
  try{
    const saved=localStorage.getItem(key);
    if(saved===null)return;
    const parsed=JSON.parse(saved);
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("Невалиден локален формат.");
    for(const [rawIndex,row] of Object.entries(parsed)){
      const index=Number(rawIndex);
      if(!Number.isInteger(index)||index<0||index>12||!row||typeof row!=="object"||Array.isArray(row))continue;
      const t1=row.t1,t2=row.t2;
      if(t1===null||t2===null||t1===""||t2===""||typeof t1==="boolean"||typeof t2==="boolean"||
         !Number.isFinite(Number(t1))||!Number.isFinite(Number(t2))||Number(t1)<0||Number(t2)<0)continue;
      let report_date;
      if(row.report_date!==undefined&&row.report_date!==null&&row.report_date!==""){
        const value=row.report_date;
        if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||
           Number.isNaN(new Date(value+"T00:00:00Z").getTime())||
           new Date(value+"T00:00:00Z").toISOString().slice(0,10)!==value)continue;
        report_date=value;
      }
      data[index]={t1:Number(t1),t2:Number(t2),...(report_date?{report_date}:{})};
    }
  }catch(error){
    data={};
    setSyncStatus("Локалният кеш е невалиден — ще се заредят облачните данни");
    console.warn("Local cache validation:",error);
  }
}
function populateDates(){const selected=$("date").value;dates=makeDates(selectedYear,reportDay);$("date").innerHTML="";dates.forEach((d,i)=>{const o=document.createElement("option");o.value=i;o.textContent=(data[i]?.report_date?displayDate(data[i].report_date):d)+" — "+labels[i];$("date").appendChild(o);});if(selected!==""&&Number(selected)>=0&&Number(selected)<=12)$("date").value=selected;updateUsageNote();}
function setSyncStatus(message){$("syncstatus").textContent=message;}
function applyTheme(theme,save=true){
  const chosen=theme==="dark"?"dark":"light";
  document.documentElement.dataset.theme=chosen;
  const button=$("themeToggle");
  if(button){button.textContent=chosen==="dark"?"☀️ Светла тема":"🌙 Тъмна тема";button.setAttribute("aria-pressed",String(chosen==="dark"));}
  if(save){try{localStorage.setItem("electricityMonitoringTheme",chosen);}catch(e){}}
  if($("chart")){drawChart();renderAdvancedStats();}
}
let navScrollFrame=0;
function setupSectionNavigation(){
  const links=Array.from(document.querySelectorAll(".app-nav a"));
  const sections=[
    {id:"forecastPanel",group:"forecastPanel"},
    {id:"reportSettingsPanel",group:"reportSettingsPanel"},
    {id:"historyPanel",group:"reportSettingsPanel"},
    {id:"analyticsPanel",group:"analyticsPanel"},
    {id:"comparePanel",group:"analyticsPanel"},
    {id:"controlPanel",group:"reportsPanel"},
    {id:"correctionPanel",group:"reportsPanel"},
    {id:"reportsPanel",group:"reportsPanel"}
  ].map(item=>({...item,element:$(item.id)})).filter(item=>item.element);
  const activate=id=>{
    links.forEach(link=>{
      const active=link.getAttribute("href")==="#"+id;
      link.classList.toggle("active",active);
      if(active)link.setAttribute("aria-current","location");
      else link.removeAttribute("aria-current");
    });
  };
  const update=()=>{
    navScrollFrame=0;
    if(!sections.length)return;
    const marker=Math.min(window.innerHeight*.34,220);
    let current=sections.find(item=>{
      const rect=item.element.getBoundingClientRect();
      return rect.top<=marker&&rect.bottom>marker;
    });
    if(!current){
      current=sections.reduce((best,item)=>{
        const distance=Math.abs(item.element.getBoundingClientRect().top-marker);
        return distance<best.distance?{item,distance}:best;
      },{item:sections[0],distance:Infinity}).item;
    }
    activate(current.group);
  };
  if(!window.electroPanelNavBound){
    const schedule=()=>{if(!navScrollFrame)navScrollFrame=requestAnimationFrame(update);};
    window.addEventListener("scroll",schedule,{passive:true});
    window.addEventListener("resize",schedule,{passive:true});
    window.electroPanelNavBound=true;
  }
  links.forEach(link=>link.addEventListener("click",()=>{
    const target=link.getAttribute("href")?.slice(1);
    const section=sections.find(item=>item.id===target);
    if(section)activate(section.group);
  }));
  update();
}
function showmonitoring(visible){
  $("loginbox").style.display=visible?"none":"block";
  $("monitoring").style.display=visible?"block":"none";
}
function loadForm(){
  const i=+$("date").value;
  const x=data[i]||{};
  $("t1").value=x.t1??"";
  $("t2").value=x.t2??"";
  $("formmsg").textContent="";
}
function num(v){return v===undefined||v===null||v===""?null:Number(v);}
function fmt(v){return v===null||!Number.isFinite(v)?"—":v.toLocaleString("bg-BG",{maximumFractionDigits:1});}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
function consumption(i,k){
  if(i===0||!data[i]||!data[i-1])return null;
  const a=num(data[i][k]),b=num(data[i-1][k]);
  return a===null||b===null?null:a-b;
}
function persistLocal(){
  try{
    localStorage.setItem(key,JSON.stringify(data));
  }catch(error){
    setSyncStatus("Синхронизирано (локалният кеш не е достъпен)");
  }
  render();
}
async function loadCloud(){
  const requestId=++cloudLoadRequest,year=selectedYear,userId=currentUser?.id;
  if(!userId)throw new Error("Няма активна потребителска сесия.");
  setSyncStatus("Зареждане...");
  const bounds=yearBounds(year);
  let result;
  try{
    result=await sb.from("electricity_readings").select("id,t1,t2,report_date").eq("user_id",userId).gte("id",bounds[0]).lte("id",bounds[1]).order("id");
  }catch(error){
    if(requestId!==cloudLoadRequest)return;
    throw error;
  }
  const {data:fresh,error:freshError}=result;
  if(requestId!==cloudLoadRequest||userId!==currentUser?.id||year!==selectedYear)return;
  if(freshError)throw freshError;
  const nextData={};
  for(const row of fresh||[]){
    const id=Number(row.id),i=rowIndex(id,year);
    const t1=row.t1,t2=row.t2;
    if(!Number.isInteger(id)||!belongsToYear(id,year)||!Number.isInteger(i)||i<0||i>12||
       t1===null||t2===null||typeof t1==="boolean"||typeof t2==="boolean"||
       !Number.isFinite(Number(t1))||!Number.isFinite(Number(t2))||Number(t1)<0||Number(t2)<0){
      throw new Error("Облачните данни съдържат невалидно показание. Локалните данни са запазени.");
    }
    let reportDate=row.report_date||dateToISO(makeDates(year,reportDay)[i]);
    if(typeof reportDate!=="string"||!/^(\d{4})-(\d{2})-(\d{2})$/.test(reportDate)||
       Number.isNaN(new Date(reportDate+"T00:00:00Z").getTime())||
       new Date(reportDate+"T00:00:00Z").toISOString().slice(0,10)!==reportDate){
      throw new Error("Облачните данни съдържат невалидна отчетна дата. Локалните данни са запазени.");
    }
    nextData[i]={t1:Number(t1),t2:Number(t2),report_date:reportDate};
  }
  data=nextData;
  populateDates();
  persistLocal();
  setSyncStatus("Синхронизирано");
}
async function login(){
  const email=$("email").value.trim(),password=$("password").value;
  if(!email||!password){$("loginmsg").textContent="Въведи имейл и парола.";return;}
  $("loginbtn").disabled=true;$("loginmsg").textContent="Влизане...";
  try{
    const {data:result,error}=await sb.auth.signInWithPassword({email,password});
    if(error)throw error;
    currentUser=result.user;$("loginmsg").textContent="";await startApp();
  }catch(error){
    $("loginmsg").textContent="Грешка при вход: "+error.message;
  }finally{
    $("loginbtn").disabled=false;
  }
}
async function signup(){
  const email=$("email").value.trim(),password=$("password").value;
  if(!email||!password){$("loginmsg").textContent="Въведи имейл и парола за регистрация.";return;}
  if(password.length<8){$("loginmsg").textContent="Паролата трябва да е поне 8 символа.";return;}
  $("signupbtn").disabled=true;$("loginmsg").textContent="Създаване на профил...";
  try{
    const {data:result,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
    if(error)throw error;
    if(result.session&&result.user){currentUser=result.user;$("loginmsg").textContent="Профилът е създаден. Зареждане...";await startApp();}
    else $("loginmsg").textContent="Изпратихме имейл за потвърждение. Потвърди адреса си и след това влез.";
  }catch(error){$("loginmsg").textContent="Грешка при регистрация: "+error.message;}
  finally{$("signupbtn").disabled=false;}
}
async function resetPassword(){
  const email=$("email").value.trim();
  if(!email){$("loginmsg").textContent="Първо въведи имейла си.";return;}
  $("resetpassbtn").disabled=true;$("loginmsg").textContent="Изпращане на линк...";
  try{
    const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
    if(error)throw error;
    $("loginmsg").textContent="Ако има профил с този адрес, ще получиш имейл с инструкции за смяна на паролата.";
  }catch(error){$("loginmsg").textContent="Грешка: "+error.message;}
  finally{$("resetpassbtn").disabled=false;}
}
async function updatePassword(){
  const password=$("password").value;
  if(password.length<8){$("loginmsg").textContent="Новата парола трябва да е поне 8 символа.";return;}
  $("updatepassbtn").disabled=true;$("loginmsg").textContent="Запазване на новата парола...";
  try{
    const {error}=await sb.auth.updateUser({password});
    if(error)throw error;
    $("loginmsg").textContent="Паролата е сменена успешно.";
    $("password").value="";
    $("updatepassbtn").style.display="none";
  }catch(error){$("loginmsg").textContent="Грешка при смяна на паролата: "+error.message;}
  finally{$("updatepassbtn").disabled=false;}
}
async function logout(){
  const activeChannel=channel;
  channel=null;
  if(activeChannel)sb.removeChannel(activeChannel).catch(error=>console.warn("Realtime channel cleanup:",error));
  try{
    const {error}=await sb.auth.signOut();
    if(error)throw error;
    currentUser=null;showmonitoring(false);$("password").value="";
    $("profileName").textContent="";$("profileName").style.display="none";
  }catch(error){
    $("formmsg").textContent="Грешка при изход: "+error.message;
    setSyncStatus("Изходът не е потвърден");
    if(currentUser?.id)subscribeRealtime();
  }
}
function displayProfileName(user){
  const meta=user?.user_metadata||{};
  const name=meta.username||meta.user_name||meta.full_name||meta.name||meta.display_name||(user?.email?user.email.split("@")[0]:"Потребител");
  return String(name).trim()||"Потребител";
}
async function startApp(){
  const requestId=++appStartRequest,userId=currentUser?.id;
  if(!userId)return;
  showmonitoring(true);
  const profileName=$("profileName");
  if(profileName){profileName.textContent="Профил: "+displayProfileName(currentUser);profileName.style.display="inline-flex";}
  reportDay=normalizeReportDay(currentUser?.user_metadata?.report_day);
  if(!$("yearSelect").options.length)setupYears();
  $("reportDaySelect").value=String(reportDay);$("reportDayStatus").textContent="Отчетен ден: "+reportDay+". Настройката е лична за този профил.";
  loadLocalYear();populateDates();
  try{
    await loadCloud();
    if(requestId!==appStartRequest||currentUser?.id!==userId)return;
    subscribeRealtime();loadForm();
  }catch(error){
    if(requestId!==appStartRequest||currentUser?.id!==userId)return;
    setSyncStatus("Офлайн — показани са локалните данни");
    $("formmsg").textContent="Неуспешно зареждане от облака: "+error.message+". Показан е последният наличен локален архив; промените не са синхронизирани.";
  }
  if(requestId!==appStartRequest||currentUser?.id!==userId)return;
  await loadTariffs();
  if(requestId!==appStartRequest||currentUser?.id!==userId)return;
  checkReadingReminder();
  loadCorrectionHistory();
}
function subscribeRealtime(){
  if(channel){const previousChannel=channel;channel=null;sb.removeChannel(previousChannel).catch(error=>console.warn("Realtime channel replacement:",error));}
  const subscribedUserId=currentUser?.id;
  if(!subscribedUserId)return;
  channel=sb.channel("electricity-monitoring-sync-"+subscribedUserId)
    .on("postgres_changes",{event:"*",schema:"public",table:"electricity_readings",filter:"user_id=eq."+subscribedUserId},payload=>{
      if(currentUser?.id!==subscribedUserId)return;
      const eventRow=payload.eventType==="DELETE"?payload.old:payload.new;
      if(!eventRow||(payload.eventType!=="DELETE"&&eventRow.user_id!==subscribedUserId))return;
      const rawId=Number(eventRow.id);
      if(!Number.isInteger(rawId)||!belongsToYear(rawId,selectedYear))return;
      if(payload.eventType==="DELETE")delete data[rowIndex(rawId,selectedYear)];
      else if(payload.new){
        const i=rowIndex(rawId,selectedYear),t1=payload.new.t1,t2=payload.new.t2;
        let reportDate=payload.new.report_date;
        if(!Number.isInteger(i)||i<0||i>12||t1===null||t2===null||typeof t1==="boolean"||typeof t2==="boolean"||
           !Number.isFinite(Number(t1))||!Number.isFinite(Number(t2))||Number(t1)<0||Number(t2)<0)return;
        if(reportDate===null||reportDate===undefined||reportDate==="")reportDate=dateToISO(makeDates(selectedYear,reportDay)[i]);
        if(typeof reportDate!=="string"||!/^(\d{4})-(\d{2})-(\d{2})$/.test(reportDate)||
           Number.isNaN(new Date(reportDate+"T00:00:00Z").getTime())||
           new Date(reportDate+"T00:00:00Z").toISOString().slice(0,10)!==reportDate)return;
        data[i]={t1:Number(t1),t2:Number(t2),report_date:reportDate};
      }else return;
      populateDates();persistLocal();setSyncStatus("Синхронизирано");
    })
    .on("postgres_changes",{event:"*",schema:"public",table:"electricity_tariffs",filter:"user_id=eq."+currentUser.id},payload=>{
      const row=payload.new;
      if(!row||row.user_id!==subscribedUserId)return;
      const t1=Number(row.t1_price),t2=Number(row.t2_price);
      if(!Number.isFinite(t1)||!Number.isFinite(t2)||t1<0||t2<0)return;
      tariffs={t1,t2};
      $("t1Price").value=String(tariffs.t1);
      $("t2Price").value=String(tariffs.t2);
      $("tariffMsg").textContent="Тарифите са обновени и синхронизирани.";
      render();
    }).subscribe(status=>{
      if(currentUser?.id!==subscribedUserId)return;
      if(status==="SUBSCRIBED")setSyncStatus("Синхронизирано");
      else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")setSyncStatus("Проблем с връзката — опит за повторно свързване");
      else if(status==="CLOSED")setSyncStatus("Realtime връзката е затворена — презареди данните при нужда");
    });
}
$("save").onclick=async()=>{
  if(busy)return;
  const i=+$("date").value,targetYear=selectedYear,userId=currentUser?.id;
  if(!userId){$("formmsg").textContent="Няма активна потребителска сесия.";return;}
  const a=num($("t1").value),b=num($("t2").value);
  if(!Number.isInteger(i)||i<0||i>12||a===null||b===null||a<0||b<0||!Number.isFinite(a)||!Number.isFinite(b)){
    $("formmsg").textContent="Въведи валидни неотрицателни показания и за T1, и за T2.";return;
  }
  if(i>0&&data[i-1]&&(a<num(data[i-1].t1)||b<num(data[i-1].t2))){
    if(!confirm("Ново показание е по-ниско от предходното. Възможна е корекция или смяна на електромера. Да се запази ли?"))return;
  }
  const prev=data[i-1],previous=data[i];
  if(i>0&&prev){
    const newUse=(a-num(prev.t1))+(b-num(prev.t2));
    const recent=[];
    for(let p=Math.max(1,i-3);p<i;p++){
      const x=consumption(p,"t1"),y=consumption(p,"t2");
      if(x!==null&&y!==null&&x>=0&&y>=0)recent.push(x+y);
    }
    if(recent.length>=2){
      const avg=recent.reduce((sum,v)=>sum+v,0)/recent.length;
      if(newUse>avg*1.3&&newUse>0&&!confirm("Внимание: потреблението за този период е с повече от 30% над средното за последните отчетни периоди ("+fmt(newUse)+" kWh спрямо "+fmt(avg)+" kWh). Провери показанията. Да продължа ли?"))return;
      if(newUse>avg*3&&newUse>0&&!confirm("Показанието изглежда необичайно високо — над три пъти скорошното средно. Сигурен ли си, че стойностите са правилни?"))return;
    }
  }
  const reportDate=previous?.report_date||dateToISO(dates[i]);
  busy=true;$("save").disabled=true;$("reset").disabled=true;$("restore").disabled=true;$("formmsg").textContent="Записване...";
  try{
    const {error}=await sb.from("electricity_readings").upsert({
      user_id:userId,id:rowId(targetYear,i),t1:a,t2:b,report_date:reportDate
    },{onConflict:"user_id,id"});
    if(error)throw error;
    let auditWarning="";
    if(previous&&(Number(previous.t1)!==a||Number(previous.t2)!==b)){
      try{
        const {error:auditError}=await sb.from("electricity_reading_changes").insert({
          user_id:userId,reading_year:targetYear,period_index:i,
          old_t1:Number(previous.t1),old_t2:Number(previous.t2),new_t1:a,new_t2:b
        });
        if(auditError)throw auditError;
      }catch(error){
        auditWarning=" Показанията са запазени, но историята на корекцията не е записана: "+error.message;
      }
    }
    if(currentUser?.id!==userId||selectedYear!==targetYear)return;
    cloudLoadRequest++;
    data[i]={t1:a,t2:b,report_date:reportDate};populateDates();persistLocal();
    loadCorrectionHistory();
    $("formmsg").textContent="Показанията са запазени."+auditWarning;
    setSyncStatus("Синхронизирано");
  }catch(error){
    if(currentUser?.id===userId&&selectedYear===targetYear)$("formmsg").textContent="Грешка при запис: "+error.message;
  }finally{
    busy=false;
    $("save").disabled=false;$("reset").disabled=false;$("restore").disabled=false;
  }
};
$("clearform").onclick=()=>{$("t1").value="";$("t2").value="";$("formmsg").textContent="";};

async function loadTariffs(){
  const userId=currentUser?.id,requestId=++tariffLoadRequest;
  if(!userId)return;
  $("tariffMsg").textContent="Зареждане на синхронизираните тарифи...";
  try{
    const {data:row,error}=await sb.from("electricity_tariffs").select("t1_price,t2_price").eq("user_id",userId).maybeSingle();
    if(error)throw error;
    if(requestId!==tariffLoadRequest||currentUser?.id!==userId)return;
    if(row){
      const t1=Number(row.t1_price),t2=Number(row.t2_price);
      if(!Number.isFinite(t1)||!Number.isFinite(t2)||t1<0||t2<0)throw new Error("Облачните тарифи са невалидни.");
      tariffs={t1,t2};
      $("t1Price").value=String(tariffs.t1);$("t2Price").value=String(tariffs.t2);
      $("tariffMsg").textContent="Тарифите са синхронизирани между устройствата.";
    }else{
      tariffs={t1:null,t2:null};$("t1Price").value="";$("t2Price").value="";
      $("tariffMsg").textContent="Все още няма записани тарифи. Въведи цените и ги запази.";
    }
    render();
  }catch(error){
    if(requestId===tariffLoadRequest&&currentUser?.id===userId)$("tariffMsg").textContent="Неуспешно зареждане на тарифите. Провери дали е създадена таблицата electricity_tariffs в Supabase. "+error.message;
  }
}
async function saveTariffs(){
  const t1=num($("t1Price").value),t2=num($("t2Price").value),userId=currentUser?.id;
  if(!userId){$("tariffMsg").textContent="Няма активна потребителска сесия.";return;}
  if(t1===null||t2===null||!Number.isFinite(t1)||!Number.isFinite(t2)||t1<0||t2<0){
    $("tariffMsg").textContent="Въведи валидни неотрицателни цени и за T1, и за T2.";return;
  }
  $("saveTariffs").disabled=true;$("tariffMsg").textContent="Записване и синхронизиране...";
  try{
    const {error}=await sb.from("electricity_tariffs").upsert({user_id:userId,t1_price:t1,t2_price:t2,updated_at:new Date().toISOString()},{onConflict:"user_id"});
    if(error)throw error;
    if(currentUser?.id!==userId)return;
    tariffs={t1,t2};$("tariffMsg").textContent="Тарифите са запазени и синхронизирани.";render();
  }catch(error){
    if(currentUser?.id===userId)$("tariffMsg").textContent="Грешка при синхронизиране: "+error.message;
  }finally{$("saveTariffs").disabled=false;}
}

function periodCost(a,b){
  if(tariffs.t1===null||tariffs.t2===null||a===null||b===null)return null;
  return a*tariffs.t1+b*tariffs.t2;
}
function render(){
  renderUsageAlerts();
  checkReadingReminder();
  const body=$("rows");body.innerHTML="";
  let total=0,count=0,last="Няма въведени данни",annualCost=0,costCount=0,latestCost=null;
  dates.forEach((d,i)=>{
    const x=data[i]||{},r1=i?consumption(i,"t1"):null,r2=i?consumption(i,"t2"):null;
    const sum=r1!==null&&r2!==null?r1+r2:null;
    const cost=periodCost(r1,r2);
    const tr=document.createElement("tr");
    const shownDate=x.report_date?displayDate(x.report_date):d;
     const vals=[escapeHtml(shownDate)+"<br><span class='muted'>"+labels[i]+"</span>",fmt(num(x.t1)),fmt(num(x.t2)),fmt(r1),fmt(r2),sum===null?"—":fmt(sum),cost===null?"—":fmt(cost)];
    const historyLabels=["Отчетна дата","T1 показание","T2 показание","Разход T1","Разход T2","Общо","Стойност (€)"];
    vals.forEach((v,j)=>{const td=document.createElement("td");td.dataset.label=historyLabels[j];td.innerHTML=j===0?v:(j===5?"<strong>"+v+"</strong>":v);tr.appendChild(td);});
    body.appendChild(tr);
    if(sum!==null){total+=sum;count++;last=shownDate+" · "+fmt(sum)+" kWh";if(cost!==null){annualCost+=cost;costCount++;latestCost=cost;}}
  });
  $("totalLabel").textContent="Общо потребление за периода през "+selectedYear+" г.";
  $("total").innerHTML=fmt(count?total:null)+' <span class="unit">kWh</span>';
  $("average").innerHTML=fmt(count?total/count:null)+' <span class="unit">kWh</span>';
  $("latest").textContent=last;
  $("annualCost").innerHTML=costCount?fmt(annualCost)+' <span class="unit">€</span>':"—";
  $("latestCost").innerHTML=latestCost!==null?fmt(latestCost)+' <span class="unit">€</span>':"—";
  drawChart();
  renderForecast();
  renderAdvancedStats();
}
function renderForecast(){
  const periods=[];
  for(let i=1;i<13;i++){
    const a=consumption(i,"t1"),b=consumption(i,"t2");
    if(a===null||b===null||a<0||b<0)break;
    periods.push(a+b);
  }
  if(!periods.length){
    $("forecastValue").textContent="Няма достатъчно данни";
    $("forecastNote").textContent="Въведи поне начално и едно текущо показание, за да се изчисли ориентировъчна прогноза.";
    $("forecastCost").textContent="—";
    return;
  }
  const actual=periods.reduce((s,v)=>s+v,0),average=actual/periods.length,forecast=average*12;
  $("forecastValue").textContent=fmt(forecast)+" kWh";
  $("forecastNote").textContent="На база "+periods.length+" от 12 отчетни периода. Натрупано досега: "+fmt(actual)+" kWh; средно: "+fmt(average)+" kWh на период. Прогнозата приема, че средното потребление ще се запази.";
  const usedT1=periods.reduce((s,v,i)=>s+(consumption(i+1,"t1")||0),0);
  const usedT2=periods.reduce((s,v,i)=>s+(consumption(i+1,"t2")||0),0);
  const projectedCost=tariffs.t1!==null&&tariffs.t2!==null?(usedT1/periods.length*12*tariffs.t1+usedT2/periods.length*12*tariffs.t2):null;
  $("forecastCost").innerHTML=projectedCost!==null?fmt(projectedCost)+' <span class="unit">€</span>':"—";
}
function fitCanvas(canvas,cssHeight){
  const width=Math.max(280,Math.floor(canvas.clientWidth||canvas.parentElement.clientWidth||960));
  const height=cssHeight;
  const ratio=Math.max(1,Math.min(3,window.devicePixelRatio||1));
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  const ctx=canvas.getContext("2d");
  ctx.setTransform(ratio,0,0,ratio,0,0);
  return {ctx,w:width,h:height};
}
function drawChart(){
  const c=$("chart"),{ctx,w,h}=fitCanvas(c,c.parentElement.clientHeight||280);
  ctx.clearRect(0,0,w,h);
  const vals=Array.from({length:12},(_,i)=>({a:consumption(i+1,"t1"),b:consumption(i+1,"t2")}));
  const type=$("chartType").value;
  const valid=vals.filter(v=>v.a!==null&&v.b!==null&&v.a>=0&&v.b>=0);
  ctx.font="12px system-ui,sans-serif";
  if(!valid.length){ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-empty").trim();ctx.textAlign="center";ctx.fillText("Все още няма достатъчно показания за графика.",w/2,h/2);ctx.textAlign="left";return;}
  if(type==="pie"){
    const a=valid.reduce((sum,v)=>sum+v.a,0),b=valid.reduce((sum,v)=>sum+v.b,0),sum=a+b;
    if(sum<=0){ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-empty").trim();ctx.textAlign="center";ctx.fillText("Няма положително потребление за кръговата графика.",w/2,h/2);ctx.textAlign="left";return;}
    const compact=w<520,cx=compact?w*.34:w*.36,cy=h/2,r=Math.min(compact?Math.min(w*.25,92):112,h*.36);
    let angle=-Math.PI/2;
    [[a,getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim()],[b,getComputedStyle(document.documentElement).getPropertyValue("--chart-t2").trim()]].forEach(pair=>{const end=angle+pair[0]/sum*Math.PI*2;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,angle,end);ctx.closePath();ctx.fillStyle=pair[1];ctx.fill();angle=end;});
    ctx.font=compact?"12px system-ui,sans-serif":"14px system-ui,sans-serif";ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text-strong").trim();ctx.textAlign="left";
    const tx=compact?w*.64:w*.66;
    ctx.fillText("T1: "+fmt(a)+" kWh",tx,cy-16);
    ctx.fillText(fmt(a/sum*100)+"%",tx,cy+2);
    ctx.fillText("T2: "+fmt(b)+" kWh",tx,cy+30);
    ctx.fillText(fmt(b/sum*100)+"%",tx,cy+48);
    return;
  }
  const max=Math.max(1,...vals.map(v=>v.a!==null&&v.b!==null?Math.max(0,v.a+v.b):0))*1.18;
  const left=w<420?43:58,right=12,top=18,bottom=38,ph=h-top-bottom,pw=w-left-right;
  ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-grid").trim();ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text").trim();ctx.textAlign="left";
  for(let j=0;j<=4;j++){const y=top+ph*j/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w-right,y);ctx.stroke();ctx.fillText(fmt(max*(4-j)/4),4,y+4);}
  const x=i=>left+pw*(i+.5)/12;
  if(type==="line"){
    ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim();ctx.lineWidth=2.5;ctx.beginPath();let started=false;
    vals.forEach((v,i)=>{if(v.a===null||v.b===null||v.a<0||v.b<0){started=false;return;}const y=top+ph-(v.a+v.b)/max*ph;if(!started){ctx.moveTo(x(i),y);started=true;}else ctx.lineTo(x(i),y);});
    ctx.stroke();
    vals.forEach((v,i)=>{if(v.a===null||v.b===null||v.a<0||v.b<0)return;const y=top+ph-(v.a+v.b)/max*ph;ctx.beginPath();ctx.arc(x(i),y,3.5,0,Math.PI*2);ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim();ctx.fill();});
  }else{
    const slot=pw/12,bw=Math.max(5,Math.min(34,slot*.62));
    vals.forEach((v,i)=>{
      if(v.a===null||v.b===null||v.a<0||v.b<0)return;
      const base=top+ph;
      if(type==="stack"){
        const ha=v.a/max*ph,hb=v.b/max*ph;
        ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim();ctx.fillRect(x(i)-bw/2,base-ha,bw,ha);
        ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t2").trim();ctx.fillRect(x(i)-bw/2,base-ha-hb,bw,hb);
      }else{
        const hh=(v.a+v.b)/max*ph;ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim();ctx.fillRect(x(i)-bw/2,base-hh,bw,hh);
      }
    });
  }
  ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text").trim();ctx.font=(w<420?"10px":"12px")+" system-ui,sans-serif";ctx.textAlign="center";
  months.forEach((m,i)=>ctx.fillText(m,x(i),h-12));ctx.textAlign="left";
}

function renderAdvancedStats(){
 const periods=[];
 for(let i=1;i<13;i++){
  const a=consumption(i,"t1"),b=consumption(i,"t2");
  if(a!==null&&b!==null&&a>=0&&b>=0)periods.push({index:i-1,month:months[i-1],t1:a,t2:b,total:a+b});
 }
 const ids=["statMax","statMin","statMedian","statDeviation","statT1Share","statT2Share"];
 if(!periods.length){
  ids.forEach(id=>$(id).textContent="—");
  $("statMaxMonth").textContent="";$("statMinMonth").textContent="";
  $("statsNote").textContent="Няма достатъчно последователни показания за статистика.";
  drawAdvancedChart([]);return;
 }
 const sorted=periods.map(p=>p.total).sort((a,b)=>a-b);
 const sum=sorted.reduce((a,b)=>a+b,0),mean=sum/sorted.length;
 const median=sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2;
 const deviation=Math.sqrt(sorted.reduce((acc,v)=>acc+Math.pow(v-mean,2),0)/sorted.length);
 const max=periods.reduce((a,b)=>b.total>a.total?b:a),min=periods.reduce((a,b)=>b.total<a.total?b:a);
 const t1=periods.reduce((a,p)=>a+p.t1,0),t2=periods.reduce((a,p)=>a+p.t2,0),all=t1+t2;
 $("statMax").textContent=fmt(max.total)+" kWh";$("statMaxMonth").textContent=max.month;
 $("statMin").textContent=fmt(min.total)+" kWh";$("statMinMonth").textContent=min.month;
 $("statMedian").textContent=fmt(median)+" kWh";
 $("statDeviation").textContent=fmt(deviation)+" kWh";
 $("statT1Share").textContent=all?fmt(t1/all*100)+"%":"—";
 $("statT2Share").textContent=all?fmt(t2/all*100)+"%":"—";
 $("statsNote").textContent="Изчислено върху "+periods.length+" валидни периода. Средно: "+fmt(mean)+" kWh; общо: "+fmt(all)+" kWh. Медианата е средната стойност на подредените периоди; стандартното отклонение показва колко варира потреблението спрямо средното.";
 drawAdvancedChart(periods);
}

function drawAdvancedChart(periods){
 const c=$("advancedChart"),{ctx,w,h}=fitCanvas(c,c.parentElement.clientHeight||250);
 ctx.clearRect(0,0,w,h);
 if(!periods.length){ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-empty").trim();ctx.font="15px system-ui,sans-serif";ctx.textAlign="center";ctx.fillText("Няма данни за графиката.",w/2,h/2);ctx.textAlign="left";return;}
 const max=Math.max(1,...periods.map(p=>p.total))*1.18,left=w<420?43:58,right=12,top=22,bottom=38,ph=h-top-bottom,pw=w-left-right;
 ctx.font="12px system-ui,sans-serif";ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-grid").trim();ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text").trim();
 for(let j=0;j<=4;j++){const y=top+ph*j/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w-right,y);ctx.stroke();ctx.fillText(fmt(max*(4-j)/4),4,y+4);}
 const slot=pw/12,bw=Math.max(5,Math.min(34,slot*.62));
 for(const p of periods){
  const x=left+pw*(p.index+.5)/12,base=top+ph,ha=p.t1/max*ph,hb=p.t2/max*ph;
  ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim();ctx.fillRect(x-bw/2,base-ha,bw,ha);
  ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t2").trim();ctx.fillRect(x-bw/2,base-ha-hb,bw,hb);
 }
 ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text").trim();ctx.font=(w<420?"10px":"12px")+" system-ui,sans-serif";ctx.textAlign="center";
 months.forEach((m,i)=>ctx.fillText(m,left+pw*(i+.5)/12,h-12));
 const legendY=10,legendX=Math.max(left+pw-116,left);
 ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t1").trim();ctx.fillRect(legendX,legendY,9,9);ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text-strong").trim();ctx.textAlign="left";ctx.fillText("T1",legendX+13,legendY+9);
 ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-t2").trim();ctx.fillRect(legendX+48,legendY,9,9);ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue("--chart-text-strong").trim();ctx.fillText("T2",legendX+61,legendY+9);
 ctx.textAlign="left";
}

async function saveReportDay(){
  const day=normalizeReportDay($("reportDaySelect").value),userId=currentUser?.id,requestId=++reportDaySaveRequest;
  if(!userId){$("reportDayStatus").textContent="Няма активна потребителска сесия.";return;}
  $("saveReportDay").disabled=true;$("reportDayStatus").textContent="Запазване на настройката...";
  try{
    const {data:result,error}=await sb.auth.updateUser({data:{report_day:day}});
    if(error)throw error;
    if(requestId!==reportDaySaveRequest||currentUser?.id!==userId)return;
    currentUser=result.user||currentUser;reportDay=day;$("reportDaySelect").value=String(day);
    populateDates();render();checkReadingReminder();
    $("reportDayStatus").textContent="Отчетният ден ("+day+") е запазен. Съществуващите отчети запазват първоначалните си дати.";
  }catch(error){
    if(requestId===reportDaySaveRequest&&currentUser?.id===userId)$("reportDayStatus").textContent="Грешка при запазване: "+error.message;
  }finally{if(requestId===reportDaySaveRequest)$("saveReportDay").disabled=false;}
}
function setupYears(){
  const reportSelect=$("reportDaySelect");for(let day=1;day<=31;day++){const o=document.createElement("option");o.value=day;o.textContent="Ден "+day;reportSelect.appendChild(o);}reportSelect.value=String(reportDay);$("saveReportDay").addEventListener("click",saveReportDay);$("date").addEventListener("change",loadForm);
  const y=$("yearSelect"),c1=$("compareYear1"),c2=$("compareYear2");
  for(let n=2027;n<=2100;n++){
    const o=document.createElement("option");o.value=n;o.textContent=n;y.appendChild(o);
    c1.appendChild(o.cloneNode(true));c2.appendChild(o.cloneNode(true));
  }
  y.value=String(selectedYear);c1.value="2027";c2.value="2028";
  y.addEventListener("change",async()=>{
    selectedYear=Number(y.value);
    const targetYear=selectedYear,userId=currentUser?.id;
    loadLocalYear();populateDates();
    if(userId){
      try{
        await loadCloud();
        if(currentUser?.id!==userId||selectedYear!==targetYear)return;
        loadForm();loadCorrectionHistory();
      }catch(e){
        if(currentUser?.id!==userId||selectedYear!==targetYear)return;
        setSyncStatus("Офлайн — показани са локалните данни");
        $("formmsg").textContent="Неуспешно зареждане от облака: "+e.message+". Показан е последният наличен локален архив; промените не са синхронизирани.";
      }
    }
  });
  applyTheme(document.documentElement.dataset.theme||"dark",false);
  setupSectionNavigation();
  $("themeToggle").addEventListener("click",()=>applyTheme(document.documentElement.dataset.theme==="dark"?"light":"dark"));
  $("chartType").addEventListener("change",drawChart);
  window.addEventListener("resize",()=>{if(resizeFrame)cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;drawChart();renderAdvancedStats();});});
  $("saveTariffs").addEventListener("click",saveTariffs);
  $("compareBtn").addEventListener("click",compareSelectedYears);
  $("compareMonthsBtn").addEventListener("click",compareMonthsByYear);
  $("enableNotifications").addEventListener("click",enableReadingNotifications);
}
async function compareSelectedYears(){
  const first=Number($("compareYear1").value),second=Number($("compareYear2").value);
  const target=$("compareResult"),card=$("yearCompareCard"),button=$("compareBtn");
  const userId=currentUser?.id,requestId=++yearCompareRequest;
  card.classList.add("is-visible");
  if(!userId){target.textContent="Няма активна потребителска сесия.";return;}
  if(!Number.isInteger(first)||!Number.isInteger(second)||first<2027||second<2027||first===second){target.textContent="Избери две различни години.";return;}
  button.disabled=true;target.textContent="Изчисляване...";
  try{
    const {data:rows,error}=await sb.from("electricity_readings").select("id,t1,t2").eq("user_id",userId);
    if(error)throw error;
    if(requestId!==yearCompareRequest||currentUser?.id!==userId)return;
    function yearTotal(year){
      const map={};
      (rows||[]).forEach(r=>{const id=Number(r.id);if(belongsToYear(id,year))map[rowIndex(id,year)]={t1:Number(r.t1),t2:Number(r.t2)};});
      let sum=0;
      for(let i=1;i<13;i++)if(map[i]&&map[i-1]){
        const t1=map[i].t1-map[i-1].t1,t2=map[i].t2-map[i-1].t2;
        if(Number.isFinite(t1)&&Number.isFinite(t2)&&t1>=0&&t2>=0)sum+=t1+t2;
      }
      return sum;
    }
    const a=yearTotal(first),b=yearTotal(second),diff=b-a,pct=a===0?null:diff/a*100;
    target.innerHTML="<div class='compare-result-heading'>Общо потребление</div><div class='compare-result-metrics'><div class='compare-metric'><span>"+first+" г.</span><strong>"+fmt(a)+" <small>kWh</small></strong></div><div class='compare-metric'><span>"+second+" г.</span><strong>"+fmt(b)+" <small>kWh</small></strong></div><div class='compare-metric compare-difference'><span>Разлика</span><strong>"+(diff>0?"+":"")+fmt(diff)+" <small>kWh</small></strong><em>"+(pct===null?"няма база за процент":(pct>0?"+":"")+fmt(pct)+"%")+"</em></div></div>";
  }catch(error){
    if(requestId===yearCompareRequest&&currentUser?.id===userId)target.textContent="Грешка при сравнение: "+(error?.message||"неизвестна грешка");
  }finally{if(requestId===yearCompareRequest)button.disabled=false;}
}
async function compareMonthsByYear(){
  const first=Number($("compareYear1").value),second=Number($("compareYear2").value);
  const target=$("monthlyCompare"),button=$("compareMonthsBtn");
  const userId=currentUser?.id,requestId=++monthlyCompareRequest;
  if(!userId){target.textContent="Няма активна потребителска сесия.";return;}
  if(!Number.isInteger(first)||!Number.isInteger(second)||first<2027||second<2027||first===second){target.textContent="Избери две различни години.";return;}
  button.disabled=true;target.textContent="Зареждане на месечните данни...";
  try{
    const years=[first,second],bounds=years.map(year=>yearBounds(year));
    const min=Math.min(...bounds.map(b=>b[0])),max=Math.max(...bounds.map(b=>b[1]));
    const {data:rows,error}=await sb.from("electricity_readings").select("id,t1,t2").eq("user_id",userId).gte("id",min).lte("id",max).order("id");
    if(error)throw error;
    if(requestId!==monthlyCompareRequest||currentUser?.id!==userId)return;
    const maps=years.map(year=>{
      const map={};
      (rows||[]).forEach(r=>{const id=Number(r.id);if(belongsToYear(id,year))map[rowIndex(id,year)]={t1:Number(r.t1),t2:Number(r.t2)};});
      return map;
    });
    let html="<table style='min-width:620px'><thead><tr><th>Месец</th><th>"+first+" (kWh)</th><th>"+second+" (kWh)</th><th>Разлика "+second+" − "+first+"</th></tr></thead><tbody>";
    let count=0;
    for(let i=1;i<13;i++){
      const values=maps.map(map=>{
        if(!map[i]||!map[i-1])return null;
        const t1=map[i].t1-map[i-1].t1,t2=map[i].t2-map[i-1].t2;
        return Number.isFinite(t1)&&Number.isFinite(t2)&&t1>=0&&t2>=0?t1+t2:null;
      });
      const delta=values[0]!==null&&values[1]!==null?values[1]-values[0]:null;
      if(values.some(v=>v!==null))count++;
      html+="<tr><td>"+months[i-1]+"</td><td>"+fmt(values[0])+"</td><td>"+fmt(values[1])+"</td><td>"+(delta===null?"—":(delta>0?"+":"")+fmt(delta)+" kWh")+"</td></tr>";
    }
    html+="</tbody></table>";
    target.innerHTML=count?html:"<p class='k'>Няма достатъчно съпоставими месечни показания за избраните години.</p>";
    decorateMobileTable(target.querySelector("table"));
  }catch(error){
    if(requestId===monthlyCompareRequest&&currentUser?.id===userId)target.textContent="Грешка при месечното сравнение: "+(error?.message||"неизвестна грешка");
  }finally{if(requestId===monthlyCompareRequest)button.disabled=false;}
}
function download(name,content,type){
  const blob=new Blob([content],{type}),a=document.createElement("a"),url=URL.createObjectURL(blob);
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$("export").onclick=()=>{
  const lines=[["Отчетна дата","Период","T1 показание kWh","T2 показание kWh","Разход T1 kWh","Разход T2 kWh","Общо kWh"]];
  dates.forEach((d,i)=>{const x=data[i]||{},a=consumption(i,"t1"),b=consumption(i,"t2");lines.push([x.report_date?displayDate(x.report_date):d,labels[i],x.t1??"",x.t2??"",a??"",b??"",a!==null&&b!==null?a+b:""]);});
  download("elektro_monitoring_"+selectedYear+".csv","\ufeff"+lines.map(r=>r.join(";")).join("\n"),"text/csv;charset=utf-8");
};
$("backup").onclick=()=>download("elektro_monitoring_"+selectedYear+"_backup.json",JSON.stringify(data,null,2),"application/json");
$("restore").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  if(busy){$("formmsg").textContent="Изчакай текущата операция да приключи, преди да възстановиш архив.";e.target.value="";return;}
  const targetYear=selectedYear,userId=currentUser?.id,restoreReportDay=reportDay;
  busy=true;$("save").disabled=true;$("reset").disabled=true;e.target.disabled=true;
  try{
    if(!userId)throw new Error("Няма активна потребителска сесия.");
    const archive=JSON.parse(await file.text());
    if(!archive||typeof archive!=="object"||Array.isArray(archive))throw new Error("Невалиден архив.");
    const restored={};
    for(const [id,value] of Object.entries(archive)){
      const i=Number(id);
      if(!Number.isInteger(i)||i<0||i>=13||!value||typeof value!=="object"||Array.isArray(value)||
        value.t1===null||value.t1===""||typeof value.t1==="boolean"||
        value.t2===null||value.t2===""||typeof value.t2==="boolean"||
        !Number.isFinite(Number(value.t1))||!Number.isFinite(Number(value.t2))||
        Number(value.t1)<0||Number(value.t2)<0)throw new Error("Архивът съдържа невалидни показания.");
      const reportDate=value.report_date;
      if(reportDate&&(
        typeof reportDate!=="string"||
        !/^\d{4}-\d{2}-\d{2}$/.test(reportDate)||
        Number.isNaN(new Date(reportDate+"T00:00:00Z").getTime())||
        new Date(reportDate+"T00:00:00Z").toISOString().slice(0,10)!==reportDate
      ))throw new Error("Архивът съдържа невалидна отчетна дата.");
      restored[i]={t1:Number(value.t1),t2:Number(value.t2),...(reportDate?{report_date:reportDate}:{})};
    }
    if(!confirm("Възстановяването ще замени показанията само за "+targetYear+" г. Да продължа ли?"))return;
    $("formmsg").textContent="Възстановяване...";
    const bounds=yearBounds(targetYear);
    Object.entries(restored).forEach(([id,value])=>{
      if(!value.report_date)value.report_date=dateToISO(makeDates(targetYear,restoreReportDay)[Number(id)]);
    });
    const records=Object.entries(restored).map(([id,value])=>({user_id:userId,id:rowId(targetYear,Number(id)),t1:value.t1,t2:value.t2,report_date:value.report_date}));
    const {data:existing,error:readError}=await sb.from("electricity_readings").select("id,t1,t2,report_date").eq("user_id",userId).gte("id",bounds[0]).lte("id",bounds[1]);
    if(readError)throw readError;
    if(records.length){
      const {error}=await sb.from("electricity_readings").upsert(records,{onConflict:"user_id,id"});
      if(error)throw error;
    }
    const keepIds=new Set(records.map(record=>record.id));
    const obsolete=(existing||[]).map(row=>Number(row.id)).filter(id=>!keepIds.has(id));
    if(obsolete.length){
      const {error}=await sb.from("electricity_readings").delete().eq("user_id",userId).in("id",obsolete);
      if(error)throw new Error("Новите показания са качени, но част от старите записи не бяха изтрити. Повтори възстановяването след проверка. "+error.message);
    }
    if(userId===currentUser?.id&&targetYear===selectedYear){
      cloudLoadRequest++;
      data=restored;populateDates();persistLocal();loadForm();
      $("formmsg").textContent="Резервното копие за "+targetYear+" г. е възстановено.";
      loadCorrectionHistory();
    }
  }catch(error){
    $("formmsg").textContent="Грешка при възстановяване: "+(error?.message||"неизвестна грешка");
  }finally{
    e.target.value="";e.target.disabled=false;busy=false;$("save").disabled=false;$("reset").disabled=false;
  }
};
$("reset").onclick=async()=>{
  if(busy){$("formmsg").textContent="Изчакай текущата операция да приключи, преди да изтриеш данни.";return;}
  const targetYear=selectedYear,userId=currentUser?.id;
  if(!userId){$("formmsg").textContent="Няма активна потребителска сесия.";return;}
  if(!confirm("Сигурен ли си, че искаш да изтриеш показанията само за "+targetYear+" г.?"))return;
  busy=true;$("reset").disabled=true;$("save").disabled=true;$("restore").disabled=true;
  try{
    const b=yearBounds(targetYear);
    const {error}=await sb.from("electricity_readings").delete().eq("user_id",userId).gte("id",b[0]).lte("id",b[1]);
    if(error)throw error;
    if(currentUser?.id!==userId||selectedYear!==targetYear)return;
    cloudLoadRequest++;
    data={};persistLocal();loadForm();loadCorrectionHistory();$("formmsg").textContent="Показанията за "+targetYear+" г. са изтрити.";
  }catch(error){if(currentUser?.id===userId&&selectedYear===targetYear)alert("Грешка при изтриване: "+error.message);}
  finally{busy=false;$("reset").disabled=false;$("save").disabled=false;$("restore").disabled=false;}
};



function renderUsageAlerts(){
  const warnings=[];
  for(let i=1;i<13;i++){
    if(!data[i]||!data[i-1])continue;
    const a=consumption(i,"t1"),b=consumption(i,"t2");
    if(a===null||b===null)continue;
    if(a<0||b<0)warnings.push(labels[i]+": показание е по-ниско от предходното — провери за корекция или смяна на електромера.");
    const recent=[];
    for(let p=Math.max(1,i-3);p<i;p++){
      const x=consumption(p,"t1"),y=consumption(p,"t2");
      if(x!==null&&y!==null&&x>=0&&y>=0)recent.push(x+y);
    }
    const current=a+b;
    if(recent.length>=2){
      const avg=recent.reduce((s,v)=>s+v,0)/recent.length;
      if(current>avg*1.3)warnings.push(labels[i]+": потреблението ("+fmt(current)+" kWh) е над 30% над скорошното средно ("+fmt(avg)+" kWh).");
    }
  }
  $("usageAlerts").textContent=warnings.length?warnings.join(" "):"Няма установени необичайни стойности за наличните последователни периоди.";
}
function reminderDue(){
  const now=new Date(),yearOffset=now.getFullYear()-selectedYear;
  const idx=yearOffset===0?now.getMonth():(yearOffset===1&&now.getMonth()===0?12:-1);
  if(idx<0||idx>12)return null;
  const lastDay=new Date(selectedYear,idx+1,0).getDate(),dueDate=new Date(selectedYear,idx,Math.min(reportDay,lastDay));
  if(now<dueDate||data[idx])return null;
  return {index:idx,date:dates[idx],label:labels[idx]};
}
function checkReadingReminder(){
  const due=reminderDue();
  if(!due){$("reminderStatus").textContent="Няма просрочен отчет за текущия месец в избраната година.";return;}
  $("reminderStatus").textContent="Напомняне: въведи показанията за "+due.date+" ("+due.label+").";
  if("Notification" in window&&Notification.permission==="granted"){
    const stamp=userStorageKey("reminder-"+selectedYear+"-"+due.index+"-"+new Date().toDateString());
    try{
      if(!localStorage.getItem(stamp)){
        new Notification("ЕлектроПанел",{body:"Време е да въведеш показанията за "+due.date+"."});
        localStorage.setItem(stamp,"1");
      }
    }catch(error){
      $("notificationStatus").textContent="Известието не може да бъде запазено в браузъра.";
    }
  }
}
async function enableReadingNotifications(){
  if(!("Notification" in window)){$("notificationStatus").textContent="Този браузър не поддържа известия.";return;}
  $("enableNotifications").disabled=true;
  try{
    const permission=await Notification.requestPermission();
    $("notificationStatus").textContent=permission==="granted"?"Известията са разрешени. Напомнянето се проверява при отваряне на приложението.":"Разрешението за известия не е дадено.";
    checkReadingReminder();
  }catch(error){
    $("notificationStatus").textContent="Неуспешна заявка за разрешение за известия: "+(error?.message||"неизвестна грешка");
  }finally{
    $("enableNotifications").disabled=false;
  }
}
async function loadCorrectionHistory(){
  const target=$("correctionHistory"),requestId=++correctionHistoryRequest;
  const year=selectedYear,userId=currentUser?.id;
  if(!userId){target.textContent="Няма активна сесия.";return;}
  target.innerHTML="<p class='k'>Зареждане на историята...</p>";
  try{
    const {data:items,error}=await sb.from("electricity_reading_changes").select("period_index,old_t1,old_t2,new_t1,new_t2,changed_at").eq("user_id",userId).eq("reading_year",year).order("changed_at",{ascending:false}).limit(30);
    if(requestId!==correctionHistoryRequest||year!==selectedYear||userId!==currentUser?.id)return;
    if(error)throw error;
    if(!items||!items.length){target.innerHTML="<p class='k'>Няма записани корекции за "+year+" г.</p>";return;}
    let html="<table style='min-width:680px'><thead><tr><th>Дата на промяната</th><th>Отчетен период</th><th>Преди (T1 / T2)</th><th>След (T1 / T2)</th></tr></thead><tbody>";
    items.forEach(item=>{
      const when=escapeHtml(new Date(item.changed_at).toLocaleString("bg-BG"));
      const reportDate=escapeHtml(data[item.period_index]?.report_date?displayDate(data[item.period_index].report_date):dates[item.period_index]);html+="<tr><td>"+when+"</td><td>"+reportDate+"</td><td>"+fmt(Number(item.old_t1))+" / "+fmt(Number(item.old_t2))+"</td><td>"+fmt(Number(item.new_t1))+" / "+fmt(Number(item.new_t2))+"</td></tr>";
    });
    target.innerHTML=html+"</tbody></table>";
    decorateMobileTable(target.querySelector("table"));
  }catch(error){
    if(requestId!==correctionHistoryRequest||year!==selectedYear||userId!==currentUser?.id)return;
    const message=document.createElement("p");message.className="k";message.textContent="Историята не може да се зареди. Провери дали е създадена таблицата electricity_reading_changes в Supabase. "+error.message;target.replaceChildren(message);
  }
}


function annualReportHtml(year,map,day=reportDay,rate=tariffs){
 const ds=makeDates(year,day);let t1=0,t2=0,count=0;
 const rows=ds.map((date,i)=>{const x=map[i]||{},p=map[i-1];date=escapeHtml(x.report_date?displayDate(x.report_date):date);const a=i&&p&&x.t1!==undefined?x.t1-p.t1:null;const b=i&&p&&x.t2!==undefined?x.t2-p.t2:null;const ok=a!==null&&b!==null&&a>=0&&b>=0;if(ok){t1+=a;t2+=b;count++;}return "<tr><td>"+date+"</td><td>"+labels[i]+"</td><td>"+(x.t1??"—")+"</td><td>"+(x.t2??"—")+"</td><td>"+(ok?fmt(a):"—")+"</td><td>"+(ok?fmt(b):"—")+"</td><td>"+(ok?fmt(a+b):"—")+"</td></tr>";}).join("");
 const total=t1+t2,cost=rate.t1===null||rate.t2===null?null:t1*rate.t1+t2*rate.t2;
 return "<!doctype html><html lang='bg'><meta charset='utf-8'><title>ЕлектроПанел "+year+"</title><body onload='window.print()'><style>body{font:14px Arial;margin:24px;color:#172033}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #ccd6e3;padding:7px;text-align:right}th{background:#f1f5f9}th:first-child,td:first-child,th:nth-child(2),td:nth-child(2){text-align:left}.summary{display:flex;gap:20px;flex-wrap:wrap;margin:18px 0}</style><h1>ЕлектроПанел — "+year+"</h1><p>Панел за наблюдение на консумацията на електроенергия</p><div class='summary'><div>Общо: "+fmt(total)+" kWh</div><div>T1: "+fmt(t1)+" kWh</div><div>T2: "+fmt(t2)+" kWh</div><div>Валидни периоди: "+count+"</div>"+(cost===null?"":"<div>Ориентировъчна стойност: "+fmt(cost)+" €</div>")+"</div><table><thead><tr><th>Дата</th><th>Период</th><th>T1 показание</th><th>T2 показание</th><th>Разход T1</th><th>Разход T2</th><th>Общо kWh</th></tr></thead><tbody>"+rows+"</tbody></table><p>Стойността е ориентировъчна и използва текущите тарифи, ако са зададени.</p></body></html>";
}
async function exportAnnualPdf(){
 const status=$("reportStatus"),button=$("exportAnnualPdf"),userId=currentUser?.id,targetYear=selectedYear,exportReportDay=reportDay,exportTariffs={...tariffs};
 if(!userId){status.textContent="Няма активна потребителска сесия.";return;}
 button.disabled=true;status.textContent="Подготвяне на годишния отчет...";
 const w=window.open("","_blank");
 try{
  if(!w)throw new Error("Браузърът блокира прозореца. Разреши изскачащите прозорци.");
  const b=yearBounds(targetYear),{data:rs,error}=await sb.from("electricity_readings").select("id,t1,t2,report_date").eq("user_id",userId).gte("id",b[0]).lte("id",b[1]).order("id");
  if(error)throw error;
  if(currentUser?.id!==userId||selectedYear!==targetYear)throw new Error("Профилът или избраната година се промениха. Стартирай експорта отново.");
  const map={};(rs||[]).forEach(r=>map[rowIndex(Number(r.id),targetYear)]={t1:Number(r.t1),t2:Number(r.t2),report_date:r.report_date});
  w.document.open();w.document.write(annualReportHtml(targetYear,map,exportReportDay,exportTariffs));w.document.close();status.textContent="Отчетът е отворен за печат. Избери „Запази като PDF“.";
 }catch(e){if(w)w.close();status.textContent="Грешка: "+e.message;}finally{button.disabled=false;}
}
async function exportAllYearsExcel(){
 const status=$("reportStatus"),button=$("exportAllExcel"),userId=currentUser?.id,exportReportDay=reportDay;
 if(!window.XLSX){status.textContent="Excel библиотеката не е заредена. Провери интернет връзката.";return;}
 if(!userId){status.textContent="Няма активна потребителска сесия.";return;}
 button.disabled=true;status.textContent="Зареждане на всички години...";
 try{
  const {data:rs,error}=await sb.from("electricity_readings").select("id,t1,t2,report_date").eq("user_id",userId).order("id");
  if(error)throw error;
  if(currentUser?.id!==userId)throw new Error("Потребителската сесия се промени. Стартирай експорта отново.");
  const wb=XLSX.utils.book_new(),detail=[["Година","Отчетна дата","Период","T1 показание kWh","T2 показание kWh","Разход T1 kWh","Разход T2 kWh","Общо kWh"]],annual=[["Година","T1 общо kWh","T2 общо kWh","Общо kWh","Валидни периоди"]];
  for(let y=2027;y<=2100;y++){
   const m={};(rs||[]).forEach(r=>{const id=Number(r.id);if(belongsToYear(id,y))m[rowIndex(id,y)]={t1:Number(r.t1),t2:Number(r.t2),report_date:r.report_date};});
   let aSum=0,bSum=0,n=0;
   for(let i=0;i<13;i++){
    const x=m[i]||{},p=m[i-1],a=i&&p&&x.t1!==undefined?x.t1-p.t1:null,b=i&&p&&x.t2!==undefined?x.t2-p.t2:null,ok=a!==null&&b!==null&&a>=0&&b>=0;
    detail.push([y,x.report_date?displayDate(x.report_date):makeDates(y,exportReportDay)[i],labels[i],x.t1??"",x.t2??"",ok?a:"",ok?b:"",ok?a+b:""]);
    if(ok){aSum+=a;bSum+=b;n++;}
   }
   if(Object.keys(m).length)annual.push([y,aSum,bSum,aSum+bSum,n]);
  }
  const d=XLSX.utils.aoa_to_sheet(detail),a=XLSX.utils.aoa_to_sheet(annual);
  d["!cols"]=[{wch:10},{wch:16},{wch:22},{wch:18},{wch:18},{wch:18},{wch:18},{wch:18}];a["!cols"]=[{wch:12},{wch:18},{wch:18},{wch:18},{wch:18}];
  XLSX.utils.book_append_sheet(wb,a,"Годишно обобщение");XLSX.utils.book_append_sheet(wb,d,"Всички показания");XLSX.writeFile(wb,"elektro_monitoring_all_years.xlsx");
  status.textContent="Excel архивът е създаден.";
 }catch(e){status.textContent="Грешка: "+e.message;}finally{button.disabled=false;}
}
$("exportAnnualPdf").addEventListener("click",exportAnnualPdf);$("exportAllExcel").addEventListener("click",exportAllYearsExcel);
/* Проверка дали потребителят вече е влязъл */
async function init(){
  let authEventVersion=0;
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==="SIGNED_IN"||event==="SIGNED_OUT"||event==="PASSWORD_RECOVERY")authEventVersion++;
    if(event==="SIGNED_OUT"){appStartRequest++;cloudLoadRequest++;correctionHistoryRequest++;tariffLoadRequest++;yearCompareRequest++;monthlyCompareRequest++;const oldChannel=channel;channel=null;if(oldChannel)sb.removeChannel(oldChannel).catch(error=>console.warn("Realtime sign-out cleanup:",error));currentUser=null;$("profileName").textContent="";$("profileName").style.display="none";showmonitoring(false);}
    if(event==="PASSWORD_RECOVERY"){
      currentUser=session?.user||null;
      showmonitoring(false);
      $("updatepassbtn").style.display="inline-block";
      $("loginmsg").textContent="Въведи новата си парола и натисни „Запази нова парола“.";
    }
  });
  const initialAuthEventVersion=authEventVersion;
  try{
    const {data:sessionData,error}=await sb.auth.getSession();
    if(initialAuthEventVersion!==authEventVersion)return;
    if(error)throw error;
    if(sessionData.session){currentUser=sessionData.session.user;await startApp();}
    else showmonitoring(false);
  }catch(error){
    if(initialAuthEventVersion!==authEventVersion)return;
    currentUser=null;
    showmonitoring(false);
    $("loginmsg").textContent="Неуспешна проверка на сесията: "+error.message;
  }
}
init();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .catch(error => console.error("Service Worker:", error));
  });
}
