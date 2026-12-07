# Astra 盛星大富翁 — 尾牙遊戲

規格見 `Astra 盛星大富翁 — 尾牙遊戲專案規格.pdf`，遊戲規則見 [`doc/rules.md`](doc/rules.md)。

## 開發
```
pnpm install
pnpm test                # 規則引擎(含整場模擬)+ server 整合測試
pnpm dev:server          # :8080
pnpm dev:screen          # :5173 主畫面
pnpm dev:mobile          # :5174/m/ 手機端
```
正式:`pnpm build && pnpm dev:server`,server 同時提供主畫面 `/` 與手機端 `/m/`。

## 現場
- 主畫面開 `/`,左下「⚙ 主持人」輸入 PIN(`config/game.json` 的 `hostPin`,**上線前請改掉**)。
- 手機掃 QR 進 `/m/`,點名字登入;iOS 搖晃需 HTTPS。
- 存檔:`data/save.json`(每個動作後寫入);設 `S3_BUCKET` 則每輪備份到 S3。
  筆電備援:`S3_BUCKET=... pnpm --filter @astra/server start --restore-s3`。

## 設定(全部在 `config/`)
`game.json` 數值、`cards.json` 命運卡(只影響踩到的人,尾牙前可直接加梗)、`macro.json` 名人市場快訊(只動股價;`game.json` 的 `macroChance` 機率、`macroStartRound` 第幾天起、`macroGapDays` 最少間隔天數)、`players.json` 名單、`board.json` 地圖、
`avatars/<id>.png` 員工照片(缺檔時顯示名字首字)、`textures/` 場景材質、`news/<macro id>.webp` 市場快訊插圖、`cards/<card id>.webp` 命運卡插圖(缺檔只顯示文字)、`models/<id>.glb` 預留給 Q 版模型。

## 3D 場景與品牌
- 物件全部由 `tools/blender/build_props.py` 程式化產生(低多邊形、圓潤 Q 版),`just models` 重建,輸出到 `config/models/props/`。
  材質名 `Body`/`Hair`/`Roof` 會在主畫面依隊伍色/玩家染色。
- astra logo 由 `tools/blender/trace_logo.py` 從點陣圖描成輪廓,再在 Blender 擠出成 3D;同一份輪廓也輸出 `config/brand/astra_logo*.svg` 給 UI。
- 起點是 GoFace 刷臉閘門(經過起點 = 刷臉打卡領薪水)。
- 主畫面網址可加 `?cam=x,y,z,tx,ty,tz` 調鏡頭,現場依投影幕比例微調構圖用。

## 部署(EC2)
`DOMAIN=你的網域 docker compose up -d --build`
