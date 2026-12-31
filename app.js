"use strict";
var app = document.getElementById("app"), toastEl = document.getElementById("toast");
var ROOT = String(window.HARU_URL || "").trim().replace(/\/+$/, "");
var API = ROOT + "/functions/v1/haru?p=", TOKEN = "haru-token";
function token(v) {
  try { if (v === null) localStorage.removeItem(TOKEN); else if (v) localStorage.setItem(TOKEN, v); else return localStorage.getItem(TOKEN) || ""; } catch (e) {}
  return "";
}
var S = { me: null, usage: null, offset: 0, uploads: [], active: 0 };
var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
var PREVIEW = ["image/jpeg", "image/png", "image/gif", "image/webp"];

function h(tag, props) {
  var el = document.createElement(tag), p = props || {};
  Object.keys(p).forEach(function (k) {
    var v = p[k];
    if (v === undefined || v === null || v === false) return;
    if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
    else if (k === "cls") el.className = v;
    else if (k === "value") el.value = v;
    else if (k === "w") el.style.width = v + "%";
    else el.setAttribute(k, v === true ? "" : v);
  });
  for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
  return el;
}
function add(el, c) {
  if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
  else if (c !== null && c !== undefined && c !== false) el.append(c);
}
function size(n) {
  if (n >= 1048576) return (n / 1048576).toFixed(1).replace(".0", "") + "MB";
  return Math.ceil(n / 1024) + "KB";
}
function left(ms) {
  var m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? Math.floor(m / 60) + "시간 " + (m % 60 ? m % 60 + "분 " : "") + "남음" : m + "분 남음";
}
var tt;
function toast(msg, stay) {
  toastEl.textContent = msg;
  if (toastEl.hidePopover) { try { toastEl.hidePopover(); } catch (e) {} try { toastEl.showPopover(); } catch (e) {} }
  clearTimeout(tt);
  if (!stay) tt = setTimeout(function () { try { toastEl.hidePopover(); } catch (e) {} toastEl.textContent = ""; }, 4000);
}
async function api(method, path, data) {
  var r;
  try {
    r = await fetch(API + path, { method: method, headers: Object.assign({ "x-haru-token": token() }, data ? { "content-type": "application/json" } : {}), body: data ? JSON.stringify(data) : undefined });
  } catch (e) { throw new Error("서버에 연결하지 못했습니다. 인터넷 연결을 확인하고, 계속되면 관리자에게 알려 주세요."); }
  var j = await r.json().catch(function () { return {}; });
  if (r.status === 401 && S.me) { S.me = null; token(null); boot(); }
  if (r.status === 401 && !j.error) throw new Error("함수의 Verify JWT 설정이 켜져 있습니다. Supabase에서 꺼 주세요.");
  if (r.status === 404 && !j.error) throw new Error("haru 함수를 찾지 못했습니다. 함수 이름을 확인해 주세요.");
  if (!r.ok) throw new Error(j.error || "요청을 처리하지 못했습니다(" + r.status + ").");
  if (j.usage) S.usage = j.usage;
  return j;
}
// 비밀번호는 이 기기 안에서만 변환하고, 원문은 보내지 않습니다.
async function derive(user, pw) {
  var enc = new TextEncoder();
  var k = await crypto.subtle.importKey("raw", enc.encode(pw.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  var b = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 310000, salt: enc.encode("haru:" + user.normalize("NFC").trim().toLowerCase()) }, k, 256);
  return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
}
function checkPw(pw) { if (pw.length < 10) throw new Error("비밀번호는 10자 이상으로 정해 주세요."); }
function newPw() {
  var a = "abcdefghjkmnpqrstuvwxyz23456789", out = "";
  while (out.length < 14) { var n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 248) out += a[n % 31]; }
  return out.slice(0, 4) + "-" + out.slice(4, 9) + "-" + out.slice(9);
}
function field(label, props, note) {
  var i = h("input", Object.assign({ required: true }, props));
  return { el: h("label", null, label, i, note && h("small", null, note)), input: i };
}
// 저장 버튼 처리: 두 번 눌림 방지와 오류 표시
function form(children, submitLabel, run, extra, cls) {
  var err = h("p", { cls: "err", role: "alert" });
  var ok = h("button", { cls: "btn main", type: "submit" }, submitLabel);
  return h("form", { cls: cls, onsubmit: async function (e) {
    e.preventDefault();
    if (ok.disabled) return;
    ok.disabled = true; err.textContent = "";
    try { await run(); } catch (x) { err.textContent = x.message; }
    ok.disabled = false;
  } }, children, err, extra === null ? ok : h("div", { cls: "acts" }, extra, ok));
}
function dialog(cls, build) {
  var d = h("dialog", { cls: cls, onclose: function () { d.remove(); } });
  add(d, build(function () { d.close(); }));
  document.body.append(d); d.showModal();
  return d;
}
function closeBtn(close, label) { return h("button", { cls: "btn", type: "button", onclick: close }, label || "취소"); }
function ask(title, detail, label, run) {
  dialog("", function (close) {
    return form([h("h2", null, title), h("p", { cls: "meta" }, detail)], label, async function () { await run(); close(); }, closeBtn(close));
  });
}

