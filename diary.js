'use strict';
const url = 'https://oyetsxrhugywjcfqjbit.supabase.co';
const journalUrl = 'https://jackmack1.github.io/Transformers-Campaign-Journal/';
const apikey = 'sb_publishable_oeTAIwPxUwkZQ-Ygyay5Ig_h_441x_H';
const $ = id => document.getElementById(id);
let token, memberships, generation = 0;
let client, channel, timer, pending, live=false;
const syncStatus=document.createElement('small');
$('refresh').before(syncStatus);
function stopSync(){
  clearInterval(timer);
  clearTimeout(pending);
  generation++;
  live=false;
  const old=channel;
  channel=null;
  if(old) client.removeChannel(old);
}
function startSync(){
  stopSync();
  const campaign=$('campaign').value;
  syncStatus.textContent='Connecting…';
  const current=channel=client.channel('diary-'+generation);
  function changed(){
    if(channel!==current || pending) return;
    pending=setTimeout(()=>{pending=null;refresh()},180);
  }
  pending=null;
  for(const event of ['INSERT','UPDATE']){
    current.on('postgres_changes',{event,schema:'public',table:'diary_chapter_changes',filter:'campaign=eq.'+campaign},()=>{
    if(channel===current){changed();loadBanner(campaign);if(gm && $('invites').open)listInvites().catch(report)}
    });
    current.on('postgres_changes',{event,schema:'public',table:'diary_entries',filter:'campaign=eq.'+campaign},changed);
  }
  current.subscribe(status=>{
    if(channel!==current)return;
    live=status==='SUBSCRIBED';
    syncStatus.textContent=live?'● Live':'Reconnecting · auto-refresh';
    if(live) changed();
  });
  let ticks=0;
  timer=setInterval(()=>{
    if(!document.hidden && (!live || ++ticks>=6)){ticks=0;refresh()}
  },10000);
}
function catchUp(){if(channel && !document.hidden)refresh()}
document.addEventListener('visibilitychange',catchUp);
window.addEventListener('online',catchUp);
async function request(path, data, method = data ? 'POST':'GET') {
  const headers = {apikey, 'Content-Type':'application/json'};
  if(method==='PATCH') headers.Prefer='return=representation';
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url + path, {headers, method, body:JSON.stringify(data),cache:'no-store'});
  const text = await response.text();
  const result = text && JSON.parse(text);
  if (!response.ok) throw Error(result.msg || result.message || 'Request failed');
  return result;
}
function report(error) { $('message').textContent = error.message; }
function clearPasswords(){
  $('password').value=$('confirmPassword').value='';
  $('showPassword').checked=false;
  $('password').type=$('confirmPassword').type='password';
}
function showAccess(signup){
  clearPasswords();
  $('access').hidden=true;
  $('login').hidden=false;
  $('accessStatus').textContent='';
  $('accessTitle').textContent=$('accessSubmit').textContent=signup?'Create account':'Sign in';
  $('signupHelp').hidden=$('signupFields').hidden=$('confirmPassword').disabled=!signup;
  $('password').autocomplete=signup?'new-password':'current-password';
  $('password').minLength=signup?8:1;
  if(signup)$('password').setAttribute('aria-describedby','passwordHelp');
  else $('password').removeAttribute('aria-describedby');
  $('email').focus();
}
$('chooseLogin').onclick=()=>showAccess(false);
$('chooseSignup').onclick=()=>showAccess(true);
// Keep the existing password sign-in flow. Never retain email link credentials.
{
  const callback=new URLSearchParams(location.hash.slice(1));
  if(callback.has('access_token')||callback.has('error')){
    history.replaceState(null,'',location.pathname+location.search);
    showAccess(false);
    $('accessStatus').textContent=callback.has('error')
      ? 'This link is invalid or expired. Try signing in or use your latest confirmation email.'
      : 'Sign in to continue to your campaign journal.';
  }
}
$('accessBack').onclick=()=>{
  clearPasswords();
  $('login').hidden=true;
  $('access').hidden=false;
  $($('confirmPassword').disabled?'chooseLogin':'chooseSignup').focus();
};
$('showPassword').onchange=()=>{
  $('password').type=$('confirmPassword').type=$('showPassword').checked?'text':'password';
};
$('login').onsubmit = async event => {
  event.preventDefault();
  const signup = !$('confirmPassword').disabled;
  if(signup && $('password').value!==$('confirmPassword').value){
    $('accessStatus').textContent='Passwords do not match. Enter the same password twice.';
    $('confirmPassword').focus();
    return;
  }
  $('accessStatus').textContent=signup?'Creating account…':'Signing in…';
  $('login').inert = true;
  try {
    const session = await request('/auth/v1/' + (signup ? 'signup?redirect_to='+encodeURIComponent(journalUrl):'token?grant_type=password'),
      {email:$('email').value.trim(),password:$('password').value});
    clearPasswords();
    if (!session.access_token){
      showAccess(false);
      $('accessStatus').textContent='Check your email to confirm your account, then return here to sign in.';
      return;
    }
    client=window.supabase.createClient(url,apikey,{auth:{persistSession:false,detectSessionInUrl:false,autoRefreshToken:true}});
    client.auth.onAuthStateChange((event,next)=>{
      if(next) token=next.access_token;
      if(event==='SIGNED_OUT'){
        showTheme();
        $('categoryDialog').close();
        $('firstProfile').hidden=true;
        $('retryStart').hidden=true;
        $('leaveDialog').close();
        $('profilePage').close();
        $('profileButton').hidden=true;
        clearInterval(inboxTimer);
        $('inbox').hidden=true;
        $('offers').replaceChildren();
        $('crew').hidden=true;
        $('crewList').replaceChildren();
        bannerVersion++;
        paintBanner('campaignHero',null);
        $('campaignHero').classList.add('welcome');
        $('title').textContent='Campaign Journal';
        $('role').textContent='TRANSFORMERS';
        $('master').hidden=true;
        $('consolePanel').close();
        stopSync();
        token=null;
        $('feed').replaceChildren();
        $('message').textContent='Session ended. Sign out and sign in again.';
      }
    });
    const login=await client.auth.setSession(session);
    if(login.error)throw login.error;
    token=login.data.session.access_token;
    user=session.user.id;
    $('login').hidden = true;
    $('logout').hidden=false;
    await startJournal();
  } catch(error) { $('accessStatus').textContent=error.message; }
  finally { $('login').inert = false; }
};
let inboxTimer, checking=false, responding=false, lastOffers='';
let nickname='',leaving='';
async function startJournal(){
  $('retryStart').hidden=true;
  $('message').textContent='Loading journal…';
  try{
    if(!nickname){
      const [profile]=await request('/rest/v1/diary_profiles?select=nickname');
      if(!token)return;
      nickname=profile?.nickname||'';
      if(!nickname){
        $('message').textContent='';
        $('firstProfile').hidden=false;
        $('firstName').focus();
        return;
      }
    }
    await loadMemberships();
    if(!token)return;
    $('profileButton').hidden=false;
    await checkOffers();
    if(!token)return;
    inboxTimer=setInterval(()=>{if(!document.hidden)checkOffers()},15000);
    request('/rest/v1/diary_masters?select=user_id').then(rows=>{
      $('master').hidden=!token||!rows.some(row=>row.user_id===user);
    }).catch(report);
  }catch(error){
    if(token){report(error);$('retryStart').hidden=false}
  }
}
$('retryStart').onclick=startJournal;
$('firstProfile').onsubmit=async event=>{
  event.preventDefault();
  $('firstProfile').inert=true;
  $('setupError').textContent='';
  try{
    await saveNickname($('firstName').value);
    $('firstProfile').hidden=true;
    if(token)await startJournal();
  }catch(error){$('setupError').textContent=error.message}
  finally{$('firstProfile').inert=false}
};
async function saveNickname(value){
  const name=value.trim();
  if(!name||name.includes('@'))throw Error('Choose a nickname without an email address.');
  await request('/rest/v1/rpc/save_diary_nickname',{chosen_name:name});
  nickname=name;
}
function profileList(){
  const joined=$('joined');
  joined.replaceChildren();
  if(!memberships.length)joined.append(element('p','No campaigns joined yet. Invitations appear on the welcome screen.'));
  for(const member of memberships){
    const row=element('article','');
    const info=element('div',member.campaign);
    info.append(element('small',({gm:'Game Master',player:'Player',observer:'Observer'})[member.role]));
    const open=element('button','Open');
    open.onclick=()=>{
      $('campaign').value=member.campaign;
      switchCampaign();
      $('profilePage').close();
    };
    const leave=element('button','Leave');
    leave.className='leave';
    leave.onclick=()=>{
      leaving=member.campaign;
      $('leaveTitle').textContent='Leave “'+leaving+'”?';
      $('leaveDialog').showModal();
      $('stay').focus();
    };
    row.append(info,open,leave);
    joined.append(row);
  }
}
$('profileClose').onclick=()=>$('profilePage').close();
$('profileButton').onclick=async()=>{
  $('profileStatus').textContent='';
  $('nickname').value=nickname;
  profileList();
  $('profilePage').showModal();
  $('nicknameForm').inert=true;
  try{
    const [profile]=await request('/rest/v1/diary_profiles?select=nickname');
    nickname=profile?.nickname||'';
    $('nickname').value=nickname;
  }catch(error){$('profileStatus').textContent=error.message}
  finally{$('nicknameForm').inert=false}
};
$('nicknameForm').onsubmit=async event=>{
  event.preventDefault();
  $('nicknameForm').inert=true;
  try{
    await saveNickname($('nickname').value);
    for(const label of $('offers').querySelectorAll('.offerDetails strong'))label.textContent='Join as '+nickname;
    $('profileStatus').textContent='Nickname saved.';
    if(memberships.length)await refresh();
  }catch(error){$('profileStatus').textContent=error.message}
  finally{$('nicknameForm').inert=false}
};
$('stay').onclick=()=>$('leaveDialog').close();
$('leaveDialog').oncancel=e=>{if($('leaveDialog').inert)e.preventDefault()};
$('leaveNow').onclick=async()=>{
  const name=leaving;
  const active=$('campaign').value;
  $('leaveDialog').inert=true;
  try{
    await request('/rest/v1/rpc/leave_diary_campaign',{target_campaign:name});
    memberships=memberships.filter(m=>m.campaign!==name);
    $('campaign').replaceChildren(...memberships.map(m=>new Option(m.campaign+' · '+m.role,m.campaign)));
    if(name!==active)$('campaign').value=active;
    else if(memberships.length)switchCampaign();
    else{
      stopSync();bannerVersion++;
      showTheme();
      entries=[];gm=false;ownName='';
      $('room').hidden=true;
      $('feed').replaceChildren();
      $('crewList').replaceChildren();
      $('pending').replaceChildren();
      paintBanner('campaignHero',null);
      $('campaignHero').classList.add('welcome');
      $('title').textContent='Campaign Journal';
      $('role').textContent='TRANSFORMERS';
      $('message').textContent='No campaigns joined. Invitations appear here automatically.';
    }
    profileList();
    $('profileStatus').textContent='You left '+name+'.';
    $('inviteNotice').textContent='';
  }catch(error){$('profileStatus').textContent=error.message}
  finally{$('leaveDialog').inert=false;$('leaveDialog').close()}
};
async function loadMemberships(preferred){
  memberships=await request('/rest/v1/diary_members?select=campaign,role&order=campaign');
  $('campaign').replaceChildren(...memberships.map(m=>new Option(m.campaign+' · '+m.role,m.campaign)));
  $('room').hidden=!memberships.length;
  if(!memberships.length){
    $('message').textContent='No campaigns yet. Ask your GM to invite your sign-in email. Invitations appear here automatically.';
    return;
  }
  if(memberships.some(m=>m.campaign===preferred))$('campaign').value=preferred;
  switchCampaign();
}
async function checkOffers(){
  if(!token||!nickname||!memberships||checking||responding)return;
  checking=true;
  try{
    const rows=await request('/rest/v1/rpc/diary_inbox',{});
    if(!token||responding||lastOffers===JSON.stringify(rows))return;
    lastOffers=JSON.stringify(rows);
    $('inbox').hidden=!rows.length;
    if(!memberships.length)$('message').textContent=rows.length?'':'No campaigns yet. Ask your GM to invite your sign-in email. Invitations appear here automatically.';
    $('offers').replaceChildren(...rows.map(row=>{
      const card=element('article','');
      const cover=element('div','');
      cover.className='hero';
      cover.append(element('small','PLAYER INVITATION'),element('h3',row.title));
      const details=element('div','');
      details.className='offerDetails';
      const info=element('div','');
      info.append(element('strong','Join as '+nickname),element('small','Expires '+new Date(row.expiry).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})));
      details.append(info);
      card.append(cover,details);
      // Load artwork once per rendered invitation, outside the 15-second inbox poll.
      request('/rest/v1/rpc/diary_invite_banner',{target_invite:row.invite_id})
        .then(data=>{if(cover.isConnected && data)paintBanner(cover,data)})
        .catch(()=>{}); // The standard starmap stays visible if artwork is unavailable.
      for(const accept of [true,false]){
        const button=element('button',accept?'Join campaign':'Decline');
        button.onclick=async()=>{
          responding=true;
          $('offers').inert=true;
          try{
            const title=await request('/rest/v1/rpc/respond_diary_invite',{invite_id:row.invite_id,accept_invite:accept});
            $('inviteNotice').textContent=accept?'Joined '+title+'.':'Declined the invitation to '+title+'.';
            if(accept)await loadMemberships(title);
          }catch(error){$('inviteNotice').textContent=error.message}
          finally{
            responding=false;
            $('offers').inert=false;
            lastOffers='';
            checkOffers();
          }
        };
        details.append(button);
      }
      return card;
    }));
  }catch(error){$('inviteNotice').textContent='Unable to check invitations. Retrying automatically.'}
  finally{checking=false}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkOffers()});
