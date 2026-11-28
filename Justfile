set shell := ["bash", "-cu"]
# .env (gitignored) holds local secrets such as BOSS_PIN
set dotenv-load

# 列出所有指令
default:
    @just --list

# 安裝依賴
install:
    pnpm install

# 開發模式:server :8080、主畫面 :5173、手機端 :5174/m/
dev:
    trap 'kill 0' EXIT; \
    pnpm dev:server & pnpm dev:screen & pnpm dev:mobile & wait

# 測試模式:免 PIN、手機可扮演任何人;開 http://localhost:5173/test.html
dev-test:
    trap 'kill 0' EXIT; \
    TEST_MODE=1 pnpm dev:server & pnpm dev:screen & pnpm dev:mobile & wait

# 建置後以測試模式啟動(單一 port):http://localhost:8080/test.html
run-test: build
    TEST_MODE=1 pnpm dev:server

# 只跑 server
server:
    pnpm dev:server

# 全部測試(規則引擎 + server 整合)
test:
    pnpm test

# 只跑規則引擎測試
test-engine:
    pnpm --filter @astra/shared test

# 型別檢查所有 package
check:
    pnpm -r exec tsc --noEmit -p .

# 建置主畫面與手機端
build:
    pnpm --filter @astra/screen build
    pnpm --filter @astra/mobile build

# 建置後啟動(正式模式,server 同時提供 / 與 /m/)
run: build
    pnpm dev:server

# 用 Blender 重建 3D 物件(config/models/props/*.glb);ONLY=villager,astra_logo just models 只建部分
models:
    blender -b --factory-startup -P tools/blender/build_props.py -- config/models/props

# 重新描 logo 輪廓(換 logo 圖時用),之後再跑 just models
trace-logo src="config/brand/astra_logo_src.jpg":
    python3 tools/blender/trace_logo.py {{src}} tools/blender/astra_logo_contours.json

# 清掉存檔,重新開一場
reset:
    rm -rf data
    @echo "存檔已清除"

# 從 S3 拉最後存檔後啟動(筆電備援,需 S3_BUCKET)
restore-s3: build
    pnpm --filter @astra/server start --restore-s3

# Docker 部署:DOMAIN=你的網域 just up
up:
    docker compose up -d --build

down:
    docker compose down

logs:
    docker compose logs -f game

# 部署到辦公室機器(LAN,無 Caddy):從 GitHub 拉 main 重建,先 push 再跑。just deploy-lan astra_claw 192.168.43.172
deploy-lan host ip dir="astra_monopoly" repo="https://github.com/jason9075/astra_monopoly.git":
    ssh {{host}} 'set -e; [ -d {{dir}}/.git ] || git clone {{repo}} {{dir}}; cd {{dir}}; \
      git fetch -q origin && git checkout -q main && git reset -q --hard origin/main; \
      PUBLIC_URL=http://{{ip}}:8080 BOSS_PIN={{env_var_or_default("BOSS_PIN", "")}} docker compose -p astra-monopoly \
      -f docker-compose.yml -f docker-compose.lan.yml up -d --build game; git log --oneline -1'
