# 網頁翻成繁體中文

一鍵把任何網頁翻成繁體中文，特別為 Master.dev / FrontendMasters 的英文課程頁面做的。

不用 API Key、不用付費，用的是 Google 的公開翻譯端點。

## 有什麼

- `translate-zh-tw.user.js` — Tampermonkey 腳本，裝好後在任何網頁右下角會出現「🌐 翻成繁體中文」按鈕
- `index.html` — GitHub Pages 線上工具：貼文字翻譯、或用 Google 翻譯開啟整個網站
- `bookmarklet.js` — 書籤小工具，不想裝 Tampermonkey 時用

## 安裝（電腦）

1. 裝 [Tampermonkey](https://www.tampermonkey.net/)（Chrome / Edge / Firefox 都可以）
2. 點這個連結安裝腳本：[translate-zh-tw.user.js](./translate-zh-tw.user.js)
3. 打開 [master.dev](https://master.dev) 或任何英文網頁，點右下角「🌐 翻成繁體中文」

## 使用方式

- 按一下按鈕：翻成繁體中文；再按一下：還原英文
- 「雙語」按鈕：開啟後短句會同時顯示中文＋英文原文
- 快捷鍵：`Alt + T`
- Master.dev 是單頁應用（換課不會重新整理），腳本會自動偵測新載入的內容並翻譯
- 程式碼區塊（`code` / `pre`）不會被翻，程式碼不會壞掉

## 書籤版（不用裝擴充功能）

把下面這段存成書籤，在任何網頁點一下書籤就會載入翻譯腳本：

```js
javascript:(function(){var s=document.createElement('script');s.src='https://raw.githubusercontent.com/lucas111-sketch/webpage-translate-zh-tw/main/translate-zh-tw.user.js';document.body.appendChild(s);})();
```

注意：書籤版每次都要手動點，而且部分網站會擋外部腳本，Tampermonkey 版比較穩。

## 限制

- 只能翻網頁上的文字，**影片裡的英文口白和字幕翻不了**
- 手機 App（例如 Master.dev App）不能裝 Tampermonkey，請用電腦瀏覽器看
- 翻譯是機器翻譯，技術術語已盡量保留英文對照，正式學習還是建議對照原文
- 需要連網，Google 翻譯端點如果暫時擋住，等一下再按一次

## 授權

MIT