const panel=$('consolePanel');
const targetCampaign=$('targetCampaign');
let reviewGrant;
function clearReview(){
  reviewGrant=null;
  $('review').hidden=true;
}
function consoleCall(action_name,campaign_name,member_email=null){
  return request('/rest/v1/rpc/diary_console',{action_name,campaign_name,member_email});
}
function roster(emails){
  $('roster').textContent='Current GMs · '+emails.join(', ');
}
async function loadRoster(){
  clearReview();
  const name=targetCampaign.value;
  $('roster').textContent='Loading…';
  try{
    const emails=await consoleCall('list',name);
    if(name===targetCampaign.value)roster(emails);
  }catch(error){$('roster').textContent=error.message}
}
function setTargets(name){
  targetCampaign.replaceChildren(...memberships.filter(m=>m.role==='gm').map(m=>new Option(m.campaign,m.campaign)));
  if([...targetCampaign.options].some(o=>o.value===name))targetCampaign.value=name;
}
$('master').onclick=()=>{
  setTargets($('campaign').value);
  $('consoleStatus').textContent='';
  $('gmEmail').value='';
  panel.showModal();
  loadRoster();
};
$('closeConsole').onclick=()=>panel.close();
targetCampaign.onchange=()=>{ $('gmEmail').value='';loadRoster(); };
$('gmEmail').oninput=$('back').onclick=clearReview;
let graphic=null, selectionVersion=0, bannerVersion=0;
const graphicHint=$('graphicHint').textContent;
const createButton=$('createCampaign').querySelector('button:not([type=button])');
function paintBanner(id,data){
  const target=typeof id==='string'?$(id):id;
  target.style.backgroundImage=data ? 'linear-gradient(90deg,#031023f5,#07162aac 34%,transparent 74%),url("'+data+'")' : '';
}
async function loadBanner(campaign){
  const version=++bannerVersion;
  paintBanner('campaignHero',null);
  try{
    const [row]=await request('/rest/v1/diary_banners?select=graphic&campaign=eq.'+encodeURIComponent(campaign));
    if(version===bannerVersion && row)paintBanner('campaignHero',row.graphic);
  }catch(error){if(version===bannerVersion)report(error)}
}
$('newCampaign').oninput=()=>{$('graphicTitle').textContent=$('newCampaign').value.trim()||'Campaign title'};
function resetGraphic(){
  selectionVersion++;
  graphic=null;
  $('graphic').value='';
  $('resetGraphic').hidden=true;
  $('graphicHint').textContent=graphicHint;
  createButton.disabled=false;
  paintBanner('graphicPreview',null);
}
$('resetGraphic').onclick=resetGraphic;
$('graphic').onchange=async()=>{
  const file=$('graphic').files[0];
  if(!file)return resetGraphic();
  const version=++selectionVersion;
  graphic=null;
  paintBanner('graphicPreview',null);
  createButton.disabled=true;
  $('resetGraphic').hidden=false;
  $('graphicHint').textContent='Preparing preview…';
  try{
    const result=await prepareGraphic(file);
    if(version!==selectionVersion)return;
    graphic=result;
    paintBanner('graphicPreview',graphic);
    $('graphicHint').textContent='Preview ready. The header crops to fit each screen.';
    createButton.disabled=false;
  }catch{
    if(version===selectionVersion)$('graphicHint').textContent='Could not prepare this image. Choose a smaller JPG, PNG or WebP, or use the default starmap.';
  }
};
async function prepareGraphic(file){
  const src=URL.createObjectURL(file);
  try{
    if(file.size>20*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
    const image=new Image();
    image.src=src;
    await image.decode();
    const scale=Math.min(1,1920/image.naturalWidth,1440/image.naturalHeight);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d');
    context.fillStyle='#071322';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.9,.78,.62,.45]){
      const data=canvas.toDataURL('image/jpeg',quality);
      if(data.length<=1500000 && data.startsWith('data:image/jpeg;base64,/9j/'))return data;
    }
    throw Error();
  }finally{URL.revokeObjectURL(src)}
}
let draftBanner, draftVersion=0;
$('feed').before($('crew'),$('gmTools'));
let ownName='';
function renderCrew(members){
  const list=$('crewList');
  $('crewTitle').textContent='Campaign roster · '+members.length;
  ownName=members.find(m=>m.is_me)?.player_name||'';
  list.replaceChildren(...members.map(member=>{
    const entry=element('div','');
    entry.append(element('strong',member.player_name+(member.is_me?' (you)':'')),
      document.createElement('br'),element('small',({gm:'Game Master',player:'Player',observer:'Observer'})[member.member_role]));
    return entry;
  }));
}
$('useDefault').onclick=()=>saveRosterName('');
$('nameForm').onsubmit=async event=>{
  event.preventDefault();
  const name=$('rosterName').value.trim();
  if(!name||name.includes('@'))return $('nameStatus').textContent='Use a display name without an email address.';
  await saveRosterName(name);
};
async function saveRosterName(name){
  const campaign=$('campaign').value;
  $('nameForm').inert=true;
  try{
    const members=await request('/rest/v1/rpc/campaign_roster',{target_campaign:campaign,my_name:name});
    if(campaign!==$('campaign').value||!token)return;
    renderCrew(members);
    $('nameEditor').open=false;
    $('nameStatus').textContent='';
    refresh();
  }catch(error){$('nameStatus').textContent=error.message}
  finally{$('nameForm').inert=false}
};
$('editBanner').onclick=()=>{
  draftVersion++;
  $('bannerForm').reset();
  $('bannerName').textContent=$('campaign').value;
  $('bannerPreview').style.backgroundImage=$('campaignHero').style.backgroundImage;
  $('bannerStatus').textContent='Players see this graphic on invitations and the campaign dashboard.';
  $('saveBanner').disabled=true;
  $('bannerDialog').showModal();
};
$('cancelBanner').onclick=()=>$('bannerDialog').close();
$('defaultBanner').onclick=()=>{
  draftVersion++;
  draftBanner=null;
  $('bannerFile').value='';
  paintBanner('bannerPreview',null);
  $('bannerStatus').textContent='Save to restore the default starmap.';
  $('saveBanner').disabled=false;
};
$('bannerFile').onchange=async()=>{
  const file=$('bannerFile').files[0];
  if(!file)return;
  const version=++draftVersion;
  $('saveBanner').disabled=true;
  $('bannerStatus').textContent='Preparing preview…';
  try{
    const data=await prepareGraphic(file);
    if(version!==draftVersion)return;
    draftBanner=data;
    paintBanner('bannerPreview',data);
    $('bannerStatus').textContent='Preview ready. The image crops to fit each screen.';
    $('saveBanner').disabled=false;
  }catch{
    if(version===draftVersion)$('bannerStatus').textContent='Choose a smaller JPG, PNG or WebP, or use the default starmap.';
  }
};
$('bannerDialog').oncancel=e=>{if($('bannerForm').inert)e.preventDefault()};
$('bannerForm').onsubmit=async e=>{
  e.preventDefault();
  if($('saveBanner').disabled)return;
  const campaign=$('bannerName').textContent;
  $('bannerForm').inert=true;
  try{
    await request('/rest/v1/rpc/update_diary_banner',{target_campaign:campaign,banner:draftBanner});
    bannerVersion++;
    paintBanner('campaignHero',draftBanner);
    $('bannerDialog').close();
  }catch(error){$('bannerStatus').textContent=error.message}
  finally{$('bannerForm').inert=false}
};
$('createCampaign').onsubmit=async event=>{
  event.preventDefault();
  if(createButton.disabled)return;
  const name=$('newCampaign').value.trim();
  if(!name)return;
  panel.inert=true;
  try{
    const emails=graphic ? await request('/rest/v1/rpc/create_diary_with_banner',{campaign_name:name,banner:graphic}) : await consoleCall('create',name);
    memberships.push({campaign:name,role:'gm'});
    $('campaign').add(new Option(name+' · gm',name));
    $('campaign').value=name;
    switchCampaign();
    clearReview();
    setTargets(name);
    roster(emails);
    $('newCampaign').value=$('gmEmail').value='';
    $('newCampaign').oninput();
    resetGraphic();
    $('consoleStatus').textContent='Created '+name+'. Close the console and select New chapter to begin.';
  }catch(error){$('consoleStatus').textContent=error.message}
  finally{panel.inert=false}
};
$('promote').onsubmit=event=>{
  event.preventDefault();
  reviewGrant={campaign:targetCampaign.value,email:$('gmEmail').value.trim()};
  $('grantText').textContent='Give '+reviewGrant.email+' GM access to '+reviewGrant.campaign+'? They can read private GM notes, edit entries, manage chapters and invite players in this campaign.';
  $('review').hidden=false;
  $('grant').focus();
};
$('grant').onclick=async()=>{
  if(!reviewGrant)return;
  const {campaign,email}=reviewGrant;
  panel.inert=true;
  try{
    roster(await consoleCall('promote',campaign,email));
    $('consoleStatus').textContent=email+' is a GM for '+campaign+'. They can sign in again to see their controls.';
    $('gmEmail').value='';
    clearReview();
    if(campaign===$('campaign').value)listInvites().catch(report);
  }catch(error){$('consoleStatus').textContent=error.message}
  finally{panel.inert=false}
};
function switchCampaign() {
  $('categoryDialog').close();
  applyCategories(null);
  $('room').hidden=false;
  ownName='';
  $('nameEditor').open=false;
  $('nameForm').reset();
  $('nameStatus').textContent='';
  $('crewTitle').textContent='Campaign roster';
  $('crewList').textContent='Loading members…';
  entries=[]; selected=''; category=0; overview=true; $('post').reset();
  $('feed').replaceChildren();
  const member = memberships[$('campaign').selectedIndex];
  $('campaignHero').classList.remove('welcome');
  $('title').textContent=member.campaign;
  loadBanner(member.campaign);
  $('role').textContent=member.role==='gm'?'GAME MASTER':member.role.toUpperCase();
  $('invites').open=false;
  $('invite').reset();
  $('pending').replaceChildren();
  $('inviteStatus').textContent = '';
  if (member.role === 'gm') listInvites().catch(report);
  gm=member.role==='gm';
  add.hidden=$('post').hidden = member.role === 'observer';
  $('privateLabel').hidden = member.role !== 'gm';
  draw();
  startSync();
  refresh();
}
async function refresh() {
  const campaign = $('campaign').value;
  if (!campaign) return;
  const current = ++generation;
  try {
    const [members,settings]=await Promise.all([
      request('/rest/v1/rpc/campaign_roster',{target_campaign:campaign}).catch(()=>null),
      readCategories(campaign).catch(()=>undefined)
    ]);
    if(generation!==current)return;
    if(members)renderCrew(members);
    else{
      $('crewTitle').textContent='Campaign roster';
      $('crewList').textContent='Roster unavailable. Select Refresh to retry.';
    }
    const rows=[];
    for(;;){
      const page=await request('/rest/v1/diary_entries?campaign=eq.'+encodeURIComponent(campaign)+'&order=created_at.desc,id.desc&limit=100&offset='+rows.length);
      if(generation!==current)return;
      rows.push(...page);
      if(page.length<100)break;
    }
    const renamed=settings!==undefined && (settings?.revision??null)!==categoryRevision;
    if(renamed)applyCategories(settings);
    if(renamed||JSON.stringify(entries)!==JSON.stringify(rows)){
      const opened=new Set(Array.from($('feed').querySelectorAll('details[open]'),d=>d.dataset.key||d.parentElement.dataset.id));
      entries=rows;
      draw();
      for(const d of $('feed').querySelectorAll('details')) if(opened.has(d.dataset.key||d.parentElement.dataset.id))d.open=true;
    }
    syncStatus.textContent=live?'● Live':'Auto-refresh';
    $('message').textContent=rows.length+' campaign entries · '+new Date().toLocaleTimeString();
  } catch(error) { if (generation === current) { syncStatus.textContent='Offline · retrying'; report(error); } }
}
$('post').onsubmit = async event => {
  event.preventDefault();
  const chapter=$('chapter').value.trim(), body=$('body').value.trim(), display_name=$('player').value.trim();
  if(!editing && $('chapter').readOnly && !entries.some(row=>row.chapter===chapter))
    return $('problem').textContent='This chapter changed. Copy your notes and reopen the correct chapter.';
  if(!editing && !$('chapter').readOnly && entries.some(row=>row.chapter.toLowerCase()===chapter.toLowerCase()))
    return $('problem').textContent='That chapter already exists.';
  const fields=Array.from($('extras').querySelectorAll('input'),input=>input.value.trim());
  if(!chapter||!display_name||!body) return $('problem').textContent='Enter your name, chapter and notes.';
  $('post').inert=true;
  try {
    const data={body,fields};
    if(!editing) Object.assign(data,{campaign:$('campaign').value,chapter,display_name,section:category,gm_only:gm && $('private').checked});
    if(editing){
      const revision=editing.edited_at?'eq.'+encodeURIComponent(editing.edited_at):'is.null';
      const updated=await request('/rest/v1/diary_entries?id=eq.'+editing.id+'&edited_at='+revision,data,'PATCH');
      if(!updated.length) throw Error('This entry changed. Copy your notes and refresh before editing again.');
    } else await request('/rest/v1/diary_entries',data);
    if(!editing) { playerName=display_name; try{localStorage.setItem('player-'+user,playerName)}catch{} }
    selected=chapter;
    $('editor').close();
    await refresh();
  }catch(error){$('problem').textContent=error.message}
  finally{$('post').inert=false}
};
$('campaign').onchange = switchCampaign;
$('invites').ontoggle=()=>{if(gm && $('invites').open)listInvites().catch(report)};
async function listInvites() {
  const campaign = $('campaign').value;
  const path = '/rest/v1/diary_invites?campaign=eq.'+encodeURIComponent(campaign);
  const rows = await request(path);
  if (campaign !== $('campaign').value) return;
  $('pending').replaceChildren(...rows.map(row=>{
    const line = document.createElement('p');
    line.textContent = row.email+' · expires '+new Date(row.expires_at).toLocaleDateString()+' ';
    const cancel = document.createElement('button');
    cancel.type='button';
    cancel.textContent='Revoke invitation';
    cancel.onclick=async()=>{
      try {
        await request(path+'&invitation_id=eq.'+row.invitation_id,undefined,'DELETE');
        await listInvites();
      } catch(error){ report(error); }
    };
    line.append(cancel);
    return line;
  }));
}
$('invite').onsubmit=async event=>{
  event.preventDefault();
  try {
    const campaign=$('campaign').value;
    const result=await request('/rest/v1/rpc/invite_diary_player',{target_campaign:campaign,address:$('recipient').value.trim()});
    if(campaign!==$('campaign').value)return;
    $('inviteStatus').textContent={
      existing:'Account found. The player can now accept or decline in the journal.',
      new:'No account yet. Copy the link and send it to the player so they can register with this email.',
      member:'This player already belongs to the campaign.',
      pending:'An invitation is already pending for this email.'
    }[result];
    $('recipient').value='';
    await listInvites();
  } catch(error){ $('inviteStatus').textContent=error.message; }
};
$('copy').onclick=async()=>{
  const message='You’re invited to '+$('campaign').value+'. Sign in at https://jackmack1.github.io/Transformers-Campaign-Journal/ with your invited email and select Join campaign. If you’re new, create an account and confirm your email first.';
  try { await navigator.clipboard.writeText(message); $('inviteStatus').textContent='Invitation copied.'; }
  catch { $('inviteStatus').textContent=message; }
};
$('refresh').onclick = refresh;
$('logout').onclick = async () => {
  $('room').hidden = true;
  stopSync();
  try { await client.auth.signOut({scope:'local'}); }
  finally { location.reload(); }
};
const defaultCategories=['Chapter journal','System name','Enemy faction','World notes','NPC notes','Characters','Ships Inventory','Starmap'];
let sections=defaultCategories.slice(0,7),mapTitle=defaultCategories[7],categoryRevision=null;
function applyCategories(settings){
  showTheme(settings?.theme||undefined);
  const names=settings?.labels||defaultCategories;
  sections=names.slice(0,7);
  mapTitle=names[7];
  categoryRevision=settings?.revision??null;
  if($('editor').open)$('editorTitle').textContent=sections[category];
}
async function readCategories(campaign){
  const [settings]=await request('/rest/v1/diary_categories?select=labels,revision,theme&campaign=eq.'+encodeURIComponent(campaign));
  return settings||null;
}
const categoryInputs=[];
for(const [title,ids] of [['Campaign and chapters',[5,3,6]],['Campaign only',[7]],['Chapters only',[0,1,2,4]]]){
  const group=element('section','');
  $('categoryFields').append(element('h3',title),group);
  for(const id of ids){
    const label=element('label',defaultCategories[id]);
    const input=document.createElement('input');
    input.required=true;
    input.maxLength=40;
    categoryInputs[id]=input;
    label.append(input);
    group.append(label);
  }
}
const palettes=[
  {title:'Starbridge',base:'#12345c',accent:'#09baff',brand:'TRANSFORMERS',labels:defaultCategories},
  {title:'Elderwood',base:'#24583f',accent:'#efbc47',brand:'THE REALMS',labels:['Adventure log','Kingdom','Rival factions','Locations','People of interest','Heroes','Party inventory','World map']},
  {title:'Neon district',base:'#54247b',accent:'#ff54bb',brand:'NIGHT SHIFT',labels:['Mission log','District','Opposition','City notes','Contacts','Operatives','Shared gear','City map']}
];
function tint(target,{base,accent}){
  // Constrain the base brightness so light text stays readable on any chosen tint.
  const rgb=base.slice(1).match(/../g).map(v=>parseInt(v,16));
  const scale=100/Math.max(100,...rgb);
  target.style.setProperty('--base','rgb('+rgb.map(v=>Math.round(v*scale)).join(',')+')');
  target.style.setProperty('--accent',accent);
}
function showTheme(theme=palettes[0]){
  tint(document.body,theme);
  document.body.classList.toggle('themed',theme.base!==palettes[0].base||theme.accent!==palettes[0].accent);
  $('brand').textContent='◈  '+theme.brand;
}
function draftTheme(){
  return {base:$('themeBase').value,accent:$('themeAccent').value,brand:$('themeBrand').value.trim()};
}
function updatePreview(){
  const theme=draftTheme(),preview=$('themePreview');
  tint(preview,theme);
  preview.querySelector('small').textContent='◈  '+theme.brand;
  preview.querySelector('strong').textContent=$('categoryCampaign').textContent;
  preview.querySelector('div').replaceChildren(...[5,3,6,7].map(i=>element('span',categoryInputs[i].value.trim()||'…')));
  const index=palettes.findIndex(p=>p.base===theme.base && p.accent===theme.accent);
  $('themePreset').value=String(index);
  $('suggestNames').disabled=index<0;
}
function loadDraft(theme,names){
  $('themeBase').value=theme.base;
  $('themeAccent').value=theme.accent;
  if(names){
    $('themeBrand').value=theme.brand;
    categoryInputs.forEach((input,i)=>input.value=names[i]);
  }
  updatePreview();
}
palettes.forEach((p,i)=>$('themePreset').add(new Option(p.title,String(i))));
$('themePreset').add(new Option('Custom','-1'));
$('themePreset').lastElementChild.disabled=true;
$('themePreset').onchange=()=>loadDraft(palettes[$('themePreset').value]);
$('suggestNames').onclick=()=>{
  const p=palettes[$('themePreset').value];
  if(p)loadDraft(p,p.labels);
};
$('categoryForm').oninput=e=>{
  if(e.target!==$('themePreset'))updatePreview();
};
$('exportTheme').onclick=()=>{
  if(!$('categoryForm').reportValidity())return;
  const file={version:1,appearance:draftTheme(),labels:categoryInputs.map(i=>i.value.trim())};
  const a=element('a','');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
  a.download='campaign-theme.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('importTheme').onchange=async()=>{
  const file=$('importTheme').files[0];
  if(!file)return;
  $('importTheme').value='';
  const active=$('categoryCampaign').textContent;
  try{
    if(file.size>16384)throw Error();
    const {version,appearance:t,labels}=JSON.parse(await file.text());
    const valid=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f]/.test(s);
    if(version!==1||!valid(t.brand,32)||![t.base,t.accent].every(s=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s))||
       !Array.isArray(labels)||labels.length!==8||!labels.every(s=>valid(s,40)))throw Error();
    if(active!==$('categoryCampaign').textContent||!$('categoryDialog').open)return;
    loadDraft(t,labels);
    $('categoryStatus').textContent='Theme loaded. Save to apply it to this campaign.';
  }catch{$('categoryStatus').textContent='Choose a valid campaign theme JSON file.'}
};
let editingRevision;
$('editCategories').onclick=async()=>{
  if(!gm||!overview)return;
  const campaign=$('campaign').value;
  $('editCategories').disabled=true;
  try{
    const settings=await readCategories(campaign);
    if(!token||!gm||!overview||campaign!==$('campaign').value)return;
    editingRevision=settings?.revision??null;
    $('categoryCampaign').textContent=campaign;
    $('categoryStatus').textContent='';
    loadDraft(settings?.theme||palettes[0],settings?.labels||defaultCategories);
    $('categoryDialog').showModal();
    $('categoryDialog').scrollTop=0;
  }catch(error){report(error)}
  finally{$('editCategories').disabled=false}
};
$('resetCategories').onclick=()=>{
  loadDraft(palettes[0],defaultCategories);
  $('categoryStatus').textContent='Select Save theme to restore the original colors and names.';
};
$('cancelCategories').onclick=()=>$('categoryDialog').close();
$('categoryDialog').oncancel=e=>{if($('categoryForm').inert)e.preventDefault()};
$('categoryForm').onsubmit=async event=>{
  event.preventDefault();
  const campaign=$('categoryCampaign').textContent;
  if(!gm||campaign!==$('campaign').value)return;
  const names=categoryInputs.map(input=>input.value.trim());
  $('categoryForm').inert=true;
  try{
    const appearance=draftTheme();
    const revision=await request('/rest/v1/rpc/save_diary_theme',{target_campaign:campaign,names,appearance,expected_revision:editingRevision});
    if(!token||campaign!==$('campaign').value)return;
    generation++;
    applyCategories({labels:names,revision,theme:appearance});
    $('categoryDialog').close();
    draw();
  }catch(error){$('categoryStatus').textContent=error.message}
  finally{$('categoryForm').inert=false}
};
let overview=true,entries=[],selected='',category=0;
let user,gm=false,editing,playerName='';
const prompts=[['Title','Session date'],['System','Observations'],['Faction','Encounter'],['Planet','Location'],['NPC name','Affiliation','Relationship'],['Character','Equipment'],['Item','Quantity','Storage location']];
const add=element('button','＋ New entry');
add.hidden=true;
$('heading').after(add);
add.onclick=()=>compose();
$('cancel').onclick=()=>$('editor').close();
$('editor').oncancel=e=>{if($('post').inert)e.preventDefault()};
function compose(row){
  editing=row;
  $('post').reset();
  $('problem').textContent='';
  $('editorTitle').textContent=sections[category];
  $('save').textContent=row?'Save changes':'Post entry';
  $('chapter').value=row?.chapter||selected;
  $('chapter').placeholder='Enter a new chapter title';
  $('chapter').readOnly=true;
  $('player').readOnly=!!row;
  try{playerName=localStorage.getItem('player-'+user)||playerName}catch{}
  $('player').value=row?(row.display_name||'Original author'):(ownName&&!/^Member [a-f0-9]{6}$/.test(ownName)?ownName:playerName);
  $('private').checked=!!row?.gm_only;
  $('private').disabled=!!row;
  $('body').value=row?.body||'';
  $('extras').replaceChildren(...prompts[category].map((name,i)=>{
    const required=i===0 && [1,3,5,6].includes(category) && !row;
    const label=element('label',(name==='Quantity'?'Quantity on hand':name)+(required?'':' (optional)'));
    const input=document.createElement('input');
    input.required=required;
    input.maxLength=160;
    if(name==='Session date') input.type='date';
    input.value=row?.fields?.[i]||'';
    label.append(input);return label;
  }));
  $('editor').showModal();
  ($('player').value?$('body'):$('player')).focus();
}
function kind(row){
  if(Number.isInteger(row.section)) return row.section;
  if(row.body.includes('INITIAL NAVIGATION SURVEY')) return 1;
  return Math.max(0,defaultCategories.slice(0,7).findIndex(name=>row.body.startsWith('['+name+'] ')));
}
function element(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
const sideTitle=document.querySelector('aside small');
function visit(chapter,section=0,id){
  overview=false;selected=chapter;category=section;draw();
  const target=Array.from($('feed').children).find(card=>id && card.dataset.id===id);
  (target||$('heading')).scrollIntoView({block:'nearest'});
}
function showArchive(){
  const lists=compileArchive(entries,kind);
  sideTitle.textContent='CAMPAIGN RECORDS';
  $('heading').textContent='Campaign overview';
  $('labels').replaceChildren();
  $('feed').replaceChildren();
  if(!gm && !$('post').hidden){
    $('feed').append(element('p',entries.length?'Choose a chapter above to add an entry.':'Your GM hasn’t shared a chapter yet.'));
  }
  for(const [section,list] of lists){
    const title=section===1?mapTitle:sections[section];
    const panel=element('article','');
    panel.className='collection';
    panel.dataset.id='list'+section;
    const jump=element('button',title);
    const lostItems=[...list.values()].filter(item=>item.lost);
    const count=list.size-lostItems.length;
    jump.append(element('small',count));
    jump.onclick=()=>panel.scrollIntoView({block:'start'});
    $('labels').append(jump);
    panel.append(element('h3',title+' · '+count));
    const lostGroup=element('details','');
    lostGroup.dataset.key='lost-items';
    lostGroup.append(element('summary','Lost items · '+lostItems.length));
    if(!list.size)panel.append(element('p','Add an entry under “'+sections[section]+'” in a chapter to start this list.'));
    for(const item of [...list.values()].sort((a,b)=>a.name.localeCompare(b.name))){
      const group=element('details','');
      const latest=item.history[0];
      group.dataset.key=section+':'+JSON.stringify([item.name,item.location,!!latest.gm_only]);
      const summary=element('summary',[item.name,item.location,item.quantity&&(item.lost?'Last count: ':'On hand: ')+item.quantity,section===6&&latest.gm_only&&'GM only'].filter(Boolean).join(' · '));
      summary.append(element('small','  /  '+item.history.length+' '+(item.history.length===1?'entry':'entries')));
      group.append(summary);
      if(section===6){
        if(item.status){
          const who=item.status.inventory_changed_by===user?'you':'member '+item.status.inventory_changed_by.slice(0,8);
          group.append(element('p',(item.lost?'Marked lost':'Restored')+' by '+who+' · '+new Date(item.status.inventory_changed_at).toLocaleString()));
        }
        if(!$('post').hidden){
          const toggle=element('button',item.lost?'Restore to inventory':'Mark lost');
          toggle.onclick=async()=>{
            toggle.disabled=true;
            try{
              await request('/rest/v1/rpc/set_inventory_lost',{entry_id:latest.id,lost:!item.lost});
              await refresh();
            }catch(error){group.append(element('p',error.message))}
            finally{toggle.disabled=false}
          };
          group.append(toggle);
        }
      }
      for(const row of item.history){
        const note=element('div','');
        note.className='sourceNote';
        const link=element('button',row.chapter);
        link.onclick=()=>visit(row.chapter,section,row.id);
        note.append(link,element('small',' '+(row.display_name||'Campaign archive')+' · '+new Date(row.created_at).toLocaleString()+(row.gm_only?' · GM only':'')));
        prompts[section].slice(1).forEach((label,i)=>{
          if(row.fields?.[i+1])note.append(element('div',label+' · '+row.fields[i+1]));
        });
        note.append(element('p',row.body));
        group.append(note);
      }
      (item.lost?lostGroup:panel).append(group);
    }
    if(lostItems.length)panel.append(lostGroup);
    $('feed').append(panel);
  }
}
let action;
const management=$('management');
$('heading').parentElement.after(management);
management.style.marginBottom='16px';
function manage(operation){
  if(!gm || overview || !selected)return;
  const ids=entries.filter(row=>row.chapter===selected).map(row=>row.id);
  action={operation,old_title:selected,target_campaign:$('campaign').value,expected_ids:ids};
  const deleting=operation==='delete';
  $('actionTitle').textContent=deleting?'Delete chapter?':'Rename chapter';
  $('scope').textContent='“'+selected+'” contains '+ids.length+(ids.length===1?' entry. ':' entries. ')+
    (deleting?'All entries, including GM notes, will disappear from the journal and campaign lists for everyone. Only a database administrator can recover them.':'All entries and campaign references will use the new title.');
  $('renameLabel').hidden=deleting;
  $('newTitle').value=selected;
  $('applyAction').textContent=deleting?'Delete chapter':'Save title';
  $('applyAction').style.background=deleting?'#ffaaaa':'';
  $('actionError').textContent='';
  $('manage').showModal();
  if(deleting)$('dismiss').focus();else $('newTitle').select();
}
$('renameChapter').onclick=()=>manage('rename');
$('deleteChapter').onclick=()=>manage('delete');
$('dismiss').onclick=()=>$('manage').close();
$('manage').oncancel=e=>{if($('manageForm').inert)e.preventDefault()};
$('manageForm').onsubmit=async event=>{
  event.preventDefault();
  const deleting=action.operation==='delete';
  const new_title=deleting?null:$('newTitle').value.trim();
  if(!deleting&&!new_title)return $('actionError').textContent='Enter a chapter title.';
  $('manageForm').inert=true;
  try{
    await request('/rest/v1/rpc/manage_diary_chapter',{...action,new_title});
    generation++;
    if(deleting){
      entries=entries.filter(r=>r.chapter!==action.old_title);
      overview=true;
    }else{
      for(const row of entries)if(row.chapter===action.old_title)row.chapter=new_title;
      selected=new_title;
    }
    $('manage').close();
    draw();
    await refresh();
  }catch(error){$('actionError').textContent=error.message}
  finally{$('manageForm').inert=false}
};
function draw(){
  const chapters=[...new Set(entries.map(r=>r.chapter))];
  if(selected&&!chapters.includes(selected))overview=true;
  if(!chapters.includes(selected)) selected=chapters[0]||'';
  management.hidden=!gm||overview||!selected;
  $('gmTools').hidden=!gm||!overview;
  $('crew').hidden=!overview;
  if(!overview)$('invites').open=false;
  const parent=element('button','Campaign');
  parent.setAttribute('aria-pressed',overview);
  parent.onclick=()=>{overview=true;draw()};
  $('chapters').replaceChildren(parent,...chapters.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(name=>{
    const button=element('button',name);
    button.setAttribute('aria-pressed',!overview&&name===selected);
    button.onclick=()=>visit(name);
    return button;
  }));
  add.hidden=$('post').hidden || (overview ? !gm : !selected);
  add.textContent=overview?'＋ New chapter':'＋ New entry';
  add.onclick=()=>{
    if(!overview)return compose();
    if(!gm)return;
    overview=false;category=0;draw();compose();
    $('chapter').readOnly=false;
    $('chapter').value='';
    $('chapter').focus();
  };
  if(overview)return showArchive();
  sideTitle.textContent='CHAPTER RECORDS';
  const rows=entries.filter(r=>r.chapter===selected);
  $('labels').replaceChildren(...sections.map((name,i)=>{
    const button=element('button',name);
    button.prepend(element('span',['▤','◎','◇','◉','▥','♙','⬡'][i]));
    button.append(element('small',rows.filter(r=>kind(r)===i).length));
    button.setAttribute('aria-pressed',i===category);
    button.onclick=()=>{category=i;draw()};
    return button;
  }));
  $('heading').textContent=sections[category];
  const cards=rows.filter(r=>kind(r)===category).map(row=>{
    const card=document.createElement('article');
    card.dataset.id=row.id;
    const body=row.body.replace(/^\[[^\n\]]+\] /,m=>m==='['+defaultCategories[category]+'] '? '':m);
    const stamp=t=>new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
    const author=row.display_name||(row.body.includes('INITIAL NAVIGATION SURVEY')?'GM archive':'Member '+row.author.slice(0,8));
    const line=element('div','');line.className='byline';
    line.append(element('strong',author),element('time',stamp(row.created_at)));
    if(row.edited_at)line.append(element('small','Edited '+stamp(row.edited_at)));
    if(row.gm_only)line.append(element('small','GM only'));
    if(gm||(!add.hidden&&row.author===user)){
      const edit=element('button','Edit');edit.onclick=()=>compose(row);line.append(edit);
    }
    card.append(line);
    prompts[category].forEach((name,i)=>{
      const value=row.fields?.[i];
      if(value)card.append(element(i?'div':'h3',i?name+' · '+value:value));
    });
    if(body.includes('\n') || body.length>350){
      const details=document.createElement('details');
      const cut=body.indexOf('\n')>0?body.indexOf('\n'):90;
      details.append(element('summary',body.slice(0,cut)),element('p',body.slice(cut).trim()));
      card.append(details);
    }else card.append(element('p',body));
    return card;
  });
  $('feed').replaceChildren(...(cards.length?cards:[element('p','No entries in this section yet.')]));
}


