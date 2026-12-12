#!/usr/bin/env bash
set -euo pipefail
project=mogcia-milqa-prod
region=asia-northeast1
image="${1:?Specify the built container image}"
case "$image" in
  "$region-docker.pkg.dev/$project/milqa/app:"*) ;;
  *) echo 'Unexpected image repository' >&2; exit 1 ;;
esac
gcloud run deploy milqa --image="$image" --region="$region" --project="$project" --service-account="milqa-app@$project.iam.gserviceaccount.com" --env-vars-file=deploy/runtime.yaml --set-secrets=MILQA_AUTH_COOKIE_KEY=milqa-auth-cookie-key:latest,MILQA_SUPABASE_PUBLISHABLE_KEY=milqa-supabase-publishable-key:latest,OPENAI_API_KEY=milqa-openai-api-key:latest --ingress=internal-and-cloud-load-balancing --min-instances=0 --max-instances=3 --concurrency=20 --cpu=1 --memory=1Gi --timeout=180 --quiet
gcloud run jobs update milqa-cleanup --image="$image" --region="$region" --project="$project" --quiet
