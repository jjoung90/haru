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
var ICONS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", users: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5M16 4.5a3.5 3.5 0 010 6M17.5 15c2.2.7 3.5 2.4 3.5 5",
  folder: "M3 7a2 2 0 012-2h4l2 2.5h8a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2z", me: "M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c0-4 3-6 7.5-6s7.5 2 7.5 6",
  back: "M15 5l-7 7 7 7", redo: "M20 11a8 8 0 10-2 6M20 4.5V11h-6.5", plus: "M12 5v14M5 12h14", down: "M12 4v11M7 10.5l5 5 5-5M5 20h14", check: "M5 12.5l4.5 4.5L19 7.5", clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2"
};
function icon(n) {
  var ns = "http://www.w3.org/2000/svg", e = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  e.setAttribute("viewBox", "0 0 24 24"); e.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONS[n]); e.append(p);
  return e;
}
function avatar(id, name) {
  var n = 0; for (var i = 0; i < id.length; i++) n = (n + id.charCodeAt(i)) % 4;
  return h("span", { cls: "ava c" + n, "aria-hidden": "true" }, Array.from(name)[0]);
}
function chip(c, label) { return h("span", { cls: "chip c" + c }, label); }
// 눌러서 목록을 거르는 버튼 줄. items: [이름, 개수, 값]
function tabs(items, run) {
  var bs = items.map(function (t, i) {
    return h("button", { "aria-pressed": String(i === 0), onclick: function () { bs.forEach(function (b, k) { b.setAttribute("aria-pressed", String(k === i)); }); run(t[2]); } }, t[0] + " · " + t[1]);
  });
  return h("div", { cls: "tabs" }, bs);
}
function size(n) {
  if (n >= 1048576) return (n / 1048576).toFixed(1).replace(".0", "") + "MB";
  return Math.ceil(n / 1024) + "KB";
}
function left(ms) {
  var m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? Math.floor(m / 60) + "시간" : m + "분";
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
  var ok = h("button", { cls: "btn main" + (extra === null ? " full" : ""), type: "submit" }, submitLabel);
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
    return form([h("h2", null, title), h("p", { cls: "dim" }, detail)], label, async function () { await run(); close(); }, closeBtn(close));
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
    app.replaceChildren(h("div", { cls: "gate" }, brand("연결하지 못했습니다"), h("div", { cls: "card" }, h("p", { role: "alert" }, e.message), h("button", { cls: "btn main wide", onclick: boot }, "다시 연결"))));
  }
}
function brand(sub) { return h("div", { cls: "hero" }, h("p", { cls: "dim live" }, "24시간 보관"), h("h1", null, "하루함"), h("p", { cls: "dim" }, sub)); }
function gate(setup) {
  var key = field("설치 키", { type: "password", autocomplete: "off" }, "Worker 설정에 넣은 SETUP_KEY 값입니다.");
  var name = field("이름", { maxlength: 30, autocomplete: "name" });
  var id = field("아이디", { maxlength: 30, autocomplete: "username", autocapitalize: "none", spellcheck: "false" });
  var pw = field("비밀번호", { type: "password", autocomplete: setup ? "new-password" : "current-password" }, setup ? "10자 이상" : "");
  app.replaceChildren(h("div", { cls: "gate" }, brand(setup ? "관리자 계정을 만들어 주세요. 처음 한 번만 하면 됩니다." : "사진과 파일을 잠시 맡겼다가 찾아가세요."), form([
    setup && [key.el, name.el], id.el, pw.el
  ], setup ? "계정 만들기" : "로그인", async function () {
    if (setup) checkPw(pw.input.value);
    var k = await derive(id.input.value, pw.input.value);
    var done = await api("POST", setup ? "setup" : "login", { setupKey: key.input.value, name: name.input.value, username: id.input.value, key: k });
    token(done.token);
    location.hash = "";
    await boot();
  }, null, "card")));
}

