// 畫面方案標註的共用型別與訊息解析。方案頁（注入的 script）與控制台只用 postMessage 溝通，
// 控制台端收到的一律先過 parseMessage，欄位型別或長度不對就丟掉（specs/plan-annotate design B1）。

export const MAX_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_BODY_BYTES = 60 * 1024 * 1024;
export const MIN_REGION = 8;

// 訊息裡字串的上限。text 是注入 script 截到 200 字的結果。
export const MAX_TEXT = 200;
export const MAX_SELECTOR = 1000;
export const MAX_PINS = 200;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Viewport {
  w: number;
  h: number;
}

export interface AttachedImage {
  // 廠主的原檔名，只用來顯示。
  name: string;
  mime: string;
  // base64
  data: string;
}

export interface Annotation {
  n: number;
  plan: string;
  kind: "element" | "region";
  selector?: string;
  text?: string;
  rect: Rect;
  viewport: Viewport;
  note: string;
  images: AttachedImage[];
}

export interface SubmitBody {
  picked: string | null;
  annotations: Annotation[];
  sha: string;
  doc_sha: string;
}

// GET /api/specs/:feature/plans 的回應。origin 是方案 port 的網址。
export interface PlanEntry {
  name: string;
  ok: boolean;
  error?: string;
}
export interface PlansResponse {
  plans: PlanEntry[];
  origin: string;
}

export type AnnotateMode = "element" | "region" | "off";

export interface Pin {
  n: number;
  rect: Rect;
}

export type AnnotateMessage =
  | { type: "annotate:mode"; mode: AnnotateMode }
  | { type: "annotate:pick"; selector: string; text: string; rect: Rect; viewport: Viewport }
  | { type: "annotate:region"; rect: Rect; viewport: Viewport }
  | { type: "annotate:pins"; pins: Pin[] };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function parseRect(v: unknown): Rect | null {
  if (!isObject(v)) return null;
  const { x, y, w, h } = v;
  if (!isNum(x) || !isNum(y) || !isNum(w) || !isNum(h)) return null;
  if (w < 0 || h < 0) return null;
  return { x, y, w, h };
}

function parseViewport(v: unknown): Viewport | null {
  if (!isObject(v)) return null;
  const { w, h } = v;
  if (!isNum(w) || !isNum(h) || w < 0 || h < 0) return null;
  return { w, h };
}

// 嚴格解析。多出來的欄位不帶走；缺欄位、型別錯、字串過長、數字不是有限值一律回 null。
export function parseMessage(data: unknown): AnnotateMessage | null {
  if (!isObject(data)) return null;
  switch (data.type) {
    case "annotate:mode": {
      const mode = data.mode;
      return mode === "element" || mode === "region" || mode === "off" ? { type: "annotate:mode", mode } : null;
    }
    case "annotate:pick": {
      const { selector, text } = data;
      if (typeof selector !== "string" || selector === "" || selector.length > MAX_SELECTOR) return null;
      if (typeof text !== "string" || [...text].length > MAX_TEXT) return null;
      const rect = parseRect(data.rect);
      const viewport = parseViewport(data.viewport);
      if (!rect || !viewport) return null;
      return { type: "annotate:pick", selector, text, rect, viewport };
    }
    case "annotate:region": {
      const rect = parseRect(data.rect);
      const viewport = parseViewport(data.viewport);
      if (!rect || !viewport) return null;
      return { type: "annotate:region", rect, viewport };
    }
    case "annotate:pins": {
      if (!Array.isArray(data.pins) || data.pins.length > MAX_PINS) return null;
      const pins: Pin[] = [];
      for (const p of data.pins) {
        if (!isObject(p) || !Number.isInteger(p.n) || (p.n as number) < 1) return null;
        const rect = parseRect(p.rect);
        if (!rect) return null;
        pins.push({ n: p.n as number, rect });
      }
      return { type: "annotate:pins", pins };
    }
    default:
      return null;
  }
}
