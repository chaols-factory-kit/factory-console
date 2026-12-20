// 送出（specs/plan-annotate design B3）。
// 步驟：0 驗請求 → 1 重查 → 2 截圖 → 3 commitFeedback → 4 returnGate。
// 截圖失敗整個停；commit 失敗不留言不退回；退回失敗要說圖已經 commit 了。
// 寫入一律走 events/writer.ts 與 specs.ts，這裡不自己送 GitHub 請求。
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MAX_PINS,
  MAX_SELECTOR,
  MAX_TEXT,
  type Annotation,
  type AttachedImage,
  type Rect,
  type Viewport,
} from "../../shared/annotate.ts";
import type { EventContext } from "../events/context.ts";
import { commitFeedback } from "../events/writer.ts";
import { isLoaded, isValidFeature, recheck, returnGate, type SpecResult } from "../specs/specs.ts";
import { pickPlans } from "./plans.ts";
import type { Screenshotter, ShootMark } from "./screenshot.ts";

export interface SubmitDeps {
  ctx: EventContext;
  screenshotter: Screenshotter;
  // 方案 port 的 origin，截圖要開的就是它。
  planOrigin: string;
  now?: Date;
}

export interface SubmitOutcome {
  // 請求驗證不過是 400，其餘一律 200（結果在 result 裡）。
  status: 200 | 400;
  result: SpecResult;
}

const MAX_NOTE = 20_000;
const MAX_NAME = 255;

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const reject = (error: string): { ok: false; error: string } => ({ ok: false, error });

// 檔頭要對得上 mime。SVG 不在 MIME_EXT 裡，一律進不來。
export function headerMatches(mime: string, b: Buffer): boolean {
  switch (mime) {
    case "image/png":
      return b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/jpeg":
      return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/gif": {
      const h = b.subarray(0, 6).toString("latin1");
      return h === "GIF87a" || h === "GIF89a";
    }
    case "image/webp":
      return b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP";
    default:
      return false;
  }
}

function checkRect(v: unknown): Rect | null {
  if (!isObject(v) || !isNum(v.x) || !isNum(v.y) || !isNum(v.w) || !isNum(v.h) || v.w < 0 || v.h < 0) return null;
  return { x: v.x, y: v.y, w: v.w, h: v.h };
}

function checkViewport(v: unknown): Viewport | null {
  if (!isObject(v) || !isNum(v.w) || !isNum(v.h) || v.w < 0 || v.h < 0) return null;
  return { w: v.w, h: v.h };
}

export interface CheckedImage extends AttachedImage {
  bytes: Buffer;
}
export interface CheckedAnnotation extends Omit<Annotation, "images"> {
  images: CheckedImage[];
}
export interface CheckedBody {
  picked: string | null;
  annotations: CheckedAnnotation[];
  sha: string;
  doc_sha: string;
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export function checkImage(v: unknown, label: string): CheckedImage | string {
  if (!isObject(v)) return `${label}：圖片資料不對`;
  const { name, mime, data } = v;
  if (typeof name !== "string" || name.length > MAX_NAME) return `${label}：圖片檔名不對`;
  if (typeof mime !== "string" || !(mime in MIME_EXT)) {
    return `${label}：圖片類型 ${typeof mime === "string" ? mime : "（沒有）"} 不收，只收 png、jpeg、gif、webp`;
  }
  if (typeof data !== "string" || !BASE64.test(data)) return `${label}：圖片不是合法的 base64`;
  // 先用長度估大小，避免替超大的字串配記憶體。
  if (Math.floor((data.length * 3) / 4) > MAX_IMAGE_BYTES + 3) return `${label}：${name} 超過 5 MB`;
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > MAX_IMAGE_BYTES) return `${label}：${name} 超過 5 MB`;
  if (!headerMatches(mime, bytes)) return `${label}：${name} 的檔頭跟 ${mime} 對不上`;
  return { name, mime, data, bytes };
}

