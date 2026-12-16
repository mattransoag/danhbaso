(function(){
"use strict";
/* Bộ đếm Abacus (abacus.jasoncameron.dev): miễn phí, không tài khoản/khóa,
   không cookie. /hit tăng 1, /get chỉ đọc, khóa chưa có trả 404 = 0.
   Ngoài tổng lượt theo trang/toàn web, mỗi lượt mở trang còn tăng khóa
   theo ngày giờ Việt Nam (any-YYYY-MM-DD) để trang thống kê cộng
   hôm nay / 7 ngày / 30 ngày gần nhất. */
var NS="mattransoag-danhbaso";
var BASE="https://abacus.jasoncameron.dev";
function call(action,key,retried){
  return fetch(BASE+"/"+action+"/"+NS+"/"+encodeURIComponent(key),
    {credentials:"omit",referrerPolicy:"no-referrer"})
    .then(function(r){
      if(r.status===404)return 0;
      if(r.status===429&&!retried){
        return new Promise(function(res){setTimeout(res,3500);})
          .then(function(){return call(action,key,true);});
      }
      if(!r.ok)throw new Error(r.status);
      return r.json();
    })
    .then(function(d){return typeof d==="number"?d:(typeof d.value==="number"?d.value:null);});
}
function fmt(n){return n===null||n===undefined?"—":n.toLocaleString("vi-VN");}
function dayKey(offset){
  var d=new Date(Date.now()-(offset||0)*86400000);
  var s=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Saigon",
    year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  return "any-"+s;
}
var page=document.body.getAttribute("data-stats-page");
if(page){
  call("hit",page).then(function(v){
    document.querySelectorAll("[data-visit-count]").forEach(function(el){el.textContent=fmt(v);});
  }).catch(function(){
    document.querySelectorAll("[data-visit-count]").forEach(function(el){el.textContent="chưa tải được";});
  });
  call("hit","any").catch(function(){});
  call("hit",dayKey(0)).catch(function(){});
}
if(document.getElementById("statsTotal")){
  [["statsTotal","any"],["statsHome","danhbaso"],["statsUpdate","cap-nhat"]]
  .forEach(function(j){
    call("get",j[1]).then(function(v){document.getElementById(j[0]).textContent=fmt(v);})
      .catch(function(){document.getElementById(j[0]).textContent="chưa tải được";});
  });
  /* Đọc 30 khóa ngày theo đợt nhỏ để tránh giới hạn 30 yêu cầu/10 giây. */
  var days=[],i;
  for(i=0;i<30;i++)days.push(null);
  function showSums(upto){
    var sum=function(n){return days.slice(0,n).reduce(function(a,b){return a+(b||0);},0);};
    if(upto>=1)document.getElementById("statsToday").textContent=fmt(sum(1));
    if(upto>=7)document.getElementById("stats7d").textContent=fmt(sum(7));
    if(upto>=30)document.getElementById("stats30d").textContent=fmt(sum(30));
  }
  function batch(start){
    var jobs=[];
    for(var k=start;k<Math.min(start+6,30);k++){
      (function(idx){
        jobs.push(call("get",dayKey(idx)).then(function(v){days[idx]=v||0;})
          .catch(function(){days[idx]=0;}));
      })(k);
    }
    return Promise.all(jobs).then(function(){
      showSums(Math.min(start+6,30));
      if(start+6<30){
        return new Promise(function(res){setTimeout(res,2600);})
          .then(function(){return batch(start+6);});
      }
    });
  }
  batch(0);
}
})();