// ---------- 화면 틀 ----------
var seq = 0;
function go(x) { if (location.hash === x || (x === "#/" && !location.hash)) route(); else location.hash = x; }
async function route() {
  if (!S.me) return;
  var my = ++seq, p = location.hash.slice(2).split("/"), v;
  try {
    v = p[0] === "f" ? await folderView(p[1]) : p[0] === "users" ? await usersView() : p[0] === "folders" ? await foldersView() : p[0] === "me" ? meView() : await homeView();
  } catch (e) {
    v = { view: h("div", { cls: "empty" }, h("p", null, e.message), h("button", { cls: "btn main", onclick: function () { go("#/"); } }, "홈으로")) };
  }
  if (my === seq && S.me) app.replaceChildren(h("main", { cls: "wrap" }, v.view), h("div", { cls: "dock" }, v.dock || nav(p[0])));
}
addEventListener("hashchange", function () { document.querySelectorAll("dialog").forEach(function (d) { d.close(); }); scrollTo(0, 0); route(); });
function nav(cur) {
  var tab = function (ic, label, hash, on) { return h("button", { "aria-current": on ? "page" : null, onclick: function () { go(hash); } }, icon(ic), label); };
  return h("nav", { cls: "nav" }, tab("home", "홈", "#/", !cur),
    S.me.role === "admin" && [tab("folder", "폴더 관리", "#/folders", cur === "folders"), tab("users", "사용자", "#/users", cur === "users")],
    tab("me", "내 계정", "#/me", cur === "me"));
}
function titled(title, sub, addLabel, run) {
  return h("div", { cls: "bar" }, h("div", { cls: "grow" }, h("h1", { cls: "big" }, title), h("p", { cls: "dim" }, sub)),
    run && h("button", { cls: "plus", "aria-label": addLabel, onclick: run }, icon("plus")));
}
function meView() {
  var o = field("지금 비밀번호", { type: "password", autocomplete: "current-password" });
  var n = field("새 비밀번호", { type: "password", autocomplete: "new-password" }, "10자 이상. 바꾸면 다른 기기에서는 로그아웃됩니다.");
  return { view: [titled("내 계정", S.me.role === "admin" ? "관리자" : "일반 사용자"),
    h("div", { cls: "note" }, avatar(S.me.id, S.me.name), h("div", { cls: "grow" }, h("b", { cls: "name" }, S.me.name), h("span", { cls: "dim" }, S.me.username))),
    form([h("h2", null, "비밀번호 변경"), o.el, n.el], "변경", async function () {
      checkPw(n.input.value);
      await api("POST", "password", { oldKey: await derive(S.me.username, o.input.value), newKey: await derive(S.me.username, n.input.value) });
      route(); toast("비밀번호를 바꿨습니다.");
    }, null, "card"),
    h("button", { cls: "btn wide", onclick: async function () {
      try { await api("POST", "logout"); S.me = null; token(null); S.usage = null; boot(); } catch (e) { toast(e.message); }
    } }, "로그아웃")] };
}

