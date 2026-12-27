# 星光收藏馆 · 本地图片

小程序直接使用 `miniprogram/cards-*/art/*.jpg`。无需联网读图、无需云存储，也不需要在开发者工具中构建 npm。
旧卡使用 1.1.9 的编号、顺序和稀有度；新卡只在各册末尾追加，编号最少两位且不截断。不要按人物排位重新排列已发布的卡。

| 卡册 | 旧卡 | 新卡 | 新图集（两行，先上后下） | 尺寸 | 单图预算 |
| --- | --- | --- | --- | --- | --- |
| 西游记 | 01–20 | 21–60 | journey3–6，每行 5 张 | 304×380 | 23 KiB |
| 三国演义 | 01–30 | 31–72 | kingdoms4–6 每行 5 张，7 每行 6 张 | 304×380 | 23 KiB |
| 水浒传 | 01–30 | 31–108 | marsh4–10 每行 5 张，11 每行 4 张 | 256×320 | 17 KiB |
| 山海经 | 01–20 | 21–60 | myth3–6，每行 5 张 | 304×380 | 23 KiB |

## 可选：重建卡图

内置 imagegen 使用的原版提示词见 `prompts.json`，新增 20 张图集的提示词见同目录各系列 JSON（通用 base 与对应 sheets 项组合）。卡背内容按图集顺序写在 `miniprogram/data/cards/`。
原始 PNG 保存在本机 `output/card-atlases/`，不进入 Git 或小程序包，请另行备份。版本库中的 300 张成品 JPEG 可直接使用。

1. 仅在具备全部 30 张原始 PNG 的机器上重建。安装 package.json 中的开发依赖后执行 `npm run mini:cards:pack`，会重新生成所有成品和 `output/card-atlases/preview-300.jpg`。
2. 只维护 cards-journey 的卡册页面模板，改后运行 `npm run mini:cards:sync` 同步其他卡册和课本页面。
3. `npm run mini:verify` 检查资源和总包、旧卡身份、存档、抽卡及翻面；`npm run mini:cards:layout` 使用微信 WCC 和本地 Chrome 检验布局及实际路径（可通过 WX_WCC 和 CHROME_PATH 指定程序路径）。
4. 发版前建议用装有旧存档的微信真机覆盖升级测试，不清缓存。比对余额和已收藏列表，重点核对水浒第 100 至 108 号、横竖屏翻面和切到后台再返回。
