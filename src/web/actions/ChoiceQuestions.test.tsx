import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { ChoiceQuestions, legacyQuestionsBody, OWN, questionsBody } from "./ChoiceQuestions.tsx";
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
  it("沒有「工人推薦」標記", () => {
    expect(html).not.toContain("工人推薦");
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
    expect(questionsBody(two, { 0: "A" }, {}, "")).toBe("");
  });
  it("全選時每題一行", () => {
    expect(questionsBody(two, { 0: "A", 1: "B" }, {}, "")).toBe("第 1 題：選 A：文字A\n第 2 題：選 B：文字B");
  });
  it("好幾題自己寫：寫「第 N 題：自己寫」，換行接字", () => {
    expect(questionsBody(two, { 0: OWN, 1: "B" }, { 0: " 我的做法 " }, "")).toBe("第 1 題：自己寫\n我的做法\n第 2 題：選 B：文字B");
  });
  it("一題自己寫：直接是字", () => {
    expect(questionsBody([q("一", ["A"], null)], { 0: OWN }, { 0: "寫這個" }, "")).toBe("寫這個");
  });
  it("自己寫而字是空的回空字串", () => {
    expect(questionsBody([q("一", ["A"], null)], { 0: OWN }, {}, "")).toBe("");
    expect(questionsBody(two, { 0: OWN, 1: "B" }, { 0: "  " }, "")).toBe("");
  });
  it("改選別的，留在 Owns 的字不送", () => {
    expect(questionsBody([q("一", ["A"], null)], { 0: "A" }, { 0: "舊字" }, "")).toBe("選 A：文字A");
  });
  it("補充說明接在空一行之後", () => {
    expect(questionsBody(two, { 0: "A", 1: "B" }, {}, " 補充 ")).toBe("第 1 題：選 A：文字A\n第 2 題：選 B：文字B\n\n補充");
    expect(questionsBody([q("一", ["A"], null)], { 0: OWN }, { 0: "字" }, "補充")).toBe("字\n\n補充");
  });
  it("只有一題有選項時沿用單題形狀", () => {
    expect(questionsBody([q("一", ["A"], null), none], { 0: "A" }, {}, "")).toBe("選 A：文字A");
  });
  it("沒有選項的題不佔一行", () => {
    expect(questionsBody([none, q("二", ["A", "B"], null), q("三", ["A"], null)], { 1: "A", 2: "A" }, {}, "")).toBe(
      "第 2 題：選 A：文字A\n第 3 題：選 A：文字A",
    );
  });
  it("全部題都沒有選項時只回補充說明", () => {
    expect(questionsBody([none, none], {}, {}, " 只有這個 ")).toBe("只有這個");
  });
});

describe("legacyQuestionsBody（過渡）", () => {
  it("舊畫面單一輸入框：選自己寫時那一格的字就是自己寫的字", () => {
    expect(legacyQuestionsBody([q("一", ["A"], null)], { 0: OWN }, "寫這個")).toBe("寫這個");
    expect(legacyQuestionsBody([q("一", ["A"], null)], { 0: "A" }, "補充")).toBe("選 A：文字A\n\n補充");
  });
});
