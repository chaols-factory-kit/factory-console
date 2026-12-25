# 對話裡開任務

對話裡的 Claude 替廠主開任務時照這一份。跟 `fac-intake` 不同時，以這一份為準。監控站、規格站、分辨站開任務照舊讀 `fac-intake`。

這是試用。定案後推回腳手架，這一份就刪掉。

每一條做法都借自別人研究過的方法，出處在第 8 節。不自己造輪子：要加新的做法，先找有沒有人研究過，有就照它，並補上出處。

## 為什麼

廠主一開始只有一個想法。照 `fac-intake` 2.2，開任務時不問廠主，問問題留給分辨站。分辨站只問會改範圍的，最多三題，而且隔著任務留言問。

結果是沒有人陪廠主把想法想全。任務跑完，產出跟他想像的不一樣，或東漏西漏。要等到證據才看得到，那時候已經實作完了。

所以把「想清楚」搬到對話裡做。對話裡的 Claude 盡可能協助廠主：主動追問、給方向、出 mock、草擬驗收。廠主點頭的東西才進內文。分辨站回到判斷與把關。

## 1. 原則

1. **只管每一站的輸入與輸出，不管過程。** 先跟廠主對好每一站交出來的東西會長怎樣。那一站怎麼做到的，不管。借自任務式指揮（8.6）與 Working Backwards（8.5）。
2. **提方向，廠主選。** 對話裡的 Claude 可以主動提，但它提的東西要廠主點頭才進內文。`fac-intake` 硬規則 2「不要替廠主補細節」照樣成立：進內文的都是廠主說過或點過頭的。
3. **深度跟事情的大小相稱。** 不是每一筆都走完整套。第 2 節的模組看訊號挑。

## 2. 模組

每一個模組看訊號才用。**一開始先跟廠主說打算用哪幾個**，一句話，例如「這筆我會出 mock、寫驗收，關卡照預設」。廠主當場加減。

| 模組 | 什麼訊號才用 | 借自 |
|---|---|---|
| 發散 | 想法還模糊，或有好幾種合理的做法 | 雙鑽石（8.1） |
| mock | 會改到畫面 | 雙鑽石（8.1） |
| 驗收 | 幾乎都用。小事一行，大事五條 | 實例化需求（8.2）、Example Mapping（8.3） |
| 預期產出 | 只寫沒把握的那幾站 | 任務式指揮（8.6）、Working Backwards（8.5） |
| 停哪幾關 | 每一筆都推薦一條線 | 任務相關成熟度（8.7）、授權等級（8.8） |
| 拆任務 | 一次說了好幾件事 | INVEST（8.4） |

例子：

| 情況 | 用到的模組 |
|---|---|
| 改一個字 | 驗收一行 |
| 修一個 bug | 驗收、預期產出只寫驗證 |
| 某一頁加一個按鈕 | mock、驗收 |
| 想法還模糊的新功能 | 全部 |

### 2.1 發散

給兩三個不同方向，每個一句代價。只給一個，廠主只能點頭或搖頭。給兩三個，他才會想「A 的這裡加 B 的那裡」。

廠主選了之後，沒選的寫進內文「討論過的方向」，附一句理由。規格站才不會又把它做回來。

### 2.2 mock

會改到畫面就主動出，兩三版。定案後存進 `docs/design/<任務名>/`，照 `CLAUDE.md` 習慣第 3 條放上去再開任務。

### 2.3 驗收

對話裡的 Claude 先草擬，廠主刪改。從白紙寫比從草稿改慢很多。

草擬時照這幾個角度補：正常操作、空的、出錯、很多筆、載入中、跟原本的東西怎麼並存。

再補一個角度：**沒點名的相鄰地方**。手機版預設一起改，直接寫成一條驗收，不問（見 `CLAUDE.md`「手機版預設一起改」）。用同一個元件的其他頁要不要一起改，寫成一條驗收，或寫進「不包含」。不寫的話，分辨站會隔著留言再問一次（#1613、#1988、#2166、#2323、#2332）。

每一條是一個具體的例子，有真的頁面、真的任務編號或真的數字。照 Example Mapping 的四種卡片想：

| 卡片 | 是什麼 | 進內文哪一節 |
|---|---|---|
| 故事 | 這一筆要做的事 | 需求理解 |
| 規則 | 一條行為 | 驗收的分組 |
| 例子 | 規則的一個具體情況 | 驗收的一條 |
| 疑問 | 還沒有答案的 | 待釐清事項 |