// ---------- 시작 / 로그인 ----------
async function boot() {
  try {
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(ROOT)) throw new Error("config.js에 Supabase 프로젝트 주소를 넣어 주세요. 예: https://abcd1234.supabase.co");
    var r = await api("GET", "me");
    S.me = r.user; S.noCron = r.noCron;
    if (S.me) return route();
    gate(r.needSetup);
  } catch (e) {
    app.replaceChildren(h("div", { cls: "gate" }, h("h1", null, "하루함"), h("p", { cls: "err" }, e.message), h("button", { cls: "btn main", onclick: boot }, "다시 연결")));
  }
}
function gate(setup) {
  var key = field("설치 키", { type: "password", autocomplete: "off" }, "Worker 설정에 넣은 SETUP_KEY 값입니다.");
  var name = field("이름", { maxlength: 30, autocomplete: "name" });
  var id = field("아이디", { maxlength: 30, autocomplete: "username", autocapitalize: "none", spellcheck: "false" });
  var pw = field("비밀번호", { type: "password", autocomplete: setup ? "new-password" : "current-password" }, setup ? "10자 이상" : "");
  app.replaceChildren(form([
    h("h1", null, setup ? "관리자 계정 만들기" : "하루함"),
    h("p", { cls: "meta" }, setup ? "처음 한 번만 하면 됩니다." : "24시간 뒤 비워지는 파일 보관함"),
    setup && [key.el, name.el], id.el, pw.el
  ], setup ? "계정 만들기" : "로그인", async function () {
    if (setup) checkPw(pw.input.value);
    var k = await derive(id.input.value, pw.input.value);
    var done = await api("POST", setup ? "setup" : "login", { setupKey: key.input.value, name: name.input.value, username: id.input.value, key: k });
    token(done.token);
    location.hash = "";
    await boot();
  }, null, "gate"));
}

