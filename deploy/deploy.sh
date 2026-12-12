#!/usr/bin/env bash
set -euo pipefail
project=mogcia-milqa-prod
region=asia-northeast1
image="$region-docker.pkg.dev/$project/milqa/app:latest"
gcloud builds submit --config=deploy/cloudbuild.yaml --region="$region" --project="$project" --quiet
bash deploy/release.sh "$image" "$region-docker.pkg.dev/$project/milqa/education-worker:latest"
