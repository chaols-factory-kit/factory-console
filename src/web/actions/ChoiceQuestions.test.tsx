import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { ChoiceQuestions, OWN, questionsBody } from "./ChoiceQuestions.tsx";
import type { Question } from "./decision.ts";

const q = (title: string, ids: string[], recommended: string | null): Question => ({
  title,
  body: "",
  options: ids.map((id) => ({ id, text: `文字${id}`, effect: "" })),
  recommended,
});
const none: Question = { title: "沒選項", body: "", options: [], recommended: null };

describe("ChoiceQuestions 畫面", () => {
  const html = renderToStaticMarkup(
    <TestShell>
      <ChoiceQuestions questions={[q("題一", ["A", "B"], "B"), q("題二", ["A", "B"], null)]} value={{}} onChange={() => {}} />
    </TestShell>,
  );
  it("每題一組單選，加「自己寫」", () => {
    expect(html.match(/type="radio"/g)?.length).toBe(6);
    expect(html.match(/自己寫/g)?.length).toBe(2);
  });
  it("推薦的選項有標記，只標一次", () => {
    expect(html.match(/工人推薦/g)?.length).toBe(1);
  });
  it("沒有預先選取", () => {
    expect(html).not.toContain("checked");
  });
  it("沒有選項的題不畫單選", () => {
    const h = renderToStaticMarkup(
      <TestShell>
        <ChoiceQuestions questions={[none]} value={{}} onChange={() => {}} />
      </TestShell>,
    );
    expect(h).not.toContain('type="radio"');
  });
});

describe("questionsBody", () => {
  const two = [q("一", ["A", "B"], null), q("二", ["A", "B"], null)];
  it("少選一題回空字串", () => {
    expect(questionsBody(two, { 0: "A" }, "")).toBe("");
  });
  it("全選時每題一行", () => {
    expect(questionsBody(two, { 0: "A", 1: "B" }, "")).toBe("第 1 題：選 A：文字A\n第 2 題：選 B：文字B");
  });
  it("自己寫的題寫「自己寫」", () => {
    expect(questionsBody(two, { 0: OWN, 1: "B" }, "")).toBe("第 1 題：自己寫\n第 2 題：選 B：文字B");
  });
  it("補充說明接在空一行之後", () => {
    expect(questionsBody(two, { 0: "A", 1: "B" }, " 補充 ")).toBe("第 1 題：選 A：文字A\n第 2 題：選 B：文字B\n\n補充");
  });
  it("只有一題有選項時沿用單題形狀", () => {
    expect(questionsBody([q("一", ["A"], null), none], { 0: "A" }, "")).toBe("選 A：文字A");
    expect(questionsBody([q("一", ["A"], null)], { 0: OWN }, "寫這個")).toBe("寫這個");
  });
  it("沒有選項的題不佔一行", () => {
    expect(questionsBody([none, q("二", ["A", "B"], null), q("三", ["A"], null)], { 1: "A", 2: "A" }, "")).toBe(
      "第 2 題：選 A：文字A\n第 3 題：選 A：文字A",
    );
  });
  it("全部題都沒有選項時只回補充說明", () => {
    expect(questionsBody([none, none], {}, " 只有這個 ")).toBe("只有這個");
  });
});
