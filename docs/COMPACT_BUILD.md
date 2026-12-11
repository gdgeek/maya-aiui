# 眼镜端精简构建

精简包保留眼镜入口 pages/index/index.ink 和关卡目录 pages/index/catalog.js。构建检查会拒绝缺少入口、缺少目录或带有 preview/ 文件的包。解包回归时另行复制的测试和预览文件只在临时测试目录中使用。

常规构建继续使用仓库里的 32 kb/s 循环音乐。需要缩小下载包时，在眼镜仓根目录运行下面的命令。准备 Python 3.9 以上、带 libopus 的 FFmpeg、官方 aix CLI 和当前项目已有的本地身份配置。若工具不在 PATH 中，可设置 `AIX`、`FFMPEG` 环境变量或传 `--aix`、`--ffmpeg`。

```sh
mkdir -p ../output/campaign-feedback
python3 scripts/pack-compact.py -o ../output/campaign-feedback/maya-compact.aix \
  > ../output/campaign-feedback/maya-compact.json
```

命令先用当前工程、现有忽略规则和 `app.json` 的引擎范围打出常规包，再在临时目录从八份 WAV 母带编码 22 kb/s 单声道 Ogg/Opus，逐拍检查四段无敌星旋律是否适合降采样，并尝试把三张近乎黑白的夜市过场转为同尺寸灰度 PNG。码鸭头像符合下述条件时也会无损缩小。最后交给同一个 CLI 打包。官方 CLI 打包时已压缩 JavaScript，无需另行删除注释。输出要放在工程之外。核验通过后才替换同名 AIX。仓库内的图片、音频、游戏代码、版本号和默认打包方式都保留。脚本不会安装或发布。

## 可选的 PNG 和封装无损压缩

想再缩小下载体积时，可在构建用的 Python 环境安装 `zopfli`（已用 0.4.3 验证），再运行下面的命令。这个依赖只在构建机使用。省略 `--zopfli` 即可沿用上面的默认流程。

```sh
python3 scripts/pack-compact.py --zopfli \
  --keep-cli ../output/campaign-feedback/maya-compact-cli.aix \
  -o ../output/campaign-feedback/maya-compact.aix \
  > ../output/campaign-feedback/maya-compact.json
```

`--keep-cli` 可省略。使用时在同一输出目录选择另一个文件名，保存官方 CLI 刚生成的精简包，便于在眼镜上对照。两份文件都在核验通过后写出，同名输出会被替换。

启用 `--zopfli` 后，脚本在官方打包前重压六张开场图和已精简的过场、头像。只处理含 IHDR、可选 pHYs、连续 IDAT 和 IEND 的静态 PNG，其他布局保持原样。脚本核对块校验码，保留原滤波扫描行、像素格式、密度与最大分块长度限制。只有压缩流更短且解码尺寸和全部 RGBA 字节相同时才替换。两份 AIX 都包含这些图片。

官方打包之后的外层压缩只适用于脚本刚生成、无签名条目的已知 ZIP32 开发包。它逐项比较 DEFLATE 数据，只采用更短的压缩流。解包后逐字节比较所有文件，包括清单、VERSION、代码和声音，并用官方 CLI 的 list、show 再读取。发现额外签名、未知清单字段或不支持的封装时停止，可省略两个选项重新构建。不要用它处理已签名的发布包。读取成功仍需真机确认安装和运行。

报告里的 `pngStreams` 逐图记录这次重压前后的文件长度和最终 SHA-256，`pngSavedBytes` 是 PNG 文件合计减小的字节数。外层封装和清单也会影响实际下载体积。

`cliCompactBytes` 是官方精简包大小，`losslessSavedBytes` 是本步骤额外节省的字节数，`recompressedEntries` 是采用更短压缩流的条目数。两步无损压缩都与各自的输入比较。之前的音乐转码和图片处理仍有下述限制。

## 如何核验

四张候选图在比较滤波方式时，也会用 Python 标准库 zlib 尝试三组无损压缩参数。每次只重压 PNG 的 IDAT 图像数据，保留滤波后的扫描行和其他块，并限制单块长度不超过 FFmpeg 原输出中的最大图像块。只在文件变小时采用，仍由官方 CLI 打包。这个步骤不会在已有灰度转换之外再引入色差。默认构建保留六张开场图的原文件。

