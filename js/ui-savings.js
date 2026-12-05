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

  function makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  // "2026-11-26" -> "26 พ.ย. 69"
  function thaiDate(iso) {
    var day = parseInt(iso.slice(8, 10), 10);
    return day + ' ' + M.thaiMonthShort(iso.slice(0, 7));
  }

  function render(state) {
    var total = D.savingsTotal(state);
    $('sv-total').textContent = M.formatBaht(total);

    var list = $('sv-list');
    var items = D.savingsList(state);
    while (list.firstChild) list.removeChild(list.firstChild);
    items.forEach(function (s) {
      var isIn = s.type === 'deposit';
      var li = makeEl('li', 'tx-row');
      var main = makeEl('div', 'tx-main');
      main.appendChild(makeEl('div', 'tx-category', isIn ? 'ฝากเข้า' : 'ถอนออก'));
      main.appendChild(makeEl('div', 'tx-meta', thaiDate(s.date)));
      if (s.note) main.appendChild(makeEl('div', 'tx-note', s.note));
      li.appendChild(main);
      li.appendChild(makeEl('span', 'tx-amount ' + (isIn ? 'saving' : 'expense'),
        (isIn ? '+' : '-') + M.formatBaht(s.amount)));

      var actions = makeEl('div', 'tx-actions');
      var btnEdit = makeEl('button', 'btn btn-small', 'แก้ไข');
      btnEdit.type = 'button';
      btnEdit.dataset.action = 'edit';
      btnEdit.dataset.id = s.id;
      var btnDel = makeEl('button', 'btn btn-small btn-danger', 'ลบ');
      btnDel.type = 'button';
      btnDel.dataset.action = 'delete';
      btnDel.dataset.id = s.id;
      actions.appendChild(btnEdit);
      actions.appendChild(btnDel);
      li.appendChild(actions);
      list.appendChild(li);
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

  function onListClick(ev) {
    var btn = ev.target.closest ? ev.target.closest('button[data-action]') : null;
    if (!btn) return;
    var id = btn.dataset.id;
    if (btn.dataset.action === 'edit') {
      openEdit(id);
    } else if (btn.dataset.action === 'delete') {
      if (!window.confirm('ลบรายการเงินออมนี้?')) return;
      var res = D.deleteSaving(App.getState(), id);
      if (!res.ok) {
        App.toast(res.error, 'error');
        return;
      }
      if (App.commit(res.state)) App.toast('ลบรายการเงินออมแล้ว');
    }
  }

  function bind() {
    $('sv-deposit').addEventListener('click', function () { openAdd('deposit'); });
    $('sv-withdraw').addEventListener('click', function () { openAdd('withdraw'); });
    $('sv-cancel').addEventListener('click', closeDialog);
    $('sv-dialog').addEventListener('close', function () { editingId = null; });
    $('sv-form').addEventListener('submit', onSubmit);
    $('sv-type-deposit').addEventListener('change', function () {
      if (!editingId) $('sv-form-title').textContent = 'ฝากเงินออม';
    });
    $('sv-type-withdraw').addEventListener('change', function () {
      if (!editingId) $('sv-form-title').textContent = 'ถอนเงินออม';
    });
    $('sv-list').addEventListener('click', onListClick);
  }

  App.registerView(render);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