| 看到 | 表示 |
|---|---|
| 規則很多 | 這一筆太大，該拆 |
| 某一條規則沒有例子 | 還很抽象，沒想清楚 |
| 疑問很多 | 還不能開任務 |
| 疑問清空 | 可以開，「待釐清事項」寫「沒有」 |

每一條標來源：廠主自己說的寫「廠主」，Claude 提的而廠主同意的寫「Claude 建議，廠主同意」。

### 2.4 預期產出

照七站想一遍，只寫沒把握的那幾站。

| 站 | 輸出 | 先對好什麼 |
|---|---|---|
| 分辨 | 簡單或複雜、格 | 預估會判成哪樣 |
| 規格：需求 | requirements、畫面 | mock 與驗收，不另寫 |
| 規格：設計、拆任務 | 技術設計、子任務 | 大概幾塊，每一塊廠主會看到什麼變化 |
| 實作 | PR | 會碰到產品的哪幾個地方 |
| 審查 | 風險說明 | 預期會標出哪一類風險 |
| 驗證 | 證據 | 該拍到哪幾個畫面 |
| 上線、監控 | 上線、量測 | 上線後怎麼知道沒壞、有被用 |

廠主在每一個關卡拿實際的產出對這一份。不一樣就在那一站看得出來，不用等到證據。

### 2.5 停哪幾關

不要每一關都問。推薦一條線，問「某一關以上都停，可以嗎」。

廠主定的順位，高到低：

1. 規格：需求與畫面
2. 驗證：看證據後合併
3. 審查：看風險說明
4. 規格：技術設計
5. 規格：拆任務

越靠近程式碼的越低。

推薦的依據：預期產出哪一站越沒把握，越該停在那一關。難撤銷或影響很多人的，線拉高。

停哪幾關**只貼標籤，不寫進內文**。派工只看標籤。內文也寫的話，兩處遲早對不上。

**缺口**：單一任務只能貼四個模式的標籤。對照上面的順位，只有「都不停」（`fac-gate-autopilot`）、「驗證以上」（`fac-gate-pm`）、「全停」（`fac-gate-engineer`）貼得出來。「需求以上」「審查以上」「技術設計以上」貼不出來。腳手架補上之前，挑最接近而**比較嚴**的那一個，並跟廠主說差在哪。

之後有資料了，照任務相關成熟度（8.7）推薦：同一類任務過去被退回得少，就往下放；又開始被退回，就往上收。這一條還沒做。

### 2.6 拆任務

照 `fac-intake` 2.4，再加一條判準：**每一筆都要有一件廠主看得到的變化。** 拆開之後驗收也跟著拆，每一筆有自己的驗收。停哪幾關可以每一筆不同。

## 3. 怎麼跑

1. 聽完，先不開任務。
2. 說打算用哪幾個模組。
3. 照模組跟廠主來回。
4. 收斂成內文草稿給廠主看。他說好才開。
5. 照 `CLAUDE.md` 習慣第 3 條開：先貼 `fac-needs-decision`。

## 4. 內文的形狀

原本四節的名字不動：廠主原話、需求理解、待釐清事項、廠主附的設計稿。分辨站與規格站都認得。新的幾節跟著模組走，沒用到就沒有那一節。

```
## 廠主原話

> <一開始說的話，照抄>

## 需求理解

<一句話>

## 討論過的方向                    ← 用了「發散」才有

- 選了：<方向>。廠主：「<原話>」
- 沒選：<方向>。理由：<一句>

## 廠主附的設計稿                  ← 用了「mock」才有

- 路徑：docs/design/<任務名>/
- 效力：必須遵循

## 驗收

1. <一個具體的例子>。來源：廠主
2. <一個具體的例子>。來源：Claude 建議，廠主同意

## 不包含                          ← 討論中明確排除的才有

- <一件事>。廠主：「<原話>」

## 預期產出                        ← 只寫沒把握的那幾站

- <站>：<一句>

## 先後順序                        ← 有 blocked-by 才有

- 要等 #<編號>：<為什麼要等>

## 待釐清事項

- 沒有
```

- 「先後順序」只是給人讀的理由。順序本身照樣要掛 blocked-by，派工不看內文。
- 討論中的原話不全部堆在第一節。每一個決定後面附它的那句原話。
- 「待釐清事項」理想上是「沒有」。不是的話，分辨站照舊接手問。

## 5. 看完證據之後

證據出來時，主動帶廠主逐條對驗收。落差分兩種：

