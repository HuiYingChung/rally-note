# RallyNote 課堂錄影版

`demo-school-project` 是交給老師的螢幕錄影專用分支，獨立保留。請勿將它合併回 `main`。IBM 比賽版繼續在 `main` 開發。

## 錄影時如何操作

開啟[課堂版日曆](http://127.0.0.1:3490/calendar)，按 F11 進入全螢幕，在手機外框內操作。狀態列顯示電腦當地時間，每分鐘更新。日曆以實際日期和芝加哥時區判斷課程狀態。

選一堂已完成的課程，開啟新增筆記頁即可直接輸入文字。點 **Chat with your AI tutor**，等導師開場後輸入想分享的練習細節。導師最多提出三個追問。送出第一段分享後，就可以點 **Finish & create note**，編輯草稿並儲存。這個流程全程使用文字。

## 開啟完整 AI 展示

使用兩個 PowerShell 視窗。第一個視窗進入已設定 IBM、且提供新版導師與草稿 API 的 RallyNote 專案目錄，啟動本機 live 服務。以下範例使用 3211 埠。

```powershell
$env:APP_AI_MODE = 'live'
$env:APP_RATE_PROFILE = 'local'
$env:PORT = '3211'
npm run dev:local
```

第二個視窗進入獨立的課堂版工作目錄。如果還沒有課堂目錄，可先在主專案執行下列指令。

```powershell
git worktree add --detach ../rallynote-school-recording demo-school-project
cd ../rallynote-school-recording
```

在課堂目錄建置並啟動預覽。讓兩個視窗持續運作。

```powershell
npm ci
$env:APP_AI_MODE = 'fixture'
$env:SCHOOL_LIVE_AI = '1'
$env:SCHOOL_LIVE_PORT = '3211'
npm run build
npm run start -- --hostname 127.0.0.1 --port 3490
```

在 [3490 埠的預覽](http://127.0.0.1:3490/calendar) 錄影。若 3490 已被佔用，可將最後一行改為 `--port 3491`，並開啟 [3491 埠的預覽](http://127.0.0.1:3491/calendar)。筆記保存在該瀏覽器和網址來源的 IndexedDB。日後請使用相同主機名稱和連接埠開啟既有筆記。

## 選擇示範模式

| 課堂版建置設定 | 示範內容 |
| --- | --- |
| `SCHOOL_LIVE_AI=1` | 八個應用程式 API 都轉送給同一台電腦的 live 服務。導師追問、對話草稿、摘要等需要推論時會呼叫 IBM；相關概念仍使用本機教材比對。 |
| `SCHOOL_LIVE_AI=0`、`SCHOOL_LIVE_NOTES=1` | 只轉送 `/api/notes/reflect`、`/api/notes/chat-draft`、`/api/notes/summarize` 和 `/api/voice/transcribe`。其他功能使用本機示範資料。 |
| 兩者都設為 `0` 或都未設定 | 離線示範。只需開啟課堂版視窗，導師與其他功能使用本機示範資料。 |

`SCHOOL_LIVE_PORT` 接受數字，預設為 `3000`。若沿用已在 3000 埠運作的服務，請將課堂版的 `SCHOOL_LIVE_PORT` 改為 `3000`。更換示範模式或上游埠時，請停止課堂預覽，調整第二個視窗的設定，再次執行 `npm run build` 及啟動指令。
