#!/usr/bin/env bash
# Deploy into an already billed, dedicated project. Never changes billing.
# Configure GEMINI_API_KEY in the parent process only on first deployment,
# or set GEMINI_KEY_ID to an API key name in that project.
set -euo pipefail
set +x
cd "$(dirname "$0")/.."
project="${PROJECT_ID:?Set PROJECT_ID to a dedicated billed Google Cloud project}"
region="${REGION:-us-central1}"
service=failure-lens
runtime="lens-runtime@$project.iam.gserviceaccount.com"
builder="lens-build@$project.iam.gserviceaccount.com"
secret=lens-gemini
bucket="$project-run-limits"
daily="${RUN_LIMIT_PER_DAY:-6}"
total="${RUN_LIMIT_TOTAL:-40}"
[[ "$daily" =~ ^[0-9]+$ && "$total" =~ ^[0-9]+$ ]] || { echo 'Set integer run limits.' >&2; exit 1; }

cloud() { gcloud "$@" --project="$project" --quiet; }
billing=$(cloud billing projects describe "$project" --format='value(billingEnabled)')
if [[ "$billing" != True && "$billing" != true ]]; then
  echo 'Project has no active billing. No deployment changes made.' >&2
  exit 2
fi
if ! cloud secrets describe "$secret" >/dev/null 2>&1 && [[ -z "${GEMINI_API_KEY:-}" && -z "${GEMINI_KEY_ID:-}" ]]; then
  echo 'Provide GEMINI_KEY_ID or GEMINI_API_KEY for the first deployment.' >&2
  exit 3
fi
cloud services enable cloudbuild.googleapis.com run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com storage.googleapis.com iam.googleapis.com generativelanguage.googleapis.com
for account in lens-runtime lens-build; do
  cloud iam service-accounts describe "$account@$project.iam.gserviceaccount.com" >/dev/null 2>&1 ||
    cloud iam service-accounts create "$account" --display-name="$account"
done
cloud projects add-iam-policy-binding "$project" --member="serviceAccount:$builder" \
  --role=roles/run.builder --condition=None >/dev/null
if ! cloud secrets describe "$secret" >/dev/null 2>&1; then
  cloud secrets create "$secret" --replication-policy=automatic
fi
version=$(cloud secrets versions list "$secret" --filter='state=ENABLED' --limit=1 \
  --sort-by='~createTime' --format='value(name.basename())')
if [[ -z "$version" ]]; then
  if [[ -n "${GEMINI_KEY_ID:-}" ]]; then
    GEMINI_API_KEY=$(cloud services api-keys get-key-string "$GEMINI_KEY_ID" --format='value(keyString)')
  fi
  [[ -n "${GEMINI_API_KEY:-}" ]] || { echo 'Missing server key.' >&2; exit 3; }
  version=$(printf '%s' "$GEMINI_API_KEY" | cloud secrets versions add "$secret" --data-file=- --format='value(name.basename())')
fi
unset GEMINI_API_KEY
[[ "$version" =~ ^[0-9]+$ ]] || { echo 'Unable to resolve the key version.' >&2; exit 4; }
cloud secrets add-iam-policy-binding "$secret" --member="serviceAccount:$runtime" \
  --role=roles/secretmanager.secretAccessor >/dev/null
if ! cloud storage buckets describe "gs://$bucket" >/dev/null 2>&1; then
  cloud storage buckets create "gs://$bucket" --location="$region" --uniform-bucket-level-access \
    --public-access-prevention --soft-delete-duration=0
fi
cloud storage buckets add-iam-policy-binding "gs://$bucket" --member="serviceAccount:$runtime" \
  --role=roles/storage.objectUser >/dev/null
cloud run deploy "$service" --source=. --region="$region" --no-invoker-iam-check \
  --service-account="$runtime" --build-service-account="projects/$project/serviceAccounts/$builder" \
  --memory=1Gi --cpu=1 --min=0 --max=1 --concurrency=16 --timeout=250s \
  --set-secrets="GEMINI_API_KEY=$secret:$version" \
  --set-env-vars="GEMINI_MODEL=gemini-helium,RUN_LIMIT_BUCKET=$bucket,RUN_LIMIT_PER_DAY=$daily,RUN_LIMIT_TOTAL=$total"
url=$(cloud run services describe "$service" --region="$region" --format='value(status.url)')
echo "Public deployment $url"
curl --fail --retry 3 --silent --show-error "$url/api/health"
echo
