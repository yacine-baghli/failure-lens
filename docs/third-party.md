# Third-party materials and services

All core code was written for this event, starting 31 December 2026 UTC. OpenAI Codex assisted with research, implementation, testing, visual design and drafting. There is no imported app template. The robot, props, logo, movement scripts, deliberately flawed rewards, task checks, perturbations and interface are original. The sample policies are scripted. We did not fine-tune a model.

## Software

The [full npm inventory](npm.md) includes transitive and optional packages, exact versions and license identifiers. The [license texts](../public/third-party.txt) for libraries and fonts in the browser bundle ship with the site. Run `node scripts/notices.mjs` after `npm ci` to regenerate both.

| Purpose | Components |
| --- | --- |
| Browser | [React and React DOM](https://react.dev/), Scheduler, [Lucide](https://lucide.dev/) icons and [Geist and Geist Mono](https://github.com/vercel/geist-font) via [Fontsource](https://fontsource.org/) |
| Server | [Express](https://expressjs.com/), [Helmet](https://helmetjs.github.io/), [express-rate-limit](https://express-rate-limit.mintlify.app/), [Zod](https://zod.dev/), [Mediabunny](https://mediabunny.dev/), [Google GenAI SDK](https://github.com/googleapis/js-genai) and [Google Auth Library](https://github.com/googleapis/google-auth-library-nodejs) |
| Build and testing | [Node.js](https://nodejs.org/), npm, TypeScript, Vite, its React plugin, tsx, Prettier, Playwright, browser engines and the TypeScript type packages in the inventory. The container uses the official [Node 24 Bookworm Slim image](https://hub.docker.com/_/node). |
| Simulation and evaluation | Python 3.13, uv, [Blender](https://docs.blender.org/api/current/) via bpy 5.3.1, Cycles and Open Image Denoise, NumPy 2.6.0, Pillow 13.0.0, [imageio-ffmpeg](https://github.com/imageio/imageio-ffmpeg) 0.8.2 and [FFmpeg](https://ffmpeg.org/) with H.264 encoding. Media tools are used offline. No Blender or FFmpeg executable is bundled. |
| Walkthrough | Original screen captures rendered with Playwright and Chromium. The English voice is [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), voice `af_heart`, using [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) 0.7.0 and [model files](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0), ONNX Runtime, Phonemizer, espeakng-loader, SoundFile, NumPy, FontTools, Brotli, Geist, Pillow and FFmpeg. See [pinned tools](../demo/requirements.txt). Offline speech checking used [faster-whisper](https://github.com/SYSTRAN/faster-whisper) 1.2.1, [Whisper base.en](https://huggingface.co/Systran/faster-whisper-base.en) and CTranslate2 4.9.5. No speech model is distributed with the project. |
| Publishing | Git, GitHub CLI, curl, Bash and Google Cloud CLI. Local Blender scene and asset QA helpers assisted preflight checks. Their source is outside this product. |

## APIs and data

- In live mode the server makes structured inference requests to the [Google Gemini Developer API](https://aistudio.google.com/docs/). No inference requests are made in the browser. Local analysis uses recorded measurements only.
- The public preview is hosted on GitHub Pages. The [Cloud Run deployment](deployment.md) uses Google Cloud Build, Artifact Registry, Secret Manager, IAM, Service Usage, the Cloud Storage JSON API and optionally the API Keys API. A private bucket holds counts only. These services may charge the operator.
- [RoboReward](https://huggingface.co/datasets/teetone/RoboReward) test data by Tony Lee et al. is used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We publish a sample of 24 task descriptions, source file references, human-verified scores and durations, with binary decisions derived from them. For the other 2,807 test items we distribute indices and numerical grades. The videos remain at the source. See [exact revision and modifications](../eval/README.md).
- [Stanford CRFM HELM RoboRewardBench v0.0.1](https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard) supplies the external Gemini 3 Pro and Flash Preview baseline. We extracted numerical grades and recomputed agreement. The paper links in the [method](../README.md#method) credit ideas and methods. No third-party policy weights, dataset videos or generated explanations from HELM are embedded in the product.
- There is no analytics SDK, user account system, paid client feature or tracking pixel. The public interface loads its dependencies and fonts from its own origin.