// ---------- 화면 틀 ----------
var seq = 0;
function go(x) { if (location.hash === x || (x === "#/" && !location.hash)) route(); else location.hash = x; }
async function route() {
  if (!S.me) return;
  var my = ++seq, p = location.hash.slice(2).split("/");
  try {
    var v = p[0] === "f" ? await folderView(p[1]) : p[0] === "users" ? await usersView() : p[0] === "folders" ? await foldersView() : await homeView();
    if (my === seq && S.me) shell(p[0], v);
  } catch (e) {
    if (my === seq && S.me) shell(p[0], h("div", { cls: "empty" }, h("p", null, e.message), h("p", null, h("button", { cls: "btn", onclick: function () { go("#/"); } }, "보관함으로"))));
  }
}
addEventListener("hashchange", function () { document.querySelectorAll("dialog").forEach(function (d) { d.close(); }); route(); });
function shell(cur, view) {
  var tab = function (label, hash, on) { return h("button", { "aria-current": on ? "page" : null, onclick: function () { go(hash); } }, label); };
  var u = S.usage;
  app.replaceChildren(
    h("header", null, h("div", { cls: "wrap" },
      h("div", { cls: "top" },
        h("button", { cls: "brand", onclick: function () { go("#/"); } }, "하루함"),
        h("nav", null,
          S.me.role === "admin" && [tab("사용자", "#/users", cur === "users"), tab("폴더 관리", "#/folders", cur === "folders")],
          h("button", { onclick: account }, "내 계정"))),
      u && [h("div", { cls: "gauge" }, h("i", { w: Math.min(100, u.used / u.total * 100) })),
        h("p", { cls: "gtext" }, size(u.used) + " / " + size(u.total) + " 사용 중" + (u.used >= u.total * 0.95 ? " · 거의 가득 찼습니다" : ""))])),
    h("main", null, h("div", { cls: "wrap" }, S.noCron && h("div", { cls: "drop" }, h("button", { cls: "btn main", onclick: async function () {
      try { await api("POST", "admin/schedule"); S.noCron = false; route(); toast("자동 정리를 켰습니다."); } catch (e) { toast(e.message); }
    } }, "자동 정리 켜기"), h("p", null, "만료된 파일을 지우는 예약 작업이 아직 꺼져 있습니다.")), view)));
}
function account() {
  dialog("", function (close) {
    var o = field("지금 비밀번호", { type: "password", autocomplete: "current-password" });
    var n = field("새 비밀번호", { type: "password", autocomplete: "new-password" }, "10자 이상. 바꾸면 다른 기기에서는 로그아웃됩니다.");
    return [form([h("h2", null, "내 비밀번호 변경"), h("p", { cls: "meta" }, S.me.name + " (" + S.me.username + ")"), o.el, n.el], "변경", async function () {
      checkPw(n.input.value);
      await api("POST", "password", { oldKey: await derive(S.me.username, o.input.value), newKey: await derive(S.me.username, n.input.value) });
      close(); toast("비밀번호를 바꿨습니다.");
    }, [h("button", { cls: "btn bad", type: "button", onclick: async function () {
      try { await api("POST", "logout"); close(); S.me = null; token(null); S.usage = null; boot(); } catch (e) { toast(e.message); }
    } }, "로그아웃"), closeBtn(close, "닫기")])];
  });
}

// ---------- 보관함 ----------
async function homeView() {
  var r = await api("GET", "folders");
  return [h("div", { cls: "head" }, h("h1", null, "보관함")),
    r.folders.length ? h("div", { cls: "lockers" }, r.folders.map(function (f) {
      return h("button", { cls: "door" + (f.count ? " full" : ""), onclick: function () { go("#/f/" + f.id); } },
        h("b", null, f.name),
        h("span", null, f.count ? "파일 " + f.count + "개 · " + size(f.bytes) : "비어 있음"),
        f.level === 1 && h("span", null, "받기만 가능"));
    })) : h("div", { cls: "empty" }, S.me.role === "admin"
      ? [h("p", null, "폴더를 만들면 파일을 올릴 수 있습니다."), h("p", null, h("button", { cls: "btn main", onclick: function () { editFolder(null); } }, "폴더 만들기"))]
      : "아직 열린 폴더가 없습니다. 관리자에게 요청해 주세요.")];
}

