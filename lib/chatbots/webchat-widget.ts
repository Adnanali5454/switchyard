/**
 * Source of the embeddable widget: plain JavaScript, no build step.
 * Every value interpolated into the script goes through JSON.stringify,
 * and messages are added as text nodes, never as HTML.
 */
import type { WidgetConfig } from "./webchat-http"

export function widgetSource(chatbotId: string, base: string, cfg: WidgetConfig): string {
  const guard = `__switchyard_${chatbotId.replace(/[^a-z0-9]/gi, "_")}`
  return `(function(){
  if (window[${JSON.stringify(guard)}]) return;
  window[${JSON.stringify(guard)}] = true;
  var BASE = ${JSON.stringify(base)};
  var BOT = ${JSON.stringify(chatbotId)};
  var CFG = ${JSON.stringify(cfg)};
  var KEY = "switchyard:" + BOT;
  var token = null, busy = false;
  try { token = sessionStorage.getItem(KEY); } catch (e) {}

  function el(tag, style, text){
    var n = document.createElement(tag);
    if (style) Object.assign(n.style, style);
    if (text != null) n.textContent = text;
    return n;
  }
  var font = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  var panel = el('div', { position:'fixed', bottom:'24px', right:'24px', width:'360px', maxWidth:'calc(100vw - 32px)',
    height:'520px', maxHeight:'calc(100vh - 48px)', background:'#fff', borderRadius:'16px',
    boxShadow:'0 16px 40px rgba(15,23,42,.25)', display:'none', flexDirection:'column', overflow:'hidden',
    fontFamily:font, zIndex:'2147483000', color:'#0f172a' });
  panel.setAttribute('role','dialog'); panel.setAttribute('aria-label', CFG.title);
  var header = el('div', { padding:'14px 16px', background:CFG.accent, color:'#fff', display:'flex',
    justifyContent:'space-between', alignItems:'center', fontWeight:'600', fontSize:'15px' }, CFG.title);
  var close = el('button', { background:'transparent', border:'0', color:'#fff', fontSize:'22px', cursor:'pointer', lineHeight:'1' }, '\\u00d7');
  close.setAttribute('aria-label','Close chat');
  header.appendChild(close);
  var log = el('div', { flex:'1', overflowY:'auto', padding:'14px', fontSize:'14px', lineHeight:'1.5', background:'#f8fafc' });
  log.setAttribute('aria-live','polite');
  var form = el('form', { display:'flex', borderTop:'1px solid #e2e8f0', background:'#fff' });
  var input = el('input', { flex:'1', padding:'14px', border:'0', outline:'none', fontSize:'14px', fontFamily:font });
  input.placeholder = 'Type a message'; input.maxLength = 4000; input.setAttribute('aria-label','Message');
  var send = el('button', { padding:'0 18px', background:'transparent', color:CFG.accent, border:'0', cursor:'pointer', fontWeight:'600', fontSize:'14px' }, 'Send');
  send.type = 'submit';
  form.appendChild(input); form.appendChild(send);
  panel.appendChild(header); panel.appendChild(log); panel.appendChild(form);
  var bubble = el('button', { position:'fixed', bottom:'24px', right:'24px', width:'58px', height:'58px', borderRadius:'50%',
    background:CFG.accent, color:'#fff', border:'0', cursor:'pointer', boxShadow:'0 10px 24px rgba(15,23,42,.25)',
    fontSize:'26px', zIndex:'2147483000' }, '\\ud83d\\udcac');
  bubble.setAttribute('aria-label','Open chat');
  document.body.appendChild(bubble); document.body.appendChild(panel);

  function add(role, text){
    var row = el('div', { display:'flex', justifyContent: role === 'user' ? 'flex-end' : 'flex-start', marginBottom:'8px' });
    var msg = el('div', { padding:'8px 12px', borderRadius:'14px', maxWidth:'85%', whiteSpace:'pre-wrap', wordBreak:'break-word',
      background: role === 'user' ? CFG.accent : '#fff', color: role === 'user' ? '#fff' : '#0f172a',
      border: role === 'user' ? '0' : '1px solid #e2e8f0', fontStyle: role === 'note' ? 'italic' : 'normal' }, text);
    row.appendChild(msg); log.appendChild(row); log.scrollTop = log.scrollHeight;
    return row;
  }
  var greeted = false;
  function open(){
    panel.style.display = 'flex'; bubble.style.display = 'none';
    if (!greeted && CFG.greeting) { add('bot', CFG.greeting); greeted = true; }
    input.focus();
  }
  function hide(){ panel.style.display = 'none'; bubble.style.display = 'block'; }
  bubble.onclick = open; close.onclick = hide;

  function connect(){
    return fetch(BASE + '/api/chatbots/' + BOT + '/webchat/connect', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'{}' })
      .then(function(r){ return r.json(); })
      .then(function(j){
        if (!j.ok) throw new Error(j.error || 'connect failed');
        token = j.token; try { sessionStorage.setItem(KEY, token); } catch (e) {}
      });
  }
  function post(text){
    return fetch(BASE + '/api/chatbots/' + BOT + '/webchat/send', { method:'POST',
      headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer ' + token }, body: JSON.stringify({ text: text }) });
  }
  function ask(text, retried){
    var ready = token ? Promise.resolve() : connect();
    return ready.then(function(){ return post(text); }).then(function(r){
      if (r.status === 401 && !retried) { token = null; return ask(text, true); }
      return r.json().then(function(j){
        if (r.status === 429) return 'You are sending messages quickly. Please wait a moment.';
        if (!j.ok) throw new Error(j.error || 'request failed');
        return j.reply;
      });
    });
  }
  form.onsubmit = function(e){
    e.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;
    busy = true; input.value = ''; add('user', text);
    var typing = add('note', '\\u2026');
    ask(text, false).then(function(reply){ log.removeChild(typing); add('bot', reply); })
      .catch(function(){ log.removeChild(typing); add('note', 'Sorry, the chat is unavailable right now.'); })
      .then(function(){ busy = false; input.focus(); });
  };
})();`
}
