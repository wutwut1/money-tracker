// แท็บเงินออม: ยอดเงินเก็บสะสมทั้งหมด แยกจากรายรับ-รายจ่ายรายเดือน
// ใช้ App.commit / App.registerView / App.toast และ MoneyCore.data (addSaving, updateSaving, deleteSaving, savingsTotal, savingsList)
(function () {
  var MC = window.MoneyCore;
  var M = MC.money;
  var D = MC.data;
  var editingId = null; // null = โหมดเพิ่ม

  function $(id) {
    return document.getElementById(id);
  }

  // ขนาดตัวอักษรตามความยาวตัวเลข ให้ใหญ่ที่สุดที่ยังพอดีการ์ด (วัดบนจอ iPhone 13 กว้าง 390)
  // ยอดใหญ่: ฿55,000.00 (10 ตัว) = 2.75rem, ฿1,000,000.00 (13) ≈ 2.85rem, ฿1,000,000,000.00 (17) ≈ 2.18rem
  function fitSize(text) {
    var len = Math.max(1, String(text).length);
    return Math.max(1.5, Math.min(2.75, 37 / len)).toFixed(2) + 'rem';
  }

  // ยอดเล็ก (ฝากรวม/ถอนรวม): 1rem จนถึง 12 ตัว แล้วเล็กลงจนไม่ขึ้นบรรทัดใหม่
  function fitStat(text) {
    var len = Math.max(1, String(text).length);
    return Math.max(0.7, Math.min(1, 12.5 / len)).toFixed(2) + 'rem';
  }

  // "2026-11-26" -> "26 พ.ย. 69"
  function thaiDate(iso) {
    var day = parseInt(iso.slice(8, 10), 10);
    return day + ' ' + M.thaiMonthShort(iso.slice(0, 7));
  }

  function render(state) {
    var total = D.savingsTotal(state);
    var totalEl = $('sv-total');
    totalEl.textContent = M.formatBaht(total);
    totalEl.style.fontSize = fitSize(totalEl.textContent);
    var inSum = 0;
    var outSum = 0;
    (state.savings || []).forEach(function (s) {
      if (s.type === 'deposit') inSum += s.amount;
      else outSum += s.amount;
    });
    [['sv-in-total', inSum], ['sv-out-total', outSum]].forEach(function (p) {
      var el = $(p[0]);
      el.textContent = M.formatBaht(p[1]);
      el.style.fontSize = fitStat(el.textContent);
    });

    var list = $('sv-list');
    var items = D.savingsList(state);
    while (list.firstChild) list.removeChild(list.firstChild);
    items.forEach(function (s) {
      var isIn = s.type === 'deposit';
      var amountText = (isIn ? '+' : '-') + M.formatBaht(s.amount);
      var title = isIn ? 'ฝากเข้า' : 'ถอนออก';
      list.appendChild(App.makeRow({
        id: s.id,
        icon: isIn ? '🐷' : '💸',
        iconClass: isIn ? 'tx-icon-save' : 'tx-icon-out',
        title: title,
        sub: thaiDate(s.date) + (s.note ? ' · ' + s.note : ''),
        amountText: amountText,
        amountClass: isIn ? 'saving' : 'expense',
        label: 'แก้ไข ' + title + ' ' + amountText + ' ' + thaiDate(s.date)
      }));
    });
    $('sv-empty').hidden = items.length > 0;
  }

  // ---------- ฟอร์ม ----------
  function setType(type) {
    $('sv-type-deposit').checked = type === 'deposit';
    $('sv-type-withdraw').checked = type === 'withdraw';
  }

  function clearErrors() {
    $('sv-amount-error').textContent = '';
    $('sv-amount').removeAttribute('aria-invalid');
    $('sv-date').removeAttribute('aria-invalid');
  }

  function openDialog() {
    var dlg = $('sv-dialog');
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
    $('sv-amount').focus();
  }

  function closeDialog() {
    var dlg = $('sv-dialog');
    if (typeof dlg.close === 'function') {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute('open');
    }
    editingId = null;
  }

  function openAdd(type) {
    editingId = null;
    $('sv-form-title').textContent = type === 'withdraw' ? 'ถอนเงินออม' : 'ฝากเงินออม';
    $('sv-delete').hidden = true;
    setType(type);
    $('sv-amount').value = '';
    $('sv-date').value = M.todayISO();
    $('sv-note').value = '';
    clearErrors();
    openDialog();
  }

  function openEdit(id) {
    var s = null;
    var all = App.getState().savings || [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) s = all[i];
    }
    if (!s) {
      App.toast('ไม่พบรายการเงินออมนี้', 'error');
      return;
    }
    editingId = id;
    $('sv-form-title').textContent = 'แก้ไขเงินออม';
    $('sv-delete').hidden = false;
    setType(s.type);
    $('sv-amount').value = M.formatPlain(s.amount);
    $('sv-date').value = s.date;
    $('sv-note').value = s.note || '';
    clearErrors();
    openDialog();
  }

  function onSubmit(ev) {
    ev.preventDefault();
    clearErrors();
    var amt = M.parseAmount($('sv-amount').value);
    if (!amt.ok) {
      $('sv-amount-error').textContent = amt.error;
      $('sv-amount').setAttribute('aria-invalid', 'true');
      $('sv-amount').focus();
      return;
    }
    var date = $('sv-date').value;
    if (!date) {
      $('sv-date').setAttribute('aria-invalid', 'true');
      App.toast('กรุณาเลือกวันที่', 'error');
      $('sv-date').focus();
      return;
    }
    var input = {
      type: $('sv-type-withdraw').checked ? 'withdraw' : 'deposit',
      amount: amt.value,
      date: date,
      note: $('sv-note').value
    };
    var state = App.getState();
    var res = editingId ? D.updateSaving(state, editingId, input) : D.addSaving(state, input);
    if (!res.ok) {
      App.toast(res.error, 'error');
      return;
    }
    if (!App.commit(res.state)) return;
    closeDialog();
    App.toast(input.type === 'withdraw' ? 'บันทึกการถอนแล้ว' : 'บันทึกเงินออมแล้ว');
  }

  // ลบรายการเงินออม id (ถามก่อน) คืน true ถ้าลบสำเร็จ
  function deleteById(id) {
    if (!id) return false;
    if (!window.confirm('ลบรายการเงินออมนี้?')) return false;
    var res = D.deleteSaving(App.getState(), id);
    if (!res.ok) {
      App.toast(res.error, 'error');
      return false;
    }
    if (!App.commit(res.state)) return false;
    App.toast('ลบรายการเงินออมแล้ว');
    return true;
  }

  function onDelete() {
    if (deleteById(editingId)) closeDialog();
  }

  function bind() {
    $('sv-deposit').addEventListener('click', function () { openAdd('deposit'); });
    $('sv-withdraw').addEventListener('click', function () { openAdd('withdraw'); });
    $('sv-cancel').addEventListener('click', closeDialog);
    $('sv-delete').addEventListener('click', onDelete);
    $('sv-dialog').addEventListener('close', function () { editingId = null; });
    $('sv-form').addEventListener('submit', onSubmit);
    $('sv-type-deposit').addEventListener('change', function () {
      if (!editingId) $('sv-form-title').textContent = 'ฝากเงินออม';
    });
    $('sv-type-withdraw').addEventListener('change', function () {
      if (!editingId) $('sv-form-title').textContent = 'ถอนเงินออม';
    });
    window.Swipe.attach($('sv-list'), { onTap: openEdit, onEdit: openEdit, onDelete: deleteById });
  }

  App.registerView(render);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