async function folderView(id) {
  var r = await api("GET", "folders/" + id + "/files");
  S.offset = r.now - Date.now();
  var canUp = r.folder.level >= 2, picked = new Set();
  var bar = h("div", { cls: "bar", hidden: true }), boxes = [];
  function chosen() { return r.files.filter(function (f) { return picked.has(f.id); }); }
  function sync() {
    var c = chosen();
    bar.hidden = !c.length;
    bar.replaceChildren(h("div", { cls: "wrap" }, h("span", null, c.length + "개 선택"),
      c.length > 0 && c.every(function (f) { return f.canDelete; }) && h("button", { cls: "btn", onclick: function () { del(c); } }, "삭제"),
      h("button", { cls: "btn main", onclick: function () { save(c); } }, "받기")));
  }
  var input = h("input", { type: "file", multiple: true, hidden: true, onchange: function () { enqueue(id, input.files); input.value = ""; } });
  var drop = canUp && h("div", { cls: "drop" }, input,
    h("button", { cls: "btn main", onclick: function () { input.click(); } }, "사진·파일 올리기"),
    h("p", null, "파일당 50MB까지, 24시간 뒤 자동 삭제"));
  if (drop) {
    drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", function () { drop.classList.remove("over"); });
    drop.addEventListener("drop", function (e) { e.preventDefault(); drop.classList.remove("over"); enqueue(id, e.dataTransfer.files); });
  }
  var rows = r.files.map(function (f) {
    var ms = f.expires - Date.now() - S.offset, pic = PREVIEW.indexOf(f.type) >= 0;
    var box = h("input", { type: "checkbox", "aria-label": f.name + " 선택", onchange: function () { if (box.checked) picked.add(f.id); else picked.delete(f.id); sync(); } });
    boxes.push(box);
    return h("li", null, h("label", { cls: "check" }, box),
      h("div", { cls: "grow" },
        pic ? h("button", { cls: "fname", onclick: function () { preview(f); } }, f.name) : h("span", { cls: "fname" }, f.name),
        h("div", { cls: "meta" }, size(f.size) + " · " + f.by + " · " + left(ms)),
        h("div", { cls: "life" + (ms < 2 * 3600e3 ? " soon" : "") }, h("i", { w: Math.max(2, ms / (f.expires - f.created) * 100) }))),
      h("button", { cls: "btn", "aria-label": f.name + " 받기", onclick: function () { save([f]); } }, "받기"));
  });
  sync();
  return [h("div", { cls: "head" }, h("h1", null, r.folder.name),
      h("button", { cls: "btn", onclick: route }, "새로고침"),
      rows.length > 1 && h("button", { cls: "btn", onclick: function () {
        var all = picked.size < r.files.length;
        boxes.forEach(function (b, i) { b.checked = all; if (all) picked.add(r.files[i].id); else picked.delete(r.files[i].id); });
        sync();
      } }, "전체 선택")),
    drop, uploadList(id),
    rows.length ? h("ul", { cls: "list" }, rows) : h("div", { cls: "empty" }, "보관 중인 파일이 없습니다."),
    bar];
}
function preview(f) {
  dialog("view", function (close) {
    var img = h("img", { alt: f.name }), msg = h("p", { cls: "meta", role: "status" }, "불러오는 중");
    grab(f).then(function (b) { img.src = blobUrl(b); msg.textContent = ""; }, function (e) { msg.textContent = e.message; });
    return [h("h2", null, f.name), msg, img,
      h("div", { cls: "acts" }, closeBtn(close, "닫기"), h("button", { cls: "btn main", onclick: function () { close(); save([f]); } }, "받기"))];
  });
}
function del(files) {
  ask(files.length + "개 파일을 삭제할까요?", "바로 지워지며 되돌릴 수 없습니다.", "삭제", async function () {
    try { for (var i = 0; i < files.length; i++) await api("DELETE", "files/" + files[i].id); }
    finally { route(); }
    toast("삭제했습니다.");
  });
}
// iPhone은 공유 창으로 넘겨야 사진 앱에 저장할 수 있습니다. 그 밖의 기기는 바로 내려받습니다.
async function save(files) {
  if (IOS && navigator.canShare) return saveIOS(files);
  try {
    for (var i = 0; i < files.length; i++) {
      toast("받는 중입니다" + (files.length > 1 ? " (" + (i + 1) + "/" + files.length + ")" : ""), true);
      var a = h("a", { href: blobUrl(await grab(files[i])), download: files[i].name });
      document.body.append(a); a.click(); a.remove();
      if (i < files.length - 1) await new Promise(function (r) { setTimeout(r, 500); });
    }
    toast(files.length > 1 ? files.length + "개를 받았습니다. 일부만 저장됐다면 브라우저의 여러 파일 다운로드를 허용해 주세요." : "받았습니다.");
  } catch (e) { toast(e.message); }
}
function blobUrl(b) {
  var u = URL.createObjectURL(b);
  setTimeout(function () { URL.revokeObjectURL(u); }, 120000);
  return u;
}
// 2분짜리 주소를 받아 저장소에서 바로 내려받습니다.
async function grab(f, signal) {
  var link = await api("GET", "files/" + f.id + "/link"), r;
  try { r = await fetch(link.url, { signal: signal }); if (r.ok) return new File([await r.arrayBuffer()], f.name, { type: f.type }); }
  catch (e) { if (e.name === "AbortError") throw e; throw new Error("연결이 끊겨 받지 못했습니다."); }
  throw new Error("파일을 받지 못했습니다(" + r.status + ").");
}
function saveIOS(files) {
  var total = files.reduce(function (n, f) { return n + f.size; }, 0);
  if (total > 150e6) return toast("iPhone에서는 한 번에 150MB까지 받을 수 있습니다. 나눠서 선택해 주세요.");
  var stop = new AbortController();
  var d = dialog("", function (close) {
    var title = h("h2", null, "파일을 준비하고 있습니다"), msg = h("p", { cls: "meta", role: "status" }, "0 / " + files.length), got = [];
    var btn = h("button", { cls: "btn main", disabled: true, onclick: async function () {
      try { await navigator.share({ files: got }); close(); } catch (e) { if (e.name !== "AbortError") msg.textContent = "저장 창을 열지 못했습니다. 한 개씩 받아 보세요."; }
    } }, "저장하기");
    (async function () {
      try {
        for (var i = 0; i < files.length; i++) {
          got.push(await grab(files[i], stop.signal));
          msg.textContent = got.length + " / " + files.length;
        }
        if (!navigator.canShare({ files: got })) throw new Error("이 형식은 공유 창으로 저장할 수 없습니다. Safari에서 하루함을 열어 받아 주세요.");
        title.textContent = "준비됐습니다"; msg.textContent = "사진은 '이미지 저장', 다른 파일은 '파일에 저장'을 고르세요."; btn.disabled = false;
      } catch (e) { if (e.name !== "AbortError") { title.textContent = "받지 못했습니다"; msg.textContent = e.message; } }
    })();
    return [title, msg, h("div", { cls: "acts" }, closeBtn(close, "닫기"), btn)];
  });
  d.addEventListener("close", function () { stop.abort(); });
}

