#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="${1:-.env.production}"
AWS_PROFILE="${AWS_PROFILE:-vidaloca-aws}"
AWS_REGION="${AWS_REGION:-eu-west-1}"
SSM_PREFIX="${SSM_PREFIX:-/vidaloca/prod}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Usage: $(basename "$0") <path-to-env-file>" >&2
  echo "File not found: $ENV_FILE" >&2
  exit 1
fi

echo "==> Verifying AWS credentials (profile: $AWS_PROFILE, region: $AWS_REGION)..."
aws sts get-caller-identity --profile "$AWS_PROFILE" --region "$AWS_REGION" --output json >/dev/null

python3 - "$ENV_FILE" "$AWS_PROFILE" "$AWS_REGION" "$SSM_PREFIX" <<'PY'
import os
import subprocess
import sys

env_file, profile, region, ssm_prefix = sys.argv[1:5]
ssm_prefix = ssm_prefix.rstrip('/')
skip_keys = {'PORT', 'NODE_ENV'}

synced = 0
skipped = 0

with open(env_file, 'r', encoding='utf-8') as f:
    for raw_line in f:
        line = raw_line.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('export '):
            line = line[len('export '):].lstrip()
        if '=' not in line:
            continue

        key, val = line.split('=', 1)
        key = key.strip()
        val = val.strip()

        if not key:
            continue
        if key.startswith('RAILWAY_') or key in skip_keys:
            skipped += 1
            continue

        if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
            val = val[1:-1]

        if not val:
            skipped += 1
            continue

        param_name = f"{ssm_prefix}/{key}"
        res = subprocess.run(
            [
                'aws',
                'ssm',
                'put-parameter',
                '--profile', profile,
                '--region', region,
                '--name', param_name,
                '--type', 'SecureString',
                '--value', val,
                '--overwrite',
                '--tier', 'Standard',
            ],
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            print(f"ERROR syncing {param_name}: {res.stderr.strip()}", file=sys.stderr)
            sys.exit(res.returncode)

        print(f"Synced {param_name}")
        synced += 1

print(f"\nDone: {synced} parameters synced to {ssm_prefix}/ ({skipped} skipped).")
print(f"Security reminder: delete local env file once verified: rm -f {env_file}")
PY
