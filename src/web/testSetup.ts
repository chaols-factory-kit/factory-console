// jsdom 沒有 document.fonts，Mantine 的自動長高輸入框會讀它。補一個空的，只在 jsdom 環境。
if (typeof document !== "undefined" && !("fonts" in document)) {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { addEventListener: () => {}, removeEventListener: () => {}, ready: Promise.resolve() },
  });
}
