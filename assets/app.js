(function () {
  "use strict";
  var data = window.CONTACTS_DATA || { contacts: [], units: [], levels: [] };
  var contacts = data.contacts || [], units = data.units || [], levels = data.levels || [];
  var q = document.getElementById("q"), unitQ = document.getElementById("unitQ");
  var levelSel = document.getElementById("level"), unitSel = document.getElementById("unit");
  var tree = document.getElementById("tree"), results = document.getElementById("results");
  var empty = document.getElementById("empty"), count = document.getElementById("count");
  var toast = document.getElementById("toast"), moreBtn = document.getElementById("more");
  var activeUnit = "", activeLevel = "", shown = 120, PAGE = 120;
  document.getElementById("totalBox").innerHTML = "<b>" + contacts.length.toLocaleString("vi-VN") + "</b>liên hệ";
  (function(){
    var bar=document.getElementById("statsBar"); if(!bar)return;
    var tinh=0,xa=0;
    levels.forEach(function(l){ if(/xã/i.test(l.name)) xa=l.count; else tinh+=l.count; });
    bar.innerHTML='<div class="stat"><b>'+contacts.length.toLocaleString("vi-VN")+'</b><span>Tổng liên hệ</span></div>'+
      '<div class="stat"><b>'+tinh.toLocaleString("vi-VN")+'</b><span>Cấp tỉnh</span></div>'+
      '<div class="stat"><b>'+xa.toLocaleString("vi-VN")+'</b><span>Cấp xã, phường, đặc khu</span></div>'+
      '<div class="stat"><b>102</b><span>Xã, phường, đặc khu</span></div>';
  })();

  function fold(s){return (s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/\s+/g," ").trim();}
  function fmt(p){return p.length===10?p.slice(0,4)+" "+p.slice(4,7)+" "+p.slice(7):p;}
  function esc(s){return String(s||"").replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function initials(name){var p=name.trim().split(/\s+/);return ((p[0]||"")[0]||"")+((p[p.length-1]||"")[0]||"");}
  function showToast(m){toast.textContent=m;toast.hidden=false;clearTimeout(showToast.t);showToast.t=setTimeout(function(){toast.hidden=true;},2200);}
  contacts.forEach(function(c){c._s=fold(c.name+" "+c.title+" "+c.unit+" "+c.level);});

  levels.forEach(function(l){var o=document.createElement("option");o.value=l.name;
    o.textContent=l.name+" ("+l.count+")";levelSel.appendChild(o);});
  levels.forEach(function(l){
    var g=document.createElement("optgroup");g.label=l.name;
    units.filter(function(u){return u.level===l.name;}).forEach(function(u){
      var o=document.createElement("option");o.value=l.name+"|"+u.name;
      o.textContent=u.name+" ("+u.count+")";g.appendChild(o);});
    unitSel.appendChild(g);
  });

  function renderTree(){
    var needle=fold(unitQ.value), html="";
    html+='<button type="button" class="tree-item" data-unit="" data-level="" aria-current="'+(!activeUnit&&!activeLevel)+'"><span>Tất cả danh bạ</span><span class="n">'+contacts.length+'</span></button>';
    levels.forEach(function(l){
      var items=units.filter(function(u){return u.level===l.name&&(!needle||fold(u.name).indexOf(needle)!==-1);});
      if(needle&&!items.length&&fold(l.name).indexOf(needle)===-1)return;
      html+='<div class="tree-group">'+esc(l.name)+' ('+l.count+')</div>';
      html+='<button type="button" class="tree-item" data-unit="" data-level="'+esc(l.name)+'" aria-current="'+(!activeUnit&&activeLevel===l.name)+'"><span>Tất cả '+esc(l.name.toLowerCase())+'</span><span class="n">'+l.count+'</span></button>';
      html+=items.map(function(u){
        return '<button type="button" class="tree-item" data-unit="'+esc(u.name)+'" data-level="'+esc(l.name)+'" aria-current="'+(activeUnit===u.name&&activeLevel===l.name)+'"><span>'+esc(u.name)+'</span><span class="n">'+u.count+'</span></button>';
      }).join("");
    });
    tree.innerHTML=html||'<p>Không có đơn vị phù hợp.</p>';
  }

  function card(c){
    var actions="", phoneLine;
    if(c.phone){
      var tel="+84"+c.phone.replace(/^0/,"");
      phoneLine='<div class="phone">ĐT: '+esc(fmt(c.phone))+'</div>';
      actions='<a class="call" href="tel:'+esc(tel)+'">Gọi</a>'+
        '<a class="zalo" href="https://zalo.me/'+esc(c.phone)+'" target="_blank" rel="noopener">Zalo</a>'+
        (c.email?'<a class="copy" href="mailto:'+esc(c.email)+'">Mail</a>':"")+
        '<button type="button" class="copy" data-phone="'+esc(c.phone)+'">Sao chép số</button>';
    }else{
      phoneLine='<div class="phone warn">Chưa có số điện thoại</div>';
    }
    var avatarImg=c.avatar?'<img src="'+esc(c.avatar)+'" alt="" loading="lazy" onerror="this.remove()">':"";
    return '<article class="card"><div class="avatar" aria-hidden="true">'+esc(initials(c.name).toUpperCase())+avatarImg+'</div>'+
      '<div class="card-body"><div class="name">'+esc(c.name)+'</div>'+
      '<div class="title">'+esc(c.title)+'</div>'+phoneLine+
      (c.phoneWarning?'<div class="warn">Số cần rà soát theo nguồn gốc</div>':"")+
      '<div class="unit">'+esc(c.unit)+'</div>'+
      (c.note?'<div class="note">'+esc(c.note)+'</div>':"")+
      (actions?'<div class="actions">'+actions+'</div>':"")+'</div></article>';
  }

  function filtered(){
    var needle=fold(q.value), digits=q.value.replace(/\D/g,"");
    return contacts.filter(function(c){
      if(activeLevel&&c.level!==activeLevel)return false;
      if(activeUnit&&c.unit!==activeUnit)return false;
      if(!needle)return true;
      if(digits.length>=3&&!/[a-z]/.test(needle)&&c.phone.indexOf(digits)!==-1)return true;
      return c._s.indexOf(needle)!==-1;
    });
  }

  function render(){
    var list=filtered(), slice=list.slice(0,shown);
    count.textContent=list.length+" / "+contacts.length+" liên hệ"+
      (list.length>slice.length?" · đang hiện "+slice.length:"");
    empty.hidden=list.length>0;
    moreBtn.hidden=list.length<=slice.length;
    if(!moreBtn.hidden)moreBtn.textContent="Xem thêm liên hệ (còn "+(list.length-slice.length)+")";
    var html="", lastKey="";
    slice.forEach(function(c){
      var key=c.level+"|"+c.unit;
      if(key!==lastKey){
        if(lastKey)html+="</div>";
        var n=list.filter(function(x){return x.level===c.level&&x.unit===c.unit;}).length;
        html+='<h2 class="group-title">'+esc(c.level)+' · '+esc(c.unit)+' ('+n+')</h2><div class="grid">';
        lastKey=key;
      }
      html+=card(c);
    });
    if(lastKey)html+="</div>";
    results.innerHTML=html;
    renderTree();
  }
  function reset(){shown=PAGE;render();}

  q.addEventListener("input",reset);
  unitQ.addEventListener("input",renderTree);
  levelSel.addEventListener("change",function(){activeLevel=levelSel.value;activeUnit="";unitSel.value="";reset();});
  unitSel.addEventListener("change",function(){
    if(unitSel.value){var p=unitSel.value.split("|");activeLevel=p[0];activeUnit=p.slice(1).join("|");levelSel.value=activeLevel;}
    else activeUnit="";
    reset();
  });
  tree.addEventListener("click",function(e){
    var b=e.target.closest("[data-unit]");if(!b)return;
    activeUnit=b.getAttribute("data-unit");activeLevel=b.getAttribute("data-level");
    levelSel.value=activeLevel;
    unitSel.value=activeUnit?activeLevel+"|"+activeUnit:"";
    reset();
  });
  moreBtn.addEventListener("click",function(){shown+=PAGE;render();});
  results.addEventListener("click",function(e){
    var b=e.target.closest("[data-phone]");if(!b)return;
    var phone=b.getAttribute("data-phone");
    function done(){showToast("Đã sao chép số "+fmt(phone));}
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(phone).then(done,fallback);}else fallback();
    function fallback(){var ta=document.createElement("textarea");ta.value=phone;document.body.appendChild(ta);ta.select();
      try{document.execCommand("copy");done();}catch(err){showToast("Số điện thoại: "+fmt(phone));}ta.remove();}
  });
  render();
})();
