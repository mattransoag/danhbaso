(function(){
"use strict";
var NS="mattransoag.github.io";
function api(key,params){
  var q=new URLSearchParams(params||{});
  return fetch("https://counterapi.com/api/"+NS+"/view/"+encodeURIComponent(key)+"?"+q.toString(),{credentials:"omit",referrerPolicy:"no-referrer"})
    .then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
    .then(function(d){return typeof d.value==="number"?d.value:null;});
}
function fmt(n){return n===null?"—":n.toLocaleString("vi-VN");}
var page=document.body.getAttribute("data-stats-page");
if(page){
  api(page,{}).then(function(v){
    document.querySelectorAll("[data-visit-count]").forEach(function(el){el.textContent=fmt(v);});
  }).catch(function(){
    document.querySelectorAll("[data-visit-count]").forEach(function(el){el.textContent="chưa tải được";});
  });
}
if(document.getElementById("statsTotal")){
  var jobs=[
    ["statsTotal",api("any",{readOnly:"true"})],
    ["statsHome",api("danhbaso",{readOnly:"true"})],
    ["statsUpdate",api("cap-nhat",{readOnly:"true"})],
    ["statsToday",api("any",{readOnly:"true",timeline:"24h"})],
    ["stats7d",api("any",{readOnly:"true",timeline:"7d"})],
    ["stats30d",api("any",{readOnly:"true",timeline:"30d"})]
  ];
  jobs.forEach(function(j){
    j[1].then(function(v){document.getElementById(j[0]).textContent=fmt(v);})
      .catch(function(){document.getElementById(j[0]).textContent="chưa tải được";});
  });
}
})();