// ---------- 홈 ----------
async function homeView() {
  var r = await api("GET", "folders"), u = r.usage, admin = S.me.role === "admin";
  var n = r.folders.reduce(function (a, f) { return a + f.count; }, 0), can = r.folders.filter(function (f) { return f.level >= 2; });
  return { view: [
    h("div", { cls: "bar" }, avatar(S.me.id, S.me.name), h("div", { cls: "grow" }, h("h1", { cls: "hello" }, S.me.name + "님, 안녕하세요"), h("p", { cls: "dim" }, "하루함")),
      h("button", { cls: "round", "aria-label": "새로고침", onclick: route }, icon("redo"))),
    h("section", { cls: "hero" },
      h("div", { cls: "row" }, h("span", { cls: "dim live" }, "보관 중"), h("span", { cls: "dim" }, size(u.used) + " / " + size(u.total))),
      h("p", { cls: "count" }, h("b", null, String(n)), n ? "개 파일" : "개, 비어 있습니다"),
      h("div", { cls: "gauge" }, h("i", { w: Math.min(100, u.used / u.total * 100) })),
      h("div", { cls: "two" }, can.length > 0 && h("button", { cls: "btn mint", onclick: function () { quickUpload(can); } }, "파일 올리기"),
        admin && h("button", { cls: "btn out", onclick: function () { editFolder(null); } }, "폴더 만들기"))),
    h("div", { cls: "stats" }, [["남은 공간", size(Math.max(0, u.total - u.used))], ["파일당", size(u.maxFile)], ["보관 기간", "24시간"]].map(function (x) { return h("div", null, h("span", null, x[0]), h("b", null, x[1])); })),
    S.noCron && h("div", { cls: "note" }, h("span", { cls: "tile c2" }, icon("clock")), h("div", { cls: "grow" }, h("b", { cls: "name" }, "자동 정리가 꺼져 있습니다"), h("span", { cls: "dim" }, "만료된 파일이 공간을 계속 차지합니다")),
      h("button", { cls: "btn c2", "aria-label": "자동 정리 켜기", onclick: async function () {
        try { await api("POST", "admin/schedule"); S.noCron = false; route(); toast("자동 정리를 켰습니다."); } catch (e) { toast(e.message); }
      } }, "켜기")),
    u.used >= u.total * 0.95 && h("div", { cls: "note" }, h("span", { cls: "tile c3" }, icon("folder")), h("div", { cls: "grow" }, h("b", { cls: "name" }, "보관함이 거의 찼습니다"), h("span", { cls: "dim" }, "파일을 지우거나 자동 삭제를 기다려 주세요"))),
    h("div", { cls: "sec" }, h("h2", null, "폴더")),
    r.folders.length ? h("ul", { cls: "list" }, r.folders.map(function (f) {
      return h("li", null, h("button", { cls: "rowbtn door", onclick: function () { go("#/f/" + f.id); } },
        h("span", { cls: "tile" + (f.count ? " on" : "") }, icon("folder")),
        h("span", { cls: "grow" }, h("span", { cls: "name" }, f.name), h("span", { cls: "dim" }, f.count ? "파일 " + f.count + "개 · " + size(f.bytes) : "비어 있음")),
        f.level === 1 && chip(1, "받기만")));
    })) : h("div", { cls: "empty" }, admin ? "폴더를 만들면 파일을 올릴 수 있습니다." : "아직 열린 폴더가 없습니다. 관리자에게 요청해 주세요.")] };
}
function quickUpload(list) {
  if (list.length === 1) return choose(list[0].id);
  dialog("", function (close) {
    return [h("h2", null, "어느 폴더에 올릴까요?"), h("ul", { cls: "list", style: "padding:8px 0 0" }, list.map(function (f) {
      return h("li", null, h("button", { cls: "rowbtn", onclick: function () { choose(f.id); close(); } }, h("span", { cls: "tile" }, icon("folder")), h("span", { cls: "name grow" }, f.name)));
    })), h("div", { cls: "acts" }, closeBtn(close))];
  });
}
function choose(folder) {
  var i = h("input", { type: "file", multiple: true, hidden: true, onchange: function () { i.remove(); go("#/f/" + folder); enqueue(folder, i.files); } });
  document.body.append(i); i.click();
}

