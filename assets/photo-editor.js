/* Chỉnh ảnh chân dung trên thiết bị, không gửi đến dịch vụ nhận diện. */
(function () {
  "use strict";
  var active = false;
  window.DanhBaCrop = function(source, options) {
    options = options || {};
    if (active) return Promise.reject(new Error("Đang chỉnh ảnh khác."));
    active = true;
    return new Promise(function(resolve, reject) {
      var own = typeof source !== "string", url = own ? URL.createObjectURL(source) : source;
      var img = new Image(), dlg, done = false, timer, last = document.activeElement;
      function finish(result, error) {
        if (done) return;
        done = true; active = false; clearTimeout(timer);
        if (own) URL.revokeObjectURL(url);
        if (dlg) { if (dlg.open) dlg.close(); dlg.remove(); }
        if (last && document.contains(last)) last.focus();
        if (error) reject(error); else resolve(result);
      }
      timer = setTimeout(function(){finish(null,new Error("Ảnh tải quá lâu. Hãy chọn lại."));},20000);
      img.onerror = function(){finish(null,new Error("Không mở được ảnh. Chọn JPG, PNG hoặc WebP."));};
      img.onload = function(){
        clearTimeout(timer); if(done)return;
        try { open(); } catch(err){finish(null,err);}
      };
      function open(){
        dlg = document.createElement("dialog");
        dlg.className = "db-crop";
        dlg.setAttribute("aria-label","Chỉnh ảnh chân dung");
        dlg.style.cssText = "border:0;border-radius:16px;padding:18px;width:min(600px,94vw);max-width:94vw;max-height:90vh;overflow:auto;background:white;color:#222;box-shadow:0 12px 50px #0005;box-sizing:border-box";
        dlg.innerHTML = '<style>.db-crop::backdrop{background:#0009}.db-crop .tools{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.db-crop button{font:inherit;padding:8px 12px;border:1px solid #bbb;border-radius:8px;background:white;color:#222;cursor:pointer}.db-crop button[data-use]{background:#b51d26;color:white;border-color:#b51d26;font-weight:bold}.db-crop button:disabled{opacity:.5}.db-crop .stage{display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap}.db-crop canvas{display:block;max-width:100%}.db-crop .main{width:min(300px,76vw);aspect-ratio:1;touch-action:none;cursor:grab;border-radius:8px;border:1px solid #aaa}.db-crop .round{width:112px;height:112px;border-radius:50%;border:2px solid #b51d26}.db-crop input[type=range]{width:100%;margin:8px 0}.db-crop p{font-size:14px;margin:8px 0;line-height:1.4}.db-crop h2{margin:0;color:#a3151e;font-size:20px}</style>' +
        '<h2>Chỉnh ảnh chân dung</h2><p data-person></p><p>Kéo ảnh để căn khuôn mặt. Phóng to để bỏ phần chữ hoặc nền thừa.</p><div class="stage"><canvas class="main" width="512" height="512" tabindex="0" aria-label="Khung cắt ảnh; phím mũi tên để di chuyển"></canvas><div style="text-align:center"><canvas class="round" width="512" height="512" aria-label="Xem trước hình tròn"></canvas><p>Xem trước</p></div></div>' +
        '<label for="db-crop-zoom">Phóng to / thu nhỏ <span data-percent>100%</span></label><input id="db-crop-zoom" type="range" min="1" max="6" step=".01" value="1"><div class="tools"><button type="button" data-left>Xoay trái ↶</button><button type="button" data-right>Xoay phải ↷</button><button type="button" data-auto>Căn mặt tự động</button><button type="button" data-reset>Đặt lại</button></div><p data-message role="status" aria-live="polite">Ảnh xuất 512 × 512 px.</p><div class="tools" style="justify-content:flex-end"><button type="button" data-cancel>Hủy</button><button type="button" data-use>Dùng ảnh này</button></div>';
        document.body.appendChild(dlg);
        function q(sel){return dlg.querySelector(sel);}
        q("[data-person]").textContent=options.name||"";
        var cv=q(".main"), ctx=cv.getContext("2d"), preview=q(".round").getContext("2d");
        var zoom=q("#db-crop-zoom"), msg=q("[data-message]"), auto=q("[data-auto]");
        var w=img.naturalWidth,h=img.naturalHeight,base=512/Math.min(w,h),z=1,x=0,y=0,angle=0,rev=0,drag=null;
        function clamp(v,n){return Math.max(-n,Math.min(n,v));}
        function draw(){
          var s=base*z,swap=Math.abs(angle%180)===90;
          x=clamp(x,Math.max(0,((swap?h:w)*s-512)/2));
          y=clamp(y,Math.max(0,((swap?w:h)*s-512)/2));
          ctx.fillStyle="#fff";ctx.fillRect(0,0,512,512);
          ctx.save();ctx.translate(256+x,256+y);ctx.rotate(angle*Math.PI/180);
          ctx.imageSmoothingQuality="high";ctx.drawImage(img,-w*s/2,-h*s/2,w*s,h*s);ctx.restore();
          preview.clearRect(0,0,512,512);preview.drawImage(cv,0,0);
          zoom.value=z;q("[data-percent]").textContent=Math.round(z*100)+"%";
        }
        function change(){rev++;draw();}
        zoom.oninput=function(){z=Number(zoom.value);change();};
        q("[data-left]").onclick=function(){angle=(angle-90)%360;x=y=0;change();};
        q("[data-right]").onclick=function(){angle=(angle+90)%360;x=y=0;change();};
        q("[data-reset]").onclick=function(){angle=x=y=0;z=1;change();};
        cv.addEventListener("pointerdown",function(e){if(e.button!==0)return;drag={id:e.pointerId,px:e.clientX,py:e.clientY,x:x,y:y};cv.setPointerCapture(e.pointerId);cv.style.cursor="grabbing";});
        cv.addEventListener("pointermove",function(e){if(!drag||drag.id!==e.pointerId)return;var s=512/cv.getBoundingClientRect().width;x=drag.x+(e.clientX-drag.px)*s;y=drag.y+(e.clientY-drag.py)*s;change();});
        ["pointerup","pointercancel","lostpointercapture"].forEach(function(ev){cv.addEventListener(ev,function(){drag=null;cv.style.cursor="grab";});});
        cv.onkeydown=function(e){var d=e.shiftKey?24:8;if(e.key==="ArrowLeft")x-=d;else if(e.key==="ArrowRight")x+=d;else if(e.key==="ArrowUp")y-=d;else if(e.key==="ArrowDown")y+=d;else return;e.preventDefault();change();};
        auto.disabled=!("FaceDetector" in window);
        if(auto.disabled)msg.textContent="Trình duyệt chưa hỗ trợ căn mặt tự động. Vẫn có thể kéo và phóng to ảnh.";
        auto.onclick=async function(){
          var before=rev;auto.disabled=true;msg.textContent="Đang tìm vị trí khuôn mặt trên thiết bị…";
          try{
            var faces=await new window.FaceDetector({maxDetectedFaces:5,fastMode:true}).detect(img);
            if(done||before!==rev)return;
            if(faces.length!==1){msg.textContent="Không tìm được duy nhất một khuôn mặt. Vui lòng căn thủ công.";return;}
            var b=faces[0].boundingBox;angle=0;z=Math.max(1,Math.min(6,512/(Math.max(b.width,b.height)*2.3)/base));
            x=(w/2-b.x-b.width/2)*base*z;y=(h/2-b.y-b.height/2)*base*z-25;
            change();msg.textContent="Đã căn mặt. Kiểm tra ảnh tròn trước khi chọn.";
          }catch(err){if(!done)msg.textContent="Không thể căn mặt tự động. Hãy căn thủ công.";}
          finally{if(!done)auto.disabled=false;}
        };
        q("[data-cancel]").onclick=function(){finish(null);};
        dlg.addEventListener("cancel",function(e){e.preventDefault();finish(null);});
        q("[data-use]").onclick=function(){
          try{
            var data,quality=.9,limit=options.limit||120000;
            do{data=cv.toDataURL("image/jpeg",quality);quality-=.09;}while(data.length>limit&&quality>=.09);
            if(!/^data:image\/jpeg;base64,/.test(data)||data.length>limit)throw new Error("Ảnh còn quá lớn. Hãy chọn ảnh đơn giản hơn hoặc cắt vùng nhỏ hơn.");
            var b64=data.split(",")[1];
            finish({ext:"jpg",base64:b64,previewUrl:data,dataUrl:data,bytes:Math.floor(b64.length*3/4)});
          }catch(err){msg.textContent=err.name==="SecurityError"?"Không thể cắt ảnh từ nguồn này. Hãy tải ảnh gốc lên.":err.message;}
        };
        draw();dlg.showModal();cv.focus();
      }
      img.src=url;
    });
  };
})();
