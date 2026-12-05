// ธีมของแอป: เก็บค่าที่เลือกไว้ใน localStorage คีย์ของตัวเอง (แยกจากข้อมูลบัญชี ไม่ยุ่งกับ money-tracker-v1)
// ปุ่ม #theme-toggle มุมขวาบน: กดแล้วเปลี่ยนเป็นธีมถัดไปใน THEMES
// เพิ่มธีมใหม่: ใส่ใน THEMES แล้วเขียน :root[data-theme="<id>"] { --ตัวแปรสี... } ใน css/style.css
// (ธีมรูปภาพในอนาคต: ใช้ตัวแปรเดียวกัน + background-image ใน CSS ของธีมนั้น; ถ้ามีหลายธีมค่อยเปลี่ยนปุ่มเป็นเมนูเล็ก)
// index.html มีสคริปต์สั้นใน <head> ตั้ง data-theme ก่อนวาดหน้า เพื่อไม่ให้จอกะพริบเป็นสีขาว
(function () {
  var THEME_KEY = 'money-tracker-theme';
  var THEMES = [
    { id: 'light', name: 'สว่าง', bar: '#ffffff' },
    { id: 'dark', name: 'มืด', bar: '#1a212b' }
  ];
  var DEFAULT_ID = 'light';

  function indexOf(id) {
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === id) return i;
    }
    return -1;
  }

  function current() {
    var id = null;
    try { id = window.localStorage.getItem(THEME_KEY); } catch (e) { id = null; }
    var i = indexOf(id);
    return THEMES[i >= 0 ? i : indexOf(DEFAULT_ID)];
  }

  function next(theme) {
    return THEMES[(indexOf(theme.id) + 1) % THEMES.length];
  }

  function apply(theme) {
    var root = document.documentElement;
    if (theme.id === DEFAULT_ID) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme.id);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.bar);
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      var label = 'เปลี่ยนเป็นธีม' + next(theme).name;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  function toggle() {
    var theme = next(current());
    try { window.localStorage.setItem(THEME_KEY, theme.id); } catch (e) { /* เก็บไม่ได้ก็ใช้แค่รอบนี้ */ }
    apply(theme);
  }

  apply(current());

  // แท็บ/หน้าต่างอื่นเปลี่ยนธีม → เปลี่ยนตาม
  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY) apply(current());
  });

  function bind() {
    var btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', toggle);
    apply(current());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