- JSON 的 `originalBytes` 和 `compactBytes` 是两个实际包的字节数。`originalMusicBytes` 和 `compactMusicBytes` 只统计八首循环曲在 ZIP 内压缩后的字节数。CLI 生成的包标识可能变化，整包 SHA-256 用于核对这一份文件。重复构建时可比较各曲目的哈希。不同 FFmpeg 或 libopus 版本可能生成不同编码。
- 脚本运行 `aix check`，核对两份包的引擎范围、项目身份、清单、各文件长度与 SHA-256。除打包器生成的清单和 VERSION，默认只允许八个 Ogg 文件、四段 `assets/star-*.wav`、三张指定的过场 PNG 和 `assets/maya-monochrome.png` 改变。启用 `--zopfli` 时还允许上面列出的六张开场 PNG 无损重压。两包的通关短乐和普通操作提示音逐字节相同。
- 通关短乐只播放一次。两包都使用仓库里的 `assets/music/clear.ogg`（96 kb/s Opus）。`clear.wav` 母带留在仓库，由 `.aixignore` 排除。脚本按 48 kHz 解码并与母带比较，要求恰好 74,400 个采样（1.55 秒），峰值低于满幅。每 50 毫秒比较波形和相邻采样之差，相关性分别至少为 0.99 和 0.95，电平差均不超过 0.5 dB。报告的 `fanfare` 单列采样数、峰值、最低相关性、最大电平差和文件哈希。
- 无敌星的四段旋律每段一秒。精简包尝试从 22050 Hz 降到 16000 Hz，保留单声道 16 位 PCM WAV。每段转回原采样率，按八个十六分音符分别比较对齐后的样本。任一拍信噪比低于 70 dB、长度变化、出现满幅样本或压缩后没有收益时，保留该段原文件。只处理标准的 44 字节头，其他格式原样保留。报告的 `stars` 记录实际采用的文件与最低逐拍信噪比。可运行 `python3 tests/test_compact_stars.py` 检查四段母版和高频损失时的回退。
- 灰度转换会舍去微小色差。按 RGB 权重 299、587、114 计算八位灰度并四舍五入。如果任一像素带透明度、任一颜色通道变化超过 3/255，或文件没有缩小，就沿用原图。重新解码后逐像素核对计算值、尺寸和不透明度。报告的 `cards` 列出实际转换的图片和最大差值。图片编码会比较六种可逆 PNG 滤波方式，选择字节最少的一份。
- 头像仅在源图为普通八位 RGBA、仅含基本图像块和可选像素密度信息、全部像素的三个颜色通道严格相等时尝试转换。使用八位灰度加八位透明度，保留像素密度。解码后逐字节核对 RGBA，连完全透明像素的颜色也要一致。若未缩小则保留原图。报告的 `avatar` 为转换结果，未转换时为 `null`。运行 `python3 tests/test_compact_cards.py` 检查临界色差、透明度、元数据回退和重复编码。
- 八首循环曲统一按 48 kHz 解码，母带、常规包和精简包必须有相同采样数。若编码后样本峰值太高，脚本以 0.5 dB 为步长降低输入增益重试。精简版样本峰值须在 −0.05 dBFS 以下或与之相等，和常规版的均方根电平差须在 2 dB 以内。失败时查看终端错误并重新构建。
- 音乐压缩有损。采样数和电平检查无法代替听感、真峰值测量或真机验证。选作发布候选前，请在眼镜上核对灰度透明 PNG 是否正常解码，尤其是首页头像边缘、缩小状态和联网提示画面。通关时听短乐是否从第一拍完整播到尾音、只响一次。另请试听循环接缝、高音、连续切歌、提示音叠加和后台恢复。飞行中接到无敌星后，检查四段旋律连续播放、末段警示音和暂停后恢复。按项目原有流程另跑玩法测试和发布检查。

转码后可在仓库根目录运行以下测试。音频测试会调用 FFmpeg，可用 `FFMPEG` 指定路径。测试也会模拟截尾、缺拍和单拍音量下降，确认核验能发现局部损失。

```sh
node --test tests/music.test.mjs
python3 -B -m unittest discover -s tests -p 'test_compact_*.py'
```

## 在实际包上跑玩法测试

对刚刚在本机生成的可信包，可以把测试放在临时目录里，直接加载打包后的脚本。测试还需要网页、关卡配置和音乐母带作为对照。这些文件只复制到测试目录，不加入发布包。

```sh
(
  set -eu
  check=$(mktemp -d)
  cp -R tests scripts content preview "$check/"
  unzip -q ../output/campaign-feedback/maya-compact.aix -d "$check"
  cp assets/music/*.wav "$check/assets/music/"
  cd "$check"
  node --test tests/*.test.mjs
)
```
