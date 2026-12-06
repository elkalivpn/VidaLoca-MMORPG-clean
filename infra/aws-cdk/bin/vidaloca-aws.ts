import * as cdk from 'aws-cdk-lib';
import { VidaLocaAssetsCdnStack } from '../lib/assets-cdn-stack.js';
import { VidaLocaBedrockMediaStack } from '../lib/bedrock-media-stack.js';
import { VidaLocaUe5GpuWorkstationStack } from '../lib/ue5-gpu-workstation-stack.js';

const app = new cdk.App();

const account =
  process.env.CDK_DEFAULT_ACCOUNT ||
  (app.node.tryGetContext('account') as string | undefined) ||
  '683829161177';
const primaryRegion =
  (app.node.tryGetContext('region') as string | undefined) || 'eu-west-1';
const budgetUsd = Number(app.node.tryGetContext('monthlyBudgetUsd') ?? 25);

new VidaLocaAssetsCdnStack(app, 'VidaLocaAssetsCdnStack', {
  env: { account, region: primaryRegion },
  description:
    'VidaLoca MMORPG S3 + CloudFront CDN for 3D GLB assets, clips, and monthly cost budget guardrail',
  monthlyBudgetUsd: Number.isFinite(budgetUsd) && budgetUsd > 0 ? budgetUsd : 25,
});

new VidaLocaBedrockMediaStack(app, 'VidaLocaBedrockMediaStack', {
  env: { account, region: 'us-east-1' },
  description:
    'VidaLoca MMORPG us-east-1 S3 staging bucket for Amazon Bedrock Nova Reel video generation',
});

new VidaLocaUe5GpuWorkstationStack(app, 'VidaLocaUe5GpuWorkstationStack', {
  env: { account, region: primaryRegion },
  description:
    'VidaLoca MMORPG on-demand EC2 g5.2xlarge GPU workstation for UE 5.5 MetaHuman rendering and Android AAB builds with 45-min idle auto-stop',
  assetsBucketName: `vidaloca-assets-${account}-${primaryRegion}`,
});
