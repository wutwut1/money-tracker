// window.App: แกนแอป (แตะ DOM)
// load/save localStorage, เดือนที่เลือก, การ์ดสรุป, รายการ, ฟอร์มเพิ่ม/แก้/ลบ, แท็บ
// API: commit, registerView, onAfterSave, download, toast, getState, getMonth
// ui-*.js โหลดหลังไฟล์นี้และเรียก App.registerView ตอนโหลด (ก่อน init) จึงเก็บไว้เป็นคิว
(function () {
  var STORAGE_KEY = 'money-tracker-v1';
  var TOAST_MS = 3500;
  var MC = window.MoneyCore;
  var M = MC.money;
  var D = MC.data;

  var state = D.createDefaultState();
  var month = M.monthKey(new Date());
  var blockSave = false; // true เมื่อข้อมูลใน localStorage เสีย: ห้ามเขียนทับจนกว่าจะ import
  var ready = false;
  var views = [];
  var afterSaveFns = [];
  var editingId = null; // null = โหมดเพิ่ม
  var toastTimer = null;
  var lastText = null; // ข้อความใน localStorage ตอนที่แท็บนี้โหลดหรือบันทึกล่าสุด ใช้กันเขียนทับข้อมูลจากแท็บอื่น

  function $(id) {
    return document.getElementById(id);
  }

  // ---------- toast ----------
  // kind: 'error' | 'warn' | undefined  opts: {sticky:true} ไม่ซ่อนอัตโนมัติ
  function toast(msg, kind, opts) {
    opts = opts || {};
    var el = $('toast');
    if (!el) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    el.textContent = String(msg);
    el.classList.remove('error', 'warn');
    if (kind === 'error' || kind === 'warn') el.classList.add(kind);
    el.classList.add('show');
    if (!opts.sticky) {
      toastTimer = setTimeout(function () {
        el.classList.remove('show');
        toastTimer = null;
      }, TOAST_MS);
    }
  }

  // ---------- storage ----------
  function load() {
    var text = null;
    try {
      text = window.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      text = null; // อ่านไม่ได้ (เช่น file:// บางเบราว์เซอร์) ใช้ค่าเริ่มต้น
    }
    lastText = text === undefined ? null : text;
    if (text === null || text === undefined) {
      state = D.createDefaultState();
      return;
    }
    var res = D.validateImport(text);
    if (res.ok) {
      state = res.state;
      return;
    }
    state = D.createDefaultState();
    blockSave = true;
    toast('ข้อมูลที่บันทึกไว้ในเครื่องเสีย (' + res.error + ') ระบบจะไม่บันทึกทับ กรุณา Import ไฟล์สำรองในแท็บตั้งค่า', 'error', { sticky: true });
  }

  // บันทึกก่อน ถ้าสำเร็จจึงเปลี่ยน state แล้ว render ทุก view
  // opts: {fromImport:true} ใช้ตอน import เพื่อปลดบล็อกข้อมูลเสีย
  function commit(newState, opts) {
    opts = opts || {};
    if (blockSave && !opts.fromImport) {
      toast('บันทึกไม่ได้ เพราะข้อมูลในเครื่องเสีย กรุณา Import ไฟล์สำรองในแท็บตั้งค่าก่อน', 'error', { sticky: true });
      return false;
    }
    // ถ้ามีแท็บอื่นบันทึกไปแล้วหลังจากแท็บนี้โหลด ห้ามเขียนทับ ให้โหลดข้อมูลล่าสุดแทน
    // (import ตั้งใจแทนที่ทั้งหมดอยู่แล้ว จึงข้ามการเช็คนี้)
    if (!opts.fromImport) {
      var current;
      try { current = window.localStorage.getItem(STORAGE_KEY); } catch (e) { current = lastText; }
      if (current !== lastText) {
        reloadFromStorage();
        toast('ข้อมูลถูกแก้จากแท็บหรือหน้าต่างอื่น โหลดข้อมูลล่าสุดแล้ว กรุณาทำรายการอีกครั้ง', 'warn');
        return false;
      }
    }
    var text = D.serialize(newState);
    try {
      window.localStorage.setItem(STORAGE_KEY, text);
    } catch (e) {
      toast('บันทึกไม่สำเร็จ พื้นที่เก็บข้อมูลเต็ม', 'error');
      return false;
    }
    lastText = text;
    if (opts.fromImport) blockSave = false;
    state = newState;
    renderAll();
    return true;
  }

  function reloadFromStorage() {
    blockSave = false;
    load();
    renderAll();
  }

  // ---------- download ----------
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 1000);
  }

  // ---------- render ----------
  // "2026-11-26" -> "26 พ.ย."
  function shortThaiDate(iso) {
    var day = parseInt(iso.slice(8, 10), 10);
    var mon = M.thaiMonthShort(iso.slice(0, 7)).split(' ')[0];
    return day + ' ' + mon;
  }

  function renderHeader() {
    $('month-label').textContent = M.thaiMonthLabel(month);
  }

  function renderSummary() {
    var s = D.monthSummary(state, month);
    $('sum-income').textContent = M.formatBaht(s.income);
    $('sum-expense').textContent = M.formatBaht(s.expense);
    var bal = $('sum-balance');
    bal.textContent = M.formatBaht(s.balance);
    bal.classList.toggle('income', s.balance > 0);
    bal.classList.toggle('expense', s.balance < 0);
  }

  function makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  // ไอคอนของหมวดเริ่มต้น (หมวดที่เพิ่มเองใช้ตัวอักษรแรกของชื่อ) แสดงผลอย่างเดียว ไม่เก็บลงข้อมูล
  var CAT_ICONS = {
    'exp-food': '🍜', 'exp-travel': '🚗', 'exp-housing': '🏠', 'exp-shopping': '🛍️',
    'exp-bills': '💡', 'exp-health': '💊', 'exp-fun': '🎬', 'exp-other': '📦',
    'inc-salary': '💼', 'inc-side': '💰', 'inc-other': '🪙'
  };
  var THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

  function catIcon(cat) {
    if (!cat) return '•';
    if (CAT_ICONS[cat.id]) return CAT_ICONS[cat.id];
    return Array.from(cat.name.trim())[0] || '•';
  }

  // "2026-12-05" -> "ศุกร์ 5 ธ.ค." (+ "วันนี้"/"เมื่อวาน")
  function dayHeading(iso) {
    var y = parseInt(iso.slice(0, 4), 10);
    var mo = parseInt(iso.slice(5, 7), 10);
    var d = parseInt(iso.slice(8, 10), 10);
    var text = THAI_DAYS[new Date(y, mo - 1, d).getDay()] + ' ' + shortThaiDate(iso);
    var today = M.todayISO();
    var yest = new Date();
    yest.setDate(yest.getDate() - 1);
    if (iso === today) text = 'วันนี้ · ' + text;
    else if (iso === M.todayISO(yest)) text = 'เมื่อวาน · ' + text;
    return text;
  }

  // แถวรายการ: ทั้งแถวเป็นปุ่ม แตะแล้วเปิดฟอร์มแก้ไข / ปัดซ้ายเผยปุ่ม แก้ไข-ลบ (js/swipe.js)
  // ใช้ร่วมกับแท็บเงินออม: opts {id, icon, iconClass, title, sub, amountText, amountClass, label}
  var SVG_EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
  var SVG_DELETE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

  function makeRow(opts) {
    var li = makeEl('li', 'tx-row');
    var acts = makeEl('div', 'tx-swipe-actions');
    acts.setAttribute('aria-hidden', 'true');
    [['edit', 'แก้ไข', 'swipe-edit', SVG_EDIT], ['delete', 'ลบ', 'swipe-delete', SVG_DELETE]].forEach(function (a) {
      var b = makeEl('button', a[2]);
      b.innerHTML = a[3]; // ไอคอนคงที่ในโค้ด ไม่ใช่ข้อมูลผู้ใช้
      b.appendChild(makeEl('span', null, a[1]));
      b.type = 'button';
      b.tabIndex = -1;
      b.dataset.action = a[0];
      b.dataset.id = opts.id;
      acts.appendChild(b);
    });
    li.appendChild(acts);
    var btn = makeEl('button', 'tx-item');
    btn.type = 'button';
    btn.dataset.id = opts.id;
    btn.setAttribute('aria-label', opts.label);
    btn.appendChild(makeEl('span', 'tx-icon ' + (opts.iconClass || ''), opts.icon));
    var main = makeEl('span', 'tx-main');
    main.appendChild(makeEl('span', 'tx-category', opts.title));
    if (opts.sub) main.appendChild(makeEl('span', 'tx-note', opts.sub));
    btn.appendChild(main);
    btn.appendChild(makeEl('span', 'tx-amount ' + opts.amountClass, opts.amountText));
    btn.appendChild(makeEl('span', 'tx-chevron', '\u203A'));
    li.appendChild(btn);
    return li;
  }

  function renderList() {
    var list = $('tx-list');
    var txs = D.transactionsOfMonth(state, month);
    while (list.firstChild) list.removeChild(list.firstChild);
    var lastDate = null;
    txs.forEach(function (t, i) {
      if (t.date !== lastDate) {
        lastDate = t.date;
        var net = 0;
        for (var j = i; j < txs.length && txs[j].date === t.date; j++) {
          net += txs[j].type === 'income' ? txs[j].amount : -txs[j].amount;
        }
        var head = makeEl('li', 'tx-day');
        head.appendChild(makeEl('span', 'tx-day-label', dayHeading(t.date)));
        head.appendChild(makeEl('span', 'tx-day-total', (net > 0 ? '+' : net < 0 ? '-' : '') + M.formatBaht(Math.abs(net))));
        list.appendChild(head);
      }
      var cat = D.findCategory(state, t.categoryId);
      var isIncome = t.type === 'income';
      var amountText = (isIncome ? '+' : '-') + M.formatBaht(t.amount);
      list.appendChild(makeRow({
        id: t.id,
        icon: catIcon(cat),
        iconClass: isIncome ? 'tx-icon-in' : 'tx-icon-out',
        title: cat ? cat.name : '-',
        sub: t.note,
        amountText: amountText,
        amountClass: isIncome ? 'income' : 'expense',
        label: 'แก้ไข ' + (cat ? cat.name : '') + ' ' + amountText + ' ' + shortThaiDate(t.date)
      }));
    });
    $('tx-empty').hidden = txs.length > 0;
  }

  function renderAll() {
    renderHeader();
    renderSummary();
    renderList();
    views.forEach(function (fn) {
      try {
        fn(state, month);
      } catch (e) {
        if (window.console) console.error(e);
      }
    });
  }

  function setMonth(key) {
    month = key;
    renderAll();
  }

  // ---------- ฟอร์มรายการ ----------
  function selectedType() {
    return $('tx-type-income').checked ? 'income' : 'expense';
  }

  function fillCategories(type, selectedId) {
    var sel = $('tx-category');
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    state.categories.forEach(function (c) {
      if (c.type !== type) return;
      var opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
    if (selectedId) sel.value = selectedId;
    if (!sel.value && sel.options.length) sel.selectedIndex = 0;
  }

  function clearErrors() {
    $('tx-amount-error').textContent = '';
    $('tx-amount').removeAttribute('aria-invalid');
    $('tx-date').removeAttribute('aria-invalid');
  }

  function openDialog() {
    var dlg = $('tx-dialog');
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
    $('tx-amount').focus();
  }

  function closeDialog() {
    var dlg = $('tx-dialog');
    if (typeof dlg.close === 'function') {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute('open');
    }
    editingId = null;
  }

  function openAdd() {
    editingId = null;
    $('tx-form-title').textContent = 'เพิ่มรายการ';
    $('tx-delete').hidden = true;
    $('tx-type-expense').checked = true;
    $('tx-type-income').checked = false;
    $('tx-amount').value = '';
    $('tx-date').value = M.todayISO();
    $('tx-note').value = '';
    fillCategories('expense');
    clearErrors();
    openDialog();
  }

  function openEdit(id) {
    var tx = null;
    for (var i = 0; i < state.transactions.length; i++) {
      if (state.transactions[i].id === id) tx = state.transactions[i];
    }
    if (!tx) {
      toast('ไม่พบรายการนี้', 'error');
      return;
    }
    editingId = id;
    $('tx-form-title').textContent = 'แก้ไขรายการ';
    $('tx-delete').hidden = false;
    $('tx-type-expense').checked = tx.type === 'expense';
    $('tx-type-income').checked = tx.type === 'income';
    $('tx-amount').value = M.formatPlain(tx.amount); // คำนวณด้วยจำนวนเต็ม ไม่ผ่าน float
    $('tx-date').value = tx.date;
    $('tx-note').value = tx.note || '';
    fillCategories(tx.type, tx.categoryId);
    clearErrors();
    openDialog();
  }

  function onSubmit(ev) {
    ev.preventDefault();
    clearErrors();
    var amt = M.parseAmount($('tx-amount').value);
    if (!amt.ok) {
      $('tx-amount-error').textContent = amt.error;
      $('tx-amount').setAttribute('aria-invalid', 'true');
      $('tx-amount').focus();
      return;
    }
    var date = $('tx-date').value;
    if (!date) {
      $('tx-date').setAttribute('aria-invalid', 'true');
      toast('กรุณาเลือกวันที่', 'error');
      $('tx-date').focus();
      return;
    }
    var input = {
      type: selectedType(),
      amount: amt.value,
      categoryId: $('tx-category').value,
      date: date,
      note: $('tx-note').value
    };
    var res = editingId ? D.updateTransaction(state, editingId, input) : D.addTransaction(state, input);
    if (!res.ok) {
      toast(res.error, 'error');
      return;
    }
    if (!commit(res.state)) return;
    closeDialog();
    var key = M.monthKey(res.transaction.date);
    if (key !== month) setMonth(key);
    var tx = res.transaction;
    afterSaveFns.forEach(function (fn) {
      try {
        fn(tx, state);
      } catch (e) {
        if (window.console) console.error(e);
      }
    });
  }

  // ลบรายการ id (ถามก่อน) คืน true ถ้าลบสำเร็จ
  function deleteById(id) {
    if (!id) return false;
    if (!window.confirm('ลบรายการนี้?')) return false;
    var res = D.deleteTransaction(state, id);
    if (!res.ok) {
      toast(res.error, 'error');
      return false;
    }
    if (!commit(res.state)) return false;
    toast('ลบรายการแล้ว');
    return true;
  }

  function onDelete() {
    if (deleteById(editingId)) closeDialog();
  }

  // ---------- แท็บ ----------
  // ตั้งค่าไม่มีปุ่มในแถบแท็บ เปิดจากปุ่มเฟืองมุมขวาบน
  var PANELS = ['list', 'charts', 'budget', 'savings', 'settings'];
  var currentTab = 'list';
  var tabBeforeSettings = 'list';

  function showTab(name) {
    currentTab = name;
    // แท็บเงินออมไม่เกี่ยวกับเดือน: ซ่อนการ์ดสรุปเดือนและปุ่มเพิ่มรายการ แสดงการ์ดเงินออมแทน (ดู css .mode-savings)
    document.body.classList.toggle('mode-savings', name === 'savings');
    PANELS.forEach(function (p) {
      var panel = $('panel-' + p);
      if (panel) panel.hidden = p !== name;
    });
    var btns = document.querySelectorAll('.tab-btn[data-tab]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].dataset.tab === name;
      btns[i].classList.toggle('active', on);
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    var gear = $('btn-settings');
    if (gear) {
      gear.classList.toggle('active', name === 'settings');
      gear.setAttribute('aria-pressed', name === 'settings' ? 'true' : 'false');
    }
  }

  // ปุ่มเฟือง: เปิดตั้งค่า / กดอีกครั้งกลับไปแท็บเดิม
  function toggleSettings() {
    if (currentTab === 'settings') {
      showTab(tabBeforeSettings);
    } else {
      tabBeforeSettings = currentTab;
      showTab('settings');
    }
  }

  // ---------- init ----------
  function init() {
    load();

    $('month-prev').addEventListener('click', function () { setMonth(M.addMonths(month, -1)); });
    $('month-next').addEventListener('click', function () { setMonth(M.addMonths(month, 1)); });
    $('btn-add').addEventListener('click', openAdd);
    $('tx-cancel').addEventListener('click', closeDialog);
    $('tx-delete').addEventListener('click', onDelete);
    $('tx-dialog').addEventListener('close', function () { editingId = null; });
    $('tx-form').addEventListener('submit', onSubmit);
    $('tx-type-expense').addEventListener('change', function () { fillCategories('expense'); });
    $('tx-type-income').addEventListener('change', function () { fillCategories('income'); });
    window.Swipe.attach($('tx-list'), { onTap: openEdit, onEdit: openEdit, onDelete: deleteById });
    // แท็บอื่นบันทึกข้อมูล → โหลดข้อมูลล่าสุดมาแสดง (e.key === null คือมีการล้าง storage)
    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY || e.key === null) reloadFromStorage();
    });

    var tabBtns = document.querySelectorAll('.tab-btn[data-tab]');
    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function (ev) { showTab(ev.currentTarget.dataset.tab); });
    }
    $('btn-settings').addEventListener('click', toggleSettings);
    showTab('list');

    ready = true;
    renderAll();
    document.body.dataset.ready = '1';
  }

  window.App = {
    commit: commit,
    // fn(state, monthKey) ถูกเรียกทุกครั้งที่ renderAll ถ้าลงทะเบียนหลัง init จะเรียกทันที 1 ครั้ง
    registerView: function (fn) {
      if (typeof fn !== 'function') return;
      views.push(fn);
      if (ready) {
        try {
          fn(state, month);
        } catch (e) {
          if (window.console) console.error(e);
        }
      }
    },
    // fn(transaction, state) เรียกหลังเพิ่มหรือแก้รายการสำเร็จ
    onAfterSave: function (fn) {
      if (typeof fn === 'function') afterSaveFns.push(fn);
    },
    download: download,
    toast: toast,
    getState: function () { return state; },
    getMonth: function () { return month; },
    makeRow: makeRow,
    shortThaiDate: shortThaiDate
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
