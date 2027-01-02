# Run Failure Lens

## Two builds

The [public site](https://yacine-baghli.github.io/failure-lens/) uses GitHub Pages. It serves the MuJoCo experiment, examples, private video review and evaluation as static files. It includes recorded Gemini Nano replies and offers fresh on-device requests in compatible Google Chrome installations. A separate, optional **Cloud Run** service serves both the workspace and the Gemini Developer API integration from one origin. Public Pages requires no key.

| Operation | Behavior |
| --- | --- |
| `GET /api/health` | Reports `ok`, `live` and `model`. A configured key turns on the upload controls. This route incurs no model usage. |
| `POST /api/analyze` | Accepts `{"example":"place"}`, `{"example":"sort"}` or `{"example":"drawer"}`, or a batch plus optional encoded media. |
| Response | A stream of newline-delimited JSON. Progress and observation messages precede one result or an error. Validation errors before streaming use HTTP status codes. |
| Upload data | A body shaped like `{"batch":{...},"files":[{"name":"trial.mp4","mimeType":"video/mp4","data":"..."}]}`. The data field uses base64 without a URI prefix. The API accepts JSON only. |

### Development and production builds

Follow [setup](../README.md#setup). Use `npm run dev` on loopback for hot reload. Use `npm run build && npm start` for the production server. Production only serves `dist/web`. It never exposes server source, environment configuration or the ignored work directory.

To run in Docker with the server key already exported, use the commands below. Omitting the environment variable makes the container a local-check server.

```sh
docker build -t failure-lens .
docker run --rm -p 127.0.0.1:8080:8080 --env GEMINI_API_KEY failure-lens
```

### Cloud Run

Use a dedicated, billed project where the operator has authority to enable services, manage the project’s service accounts, set IAM policies, build, deploy and allow public access. Confirm the [Gemini Developer API tier](https://aistudio.google.com/docs/billing) can handle the model. Check Google’s current pricing, terms and quota before running. Public deployments can incur costs for compute, bandwidth, builds, storage, secrets and inference.

1. Create a Gemini key limited to the Generative Language API. Supply the **key resource ID** using `GEMINI_KEY_ID`, or export the actual `GEMINI_API_KEY` using a hidden prompt for first deployment. Keys stay in Secret Manager. The resource ID is distinct from the secret value.
2. Sign in with the Google Cloud CLI. Review the build inputs with `gcloud meta list-files-for-upload .`. The [.gcloudignore](../.gcloudignore) and [.dockerignore](../.dockerignore) files allow only the files used by the build.
3. Set `PROJECT_ID`, choose usage limits and run the [deployment script](../scripts/deploy.sh). The script checks for active billing and exits without enabling it. It never switches the default gcloud project.

```sh
export PROJECT_ID=your-dedicated-project
export GEMINI_KEY_ID=your-key-resource-id
export REGION=us-central1
export RUN_LIMIT_PER_DAY=6
export RUN_LIMIT_TOTAL=40
bash scripts/deploy.sh
```

The script creates separate build and runtime identities. The builder gets `roles/run.builder` in the project. The runtime identity can read one Secret Manager secret and update objects in a private quota bucket. The deployed revision pins an enabled version of the secret. Rotate by adding a new enabled version and redeploying. Install a cloud billing alert and configure project model limits separately.

| Control | Default for the script |
| --- | --- |
| Cloud Run | Zero minimum, one maximum instance, 1 GiB, 1 CPU, 250 s timeout, 16 concurrent HTTP requests |
| Generation | At most two active analyses per instance, 220 s pipeline deadline, 80 s per model call |
| Connection limit | Six attempts per IP address in ten minutes, in memory |
| Project allowance | Six reservations per UTC day and 40 cumulative, both configurable |
| Persistent counter | One private `runs.json` object with a UTC date and two integers. Generation preconditions protect concurrent writes. No video, task text or user identifiers enter the bucket. |

The counter reserves a run before contacting Gemini. Cancellations and provider failures still count. If the counter cannot be checked, the service declines the run. These **request limits** cannot cap total charges. A normal analysis makes three requests. Local scripts such as `npm run eval` and `npm run cache` use the SDK directly and are outside the server allowance.

A self-hosted server without `RUN_LIMIT_BUCKET` keeps its counter in process memory. Its default is 50 runs per day with no cumulative limit. Set both limits explicitly for shared deployments. The server accepts `PORT`, `GEMINI_API_KEY` and `GEMINI_MODEL` at runtime. The shipped structured-output and video configuration targets `gemini-helium`.

### On-device model

Chrome’s [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) requires HTTPS or loopback. A compatible desktop may need to download the browser’s model after user interaction. No cloud key or server inference is involved. The lab checks saved prompts and schemas against the source, and tests the captured frames against their hashes. For the isolated test profile, prepare a compatible Chrome installation as in [the device protocol](../eval/device.md). Run `TARGET=https://yacine-baghli.github.io/failure-lens/ npm run verify:device` to exercise the public task, wrist and video requests on the device.

### Cached server examples

After checking access on a paid project, run `npm run cache -- place sort drawer` with the key available only on the server. This makes nine Gemini requests outside the public allowance. The script validates each report before atomically replacing its `public/examples/<id>/report.json` file. Only bundled, redistributable examples can be cached.

The cache binds the exact task, labels, telemetry, media bytes and order to the three-call report. The build checks the input digest, pipeline version, both judgment passes, all event memberships and the allowed conditions. If an old report is present after changing an input, the build stops with its path. Regenerate that report or omit it. Each release includes a small list of digests. A browser receiving out-of-date files or an incomplete response falls back to the original simulator checks. The digest verifies consistency. It does not authenticate the author of a file.

Open **View evidence** on a saved example to see the model, usage and readings. **Compare with simulator checks** restores the original simulation view. The automated browser suite makes that switch before testing the deterministic examples.

### Verify a release

Use a signed-out browser. Confirm the site opens without credentials, a clip plays, chart seeking changes the video, each task opens and Python downloads work. For the server, submit a small permitted clip or log. Verify all stages complete, the evidence panel reports the model and two separate readings, and a server error preserves the current analysis.

```sh
BASE_URL=https://your-service.run.app/ npm run test:ui
BASE_URL=https://your-service.run.app/ npm run test:ui -- --browser=webkit
BASE_URL=https://your-service.run.app/ npm run test:ui -- --browser=firefox
```

For a separate rate-limit test, set the server key locally, build, and run `node scripts/check-limit.mjs`. The script binds a temporary server to loopback with the quota bucket disabled and the project allowance set to zero. It clears the key from the test process before launching any browsers. Chromium verifies exhausted project allowance. WebKit verifies the per-connection limit. Each test reopens a sample and runs it locally without inference.

These browser tests use the deterministic examples and local upload flow. They do not replace the live inference check. Select **Local checks** if a test server offers Gemini. Configure the Pages source once as the root of `gh-pages` on GitHub. `npm run pages` builds with `VITE_STATIC=1` and pushes only compiled web files. Rebuild with `npm run build` before starting the full server again.

Keep the selected service, its secrets, permissions and limits available through judging. The Pages site has no scheduled shutdown. Keep the hosting account and repository active. No automation changes billing or submits the project.
