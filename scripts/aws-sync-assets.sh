#!/usr/bin/env bash
set -euo pipefail

# Sync 3D GLB models and photorealistic MP4 clips to the S3 + CloudFront CDN bucket.
# Usage:
#   ./scripts/aws-sync-assets.sh <assets-bucket-name> [cloudfront-distribution-id]

BUCKET="${1:-}"
DIST_ID="${2:-}"
PROFILE="${AWS_PROFILE:-vidaloca}"
REGION="${AWS_REGION:-eu-west-1}"

if [[ -z "${BUCKET}" ]]; then
  echo "Usage: $0 <assets-bucket-name> [cloudfront-distribution-id]" >&2
  exit 1
fi

unset AWS_BEARER_TOKEN_BEDROCK || true

if [[ -d "client/public/clips" ]]; then
  aws s3 sync client/public/clips "s3://${BUCKET}/clips" \
    --profile "${PROFILE}" \
    --region "${REGION}" \
    --cache-control "public, max-age=31536000, immutable" \
    --exclude "*.DS_Store"
fi

if [[ -d "client/public/models" ]]; then
  aws s3 sync client/public/models "s3://${BUCKET}/models" \
    --profile "${PROFILE}" \
    --region "${REGION}" \
    --cache-control "public, max-age=31536000, immutable" \
    --exclude "*.DS_Store"
fi

if [[ -n "${DIST_ID}" ]]; then
  aws cloudfront create-invalidation \
    --profile "${PROFILE}" \
    --distribution-id "${DIST_ID}" \
    --paths "/clips/*" "/models/*"
fi

echo "Sync to s3://${BUCKET} complete."
