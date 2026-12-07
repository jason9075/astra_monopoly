# 音效素材(原始包)

來源:Kenney.nl，全部 **CC0**(可商用、免標示)。各包內有 `License.txt`。

| 包 | 內容 |
|---|---|
| `casino-audio` | 骰子、籌碼、撲克牌 |
| `interface-sounds` / `ui-audio` | 按鈕、確認、錯誤、切換 |
| `impact-sounds` | 撞擊(金屬、玻璃、拳、木頭) |
| `digital-audio` | 8-bit power-up、雷射、phaser |
| `music-jingles` | 短樂句(HIT / NES / PIZZI / SAX / STEEL 各 17 首) |
| `rpg-audio` | 金幣、書頁、門、腳步 |

## 事件 → 候選音效

| 遊戲事件 | 候選 |
|---|---|
| 擲骰(搖 / 落桌) | `casino-audio/.../dice-shake-*`、`dice-throw-*`、`die-throw-*` |
| 棋子走一格 | `rpg-audio/.../footstep*`、`interface-sounds/.../tick_*` |
| 經過起點領薪水 | `rpg-audio/.../handleCoins*`、`music-jingles/.../jingles_SAX_*` |
| 買地 / 升級 | `casino-audio/.../chips-stack-*`、`digital-audio/.../powerUp*` |
| 付租金 | `casino-audio/.../chips-handle-*`、`interface-sounds/.../drop_*` |
| 抽命運卡 | `casino-audio/.../card-slide-*`、`card-shuffle*`、`card-fan-*` |
| 坐牢 / 住院 | `sirens/`(見下)、`impact-sounds/.../impactMetal_heavy_*` |
| 市場快訊 / 傳聞主力 | `music-jingles/.../jingles_HIT_*`、`digital-audio/.../zapThreeToneUp` |
| 股價暴漲 / 暴跌 | `digital-audio/.../phaserUp*` / `phaserDown*` |
| 手機按鈕 / 確認 / 錯誤 | `ui-audio/.../click*`、`interface-sounds/.../confirmation_*`、`error_*` |
| 小遊戲(打地鼠、炸彈) | `impact-sounds/.../impactPunch_*`、`impactSoft_heavy_*` |
| 結算揭曉 | `music-jingles/.../jingles_STEEL_*`、`jingles_NES_*` |

## 警笛 `sirens/`

| 檔案 | 長度 | 用途 | 來源 / 授權 |
|---|---|---|---|
| `police-siren-short.ogg` | 6.8s | 坐牢(警車) | Wikimedia Commons `Siren.ogg`,Public domain |
| `american-police-siren-i.ogg` | 29s | 坐牢(長版，可截) | Wikimedia Commons,Public domain |
| `doppler-effect-fast-vehicle-siren-exaggerated.ogg` | 5.9s | 警車呼嘯而過 | Wikimedia Commons,Public domain |
| `ambulance-hilo.ogg` | 6.7s | 住院(救護車) | 自行合成:960/770 Hz 雙音交替各 0.55s(ffmpeg aevalsrc) |

缺:群眾歡呼 / 掌聲、收銀機、鼓聲(Kenney 沒有)。

採用時挑選後複製到 `config/sfx/`(由 server 提供，與 `/cards`、`/news` 同模式)。
