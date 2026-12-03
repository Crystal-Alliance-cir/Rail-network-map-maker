/* 起動: ダイアログの部品（HTML/dialogs.html）を入れてから、スクリプトを順に読み込む。
   読み込みに fetch を使うので、サーバー経由（GitHub Pages など）で開くこと。ファイルをダブルクリックして開くと動かない */
(function(){
  const FILES=['lib/qrcode.min.js','lib/jsqr.min.js','core.js','render.js','snap.js','view.js','edit.js','inspector.js','files.js','commands.js','panels.js'];
  const fail=e=>{const p=document.createElement('p');p.style.cssText='position:fixed;inset:auto 12px 12px;z-index:99999;margin:0;padding:12px 14px;background:#b3261e;color:#fff;border-radius:8px;font:14px/1.5 sans-serif';
    p.textContent='読み込みに失敗しました（'+e.message+'）。index.html はサーバー経由（GitHub Pages など）で開いてください。';document.body.appendChild(p);};
  const load=src=>new Promise((ok,ng)=>{const s=document.createElement('script');s.src='Script/'+src;s.async=false;s.onload=ok;s.onerror=()=>ng(new Error('Script/'+src));document.body.appendChild(s);});
  fetch('HTML/dialogs.html').then(r=>{if(!r.ok)throw new Error('HTML/dialogs.html');return r.text();})
    .then(async t=>{document.body.insertAdjacentHTML('beforeend',t);for(const f of FILES)await load(f);window.__RZ_READY=true;})
    .catch(fail);
})();