// ---------- 업로드 ----------
function uploadList(folder) {
  var box = h("ul", { cls: "list up", hidden: true });
  box.dataset.folder = folder;
  S.uploads.filter(function (u) { return u.folder === folder; }).forEach(function (u) { box.append(u.row); box.hidden = false; });
  return box;
}
function enqueue(folder, list) {
  var box = document.querySelector(".up"), max = S.usage.maxFile;
  Array.from(list).forEach(function (file) {
    var u = { folder: folder, file: file, state: "wait" };
    u.msg = h("div", { cls: "meta" }, "대기 중"); u.fill = h("i", { w: 0 });
    u.btn = h("button", { cls: "btn", onclick: function () { if (u.xhr && u.state === "run") u.xhr.abort(); else drop(u); } }, "취소");
    u.row = h("li", null, h("div", { cls: "grow" }, h("span", { cls: "fname" }, file.name), u.msg, h("div", { cls: "life" }, u.fill)), u.btn);
    S.uploads.push(u); if (box) { box.append(u.row); box.hidden = false; }
    if (file.size > max) fail(u, "50MB를 넘어 올릴 수 없습니다 (" + size(file.size) + ")");
    else if (!file.size) fail(u, "빈 파일은 올릴 수 없습니다.");
  });
  pump();
}
function drop(u) {
  S.uploads = S.uploads.filter(function (x) { return x !== u; });
  var box = u.row.parentNode; u.row.remove(); if (box && !box.children.length) box.hidden = true;
}
function fail(u, msg) { u.state = "fail"; u.msg.textContent = msg; u.msg.className = "err"; u.btn.textContent = "닫기"; }
function pump() {
  while (S.active < 2) {
    var u = S.uploads.find(function (x) { return x.state === "wait"; });
    if (!u) return;
    S.active++; u.state = "run"; send(u);
  }
}
async function send(u) {
  var id = null;
  try {
    var t = await api("POST", "folders/" + u.folder + "/files", { name: u.file.name, size: u.file.size, type: u.file.type });
    id = t.id;
    await put(u, t.url);
    u.msg.textContent = "마무리하는 중";
    await api("POST", "files/" + id + "/done");
    drop(u);
  } catch (e) {
    if (id) api("POST", "files/" + id + "/cancel").catch(function () {});
    if (e.name === "AbortError") drop(u); else fail(u, e.message);
  }
  S.active--; pump();
  if (S.active === 0 && location.hash === "#/f/" + u.folder && !document.querySelector("dialog")) route();
}
function put(u, url) {
  return new Promise(function (ok, no) {
    var x = u.xhr = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", "application/octet-stream");
    x.upload.onprogress = function (e) {
      var p = Math.round(e.loaded / e.total * 100);
      u.fill.style.width = p + "%"; u.msg.textContent = p + "% · " + size(u.file.size);
    };
    x.onload = function () { if (x.status === 200) ok(); else no(new Error("올리지 못했습니다(" + x.status + ").")); };
    x.onerror = function () { no(new Error("연결이 끊겨 올리지 못했습니다. 다시 올려 주세요.")); };
    x.onabort = function () { no(new DOMException("", "AbortError")); };
    x.send(u.file);
  });
}
addEventListener("beforeunload", function (e) { if (S.active) e.preventDefault(); });