// ---------- 폴더 안 ----------
function kind(f) { return /^image\//.test(f.type) ? "p" : /^video\//.test(f.type) ? "v" : "d"; }
function ext(f) { var m = f.name.match(/\.([A-Za-z0-9]{1,4})$/); return m ? m[1].toUpperCase() : "파일"; }
async function folderView(id) {
  var r = await api("GET", "folders/" + id + "/files");
  S.offset = r.now - Date.now();
  var canUp = r.folder.level >= 2, picked = new Set(), shown = r.files, boxes = [];
  var dock = h("div", { cls: "cta" }), list = h("ul", { cls: "list files" }), all = h("button", { cls: "link", onclick: function () {
    var on = picked.size < shown.length; picked.clear();
    boxes.forEach(function (b, i) { b.checked = on; if (on) picked.add(shown[i].id); });
    sync();
  } });
  function sync() {
    var c = shown.filter(function (f) { return picked.has(f.id); });
    all.textContent = c.length && c.length === shown.length ? "선택 해제" : "전체 선택";
    dock.replaceChildren();
    if (c.length) {
      if (c.every(function (f) { return f.canDelete; })) add(dock, h("button", { cls: "btn bad", onclick: function () { del(c); } }, "삭제"));
      add(dock, h("button", { cls: "btn main", onclick: function () { save(c); } }, c.length + "개 받기"));
    } else if (canUp) add(dock, h("button", { cls: "btn main", onclick: function () { choose(id); } }, "사진·파일 올리기"));
  }
  function draw(k) {
    shown = r.files.filter(function (f) { return !k || kind(f) === k; }); picked.clear(); boxes = [];
    list.replaceChildren.apply(list, shown.map(function (f) {
      var ms = f.expires - Date.now() - S.offset, hr = ms / 3600e3;
      var box = h("input", { type: "checkbox", "aria-label": f.name + " 선택", onchange: function () { if (box.checked) picked.add(f.id); else picked.delete(f.id); sync(); } });
      boxes.push(box);
      var info = [h("span", { cls: "name" }, f.name), h("span", { cls: "dim" }, size(f.size) + " · " + f.by)];
      return h("li", null, h("label", { cls: "sel" }, box, h("span", { cls: "tile" }, h("span", null, ext(f)), icon("check"))),
        PREVIEW.indexOf(f.type) >= 0 ? h("button", { cls: "grow pic", "aria-label": f.name + " 미리보기", onclick: function () { preview(f); } }, info) : h("div", { cls: "grow" }, info),
        h("span", { cls: "chip c" + (hr < 2 ? 3 : hr < 6 ? 2 : 0), title: "삭제까지 남은 시간" }, left(ms)),
        h("button", { cls: "get", "aria-label": f.name + " 받기", onclick: function () { save([f]); } }, icon("down")));
    }));
    sync();
  }
  draw("");
  var n = function (k) { return r.files.filter(function (f) { return kind(f) === k; }).length; };
  var sum = r.files.reduce(function (a, f) { return a + f.size; }, 0);
  var kinds = [["사진", n("p"), "p"], ["동영상", n("v"), "v"], ["문서·기타", n("d"), "d"]].filter(function (x) { return x[1]; });
  var view = h("div", null,
    h("div", { cls: "bar" }, h("button", { cls: "round", "aria-label": "뒤로", onclick: function () { go("#/"); } }, icon("back")), h("span", { cls: "mid" }, "폴더"),
      h("button", { cls: "round", "aria-label": "새로고침", onclick: route }, icon("redo"))),
    h("h1", { cls: "big" }, r.folder.name),
    h("p", { cls: "dim" }, (r.files.length ? "파일 " + r.files.length + "개 · " + size(sum) : "비어 있음") + (canUp ? "" : " · 받기만 가능")),
    kinds.length > 1 && tabs([["전체", r.files.length, ""]].concat(kinds), draw),
    h("div", { cls: "sec" }, h("h2", null, "보관 중"), r.files.length > 0 && all),
    uploadList(id),
    r.files.length ? list : h("div", { cls: "empty" }, canUp ? "올린 파일은 24시간 뒤 자동으로 지워집니다. 파일당 50MB까지 올릴 수 있습니다." : "보관 중인 파일이 없습니다."),
    canUp && h("p", { cls: "dim hint" }, "이 화면에 파일을 끌어다 놓아도 됩니다."));
  if (canUp) {
    view.addEventListener("dragover", function (e) { e.preventDefault(); view.classList.add("over"); });
    view.addEventListener("dragleave", function (e) { if (!view.contains(e.relatedTarget)) view.classList.remove("over"); });
    view.addEventListener("drop", function (e) { e.preventDefault(); view.classList.remove("over"); enqueue(id, e.dataTransfer.files); });
  }
  return { view: view, dock: dock };
}
function preview(f) {
  dialog("view", function (close) {
    var img = h("img", { alt: f.name }), msg = h("p", { cls: "dim", role: "status" }, "불러오는 중");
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
    var title = h("h2", null, "파일을 준비하고 있습니다"), msg = h("p", { cls: "dim", role: "status" }, "0 / " + files.length), got = [];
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
    u.msg = h("div", { cls: "dim" }, "대기 중"); u.fill = h("i", { w: 0 });
    u.btn = h("button", { cls: "link", onclick: function () { if (u.xhr && u.state === "run") u.xhr.abort(); else drop(u); } }, "취소");
    u.row = h("li", null, h("div", { cls: "grow" }, h("span", { cls: "name" }, file.name), u.msg, h("div", { cls: "life" }, u.fill)), u.btn);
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
  var r = await api("GET", "admin/users"), list = h("ul", { cls: "list" }), us = r.users;
  var is = { a: function (u) { return u.role === "admin"; }, u: function (u) { return u.role !== "admin"; }, x: function (u) { return !u.active; } };
  function draw(k) {
    list.replaceChildren.apply(list, us.filter(is[k] || Boolean).map(function (u) {
      return h("li", null, h("button", { cls: "rowbtn", "aria-label": u.name + " 수정", onclick: function () { editUser(u); } }, avatar(u.id, u.name),
        h("span", { cls: "grow" }, h("span", { cls: "name" }, u.name), h("span", { cls: "dim" }, u.username)),
        !u.active ? chip(3, "사용 정지") : u.role === "admin" ? chip(0, "관리자") : chip(4, "일반")));
    }));
  }
  draw("");
  var t = [["전체", us.length, ""]].concat([["관리자", "a"], ["일반", "u"], ["정지", "x"]].map(function (x) { return [x[0], us.filter(is[x[1]]).length, x[1]]; }).filter(function (x) { return x[1]; }));
  return { view: [titled("사용자", "모두 " + us.length + "명", "사용자 추가", function () { editUser(null); }), tabs(t, draw), list] };
}
var gid = 0;
function pick(label, value, opts, disabled) {
  var g = "g" + (++gid), rs = opts.map(function (o) { return h("input", { type: "radio", name: g, value: o[0], checked: o[0] === value }); });
  return { el: h("fieldset", { disabled: disabled }, h("legend", { cls: "lab" }, label), h("div", { cls: "seg" }, opts.map(function (o, i) { return h("label", null, rs[i], o[1]); }))),
    input: { get value() { return rs.find(function (x) { return x.checked; }).value; } } };
}
function editUser(u) {
  var self = u && u.id === S.me.id;
  dialog("", function (close) {
    var name = field("이름", { maxlength: 30, value: u ? u.name : "" });
    var id = field("아이디", { maxlength: 30, autocapitalize: "none", autocomplete: "off", spellcheck: "false" });
    var pw = field(u ? "새 비밀번호" : "비밀번호", { autocomplete: "off", required: !u, value: u ? "" : newPw() },
      u ? "바꿀 때만 입력하세요. 바꾸면 그 사용자는 로그아웃됩니다." : "이 값을 사용자에게 전달하세요. 저장 뒤에는 다시 볼 수 없습니다.");
    var role = pick("권한", u ? u.role : "user", [["user", "일반"], ["admin", "관리자"]], self);
    var act = pick("상태", u && !u.active ? "0" : "1", [["1", "사용 중"], ["0", "사용 정지"]]);
    return [form([h("h2", null, u ? "사용자 수정" : "사용자 추가"), u && h("p", { cls: "dim" }, u.username), name.el, !u && id.el, !self && pw.el, role.el,
      h("p", { cls: "dim" }, "관리자는 모든 폴더와 사용자를 관리할 수 있습니다."), u && !self && act.el], "저장", async function () {
      var d = { name: name.input.value };
      if (!self) d.role = role.input.value;
      if (pw.input.value && !self) { checkPw(pw.input.value); d.key = await derive(u ? u.username : id.input.value, pw.input.value); }
      if (u) { if (!self) d.active = act.input.value === "1"; await api("PATCH", "admin/users/" + u.id, d); if (self) S.me.name = name.input.value; }
      else { d.username = id.input.value; await api("POST", "admin/users", d); }
      close(); route(); toast(u ? "저장했습니다." : "사용자를 추가했습니다. '폴더 관리'에서 권한을 정해 주세요.");
    }, closeBtn(close)), u && !self && h("button", { cls: "btn bad wide", type: "button", onclick: function () {
      close(); ask(u.name + "님을 삭제할까요?", "바로 로그아웃되고 다시 로그인할 수 없습니다. 올린 파일은 만료될 때까지 남습니다.", "삭제", async function () { await api("DELETE", "admin/users/" + u.id); route(); });
    } }, "사용자 삭제")];
  });
}

// ---------- 관리자: 폴더 ----------
async function foldersView() {
  var r = await api("GET", "admin/folders");
  return { view: [titled("폴더 관리", "이름과 사용자별 권한을 정합니다", "폴더 만들기", function () { editFolder(null); }),
    r.folders.length ? h("ul", { cls: "list" }, r.folders.map(function (f) {
      var v = Object.values(f.perms), up = v.filter(function (x) { return x === 2; }).length;
      return h("li", null, h("button", { cls: "rowbtn", "aria-label": f.name + " 수정", onclick: function () { editFolder(f); } }, h("span", { cls: "tile" }, icon("folder")),
        h("span", { cls: "grow" }, h("span", { cls: "name" }, f.name), h("span", { cls: "dim" }, v.length ? "올리기·받기 " + up + "명 · 받기만 " + (v.length - up) + "명" : "일반 사용자에게 안 보임")),
        v.length ? chip(0, v.length + "명") : chip(4, "관리자만")));
    })) : h("div", { cls: "empty" }, h("p", null, "아직 폴더가 없습니다."), h("button", { cls: "btn main", onclick: function () { editFolder(null); } }, "폴더 만들기"))] };
}
async function editFolder(f) {
  var users;
  try { users = (await api("GET", "admin/users")).users.filter(function (u) { return u.role !== "admin"; }); } catch (e) { return toast(e.message); }
  dialog("", function (close) {
    var name = field("폴더 이름", { maxlength: 40, value: f ? f.name : "" });
    var sel = {};
    return [form([h("h2", null, f ? "폴더 수정" : "폴더 만들기"), name.el,
      h("p", { cls: "lab" }, "사용자별 권한"),
      users.length ? users.map(function (u) {
        var s = sel[u.id] = pick(u.name + " (" + u.username + ")", String(f ? f.perms[u.id] || 0 : 0), [["0", "안 보임"], ["1", "받기만"], ["2", "올리기·받기"]]);
        s.el.className = "perm"; s.el.firstChild.className = "name";
        return s.el;
      }) : h("p", { cls: "dim" }, "일반 사용자를 추가하면 여기에서 권한을 정할 수 있습니다.")], "저장", async function () {
      var perms = {};
      Object.keys(sel).forEach(function (k) { perms[k] = Number(sel[k].input.value); });
      await api(f ? "PATCH" : "POST", "admin/folders" + (f ? "/" + f.id : ""), { name: name.input.value, perms: perms });
      close(); route(); toast("저장했습니다.");
    }, closeBtn(close)), f && h("button", { cls: "btn bad wide", type: "button", onclick: function () {
      close(); ask("'" + f.name + "' 폴더를 삭제할까요?", "안에 있는 파일도 바로 지워지며 되돌릴 수 없습니다.", "삭제", async function () { await api("DELETE", "admin/folders/" + f.id); route(); });
    } }, "폴더 삭제")];
  });
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(function () {});
boot();