// 步驟 0。planNames 是這個功能 ui/ 底下 .html 的清單。
export function checkSubmit(raw: unknown, planNames: readonly string[]): { ok: true; body: CheckedBody } | { ok: false; error: string } {
  if (!isObject(raw)) return reject("請求內容要是一個 JSON 物件");
  if (typeof raw.sha !== "string" || raw.sha === "") return reject("缺少 sha");
  if (typeof raw.doc_sha !== "string" || raw.doc_sha === "") return reject("缺少 doc_sha");
  const picked = raw.picked;
  if (picked !== null && (typeof picked !== "string" || !planNames.includes(picked))) {
    return reject(`選的方案 ${typeof picked === "string" ? picked : String(picked)} 不在這個功能的方案清單裡`);
  }
  if (!Array.isArray(raw.annotations)) return reject("標註要是一個清單");
  if (raw.annotations.length > MAX_PINS) return reject(`標註最多 ${MAX_PINS} 個`);
  if (raw.annotations.length === 0 && picked === null) return reject("沒有標註、也沒有選方案，不收");

  const annotations: CheckedAnnotation[] = [];
  for (const [i, a] of raw.annotations.entries()) {
    const label = `第 ${i + 1} 個標註`;
    if (!isObject(a)) return reject(`${label}不對`);
    if (typeof a.plan !== "string" || !planNames.includes(a.plan)) {
      return reject(`${label}的方案 ${typeof a.plan === "string" ? a.plan : String(a.plan)} 不在這個功能的方案清單裡`);
    }
    if (a.kind !== "element" && a.kind !== "region") return reject(`${label}的 kind 要是 element 或 region`);
    const rect = checkRect(a.rect);
    if (!rect) return reject(`${label}的 rect 不對（欄位缺、不是數字或不是有限值）`);
    const viewport = checkViewport(a.viewport);
    if (!viewport) return reject(`${label}的 viewport 不對`);
    if (typeof a.note !== "string" || a.note.length > MAX_NOTE) return reject(`${label}的意見要是字串，最長 ${MAX_NOTE} 字`);
    let selector: string | undefined;
    if (a.selector !== undefined) {
      if (typeof a.selector !== "string" || a.selector === "" || a.selector.length > MAX_SELECTOR) return reject(`${label}的 selector 不對`);
      selector = a.selector;
    }
    if (a.kind === "element" && selector === undefined) return reject(`${label}是元素標註，要有 selector`);
    let text: string | undefined;
    if (a.text !== undefined) {
      if (typeof a.text !== "string" || [...a.text].length > MAX_TEXT) return reject(`${label}的文字不對（最長 ${MAX_TEXT} 字）`);
      text = a.text;
    }
    if (!Array.isArray(a.images)) return reject(`${label}的圖片要是清單`);
    if (a.images.length > MAX_IMAGES) return reject(`${label}最多 ${MAX_IMAGES} 張圖`);
    const images: CheckedImage[] = [];
    for (const [k, im] of a.images.entries()) {
      const c = checkImage(im, `${label}的第 ${k + 1} 張圖`);
      if (typeof c === "string") return reject(c);
      images.push(c);
    }
    annotations.push({
      // 編號以位置為準，不信前端帶的 n。
      n: i + 1,
      plan: a.plan,
      kind: a.kind,
      ...(selector !== undefined ? { selector } : {}),
      ...(text !== undefined ? { text } : {}),
      rect,
      viewport,
      note: a.note,
      images,
    });
  }
  return { ok: true, body: { picked, annotations, sha: raw.sha, doc_sha: raw.doc_sha } };
}

const pad = (n: number) => String(n).padStart(2, "0");
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const code = (s: string) => `\`${oneLine(s).replaceAll("`", "'")}\``;
const quote = (s: string) => s.split(/\r?\n/).map((l) => `> ${l}`).join("\n");

interface Planned {
  plan: string;
  annotations: CheckedAnnotation[];
  shotName: string;
}

function describeTarget(a: CheckedAnnotation): string {
  if (a.kind === "element") {
    const text = a.text !== undefined && a.text !== "" ? `「${oneLine(a.text)}」` : "";
    return `點元素 ${code(a.selector ?? "")}${text}`;
  }
  const { x, y, w, h } = a.rect;
  return `框區域 ${x},${y},${w},${h}`;
}