// ---------- 관리자: 사용자 ----------
async function usersView() {
  var r = await api("GET", "admin/users");
  return [h("div", { cls: "head" }, h("h1", null, "사용자"), h("button", { cls: "btn main", onclick: function () { editUser(null); } }, "사용자 추가")),
    h("ul", { cls: "list" }, r.users.map(function (u) {
      return h("li", null, h("div", { cls: "grow" }, h("span", { cls: "fname" }, u.name),
        h("div", { cls: "meta" }, u.username + " · " + (u.role === "admin" ? "관리자" : "일반") + (u.active ? "" : " · 사용 정지"))),
        h("button", { cls: "btn", "aria-label": u.name + " 수정", onclick: function () { editUser(u); } }, "수정"));
    }))];
}
function pick(label, value, opts, disabled) {
  var s = h("select", { disabled: disabled }, opts.map(function (o) { return h("option", { value: o[0], selected: o[0] === value }, o[1]); }));
  return { el: h("label", null, label, s), input: s };
}
function editUser(u) {
  var self = u && u.id === S.me.id;
  dialog("", function (close) {
    var name = field("이름", { maxlength: 30, value: u ? u.name : "" });
    var id = field("아이디", { maxlength: 30, autocapitalize: "none", autocomplete: "off", spellcheck: "false" });
    var pw = field(u ? "새 비밀번호" : "비밀번호", { autocomplete: "off", required: !u, value: u ? "" : newPw() },
      u ? "바꿀 때만 입력하세요. 바꾸면 그 사용자는 로그아웃됩니다." : "이 값을 사용자에게 전달하세요. 저장 뒤에는 다시 볼 수 없습니다.");
    var role = pick("권한", u ? u.role : "user", [["user", "일반: 허용된 폴더만"], ["admin", "관리자: 모든 폴더와 사용자 관리"]], self);
    var act = pick("상태", u && !u.active ? "0" : "1", [["1", "사용 중"], ["0", "사용 정지"]]);
    return form([h("h2", null, u ? u.username + " 수정" : "사용자 추가"), name.el, !u && id.el, !self && pw.el, role.el, u && !self && act.el], "저장", async function () {
      var d = { name: name.input.value };
      if (!self) d.role = role.input.value;
      if (pw.input.value && !self) { checkPw(pw.input.value); d.key = await derive(u ? u.username : id.input.value, pw.input.value); }
      if (u) { if (!self) d.active = act.input.value === "1"; await api("PATCH", "admin/users/" + u.id, d); if (self) S.me.name = name.input.value; }
      else { d.username = id.input.value; await api("POST", "admin/users", d); }
      close(); route(); toast(u ? "저장했습니다." : "사용자를 추가했습니다. '폴더 관리'에서 폴더를 열어 주세요.");
    }, [u && !self && h("button", { cls: "btn bad", type: "button", onclick: function () {
      close(); ask(u.name + " 님을 삭제할까요?", "바로 로그아웃되고 다시 로그인할 수 없습니다. 올린 파일은 만료될 때까지 남습니다.", "삭제", async function () { await api("DELETE", "admin/users/" + u.id); route(); });
    } }, "사용자 삭제"), closeBtn(close)]);
  });
}

