# VidaLoca MMORPG - Cost-Guarded AWS Infrastructure (CDK v2)

This AWS CDK v2 project provisions two independent stacks for Account `683829161177` (profile `vidaloca`):

1. **`VidaLocaAssetsCdnStack`** (~$0-$1/month, Free Tier eligible)
   - Private encrypted S3 bucket (`vidaloca-assets-<account>-<region>`) + CloudFront OAC CDN (`PriceClass_100`) for streaming MetaHuman/Fab `.glb` models (`NEXT_PUBLIC_ASSETS_CDN_URL`), cinematic `.mp4` clips, and native installers.
   - Private Bedrock staging bucket (`vidaloca-bedrock-media-<account>-us-east-1`) with 30-day automatic object expiration.
   - Optional `AWS::Budgets::Budget` monthly guardrail (`-c monthlyBudgetUsd=25 -c budgetAlertEmail=you@example.com`).

2. **`VidaLocaUe5GpuWorkstationStack`** ($0/hr stopped, ~$1.21/hr active `g5.2xlarge` NVIDIA A10G 24 GB)
   - Zero-NAT public subnet + SSM-only IAM role (no exposed SSH/RDP ports).
   - 300 GB encrypted GP3 root volume for Unreal Engine 5.5 + MetaHuman + Android SDK/NDK.
   - CloudWatch Alarm (`CPUUtilization < 5%` for 45 min) that automatically stops the EC2 instance so GPU credits never burn idle overnight.

## Usage

```bash
cd infra/aws-cdk
npm install
npx cdk bootstrap aws://683829161177/eu-west-1 --profile vidaloca
npx cdk synth --profile vidaloca
npx cdk deploy VidaLocaAssetsCdnStack -c budgetAlertEmail=tu@correo.com --profile vidaloca
```

Only deploy `VidaLocaUe5GpuWorkstationStack` when ready to compile UE 5.5 / render 4K trailers, and stop the instance immediately after exporting artifacts to S3.
