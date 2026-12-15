// 注入方案頁的標註 script。由 server 注入，不由方案自帶（R6.3）。
// 跟控制台只用 postMessage 溝通（R6.4）：目標 origin 在注入時寫死，不用 "*"；
// 只收 event.source === parent 的訊息。script 不記錄點擊步驟，只標一打開看得到的畫面。
import { MAX_TEXT, MIN_REGION } from "../../shared/annotate.ts";

// script 本體。注意：裡面不能出現反引號、"${"、或 "</script"。
const BODY = String.raw`
(function () {
  var ORIGIN = __ORIGIN__;
  var MIN_REGION = __MIN_REGION__;
  var MAX_TEXT = __MAX_TEXT__;
  var mode = "off";
  var UI = "data-annotate-ui";

  function send(msg) {
    try { window.parent.postMessage(msg, ORIGIN); } catch (e) { /* 目標 origin 不符時瀏覽器丟掉 */ }
  }
  function viewport() {
    return { w: window.innerWidth || 0, h: window.innerHeight || 0 };
  }
  function docRect(r) {
    var de = document.documentElement;
    var sx = window.pageXOffset || (de && de.scrollLeft) || 0;
    var sy = window.pageYOffset || (de && de.scrollTop) || 0;
    return { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height };
  }
  function isUi(el) {
    while (el && el.nodeType === 1) {
      if (el.hasAttribute(UI)) return true;
      el = el.parentNode;
    }
    return false;
  }
  function esc(s) { return String(s).replace(/["\\]/g, "\\$&"); }
  function selectorOf(el) {
    var parts = [];
    while (el && el.nodeType === 1) {
      var tag = el.tagName.toLowerCase();
      if (tag === "body" || tag === "html") { parts.unshift(tag === "html" ? "body" : tag); break; }
      var id = el.getAttribute("id");
      if (id) {
        parts.unshift(/^[A-Za-z][A-Za-z0-9_-]*$/.test(id) ? "#" + id : "[id=\"" + esc(id) + "\"]");
        break;
      }
      var n = 1;
      var sib = el.previousElementSibling;
      while (sib) { if (sib.tagName === el.tagName) n++; sib = sib.previousElementSibling; }
      parts.unshift(tag + ":nth-of-type(" + n + ")");
      el = el.parentElement;
    }
    if (parts.length && parts[0] !== "body" && parts[0].charAt(0) !== "#" && parts[0].charAt(0) !== "[") parts.unshift("body");
    return parts.join(" > ") || "body";
  }
  function textOf(el) {
    var t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    return Array.from(t).slice(0, MAX_TEXT).join("");
  }

  function block(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  var band = null;
  var start = null;
  function drawBand(a, b) {
    if (!band) {
      band = document.createElement("div");
      band.setAttribute(UI, "band");
      band.style.cssText = "position:absolute;pointer-events:none;z-index:2147483647;border:2px dashed #e03131;background:rgba(224,49,49,.12);";
      document.documentElement.appendChild(band);
    }
    band.style.left = Math.min(a.x, b.x) + "px";
    band.style.top = Math.min(a.y, b.y) + "px";
    band.style.width = Math.abs(a.x - b.x) + "px";
    band.style.height = Math.abs(a.y - b.y) + "px";
  }
  function clearBand() {
    if (band && band.parentNode) band.parentNode.removeChild(band);
    band = null;
  }
  function pagePoint(e) {
    var de = document.documentElement;
    return {
      x: e.clientX + (window.pageXOffset || (de && de.scrollLeft) || 0),
      y: e.clientY + (window.pageYOffset || (de && de.scrollTop) || 0)
    };
  }

  function onClick(e) {
    if (mode === "off") return;
    block(e);
    if (mode !== "element") return;
    var el = e.target;
    if (!el || el.nodeType !== 1 || isUi(el)) return;
    if (el === document.documentElement) el = document.body || el;
    send({
      type: "annotate:pick",
      selector: selectorOf(el),
      text: textOf(el),
      rect: docRect(el.getBoundingClientRect()),
      viewport: viewport()
    });
  }
  function onMouseDown(e) {
    if (mode === "off") return;
    block(e);
    if (mode === "region") start = pagePoint(e);
  }
  function onMouseMove(e) {
    if (mode !== "region" || !start) return;
    block(e);
    drawBand(start, pagePoint(e));
  }
  function onMouseUp(e) {
    if (mode === "off") return;
    block(e);
    if (mode !== "region" || !start) return;
    var end = pagePoint(e);
    var a = start;
    start = null;
    clearBand();
    var w = Math.abs(end.x - a.x);
    var h = Math.abs(end.y - a.y);
    if (w < MIN_REGION || h < MIN_REGION) return;
    send({
      type: "annotate:region",
      rect: { x: Math.min(a.x, end.x), y: Math.min(a.y, end.y), w: w, h: h },
      viewport: viewport()
    });
  }
  function onOther(e) {
    if (mode !== "off") block(e);
  }
  // pointerdown／pointerup 被 preventDefault，瀏覽器就不再發後面的 mousedown／mouseup，
  // region 模式會拖不出框。這兩個只擋傳遞，不取消預設行為。
  function onPointer(e) {
    if (mode === "off") return;
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  // capture 階段、掛在 window：比方案自己的處理早。標註模式開著時方案自己的處理不被觸發。
  window.addEventListener("click", onClick, true);
  window.addEventListener("mousedown", onMouseDown, true);
  window.addEventListener("mousemove", onMouseMove, true);
  window.addEventListener("mouseup", onMouseUp, true);
  window.addEventListener("pointerdown", onPointer, true);
  window.addEventListener("pointerup", onPointer, true);
  window.addEventListener("dblclick", onOther, true);
  window.addEventListener("contextmenu", onOther, true);
  window.addEventListener("submit", onOther, true);

  function clearPins() {
    var olds = document.querySelectorAll("[" + UI + "=pin]");
    for (var i = 0; i < olds.length; i++) olds[i].parentNode.removeChild(olds[i]);
  }
  function drawPins(pins) {
    clearPins();
    for (var i = 0; i < pins.length; i++) {
      var p = pins[i];
      var box = document.createElement("div");
      box.setAttribute(UI, "pin");
      box.setAttribute("data-n", String(p.n));
      box.style.cssText = "position:absolute;pointer-events:none;z-index:2147483646;border:2px solid #e03131;box-sizing:border-box;";
      box.style.left = p.rect.x + "px";
      box.style.top = p.rect.y + "px";
      box.style.width = p.rect.w + "px";
      box.style.height = p.rect.h + "px";
      var badge = document.createElement("span");
      badge.setAttribute(UI, "badge");
      badge.textContent = String(p.n);
      badge.style.cssText = "position:absolute;left:-2px;top:-22px;min-width:20px;height:20px;padding:0 4px;box-sizing:border-box;border-radius:10px;background:#e03131;color:#fff;font:12px/20px sans-serif;text-align:center;";
      box.appendChild(badge);
      document.documentElement.appendChild(box);
    }
  }
  function finite(n) { return typeof n === "number" && isFinite(n); }
  function okRect(r) { return r && finite(r.x) && finite(r.y) && finite(r.w) && finite(r.h) && r.w >= 0 && r.h >= 0; }

  window.addEventListener("message", function (e) {
    if (e.source !== window.parent) return;
    var d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.type === "annotate:mode") {
      if (d.mode !== "element" && d.mode !== "region" && d.mode !== "off") return;
      mode = d.mode;
      start = null;
      clearBand();
      document.documentElement.style.cursor = mode === "off" ? "" : "crosshair";
    } else if (d.type === "annotate:pins") {
      if (!Array.isArray(d.pins) || d.pins.length > 200) return;
      var pins = [];
      for (var i = 0; i < d.pins.length; i++) {
        var p = d.pins[i];
        if (!p || !(p.n >= 1) || p.n % 1 !== 0 || !okRect(p.rect)) return;
        pins.push({ n: p.n, rect: p.rect });
      }
      drawPins(pins);
    }
  });
})();
`;

// 控制台 origin 寫死進 script。JSON 字串再把 < 與 U+2028／2029 換掉，不會提早結束 <script>。
function literal(s: string): string {
  return JSON.stringify(s).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function buildInjectScript(consoleOrigin: string): string {
  return BODY.replace("__ORIGIN__", () => literal(consoleOrigin))
    .replace("__MIN_REGION__", String(MIN_REGION))
    .replace("__MAX_TEXT__", String(MAX_TEXT));
}

// 有 </head> 放它前面；沒有就放 <body> 前面；兩個都沒有放最前面。
export function injectScript(html: string, consoleOrigin: string): string {
  const tag = `<script>${buildInjectScript(consoleOrigin)}</script>`;
  const head = /<\/head\s*>/i.exec(html);
  if (head) return html.slice(0, head.index) + tag + html.slice(head.index);
  const body = /<body[\s>]/i.exec(html);
  if (body) return html.slice(0, body.index) + tag + html.slice(body.index);
  return tag + html;
}