// ---------- 관리자: 폴더 ----------
async function foldersView() {
  var r = await api("GET", "admin/folders");
  return [h("div", { cls: "head" }, h("h1", null, "폴더 관리"), h("button", { cls: "btn main", onclick: function () { editFolder(null); } }, "폴더 만들기")),
    r.folders.length ? h("ul", { cls: "list" }, r.folders.map(function (f) {
      var v = Object.values(f.perms), up = v.filter(function (x) { return x === 2; }).length;
      return h("li", null, h("div", { cls: "grow" }, h("span", { cls: "fname" }, f.name),
        h("div", { cls: "meta" }, v.length ? "올리기·받기 " + up + "명 · 받기만 " + (v.length - up) + "명" : "관리자만 사용")),
        h("button", { cls: "btn", "aria-label": f.name + " 수정", onclick: function () { editFolder(f); } }, "수정"));
    })) : h("div", { cls: "empty" }, "아직 폴더가 없습니다.")];
}
async function editFolder(f) {
  var users;
  try { users = (await api("GET", "admin/users")).users.filter(function (u) { return u.role !== "admin"; }); } catch (e) { return toast(e.message); }
  dialog("", function (close) {
    var name = field("폴더 이름", { maxlength: 40, value: f ? f.name : "" });
    var sel = {};
    return form([h("h2", null, f ? "폴더 수정" : "폴더 만들기"), name.el,
      h("label", null, "사용자별 권한", h("small", null, "관리자는 모든 폴더를 쓸 수 있습니다.")),
      users.length ? users.map(function (u) {
        var s = sel[u.id] = pick("", String(f ? f.perms[u.id] || 0 : 0), [["0", "안 보임"], ["1", "받기만"], ["2", "올리기·받기"]]).input;
        s.setAttribute("aria-label", u.name + " 권한");
        return h("div", { cls: "perm" }, h("span", { cls: "grow" }, u.name + " (" + u.username + ")"), s);
      }) : h("p", { cls: "meta" }, "일반 사용자를 추가하면 여기에서 권한을 정할 수 있습니다.")], "저장", async function () {
      var perms = {};
      Object.keys(sel).forEach(function (k) { perms[k] = Number(sel[k].value); });
      await api(f ? "PATCH" : "POST", "admin/folders" + (f ? "/" + f.id : ""), { name: name.input.value, perms: perms });
      close(); route(); toast("저장했습니다.");
    }, [f && h("button", { cls: "btn bad", type: "button", onclick: function () {
      close(); ask("'" + f.name + "' 폴더를 삭제할까요?", "안에 있는 파일도 바로 지워지며 되돌릴 수 없습니다.", "삭제", async function () { await api("DELETE", "admin/folders/" + f.id); route(); });
    } }, "폴더 삭제"), closeBtn(close)]);
  });
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(function () {});
boot();
