// window.Swipe: ปัดแถวรายการ (li.tx-row ที่สร้างด้วย App.makeRow)
// - ปัดซ้าย: เผยปุ่ม แก้ไข / ลบ ด้านหลัง  - ปัดขวา หรือแตะแถวที่เปิดอยู่: ปิดกลับเป็นเต็มแถว
// - แตะแถวปกติ: onTap(id)  (เปิดฟอร์มแก้ไขเหมือนเดิม)
// ใช้ pointer events + touch-action: pan-y เลื่อนจอขึ้นลงได้ตามปกติ
// Swipe.attach(ul, {onTap(id), onEdit(id), onDelete(id)})
(function () {
  var ACTION_W = 136;   // ความกว้างปุ่มหลังแถวรวมกัน (8 + 56 + 8 + 56 + 8) ต้องตรงกับ css .tx-swipe-actions
  var START_PX = 8;     // ขยับเกินนี้ในแนวนอนถึงนับว่าเป็นการปัด
  var openItem = null;  // ปุ่ม .tx-item ที่เปิดค้างอยู่ (มีได้ทีละแถว)
  var noTapUntil = 0;   // แตะนอกแถวเพื่อปิด: กัน click ที่ตามมาไม่ให้ไปเปิดฟอร์มของแถวอื่น

  // ปุ่มด้านหลังแสดงเฉพาะตอนแถวเลื่อนอยู่ (.reveal) กันขอบปุ่มเล็ดลอดเป็นเส้นตอนแถวปิด
  function setPos(item, x, animate) {
    var row = item.parentNode;
    item.classList.toggle('dragging', !animate);
    item.style.transform = x ? 'translateX(' + x + 'px)' : '';
    if (!row) return;
    if (x) {
      row.classList.add('reveal');
    } else {
      setTimeout(function () {
        if (!item.style.transform) row.classList.remove('reveal');
      }, animate ? 260 : 0);
    }
  }

  function setActionsFocusable(item, on) {
    var row = item.parentNode;
    var acts = row && row.querySelectorAll('.tx-swipe-actions button');
    if (!acts) return;
    for (var i = 0; i < acts.length; i++) acts[i].tabIndex = on ? 0 : -1;
    var box = row.querySelector('.tx-swipe-actions');
    if (box) box.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  function open(item) {
    if (openItem && openItem !== item) close(openItem);
    setPos(item, -ACTION_W, true);
    item.classList.add('swiped');
    setActionsFocusable(item, true);
    openItem = item;
  }

  function close(item) {
    if (!item) return;
    setPos(item, 0, true);
    item.classList.remove('swiped');
    setActionsFocusable(item, false);
    if (openItem === item) openItem = null;
  }

  function closeAll() {
    if (openItem) close(openItem);
  }

  function attach(list, cb) {
    var drag = null;       // {item, id, x0, y0, base, pos, moving}
    var justDragged = false;

    list.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      var item = ev.target.closest ? ev.target.closest('.tx-item') : null;
      if (!item || !list.contains(item)) return;
      drag = {
        item: item,
        pointerId: ev.pointerId,
        x0: ev.clientX,
        y0: ev.clientY,
        base: item === openItem ? -ACTION_W : 0,
        pos: 0,
        moving: false
      };
    });

    list.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.pointerId) return;
      var dx = ev.clientX - drag.x0;
      var dy = ev.clientY - drag.y0;
      if (!drag.moving) {
        if (Math.abs(dx) < START_PX) return;
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // เลื่อนจอขึ้นลง ไม่ใช่ปัด
        drag.moving = true;
        if (openItem && openItem !== drag.item) close(openItem);
        try { drag.item.setPointerCapture(ev.pointerId); } catch (e) { /* บางเบราว์เซอร์ไม่รองรับ */ }
      }
      var x = drag.base + dx;
      // เลยขอบให้หนืด ๆ ไม่ลากหลุด
      if (x > 0) x = x / 4;
      if (x < -ACTION_W) x = -ACTION_W + (x + ACTION_W) / 4;
      drag.pos = x;
      setPos(drag.item, x, false);
    });

    function endDrag(ev, cancelled) {
      if (!drag || ev.pointerId !== drag.pointerId) return;
      var d = drag;
      drag = null;
      if (!d.moving) return;
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 350);
      if (cancelled) {
        if (d.base) open(d.item); else close(d.item);
        return;
      }
      // เปิดถ้าลากไปเกินครึ่ง หรือปัดซ้ายเร็ว ๆ จากแถวปิด
      if (d.pos < -ACTION_W / 2) open(d.item);
      else close(d.item);
    }

    list.addEventListener('pointerup', function (ev) { endDrag(ev, false); });
    list.addEventListener('pointercancel', function (ev) { endDrag(ev, true); });

    list.addEventListener('click', function (ev) {
      var act = ev.target.closest ? ev.target.closest('.tx-swipe-actions button') : null;
      if (act && list.contains(act)) {
        var id = act.dataset.id;
        closeAll();
        if (act.dataset.action === 'edit') cb.onEdit(id);
        else if (act.dataset.action === 'delete') cb.onDelete(id);
        return;
      }
      var item = ev.target.closest ? ev.target.closest('.tx-item') : null;
      if (!item || !list.contains(item)) return;
      if (justDragged || Date.now() < noTapUntil) return; // เพิ่งปัด/เพิ่งปิดแถว ไม่ใช่การแตะ
      if (item === openItem) { close(item); return; } // แตะแถวที่เปิดอยู่ = ปิด
      if (openItem) { closeAll(); return; }    // มีแถวอื่นเปิดอยู่: แตะครั้งแรกแค่ปิด
      cb.onTap(item.dataset.id);
    });
  }

  // แตะที่อื่นนอกแถวที่เปิดอยู่ → ปิด
  document.addEventListener('pointerdown', function (ev) {
    if (!openItem) return;
    var row = openItem.parentNode;
    if (row && row.contains(ev.target)) return;
    closeAll();
    noTapUntil = Date.now() + 450;
  }, true);

  window.Swipe = { attach: attach, closeAll: closeAll, ACTION_W: ACTION_W };
})();
