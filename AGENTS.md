# AGENTS.md — sr-mindustry（公開）

本倉庫是 **Hoshivel/sr-mindustry**（「碎界：元素改道塔防」），採 **Apache-2.0** 授權的公開 Mindustry v7/v8（PC & Android）模組。

## 驗證指令

```sh
node tools/gen-assets.mjs --check
node tools/verify-and-pack.mjs
git diff --check
```

若修改了 `tools/gen-assets.mjs` 的像素圖繪製邏輯，先執行 `node tools/gen-assets.mjs` 重新產生並提交 `icon.png` 與 `sprites/blocks/*.png`，再執行 `--check`。

## 核心規則

1. **公開倉庫邊界**：不得提交任何密鑰、token、內網位址、主機路徑或私有倉庫資訊。
2. **Android 與純 HJSON + JS 相容**：`mod.hjson` 必須省略 `main` 欄位，避免觸發 Android 無法直接匯入的 Java/DEX 載入流程。
3. **嚴格 ES5 / Rhino JS 規範**：`scripts/*.js` 內所有程式碼必須通過 Rhino ES5 詞法檢查：
   - 僅使用 `var`、`function(...) {}`、`+` 字串串接、傳統 `for` 迴圈、`indexOf`、`hasOwnProperty`、`isFinite`、`Math.floor`。
   - 禁止使用 `const`、`let`、箭頭函式 `=>`、樣板字串、解構、預設參數、展開 `...`、`class`、`extends`、`for..of`、尾隨逗號、物件簡寫、計算屬性鍵、`import`/`export`、`Array.from`、`Object.assign`、`Object.entries`、`Object.values`、`.includes(`、`.find(`、`.findIndex(`、`.startsWith(`、`.endsWith(`、`.repeat(`、`.padStart(`、`.padEnd(`、`Number.isFinite`、`Number.isNaN`、`Math.trunc`、`Map`、`Set`、`Promise`、`Symbol`。
4. **確定性核心**：`scripts/core-reactions.js` 不得使用 `Math.random`；所有隨機一律使用種子 PRNG（`createRng`）。
5. **語言慣例**：文件與對外說明以正體中文為主（輔以英文對照）；程式碼註解使用英文。
6. **四語系對齊**：`bundles/` 下四份 `.properties` 必須維持 UTF-8 無 BOM、無重複鍵、無空值且鍵集合 100% 一致。
7. **誠實回報**：自動化檢查不等同實機啟動，未於真機執行 Mindustry PC/Android 客戶端前，狀態必須標註為 `待實機啟動確認`。
