'use strict';
const url = 'https://oyetsxrhugywjcfqjbit.supabase.co';
const apikey = 'sb_publishable_oeTAIwPxUwkZQ-Ygyay5Ig_h_441x_H';
const $ = id => document.getElementById(id);
let token, memberships, generation = 0;
async function request(path, data, method = data ? 'POST':'GET') {
  const headers = {apikey, 'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(url + path, {headers, method, body:JSON.stringify(data),cache:'no-store'});
  const text = await response.text();
  const result = text && JSON.parse(text);
  if (!response.ok) throw Error(result.msg || result.message || 'Request failed');
  return result;
}
function report(error) { $('message').textContent = error.message; }
$('login').onsubmit = async event => {
  event.preventDefault();
  const signup = event.submitter?.value === 'signup';
  $('login').inert = true;
  try {
    const session = await request('/auth/v1/' + (signup ? 'signup':'token?grant_type=password'),
      {email:$('email').value.trim(),password:$('password').value});
    $('password').value = '';
    if (!session.access_token) return report(Error('Check your email to confirm your account, then sign in.'));
    token = session.access_token;
    $('login').hidden = true;
    $('room').hidden = false;
    await request('/rest/v1/rpc/claim_diary_invites',{});
    memberships = await request('/rest/v1/diary_members?select=campaign,role&order=campaign');
    $('campaign').replaceChildren(...memberships.map(m=>new Option(m.campaign+' · '+m.role,m.campaign)));
    if (!memberships.length) return report(Error('No campaign assigned. Give your GM your account ID '+session.user.id));
    switchCampaign();
  } catch(error) { report(error); }
  finally { $('login').inert = false; }
};
function switchCampaign() {
  $('post').reset();
  $('feed').replaceChildren();
  const member = memberships[$('campaign').selectedIndex];
  $('invites').hidden = member.role !== 'gm';
  $('invite').reset();
  $('pending').replaceChildren();
  $('inviteStatus').textContent = '';
  if (member.role === 'gm') listInvites().catch(report);
  $('post').hidden = member.role === 'observer';
  $('privateLabel').hidden = member.role !== 'gm';
  refresh();
}
async function refresh() {
  const campaign = $('campaign').value;
  if (!campaign) return;
  const current = ++generation;
  try {
    const rows = await request('/rest/v1/diary_entries?campaign=eq.'+encodeURIComponent(campaign)+'&order=created_at.desc&limit=100');
    if (generation !== current) return;
    $('feed').replaceChildren(...rows.map(row=>{
      const card = document.createElement('article');
      const title = document.createElement('small');
      title.textContent = [row.chapter,new Date(row.created_at).toLocaleString(),row.author.slice(0,8),row.gm_only?'GM only':'Shared'].join(' · ');
      card.append(title,document.createTextNode('\n'+row.body));
      return card;
    }));
    $('message').textContent = rows.length ? 'Showing the latest '+rows.length+' entries.' : 'No entries visible yet.';
  } catch(error) { if (generation === current) { $('feed').replaceChildren(); report(error); } }
}
$('post').onsubmit = async event => {
  event.preventDefault();
  const chapter = $('chapter').value.trim(), body = $('body').value.trim();
  if (!chapter || !body) return report(Error('Enter a chapter and diary entry.'));
  $('post').inert = $('campaign').disabled = true;
  try {
    await request('/rest/v1/diary_entries',{campaign:$('campaign').value,chapter,body,gm_only:$('private').checked});
    $('body').value = '';
    await refresh();
  } catch(error) { report(error); }
  finally { $('post').inert = $('campaign').disabled = false; }
};
$('campaign').onchange = switchCampaign;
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
        await request(path+'&email=eq.'+encodeURIComponent(row.email),undefined,'DELETE');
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
    await request('/rest/v1/diary_invites',{campaign:$('campaign').value,email:$('recipient').value.trim().toLowerCase()});
    $('inviteStatus').textContent='Invitation ready. Copy it and send it to the player.';
    $('recipient').value='';
    await listInvites();
  } catch(error){ $('inviteStatus').textContent=error.message; }
};
$('copy').onclick=async()=>{
  const message='Join '+$('campaign').value+' at https://jackmack1.github.io/Transformers-Campaign-Journal/ using your invited email. Create an account if needed, confirm your email, then return to this link and sign in.';
  try { await navigator.clipboard.writeText(message); $('inviteStatus').textContent='Invitation copied.'; }
  catch { $('inviteStatus').textContent=message; }
};
$('refresh').onclick = refresh;
$('logout').onclick = async () => {
  $('room').hidden = true;
  try { await request('/auth/v1/logout?scope=local',{}); }
  finally { location.reload(); }
};