function buildComment(
  body: CheckedBody,
  groups: Planned[],
  refPaths: Map<CheckedAnnotation, string[]>,
  shotPath: (g: Planned) => string,
): string {
  const lines: string[] = ["## 廠主在畫面方案上標註", "", `選：${body.picked ?? "都不對，照標註重畫"}`];
  for (const g of groups) {
    lines.push("", `### ${g.plan}`, `截圖：${shotPath(g)}`);
    for (const a of g.annotations) {
      lines.push("", `**${a.n}.** ${describeTarget(a)}`);
      lines.push(a.note.trim() === "" ? "意見：（沒寫）" : "意見：", ...(a.note.trim() === "" ? [] : [quote(a.note)]));
      const refs = refPaths.get(a) ?? [];
      if (refs.length > 0) {
        lines.push(`參考圖：${refs.map((p, k) => `${p}（原檔名 ${code(a.images[k]?.name ?? "")}）`).join("、")}`);
      }
    }
  }
  return lines.join("\n");
}

export async function submitAnnotations(deps: SubmitDeps, feature: string, raw: unknown): Promise<SubmitOutcome> {
  const badRequest = (error: string): SubmitOutcome => ({ status: 400, result: { ok: false, error } });
  if (!isValidFeature(feature)) return badRequest(`功能名稱不合法：${feature}`);

  // 讀一次清單：方案名單與重查共用它。
  const all = await deps.ctx.reader.listSpecFiles();
  const plans = pickPlans(all, feature);
  const checked = checkSubmit(raw, plans.map((p) => p.name));
  if (!checked.ok) return badRequest(checked.error);
  const body = checked.body;

  // 1. 重查。只認 requirements 這一道。
  const loaded = await recheck(deps.ctx, feature, "requirements", body.sha, body.doc_sha, all);
  if (!isLoaded(loaded)) return { status: 200, result: loaded };
  const issue = loaded.parsed.issue;

  // 2. 每個有標註的方案各截一張。任何一張失敗就整個停。
  const groups: Planned[] = [];
  for (const a of body.annotations) {
    const g = groups.find((x) => x.plan === a.plan);
    if (g) g.annotations.push(a);
    else groups.push({ plan: a.plan, annotations: [a], shotName: `shot-${a.plan.replace(/\.html$/, "")}.png` });
  }
  const files: { path: string; content: Buffer }[] = [];
  const dir = utcStamp(deps.now ?? new Date());
  const prefix = `specs/${feature}/feedback/${dir}/`;
  for (const g of groups) {
    const viewport = {
      w: Math.max(...g.annotations.map((a) => a.viewport.w)),
      h: Math.max(...g.annotations.map((a) => a.viewport.h)),
    };
    const marks: ShootMark[] = g.annotations.map((a) => ({
      n: a.n,
      rect: a.rect,
      ...(a.kind === "element" && a.selector !== undefined ? { selector: a.selector } : {}),
    }));
    const shot = await deps.screenshotter.shoot({ url: `${deps.planOrigin}/plan/${feature}/${g.plan}`, viewport, marks });
    if (!shot.ok) return { status: 200, result: { ok: false, error: shot.error } };
    files.push({ path: prefix + g.shotName, content: shot.png });
  }
  const refPaths = new Map<CheckedAnnotation, string[]>();
  for (const a of body.annotations) {
    const paths: string[] = [];
    for (const [k, im] of a.images.entries()) {
      const path = `${prefix}${a.n}-ref-${k + 1}.${MIME_EXT[im.mime]}`;
      files.push({ path, content: im.bytes });
      paths.push(path);
    }
    refPaths.set(a, paths);
  }

  // 3. 一個 commit 放全部的圖。沒有圖（只選方案）就不 commit。
  if (files.length > 0) {
    const committed = await commitFeedback(deps.ctx, {
      issue,
      feature,
      dir,
      files,
      message: `#${issue} 控制台：${feature} 畫面方案的標註`,
    });
    if (!committed.ok) return { status: 200, result: committed };
  }

  // 4. 退回 requirements，留言。這時圖已經在分支上。
  const reason = buildComment(body, groups, refPaths, (g) => prefix + g.shotName);
  const returned = await returnGate(deps.ctx, feature, {
    gate: "requirements",
    reason,
    sha: body.sha,
    doc_sha: body.doc_sha,
    ...(deps.now ? { now: deps.now } : {}),
  });
  if (!returned.ok) {
    const note = files.length > 0 ? "圖已 commit，退回沒成。" : "退回沒成。";
    return { status: 200, result: { ...returned, error: `${note}${returned.error}` } };
  }
  return { status: 200, result: returned };
}
