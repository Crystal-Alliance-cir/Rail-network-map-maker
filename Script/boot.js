/* 起動: ダイアログの部品（HTML/dialogs.html）を入れてから、スクリプトを順に実行する。
   ダウンロードは最初に全部まとめて始め（同時に取りに行く）、実行の順番は下の FILES の順を守る。
   読み込みに fetch を使うので、サーバー経由（GitHub Pages など）で開くこと。ファイルをダブルクリックして開くと動かない */
(function(){
  const FILES=['lib/qrcode.min.js','lib/jsqr.min.js','core.js','render.js','snap.js','view.js','edit.js','inspector.js','files.js','commands.js','panels.js'];
  const fail=e=>{const p=document.createElement('p');p.style.cssText='position:fixed;inset:auto 12px 12px;z-index:99999;margin:0;padding:12px 14px;background:#b3261e;color:#fff;border-radius:8px;font:14px/1.5 sans-serif';
    p.textContent='読み込みに失敗しました（'+e.message+'）。index.html はサーバー経由（GitHub Pages など）で開いてください。';document.body.appendChild(p);};
  // 先にダウンロードだけ始めておく（dialogs.html を待たずに、スクリプトも同時に取りに行く）
  for(const f of FILES){const l=document.createElement('link');l.rel='preload';l.as='script';l.href='Script/'+f;document.head.appendChild(l);}
  // async=false のスクリプトは、追加した順に実行される。全部まとめて追加し、最後の1つが終わったら完了
  const loadAll=()=>new Promise((ok,ng)=>{
    let left=FILES.length,bad=false;
    for(const f of FILES){
      const s=document.createElement('script');s.src='Script/'+f;s.async=false;
      s.onload=()=>{if(!bad&&--left===0)ok();};
      s.onerror=()=>{if(!bad){bad=true;ng(new Error('Script/'+f));}};
      document.body.appendChild(s);
    }
  });
  fetch('HTML/dialogs.html').then(r=>{if(!r.ok)throw new Error('HTML/dialogs.html');return r.text();})
    .then(async t=>{document.body.insertAdjacentHTML('beforeend',t);await loadAll();window.__RZ_READY=true;})
    .catch(fail);
})();