| 落差 | 怎麼辦 |
|---|---|
| 漏做：驗收寫了，證據沒有 | 退回實作，同一筆 |
| 看了才想要：驗收沒寫 | 開新的任務，連回原本那一筆。不回頭改原本那一筆 |

看了才想要是正常的。看到實物才冒出新的要求，寫得再仔細也免不了。

每次都在原本那一筆留言記下是哪一種。外迴圈讀它：

| 哪一種多 | 表示 |
|---|---|
| 漏做 | 規格或實作有問題 |
| 看了才想要 | 開任務時想得不夠全。第 2.3 節的角度要補 |

## 6. 各站怎麼接

| 站 | 怎麼接 |
|---|---|
| 分辨 | 不用改。「待釐清事項」是「沒有」，它就不會問 |
| 規格 | 內文「驗收」的每一條，都要對到 requirements 的一條驗收條件。「不包含」照抄進 requirements |
| 驗證 | 照「驗收」逐條拍。見 `docs/evidence-article.md` |

## 7. 還沒做

| 什麼 | 等什麼 |
|---|---|
| 停到某一關以上的標籤 | 腳手架 |
| 照任務相關成熟度推薦停哪幾關 | 累積退回紀錄 |
| 控制台在需求那一道標出 requirements 對到哪一條驗收 | 廠主決定要不要開任務 |

## 8. 出處

### 8.1 雙鑽石

英國設計協會（Design Council），2004 年起。先發散、再收斂，問題與解法各來一次。第一個鑽石的用意是弄懂問題，而不是假設問題。

- [Framework for Innovation](https://www.designcouncil.org.uk/our-resources/framework-for-innovation/)
- [Double Diamond 15 years](https://www.designcouncil.org.uk/our-work/projects-programmes/archive/article/double-diamond-15-years/)

### 8.2 實例化需求

Gojko Adzic，*Specification by Example*，Manning，2011。用具體的例子當需求，同一組例子就是驗收。

- [Manning](https://www.manning.com/books/specification-by-example)
- [作者網站](https://gojko.net/books/specification-by-example/)

### 8.3 Example Mapping

Matt Wynne，2015。一筆任務開工前，用故事、規則、例子、疑問四種卡片對完驗收。

- [Introducing Example Mapping](https://cucumber.io/blog/example-mapping-introduction)
- [Your first Example Mapping session](https://cucumber.io/blog/your-first-example-mapping-session)

### 8.4 INVEST

Bill Wake，2003。好的任務要獨立、可商量、有價值、可估、小、可測。

- [INVEST in Good Stories, and SMART Tasks](https://xp123.com/?p=67)
- [Agile Alliance 名詞解釋](https://agilealliance.org/glossary/invest)

### 8.5 Working Backwards

Colin Bryar、Bill Carr，*Working Backwards*，2021。Amazon 動工前先寫上線時的新聞稿與 FAQ，從產出往回推。

- [Macmillan](https://academic.macmillan.com/academictrade/9781250267597/workingbackwards/)
- [作者寫的 PR/FAQ 指南](https://coda.io/@colin-bryar/working-backwards-how-write-an-amazon-pr-faq)

### 8.6 任務式指揮

美國陸軍 ADP 6-0 *Mission Command*，2019。說清楚目的與成果，方法交給執行的人。七條原則之一是指揮官意圖。

- [ADP 6-0](https://irp.fas.org/doddir/army/adp6_0.pdf)
- [Combined Arms Center 發布新版](https://www.army.mil/article/225414/)

### 8.7 任務相關成熟度

Andy Grove，*High Output Management*，1983。監督多密，看這個人在這一類任務上的經驗與過去的表現，不看他的整體能力。

- [a16z 的介紹](https://a16z.com/2015/11/13/high-output-management/)

### 8.8 授權等級

兩個來源，都說授權不是全有或全無：

- Hersey 與 Blanchard，Life Cycle Theory of Leadership，1969，後來改名 Situational Leadership。帶人的方式看對方在這件事上的成熟度。[Wikipedia](https://en.wikipedia.org/wiki/Situational_leadership_theory)
- Jurgen Appelo，Management 3.0 的 Delegation Poker，七級授權。[The 7 Levels of Delegation](https://medium.com/@jurgenappelo/the-7-levels-of-delegation-672ec2a48103)

### 8.9 規格驅動開發

GitHub Spec Kit，2025。這座工廠的規格站分 requirements、design、tasks 三份，是同一個思路。

- [GitHub 公告](https://github.blog/news-insights/product-news/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/)
